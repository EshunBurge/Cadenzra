/* Cadenzra app: account, one-question-at-a-time setup, suggestions (AI or built-in), weekly plan.
   Saved to the signed-in person's cloud document (Firebase) and cached on this device. */
(function(){
  "use strict";

  var P = Cadenzra.PLATFORMS;
  var KEYS = Object.keys(P);
  var DAYS = ["MON","TUE","WED","THU","FRI","SAT","SUN"];
  var TARGETS = { yt:1, ig:3, li:2, x:3, tt:2 };
  var $ = function(i){ return document.getElementById(i); };

  var user = null, state = null, filter = "all", busy = false, els = {};
  function blank(){ return { profile:null, seed:0, ideas:[], dismissed:[], plan:[], weekStart:weekStart(new Date()), history:[], _t:0 }; }

  // ---------- storage: this device first, cloud in the background ----------
  function localKey(){ return "cadenzra_v3_" + (user ? user.uid : "x"); }
  function readLocal(){
    try{ var s = JSON.parse(localStorage.getItem(localKey())); if(s && typeof s === "object"){ s = Object.assign(blank(), s); if(!Array.isArray(s.ideas)) s.ideas = []; return s; } }catch(e){}
    return null;
  }
  var cloudTimer = null, cloudOK = true;
  function save(){
    state._t = Date.now();
    try{ localStorage.setItem(localKey(), JSON.stringify(state)); }catch(e){}
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(pushCloud, 900);
  }
  function pushCloud(){
    if(!user || !window.CZ || !CZ.ok) return;
    var copy = Object.assign({}, state, { ideas: state.ideas.slice(-60), dismissed: state.dismissed.slice(-200) });
    CZ.save(user.uid, copy).then(function(){ cloudOK = true; }, function(e){ cloudOK = false; console.warn("cloud save failed", e && e.code); });
  }
  function pullCloud(){
    if(!window.CZ || !CZ.ok) return Promise.resolve(null);
    var slow = new Promise(function(res){ setTimeout(function(){ cloudOK = false; res(null); }, 4000); });
    return Promise.race([slow, CZ.load(user.uid)]).then(function(d){ if(!d || !d.data) return null; try{ return JSON.parse(d.data); }catch(e){ return null; } }, function(e){ cloudOK = false; console.warn("cloud load failed", e && e.code); return null; });
  }

  // ---------- dates ----------
  function pad(n){ return (n < 10 ? "0" : "") + n; }
  function iso(d){ return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
  function weekStart(d){ var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); var dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); return iso(x); }
  function todayIdx(){ return (new Date().getDay() + 6) % 7; }
  function daysBetween(a, b){ return Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000); }

  function rollWeek(){
    var cur = weekStart(new Date());
    if(state.weekStart === cur) return;
    var planned = state.plan.length;
    var posted = state.plan.filter(function(i){ return i.done; }).length;
    if(planned > 0) state.history.push({ weekStart:state.weekStart, planned:planned, posted:posted });
    state.history = state.history.slice(-26);
    state.plan = []; state.weekStart = cur; save();
  }
  function streak(){
    var h = state.history, n = 0, expect = null;
    for(var i = h.length - 1; i >= 0; i--){
      var w = h[i];
      var ok = w.posted >= 1 && w.posted >= Math.ceil(w.planned * 0.8);
      if(!ok) break;
      if(expect !== null && daysBetween(w.weekStart, expect) !== 7) break;
      n++; expect = w.weekStart;
    }
    if(n && daysBetween(h[h.length - 1].weekStart, state.weekStart) !== 7) return 0;
    return n;
  }

  // ---------- utils ----------
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  var sayTimer;
  function say(msg){ els.live.textContent = msg; clearTimeout(sayTimer); sayTimer = setTimeout(function(){ els.live.textContent = ""; }, 4000); }
  function copyText(text){
    if(navigator.clipboard && navigator.clipboard.writeText){ return navigator.clipboard.writeText(text).then(function(){ say("Copied."); }, function(){ fallbackCopy(text); }); }
    fallbackCopy(text);
  }
  function fallbackCopy(text){
    var t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
    try{ document.execCommand("copy"); say("Copied."); }catch(e){ say("Press Ctrl+C to copy."); }
    document.body.removeChild(t);
  }
  function fullText(it){ return (it.hook ? it.hook + "\n\n" : "") + it.body + (it.tags && it.tags.length ? "\n\n" + it.tags.join(" ") : ""); }
  function enabled(){ return KEYS.filter(function(k){ return state.profile && state.profile.platforms && state.profile.platforms[k] && state.profile.platforms[k].on; }); }

  // ---------- idea providers ----------
  // 1) Claude inside the Claude app preview, 2) your own AI endpoint (config.js), 3) built-in engine.
  var samplerPromise = null;
  function getSampler(){
    if(samplerPromise) return samplerPromise;
    samplerPromise = (window.claude && typeof window.claude.use === "function")
      ? window.claude.use("sample").then(function(s){ return s || null; }, function(){ return null; })
      : Promise.resolve(null);
    return samplerPromise;
  }
  function askModel(prompt){
    return getSampler().then(function(sample){
      if(sample) return sample(prompt, { modelTier:"default", cache:false }).then(function(r){ return r.text; });
      if(window.CADENZRA_AI_ENDPOINT){
        return fetch(window.CADENZRA_AI_ENDPOINT, { method:"POST", headers:{ "Content-Type":"application/json" }, body: JSON.stringify({ prompt: prompt, data: [] }) })
          .then(function(r){ if(!r.ok) throw new Error("status " + r.status); return r.json(); })
          .then(function(j){ if(j.error || !j.text) throw new Error(j.error || "empty"); return j.text; });
      }
      return Promise.reject({ code:"no_ai" });
    });
  }
  function aiAvailable(){ return getSampler().then(function(s){ return !!s || !!window.CADENZRA_AI_ENDPOINT; }); }

  function titlesFor(k){ return state.ideas.concat(state.plan).filter(function(i){ return i.platform === k; }).map(function(i){ return i.title; }); }

  /* Fetch ideas for the given platforms. Falls back to the built-in engine per platform. */
  function fetchIdeas(keys, n){
    var profile = state.profile, usedAI = false, fell = 0, dropped = 0;
    return Promise.all(keys.map(function(k){
      return askModel(Cadenzra.buildPrompt(profile, k, n, titlesFor(k)))
        .then(function(text){
          var items = Cadenzra.parseAI(text, k, profile);
          dropped += items.dropped || 0;
          if(!items.length) throw new Error("empty");
          usedAI = true; return items;
        })
        .catch(function(err){
          if(err && err.code === "no_ai"){ /* expected without AI */ } else { fell++; }
          state.seed = (state.seed * 31 + 17) % 90001 + 1;
          var local = Cadenzra.generateLocal(Object.assign({}, profile, { platforms: onlyPlatform(profile, k) }), state.seed, n);
          return local;
        });
    })).then(function(groups){
      var all = [].concat.apply([], groups);
      return { items: all, usedAI: usedAI, fell: fell, dropped: dropped };
    });
  }
  function onlyPlatform(profile, k){ var o = {}; o[k] = { on:true }; return o; }

  function dedupe(list, keys, replace){
    var seen = {}; var have = {};
    state.ideas.filter(function(i){ return !(replace && keys.indexOf(i.platform) >= 0); }).concat(state.plan).forEach(function(i){ have[i.platform + "|" + i.title] = 1; });
    return list.filter(function(i){ var key = i.platform + "|" + i.title; if(seen[key] || have[key]) return false; seen[key] = 1; return true; });
  }

  function setBusy(on, msg){
    busy = on;
    ["refresh-btn","more-btn"].forEach(function(id){ document.getElementById(id).disabled = on; });
    els.ideasStatus.textContent = on ? (msg || "Writing ideas…") : "";
  }

  function generate(keys, n, replace){
    if(busy) return Promise.resolve();
    if(!keys.length) return Promise.resolve();
    setBusy(true, "Writing ideas for " + state.profile.name + "…");
    return fetchIdeas(keys, n).then(function(r){
      var fresh = dedupe(r.items, keys, replace);
      if(replace){ var keep = state.ideas.filter(function(i){ return keys.indexOf(i.platform) < 0; }); state.ideas = keep.concat(fresh); }
      else state.ideas = state.ideas.concat(fresh);
      save(); setBusy(false); renderIdeas();
      if(r.fell) say("AI hit a snag for some channels. Used built-in ideas there.");
      else if(r.dropped) say("Dropped " + r.dropped + " idea" + (r.dropped > 1 ? "s" : "") + " that sounded like a buzzword brochure.");
    }).catch(function(){ setBusy(false); say("Something went wrong. Try again."); });
  }

  // ---------- ideas ----------
  function visibleIdeas(){
    var planned = {}; state.plan.forEach(function(i){ planned[i.id] = 1; });
    var dis = {}; state.dismissed.forEach(function(id){ dis[id] = 1; });
    return state.ideas.filter(function(i){ return !planned[i.id] && !dis[i.id] && enabled().indexOf(i.platform) >= 0; });
  }
  function renderFilters(){
    var keys = enabled();
    if(filter !== "all" && keys.indexOf(filter) < 0) filter = "all";
    els.filters.innerHTML = '<button class="fbtn ' + (filter === "all" ? "on" : "") + '" data-filter="all">All</button>' +
      keys.map(function(k){ return '<button class="fbtn ' + (filter === k ? "on" : "") + '" data-filter="' + k + '"><span class="dot" style="background:' + P[k].color + ';margin-right:6px"></span>' + P[k].name + '</button>'; }).join("");
  }
  function cardHTML(it){
    return '<article class="card p-' + it.platform + '" data-id="' + it.id + '">' +
      '<div class="top"><span class="plat"><span class="dot" style="background:' + P[it.platform].color + '"></span>' + P[it.platform].name + '</span><span class="fmt">' + esc([it.format, it.pillar].filter(Boolean).join(" · ")) + '</span></div>' +
      '<h4>' + esc(it.title) + '</h4>' +
      (it.hook ? '<div class="hook">' + esc(it.hook) + '</div>' : "") +
      '<div class="body">' + esc(it.body) + '</div>' +
      (it.tags && it.tags.length ? '<div class="tags">' + esc(it.tags.join(" ")) + '</div>' : "") +
      '<div class="when">Suggested slot: ' + esc(it.slot) + ' · <span title="' + (it.source === "ai" ? "Written by AI from your company details" : "Built from your own answers") + '">' + (it.source === "ai" ? "AI" : "built-in") + '</span></div>' +
      '<div class="acts"><button class="btn sm" data-act="add" data-id="' + it.id + '">Add to week</button>' +
      '<button class="btn sm ghost" data-act="copy" data-id="' + it.id + '">Copy</button>' +
      '<button class="btn sm ghost" data-act="dismiss" data-id="' + it.id + '">Not for us</button></div></article>';
  }
  var visible = {};
  function renderIdeas(){
    if(!state.profile) return;
    renderFilters();
    var list = visibleIdeas().filter(function(i){ return filter === "all" || i.platform === filter; });
    visible = {}; list.forEach(function(i){ visible[i.id] = i; });
    els.ideasSub.textContent = "Written for " + state.profile.name + ". Anything in [brackets] is a detail only you know. Fill it in before you post.";
    aiAvailable().then(function(ai){ els.aiNote.textContent = ai ? "Written by AI from your company details" : "Built from your own answers. "; });
    if(busy){ els.cards.innerHTML = '<div class="empty" style="grid-column:1/-1">Writing ideas…</div>'; return; }
    els.cards.innerHTML = list.length ? list.map(cardHTML).join("") :
      '<div class="empty" style="grid-column:1/-1">No ideas here yet. Hit <b>New ideas</b> or <b>Show more</b>.</div>';
  }
  function bestDay(platform){
    var counts = [0,0,0,0,0,0,0];
    state.plan.forEach(function(i){ counts[i.day]++; });
    var t = todayIdx();
    var prefs = P[platform].days.slice();
    if(!prefs.length){ prefs = [0,1,2,3,4,5,6]; }
    var best = prefs[0];
    prefs.forEach(function(d){ if(counts[d] < counts[best]) best = d; });
    return best;
  }
  function addToPlan(it, quiet){
    if(state.plan.some(function(p){ return p.id === it.id; })) return false;
    var copy = Object.assign({}, it, { day: bestDay(it.platform), done:false });
    state.plan.push(copy); save();
    if(!quiet) say("Added to " + DAYS[copy.day]);
    return true;
  }
  function onCards(e){
    var b = e.target.closest("button[data-act]"); if(!b) return;
    var id = b.dataset.id, it = visible[id]; if(!it) return;
    if(b.dataset.act === "add"){ addToPlan(it); renderIdeas(); }
    else if(b.dataset.act === "copy"){ copyText(fullText(it)); }
    else if(b.dataset.act === "dismiss"){ state.dismissed.push(id); save(); renderIdeas(); }
  }

  // ---------- plan ----------
  function weeklyTarget(){ return enabled().reduce(function(n, k){ return n + (TARGETS[k] || 1); }, 0); }
  function renderPlan(){
    if(!state.profile) return;
    var planned = state.plan.length, posted = state.plan.filter(function(i){ return i.done; }).length;
    els.meterLabel.textContent = planned ? posted + " of " + planned + " posted this week" : "Nothing planned yet";
    els.meterFill.style.width = (planned ? Math.round(posted / planned * 100) : 0) + "%";
    var s = streak();
    els.streak.textContent = s ? s + " week" + (s > 1 ? "s" : "") + " in rhythm" : "Finish most of a week's plan to start a streak";
    els.planSub.textContent = "" + planned + " planned. A good week for you is about " + weeklyTarget() + ". Move posts between days and tick them off as you publish.";
    var t = todayIdx();
    els.planWeek.innerHTML = DAYS.map(function(d, di){
      var items = state.plan.filter(function(i){ return i.day === di; });
      return '<div class="plan-day ' + (di === t ? "is-today" : "") + '"><div class="d"><span>' + d + '</span><span>' + (di === t ? "today" : "") + '</span></div>' +
        items.map(function(it){
          return '<div class="plan-item p-' + it.platform + ' ' + (it.done ? "done" : "") + '"><div class="t"><b>' + P[it.platform].name + '</b> · ' + esc(it.title) + '</div>' +
            '<div class="row"><select data-act="move" data-id="' + it.id + '" aria-label="Move to day">' + DAYS.map(function(x, xi){ return '<option value="' + xi + '"' + (xi === it.day ? " selected" : "") + '>' + x + '</option>'; }).join("") + '</select>' +
            '<button data-act="done" data-id="' + it.id + '">' + (it.done ? "Undo" : "Posted") + '</button></div>' +
            '<div class="row"><button data-act="copy" data-id="' + it.id + '">Copy</button><button data-act="remove" data-id="' + it.id + '">Remove</button></div></div>';
        }).join("") + '</div>';
    }).join("");
  }
  function onPlan(e){
    var el = e.target.closest("[data-act]"); if(!el) return;
    var id = el.dataset.id, it = state.plan.filter(function(p){ return p.id === id; })[0]; if(!it) return;
    if(e.type === "change" && el.dataset.act === "move"){ it.day = parseInt(el.value, 10); save(); renderPlan(); }
    else if(e.type === "click"){
      if(el.dataset.act === "done"){ it.done = !it.done; save(); renderPlan(); if(it.done) say("Posted. Nice."); }
      else if(el.dataset.act === "remove"){ state.plan = state.plan.filter(function(p){ return p.id !== id; }); save(); renderPlan(); }
      else if(el.dataset.act === "copy"){ copyText(fullText(it)); }
    }
  }
  function tgt(k){
    var pace = (state.profile && state.profile.pace) || "", n = enabled().length || 1;
    var per = { "2 a week":2, "3 a week":3, "5 a week":5, "Every day":7 }[pace];
    if(!per) return TARGETS[k] || 1;
    return Math.max(1, Math.round(per / n));
  }
  function autofill(){
    var added = 0;
    enabled().forEach(function(k){
      var have = state.plan.filter(function(i){ return i.platform === k; }).length;
      var need = Math.max(0, tgt(k) - have);
      visibleIdeas().filter(function(i){ return i.platform === k; }).slice(0, need).forEach(function(i){ if(addToPlan(i, true)) added++; });
    });
    renderPlan();
    say(added ? "Added " + added + " idea" + (added > 1 ? "s" : "") + " to your week" : "Nothing to add. Generate more ideas first, or your week is full.");
  }

  // ---------- views ----------
  function show(view){
    $("wizard").hidden = true; $("dash").hidden = false;
    document.querySelectorAll(".view").forEach(function(v){ v.classList.toggle("active", v.id === "view-" + view); });
    document.querySelectorAll("#nav button").forEach(function(b){ b.classList.toggle("active", b.dataset.view === view); });
    if(view === "ideas"){ renderIdeas(); if(!state.ideas.length && !busy) generate(enabled(), 3, true); }
    if(view === "plan") renderPlan();
    if(view === "edit") renderAnswers();
    window.scrollTo(0, 0);
  }

  // ---------- piano sound for the setup steps ----------
  var ac = null, nb = null;
  function note(i){
    try{
      if(!ac){ var AC = window.AudioContext || window.webkitAudioContext; ac = new AC(); }
      if(ac.state === "suspended") ac.resume();
      var t = ac.currentTime, g = ac.createGain(); g.connect(ac.destination);
      if(i % 3 === 0){ var o = ac.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.13); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(g); o.start(t); o.stop(t + 0.4); }
      else {
        if(!nb){ nb = ac.createBuffer(1, ac.sampleRate * 0.3, ac.sampleRate); var d = nb.getChannelData(0); for(var k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1; }
        var n = ac.createBufferSource(); n.buffer = nb; var f = ac.createBiquadFilter(); f.type = "highpass"; f.frequency.value = i % 3 === 1 ? 1500 : 7000;
        g.gain.setValueAtTime(i % 3 === 1 ? 0.35 : 0.2, t); g.gain.exponentialRampToValueAtTime(0.001, t + (i % 3 === 1 ? 0.16 : 0.05)); n.connect(f); f.connect(g); n.start(t); n.stop(t + 0.2);
      }
    }catch(e){}
  }
  var SCALE = [0,2,4,5,7,9,11];
  function midiFor(i){ return i; }

  // ---------- setup: one question per screen ----------
  var STEPS = [
    { id:"name", type:"text", req:true, q:'What is your <em>business</em> called?', why:"Your name goes into the posts, so spell it the way you want it written.", ph:"Brightline Roofing" },
    { id:"industry", type:"text", req:true, q:'What kind of <em>business</em> is it?', why:"A few words is plenty.", ph:"roofing", eg:"Examples: <b>bakery</b>, <b>fitness coaching</b>, <b>accounting</b>" },
    { id:"place", type:"text", opt:true, q:'Where do you <em>work</em>?', why:"Your town, your region, or \"online\". Local posts do better when they name the place.", ph:"Tampa Bay", eg:"Examples: <b>Austin, Texas</b>, <b>the Midlands</b>, <b>online, worldwide</b>" },
    { id:"offer", type:"text", req:true, q:'What do you <em>sell</em>?', why:"The main thing a customer pays you for.", ph:"full roof replacements", eg:"Examples: <b>12-week coaching program</b>, <b>wedding cakes</b>" },
    { id:"audience", type:"text", req:true, q:'Who <em>buys</em> from you?', why:"Say it the way you would say it to a friend.", ph:"homeowners", eg:"Examples: <b>busy parents</b>, <b>small restaurant owners</b>" },
    { id:"goal", type:"choice", q:'What do you want from <em>social media</em>?', why:"This decides how each post ends.", options:["Get more customers","Grow my audience","Build credibility","Drive signups","Hire talent"] },
    { id:"tone", type:"choice", q:'How should your posts <em>sound</em>?', why:"Pick the one closest to how you talk.", options:["Friendly","Professional","Bold","Playful"] },
    { id:"face", type:"choice", q:'Who can be on <em>camera</em>?', why:"This decides whether video ideas say \"talk to the camera\" or use a voiceover.", options:["Me","My team","Nobody, voiceover only"] },
    { id:"pace", type:"choice", q:'How often do you want to <em>post</em>?', why:"Be honest. A pace you keep beats a pace you drop.", options:["2 a week","3 a week","5 a week","Every day"] },
    { id:"questions", type:"area", q:'What do customers <em>ask</em> you again and again?', why:"These make the best posts, because someone is already wondering. One question per line.", ph:"Do you charge for quotes?\nHow long does a roof last?\nCan you start before March?", eg:"Use their words. Rough is fine." },
    { id:"problems", type:"area", q:'What <em>problems</em> do they come to you with?', why:"Write them the way a customer would say them. One per line.", ph:"My roof leaks only when it's windy\nI got three quotes and they're all different" },
    { id:"myths", type:"area", opt:true, q:'What do people get <em>wrong</em> about your work?', why:"Common myths and wrong ideas. Correcting them makes strong posts.", ph:"A new roof means tearing off the old one\nMore expensive means better", eg:"Skip it if nothing comes to mind." },
    { id:"proof", type:"area", opt:true, q:'Tell us about a <em>result</em> you are proud of.', why:"Only things that really happened. Cadenzra never makes up numbers or customers. One per line.", ph:"Found a leak three other roofers missed\nFinished a full roof in two days" },
    { id:"words", type:"area", opt:true, q:'What have customers <em>said</em> about you?', why:"Real words from reviews, texts or emails. Only things people actually said, one per line.", ph:"\"They called back the same day\"\n\"Cleanest job site I've seen\"", eg:"We never write quotes for you." },
    { id:"different", type:"area", q:'What do you do <em>differently</em>?', why:"What would a customer notice if they compared you with someone else? One per line.", ph:"We show the price in writing before we start\nWe answer every call ourselves" },
    { id:"process", type:"area", opt:true, q:'What happens from <em>first call</em> to finished job?', why:"The steps a new customer goes through, in order. One step per line.", ph:"Free look at the roof\nWritten quote in 48 hours\nCrew arrives on the agreed day\nFinal walk-through", eg:"People like knowing what to expect." },
    { id:"story", type:"area", opt:true, q:'Why did you <em>start</em>?', why:"A few sentences about how it began, or what you got tired of. Plain words.", ph:"I spent ten years on other people's crews and saw how often quotes changed after the work began." },
    { id:"price", type:"text", opt:true, q:'Roughly what does it <em>cost</em>?', why:"People always wonder. A range is fine. If you would rather not say, skip it.", ph:"$8,000 to $20,000 for a full roof" },
    { id:"notfor", type:"area", opt:true, q:'Who is it <em>not</em> for?', why:"Saying who you are not for builds trust fast. One per line.", ph:"you want the cheapest quote\nyou plan to sell the house this year" },
    { id:"topics", type:"text", opt:true, q:'What do you like to <em>talk about</em>?', why:"Topics you could post about all year. Separate them with commas.", ph:"storms, insurance claims, roof care" },
    { id:"seasons", type:"text", opt:true, q:'When are you <em>busiest</em>, or what is coming up?', why:"A busy season, a launch, an event, a sale. Posts can lead up to it.", ph:"storm season starts in June" },
    { id:"avoid", type:"text", opt:true, q:'Any words you <em>never</em> use?', why:"Cadenzra already blocks hype words like \"game-changer\". Add your own.", ph:"cheap, guarantee, best" },
    { id:"platforms", type:"channels", q:'Where do you <em>post</em>?', why:"Pick every place you post. Add your handle if you like." }
  ];
  var wiz = { i:0, draft:null, single:false };

  function draftFrom(p){
    var d = Object.assign({ goal:"Get more customers", tone:"Friendly" }, p || {});
    d.platforms = {}; KEYS.forEach(function(k){ var s = p && p.platforms && p.platforms[k]; d.platforms[k] = { on: s ? !!s.on : (!p && (k === "ig" || k === "li" || k === "yt")), handle: s ? (s.handle || "") : "" }; });
    return d;
  }
  function openWizard(idx, single){
    $("dash").hidden = true; $("wizard").hidden = false;
    wiz.draft = draftFrom(state.profile); wiz.i = idx || 0; wiz.single = !!single;
    buildWizKeys(); renderStep(false);
  }
  function buildWizKeys(){
    var kb = $("kb-wiz"); kb.innerHTML = "";
    var n = STEPS.length;
    for(var i = 0; i < n; i++){ var k = document.createElement("span"); k.className = "wk"; kb.appendChild(k); }
    for(i = 0; i < n - 1; i++){ if([0,1,3,4,5].indexOf(i % 7) >= 0){ var b = document.createElement("span"); b.className = "bk"; b.style.left = ((i + 1) / n * 100) + "%"; kb.appendChild(b); } }
  }
  function paintKeys(){
    var bg = document.querySelectorAll("#wizbg i"), st = Math.min(bg.length - 1, Math.floor(wiz.i / (STEPS.length / bg.length)));
    for(var q = 0; q < bg.length; q++) bg[q].classList.toggle("on", q === st);
    var ws = $("kb-wiz").querySelectorAll(".wk");
    for(var i = 0; i < ws.length; i++){ ws[i].classList.toggle("on", i === wiz.i); ws[i].classList.toggle("done", i < wiz.i); }
  }
  function readStep(){
    var s = STEPS[wiz.i], el = $("answer");
    if(s.type === "text" || s.type === "area") wiz.draft[s.id] = el.value.trim();
  }
  function renderStep(back){
    var s = STEPS[wiz.i], d = wiz.draft, h = "";
    h += '<h1 class="wiz-q">' + s.q + '</h1><p class="wiz-why">' + s.why + '</p>';
    if(s.type === "text") h += '<input class="wiz-input" id="answer" autocomplete="off" placeholder="' + esc(s.ph || "") + '" value="' + esc(d[s.id] || "") + '">';
    if(s.type === "area") h += '<textarea class="wiz-area" id="answer" placeholder="' + esc(s.ph || "") + '">' + esc(d[s.id] || "") + '</textarea>';
    if(s.type === "choice") h += '<div class="choices" id="choices">' + s.options.map(function(o){ return '<button type="button" class="choice' + (d[s.id] === o ? " on" : "") + '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join("") + '</div>';
    if(s.type === "channels") h += '<div id="chans">' + KEYS.map(function(k){ var c = d.platforms[k]; return '<div class="chan"><button type="button" class="choice' + (c.on ? " on" : "") + '" data-k="' + k + '">' + P[k].name + '</button><input data-h="' + k + '" value="' + esc(c.handle) + '" placeholder="' + esc(P[k].handlePh) + '" aria-label="' + P[k].name + ' handle"></div>'; }).join("") + '</div>';
    if(s.eg) h += '<p class="wiz-eg">' + s.eg + '</p>';
    h += '<p class="err" id="werr" role="alert"></p>';
    var last = wiz.i === STEPS.length - 1;
    h += '<div class="wiz-nav">' + (wiz.i > 0 && !wiz.single ? '<button type="button" class="btn ghost" id="wback">Back</button>' : '') +
      '<button type="button" class="btn" id="wnext">' + (wiz.single ? "Save" : (last ? "Write my posts" : "Next")) + ' <span aria-hidden="true">→</span></button>' +
      (s.opt && !wiz.single ? '<button type="button" class="skip-link" id="wskip">Skip</button>' : '') +
      (wiz.single ? '<button type="button" class="skip-link" id="wcancel">Cancel</button>' : '') + '</div>';
    var st = $("step"); st.className = "wiz-step" + (back ? " back" : ""); st.innerHTML = h;
    paintKeys(); renderPreview();
    var a = $("answer"); if(a){ a.focus(); try{ a.setSelectionRange(a.value.length, a.value.length); }catch(e){} }
  }
  function goNext(skip){
    var s = STEPS[wiz.i], err = $("werr");
    if(!skip) readStep();
    if(s.type === "channels"){
      if(!KEYS.some(function(k){ return wiz.draft.platforms[k].on; })){ err.textContent = "Pick at least one place you post."; return; }
    } else if(s.req && !wiz.draft[s.id]){ err.textContent = "Write a few words to continue."; return; }
    note(midiFor(wiz.i));
    if(wiz.single || wiz.i === STEPS.length - 1){ finishWizard(); return; }
    wiz.i++; renderStep(false);
  }
  function goBack(){ readStep(); if(wiz.i > 0){ wiz.i--; note(midiFor(wiz.i)); renderStep(true); } }
  function finishWizard(){
    var p = {}; STEPS.forEach(function(s){ if(s.type !== "channels") p[s.id] = (wiz.draft[s.id] || "").trim(); });
    p.website = (state.profile && state.profile.website) || "";
    p.platforms = {}; KEYS.forEach(function(k){ p.platforms[k] = { on: wiz.draft.platforms[k].on, handle: (wiz.draft.platforms[k].handle || "").trim() }; });
    var changed = JSON.stringify(state.profile) !== JSON.stringify(p);
    state.profile = p; if(!state.seed) state.seed = (Date.now() % 90000) + 1;
    if(changed) state.ideas = [];
    save();
    show(wiz.single ? "edit" : "ideas");
  }
  function onStepClick(e){
    var s = STEPS[wiz.i];
    if(e.target.closest("#wnext")) return goNext(false);
    if(e.target.closest("#wback")) return goBack();
    if(e.target.closest("#wskip")) return goNext(true);
    if(e.target.closest("#wcancel")) return show("edit");
    var c = e.target.closest(".choice"); if(!c) return;
    if(s.type === "choice"){ wiz.draft[s.id] = c.dataset.v; renderStep(false); note(midiFor(wiz.i) + 1); }
    else if(s.type === "channels"){ var k = c.dataset.k; wiz.draft.platforms[k].on = !wiz.draft.platforms[k].on; c.classList.toggle("on", wiz.draft.platforms[k].on); note(midiFor(KEYS.indexOf(k))); }
  }
  function onStepInput(e){ if(e.target.id === "answer") readStep(); renderPreview(); var h = e.target.dataset && e.target.dataset.h; if(h) wiz.draft.platforms[h].handle = e.target.value; var er = $("werr"); if(er) er.textContent = ""; }
  function onStepKey(e){
    if(e.key === "Enter" && e.target.matches("input.wiz-input")){ e.preventDefault(); goNext(false); }
    if(e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.matches("textarea")){ e.preventDefault(); goNext(false); }
  }

  // ---------- live preview: your first post, written as you answer ----------
  function renderPreview(){
    var d = wiz.draft, box = $("preview"); if(!box) return;
    var seed = 3, item = null;
    if(d.name && Cadenzra.richness(d) > 0){ try{ item = Cadenzra.generateLocal(Object.assign({}, d, { platforms:{ li:{ on:true } } }), seed, 1)[0]; }catch(e){} }
    if(!item){ box.innerHTML = '<span class="mono"><span>Your first post</span><span>Preview</span></span><div class="ghost-line"></div><div class="ghost-line"></div><div class="ghost-line"></div><p style="margin-top:10px">Answer a few questions and a post starts to appear here.</p>'; return; }
    var lines = item.body.split("\n").filter(Boolean).slice(0, 4).join("\n");
    box.innerHTML = '<span class="mono"><span>' + esc(d.name) + '</span><span>' + esc(item.format) + '</span></span><b>' + esc(item.title) + '</b><p>' + esc(lines) + '</p>';
  }

  // ---------- answers list ----------
  function renderAnswers(){
    var p = state.profile || {};
    $("answers").innerHTML = STEPS.map(function(s, i){
      var v = s.type === "channels" ? enabled().map(function(k){ return P[k].name; }).join(", ") : (p[s.id] || "").replace(/\n+/g, " / ");
      var title = s.q.replace(/<[^>]+>/g, "");
      return '<button type="button" data-step="' + i + '"><b>' + esc(title) + '</b><span>' + esc(v || "Not answered") + '</span></button>';
    }).join("");
  }

  // ---------- account ----------
  function signOut(e){ if(e) e.preventDefault(); (window.CZ ? CZ.signOut() : Promise.resolve()).then(function(){ location.href = "login.html#in"; }, function(){ location.href = "login.html#in"; }); }

  // ---------- start ----------
  function whenCZ(fn){ if(window.CZ) fn(); else window.addEventListener("cz-ready", fn, { once:true }); }
  function start(u){
    user = u;
    var who = u.displayName || u.email || "";
    $("who-w").textContent = who; $("who-d").textContent = who;
    state = readLocal() || blank();
    pullCloud().then(function(remote){
      if(remote && (remote._t || 0) > (state._t || 0)){ state = Object.assign(blank(), remote); if(!Array.isArray(state.ideas)) state.ideas = []; try{ localStorage.setItem(localKey(), JSON.stringify(state)); }catch(e){} }
      else if(!remote && state.profile){ pushCloud(); }
      rollWeek();
      $("gate").hidden = true;
      if(!state.profile) openWizard(0, false); else show("ideas");
    });
  }
  function init(){
    ["cards","filters","plan-week","live","ideas-sub","plan-sub","meter-fill","meter-label","streak-label","ideas-status","ai-note"].forEach(function(id){ els[id.replace(/-(\w)/g, function(_, c){ return c.toUpperCase(); })] = $(id); });
    els.planWeek = $("plan-week"); els.streak = $("streak-label"); els.meterFill = $("meter-fill"); els.meterLabel = $("meter-label");
    $("step").addEventListener("click", onStepClick); $("step").addEventListener("input", onStepInput); $("step").addEventListener("keydown", onStepKey);
    els.cards.addEventListener("click", onCards);
    els.planWeek.addEventListener("click", onPlan); els.planWeek.addEventListener("change", onPlan);
    els.filters.addEventListener("click", function(e){ var b = e.target.closest("[data-filter]"); if(b){ filter = b.dataset.filter; renderIdeas(); } });
    $("nav").addEventListener("click", function(e){ var b = e.target.closest("button[data-view]"); if(b) show(b.dataset.view); });
    $("refresh-btn").addEventListener("click", function(){ generate(filter === "all" ? enabled() : [filter], 3, true); });
    $("more-btn").addEventListener("click", function(){ generate(filter === "all" ? enabled() : [filter], 2, false); });
    $("autofill-btn").addEventListener("click", autofill);
    $("clearplan-btn").addEventListener("click", function(){ state.plan = []; save(); renderPlan(); });
    $("answers").addEventListener("click", function(e){ var b = e.target.closest("[data-step]"); if(b) openWizard(parseInt(b.dataset.step, 10), true); });
    $("redo-btn").addEventListener("click", function(){ openWizard(0, false); });
    $("out-w").addEventListener("click", signOut); $("out-d").addEventListener("click", signOut);
    whenCZ(function(){
      if(!CZ.ok){ location.href = "login.html"; return; }
      CZ.ready.then(function(u){ if(!u){ location.href = "login.html"; return; } start(u); });
    });
  }
  init();
})();
;(function(){ document.addEventListener("pointermove", function(e){ var c = e.target.closest && e.target.closest(".card"); if(!c) return; var r = c.getBoundingClientRect(); c.style.setProperty("--mx", (e.clientX - r.left) + "px"); c.style.setProperty("--my", (e.clientY - r.top) + "px"); }); })();
