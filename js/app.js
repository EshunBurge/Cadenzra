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
  function blank(){ return { profile:null, seed:0, ideas:[], dismissed:[], plan:[], weekStart:weekStart(new Date()), history:[], posts:[], feedback:"", _t:0 }; }

  // ---------- storage: this device first, cloud in the background ----------
  function localKey(){ return "cadenzra_v3_" + (user ? user.uid : "x"); }
  function readLocal(){
    try{ var s = JSON.parse(localStorage.getItem(localKey())); if(s && typeof s === "object"){ s = Object.assign(blank(), s); if(!Array.isArray(s.ideas)) s.ideas = []; if(!Array.isArray(s.posts)) s.posts = []; return s; } }catch(e){}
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
  function isFull(it){ return !!it.full || (it.hook && it.body.indexOf(it.hook.slice(0, 30)) >= 0 && it.body.indexOf(it.hook.slice(0, 30)) < 12); }
  function fullText(it){ if(isFull(it)) return it.body; return (it.hook ? it.hook + "\n\n" : "") + it.body + (it.tags && it.tags.length ? "\n\n" + it.tags.join(" ") : ""); }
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
  // The AI endpoint only accepts real accounts, not ones kept on this device.
  function canUseEndpoint(){ return !!(window.CADENZRA_AI_ENDPOINT && window.CZ && CZ.ok && CZ.user()); }
  function askModel(prompt){
    return getSampler().then(function(sample){
      if(sample) return sample(prompt, { modelTier:"default", cache:false }).then(function(r){ return r.text; });
      if(canUseEndpoint()){
        return CZ.token()
          .then(function(token){ return fetch(window.CADENZRA_AI_ENDPOINT, { method:"POST", headers:{ "Content-Type":"application/json", "Authorization":"Bearer " + token }, body: JSON.stringify({ prompt: prompt, data: [] }) }); })
          .then(function(r){ if(!r.ok) throw new Error("status " + r.status); return r.json(); })
          .then(function(j){ if(j.error || !j.text) throw new Error(j.error || "empty"); return j.text; });
      }
      return Promise.reject({ code:"no_ai" });
    });
  }
  function aiAvailable(){ return getSampler().then(function(s){ return !!s || canUseEndpoint(); }); }

  function titlesFor(k){ return state.ideas.concat(state.plan).filter(function(i){ return i.platform === k; }).map(function(i){ return i.title; }); }

  /* Fetch ideas for the given platforms. Falls back to the built-in engine per platform. */
  var vcache = { key:"", v:null };
  function voice(){
    var key = (state.posts || []).map(function(x){ return x.id; }).join(",");
    if(vcache.key !== key){ vcache = { key:key, v: (state.posts && state.posts.length) ? CadenzraVoice.analyze(state.posts) : null }; }
    return vcache.v;
  }
  function wctx(k){ return { posts: state.posts || [], voice: voice(), seed: state.seed, feedback: state.feedback || "", avoid: titlesFor(k) }; }
  function fetchIdeas(keys, n){
    var profile = state.profile, usedAI = false, fell = 0, dropped = 0;
    return Promise.all(keys.map(function(k){
      return askModel(CadenzraWriter.buildPrompt(profile, k, n, titlesFor(k), wctx(k)))
        .then(function(text){
          var items = Cadenzra.parseAI(text, k, profile);
          dropped += items.dropped || 0;
          items = items.filter(function(it){ return !/\[[^\]]{2,40}\]/.test(it.body); });
          if(!items.length) throw new Error("empty");
          usedAI = true; return items;
        })
        .catch(function(err){
          if(err && err.code === "no_ai"){ /* expected without AI */ } else { fell++; }
          state.seed = (state.seed * 31 + 17) % 90001 + 1;
          var c = wctx(k); c.seed = state.seed;
          var r = CadenzraWriter.generate(profile, c, [k], n);
          if(!r.length){ c.avoid = state.plan.filter(function(i){ return i.platform === k; }).map(function(i){ return i.title; }); r = CadenzraWriter.generate(profile, c, [k], n); }
          return r.map(function(it){ it.full = true; return it; });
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
    var full = isFull(it);
    return '<article class="card p-' + it.platform + '" data-id="' + it.id + '">' +
      '<div class="top"><span class="plat"><span class="dot" style="background:' + P[it.platform].color + '"></span>' + P[it.platform].name + '</span><span class="fmt">' + esc([it.format, it.pillar].filter(Boolean).join(" · ")) + '</span></div>' +
      '<h4>' + esc(it.title) + '</h4>' +
      (it.why ? '<div class="why-line">' + esc(it.why) + '</div>' : "") +
      (!full && it.hook ? '<div class="hook">' + esc(it.hook) + '</div>' : "") +
      '<div class="body" data-body>' + esc(full ? it.body : it.body + (it.tags && it.tags.length ? "\n\n" + it.tags.join(" ") : "")) + '</div>' +
      '<div class="when">Best slot: ' + esc(it.slot) + ' · ' + (it.source === "ai" ? "Written by AI from your answers" : "Written from your answers") + '</div>' +
      '<div class="acts"><button class="btn sm" data-act="add" data-id="' + it.id + '">Add to week</button>' +
      '<button class="btn sm ghost" data-act="copy" data-id="' + it.id + '">Copy</button>' +
      '<button class="btn sm ghost" data-act="edit" data-id="' + it.id + '">Edit</button>' +
      '<button class="btn sm ghost" data-act="dismiss" data-id="' + it.id + '">Not for us</button></div></article>';
  }
  var visible = {};
  function renderIdeas(){
    if(!state.profile) return;
    renderFilters();
    var list = visibleIdeas().filter(function(i){ return filter === "all" || i.platform === filter; });
    visible = {}; list.forEach(function(i){ visible[i.id] = i; });
    els.ideasSub.textContent = "Finished posts for " + state.profile.name + ", built from your answers" + (state.posts && state.posts.length ? " and " + state.posts.length + " of your past posts" : "") + ". Edit any of them before you post.";
    aiAvailable().then(function(ai){ els.aiNote.textContent = ai ? "AI writing is on" : ""; });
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
    else if(b.dataset.act === "edit"){
      var card = b.closest(".card"), box = card.querySelector("[data-body]");
      if(card.querySelector("textarea")){ var ta = card.querySelector("textarea"); var real = state.ideas.filter(function(x){ return x.id === id; })[0]; if(real){ real.body = ta.value; real.full = true; save(); } renderIdeas(); say("Saved your edit."); return; }
      var t = document.createElement("textarea"); t.className = "wiz-area"; t.style.minHeight = "220px"; t.value = fullText(it); box.replaceWith(t); b.textContent = "Save"; t.focus();
    }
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
    if(view === "edit"){ biz = null; $("biz-status").textContent = ""; renderBiz(false); }
    if(view === "past") renderPast();
    window.scrollTo(0, 0);
  }

  // ---------- piano sound for the setup steps ----------
  var ac = null, nb = null;
  function note(){}
  var SCALE = [0,2,4,5,7,9,11];
  function midiFor(i){ return i; }

  // ---------- setup: one question per screen ----------
  // ---------- the questions ----------
  // Industry packs: three questions only a real owner in that trade can answer.
  var PACKS = [
    { id:"food", re:/bak|restaurant|cafe|café|coffee|cater|food|pizza|brew|deli|kitchen|chef|bistro|bar\b/i, x:[
      ["What is the one item people come back for, and what goes into making it?", "Our sourdough takes three days. We start the dough on Monday for Thursday's bake."],
      ["What do you do in the kitchen that most places skip?", "We make our own stock every morning and never use a powder."],
      ["Where do your ingredients come from, and why those suppliers?", "Eggs from a farm twenty minutes away. The owner delivers them on Tuesdays."] ] },
    { id:"home", re:/roof|plumb|hvac|electric|landscap|clean|paint|contract|remodel|construct|handyman|pest|lawn|repair|floor|window|gutter|pool|mov(er|ing)|garage|fence|concrete|carpent/i, x:[
      ["When you first look at a job, what do you check first, and what does it tell you?", "We check the valleys and flashing first. That is where most leaks start, long before the shingles look worn."],
      ["What is a warning sign homeowners miss that costs them money later?", "A damp ceiling stain that comes and goes. It usually means a slow leak that rots the decking."],
      ["Why can two quotes for the same job differ by thousands?", "One quote reuses the old underlayment and the other replaces it. It looks the same on paper."] ] },
    { id:"fitness", re:/fitness|gym|yoga|pilates|coach|personal train|crossfit|wellness|nutrition|martial|dance/i, x:[
      ["What does a new client's first month look like, week by week?", "Week one is only assessment and two sessions. We change nothing else until we know your baseline."],
      ["What do people try on their own before they find you, and why does it stall?", "They go from zero to five workouts a week, then quit at week three."],
      ["What result do clients get that has nothing to do with the scale or the mirror?", "They stop dreading stairs. They sleep through the night."] ] },
    { id:"beauty", re:/salon|hair|barber|spa\b|nail|beauty|esthetic|lash|makeup|tattoo|massage|brow/i, x:[
      ["What does a first appointment look like, from walking in to walking out?", "Fifteen minutes of talking before I touch your hair. I want to see what you do at home first."],
      ["What do people ask for that you gently talk them out of, and why?", "Going three shades lighter in one visit. It damages the hair and the color fades fast."],
      ["What should clients do at home between visits to keep the result?", "Wash with cool water and skip the hot tools for two days."] ] },
    { id:"retail", re:/shop|store|retail|boutique|ecommerce|e-commerce|jewel|cloth|apparel|gift|market|furniture|plant|florist|book/i, x:[
      ["Where does the product come from, and who makes it?", "Every bag is cut and stitched by two people in our Lisbon workshop."],
      ["What do customers get wrong when they choose what to buy?", "They buy for the photo, not for how it fits their day. We ask where they will use it first."],
      ["What happens when something is wrong with an order?", "Email us a photo. We send a replacement the same day and do not ask for the old one back."] ] },
    { id:"software", re:/software|saas|\bapp\b|platform|tech|startup|developer|it services|cyber|data|cloud|ai\b/i, x:[
      ["What does your customer do by hand today that your product replaces, and how long does that take them?", "They copy numbers between three spreadsheets every Friday. It takes about two hours."],
      ["What surprised you when your first ten users started using it?", "Half of them used the export button more than the dashboard."],
      ["What does it NOT do that people assume it does?", "It does not send invoices. It only tracks them."] ] },
    { id:"pro", re:/agency|consult|market|account|bookkeep|tax|law|legal|advis|financ|insur|architect|engineer|design|recruit|hr\b|payroll/i, x:[
      ["What does a client usually have in place when they first call, and what is wrong with it?", "A spreadsheet that only one person understands and no record of last year's decisions."],
      ["What is the first thing you do in week one?", "We read every invoice from the last twelve months before we say anything."],
      ["What question do you ask every new client that they do not expect?", "\"What did the last person who helped you get wrong?\""] ] },
    { id:"realestate", re:/real estate|realtor|property|mortgage|broker|leasing|rental|apartment/i, x:[
      ["What do buyers or sellers usually get wrong about your market?", "They price off the listing price, not the sold price. Those are often 6% apart here."],
      ["Between accepted offer and closing, where do deals stall?", "Appraisals and repair requests. Both are predictable if you plan for them in week one."],
      ["What do you check that most agents skip?", "The permit history. Unpermitted work shows up at closing, not at the showing."] ] },
    { id:"health", re:/clinic|dental|dentist|therap|chiropract|medical|vet\b|veterin|doctor|physio|optom|pharmac|orthodont/i, x:[
      ["What does a first visit involve, and what should someone expect?", "Forty minutes. We talk first, examine second, and you leave with a written plan."],
      ["What do people put off, and what does waiting cost them?", "A small cavity that costs one visit now costs a root canal in two years."],
      ["What do you wish every new patient knew before they came in?", "You do not need to clean your teeth before the appointment. That is our job."] ] },
    { id:"edu", re:/tutor|school|class|teach|educat|course|training|academy|lesson|music|camp|childcare|daycare/i, x:[
      ["What does a student usually struggle with in the first month?", "They know the formulas but freeze on word problems. We practise reading the question first."],
      ["What does progress look like, so a parent or student can tell it is working?", "Fewer erased answers and faster first attempts. Grades come a month later."],
      ["What do you do in a lesson that people would not expect?", "The student teaches me the last topic for the first five minutes."] ] },
    { id:"nonprofit", re:/nonprofit|non-profit|charity|foundation|volunteer|community|church|mission/i, x:[
      ["Who do you help, and what changes for one person?", "A family gets a working fridge and a ride to the clinic. That is the difference between a good week and a lost job."],
      ["Where does a donated dollar actually go?", "Eighty-one cents goes to groceries. The rest keeps the van running."],
      ["What does a volunteer actually do on a shift?", "Sort donations for two hours, then pack boxes. No experience needed."] ] },
    { id:"creative", re:/photo|video|film|art\b|band|studio|wedding|event|planner|dj\b|artist|illustrat|animat|print/i, x:[
      ["What happens on the day of a shoot or booking, hour by hour?", "We arrive an hour early, walk the space, and shoot the details before guests arrive."],
      ["What do clients usually forget to plan?", "Where the light falls at 4 pm. It decides the whole timeline."],
      ["What detail in your work do most people never notice?", "We match the edit to the room's sound, so the film feels like it was in the room."] ] }
  ];
  var GENERIC_PACK = { id:"generic", x:[
    ["What does a customer's first week with you look like?", "Day one is a call. By day three we have a plan in writing."],
    ["What do customers usually try before they find you, and why did it not work?", "They try doing it themselves from videos. It works until the first thing goes wrong."],
    ["What is a detail of your work that most people never notice?", "We check everything twice before the customer ever sees it."] ] };
  function packFor(d){
    var t = ((d && d.industry) || "") + " " + ((d && d.offer) || "");
    for(var i = 0; i < PACKS.length; i++){ if(PACKS[i].re.test(t)) return PACKS[i]; }
    return GENERIC_PACK;
  }

  var DEF_A = [
    { id:"name", type:"text", req:true, q:'What is your <em>business</em> called?', why:"Your name goes into the posts, so spell it the way you want it written.", ph:"Brightline Roofing" },
    { id:"industry", type:"text", req:true, q:'What kind of <em>business</em> is it?', why:"Be as exact as you can. \"Residential roofing\" beats \"construction\". The next questions depend on this.", ph:"residential roofing", eg:"Examples: <b>sourdough bakery</b>, <b>online fitness coaching</b>, <b>small business accounting</b>" },
    { id:"place", type:"text", opt:true, q:'Where do you <em>work</em>?', why:"Your town, your region, or \"online\". Local posts do better when they name the place.", ph:"Tampa Bay", eg:"Examples: <b>Austin, Texas</b>, <b>the Midlands</b>, <b>online, worldwide</b>" },
    { id:"offer", type:"text", req:true, q:'What exactly do you <em>sell</em>?', why:"The specific thing a customer pays you for, not your whole category.", ph:"full roof replacements for homes built before 2000", eg:"Examples: <b>12-week strength program</b>, <b>custom wedding cakes</b>" },
    { id:"audience", type:"text", req:true, q:'Who <em>buys</em> from you, exactly?', why:"Describe one real type of customer, the way you would to a friend.", ph:"homeowners with a roof older than 15 years", eg:"Examples: <b>parents of toddlers who work full time</b>, <b>owners of restaurants with under 20 staff</b>" }
  ];
  function packSteps(d){
    var pk = packFor(d);
    return pk.x.map(function(e, i){
      return { id:"x" + (i + 1), type:"area", opt:true, label:e[0], q:esc(e[0]).replace(/(\S+)(\?)$/, '<em>$1</em>$2'),
        why:"Only you know this, which is why nobody else can post it. Answer the way you would to a customer standing in front of you. A few sentences is ideal.", ph:e[1] };
    });
  }
  var DEF_B = [
    { id:"goal", type:"choice", q:'What do you want from <em>social media</em>?', why:"This decides how each post ends.", options:["Get more customers","Grow my audience","Build credibility","Drive signups","Hire talent"] },
    { id:"tone", type:"choice", q:'How should your posts <em>sound</em>?', why:"Pick the one closest to how you talk. If you paste past posts later, Cadenzra will match those instead.", options:["Friendly","Professional","Bold","Playful"] },
    { id:"face", type:"choice", q:'Who can be on <em>camera</em>?', why:"This decides whether video posts say \"talk to the camera\" or use a voiceover.", options:["Me","My team","Nobody, voiceover only"] },
    { id:"pace", type:"choice", q:'How often do you want to <em>post</em>?', why:"Be honest. A pace you keep beats a pace you drop.", options:["2 a week","3 a week","5 a week","Every day"] },
    { id:"questions", type:"area", req:true, q:'What are the <em>three questions</em> customers ask you most?', why:"Write them the way customers say them, one per line. Put the one you hear most on the first line. Each of the first three gets its own follow-up so the post can answer it properly.", ph:"Do you charge for quotes?\nHow long does a roof last?\nCan you start before March?", eg:"Use their exact words. Rough is fine." }
  ];
  function qaSteps(d){
    return String(d.questions || "").split(/\n+/).map(function(x){ return x.trim(); }).filter(Boolean).slice(0, 3).map(function(t, i){
      return { id:"qa" + i, type:"area", opt:true, label:"Your answer to: " + t, q:'A customer asks, <em>“' + esc(t.replace(/[?\s]+$/, "")) + '?”</em> What do you tell them?',
        why:"Write your real answer in three or four plain sentences, the way you would say it across the counter. Include a number, a time or a rule of thumb if you have one. This is what the post will say.", ph:"" };
    });
  }
  var DEF_C = [
    { id:"problems", type:"area", q:'What <em>problems</em> do they come to you with?', why:"Quote the customer. What do they say right before they call? One per line.", ph:"My roof leaks only when it's windy\nI got three quotes and they're all different" },
    { id:"myths", type:"area", opt:true, q:'What do people get <em>wrong</em> about your work?', why:"Write each one as: what they believe → what is actually true. One per line. Posts need both halves.", ph:"A new roof means tearing off the old one → Most roofs can be layered once, if the decking is sound\nMore expensive means better → Price follows the underlayment and labour, not the brand name", eg:"Skip it if nothing comes to mind." },
    { id:"mistake", type:"area", opt:true, q:'What is the <em>biggest mistake</em> customers make?', why:"Write each as: the mistake → what to do instead. One per line.", ph:"Waiting until a leak shows inside → Check the attic after every big storm\nPicking the lowest quote → Ask what is and is not included in writing" },
    { id:"proof", type:"area", opt:true, q:'Tell us about a <em>result</em> you are proud of.', why:"A specific job, in one or two sentences: who, what was wrong, what you did. Only things that really happened. One per line.", ph:"A leak three other roofers missed turned out to be a cracked vent boot. Fixed in an hour, $180.\nReplaced a full roof in two days ahead of a hurricane warning." },
    { id:"numbers", type:"area", opt:true, q:'Give us some real <em>numbers</em> from your work.', why:"Counts, times, years, percentages, prices. Whatever is true. One per line. Cadenzra never makes numbers up.", ph:"212 roofs replaced since 2016\nQuotes within 48 hours\n4.9 stars from 140 reviews" },
    { id:"words", type:"area", opt:true, q:'What have customers <em>said</em> about you?', why:"Real words from reviews, texts or emails, exactly as written. One per line.", ph:"\"They called back the same day\"\n\"Cleanest job site I've seen\"", eg:"We never write quotes for you." },
    { id:"different", type:"area", q:'What do you do <em>differently</em>?', why:"What would a customer notice if they compared you with someone else? Start each line with \"We\". One per line.", ph:"We show the price in writing before we start\nWe answer every call ourselves" },
    { id:"process", type:"area", opt:true, q:'What happens from <em>first call</em> to finished job?', why:"The steps a new customer goes through, in order. One step per line.", ph:"Free look at the roof\nWritten quote in 48 hours\nCrew arrives on the agreed day\nFinal walk-through", eg:"People like knowing what to expect." },
    { id:"story", type:"area", opt:true, q:'Why did you <em>start</em>?', why:"A few sentences about how it began, or what you got tired of. Plain words.", ph:"I spent ten years on other people's crews and saw how often quotes changed after the work began." },
    { id:"price", type:"text", opt:true, q:'Roughly what does it <em>cost</em>?', why:"People always wonder. A range is fine. If you would rather not say, skip it.", ph:"$8,000 to $20,000 for a full roof" },
    { id:"notfor", type:"area", opt:true, q:'Who is it <em>not</em> for?', why:"Saying who you are not for builds trust fast. One per line.", ph:"you want the cheapest quote\nyou plan to sell the house this year" },
    { id:"topics", type:"text", opt:true, q:'What do you like to <em>talk about</em>?', why:"Topics you could post about all year. Separate them with commas.", ph:"storms, insurance claims, roof care" },
    { id:"seasons", type:"text", opt:true, q:'When are you <em>busiest</em>, or what is coming up?', why:"A busy season, a launch, an event, a sale.", ph:"storm season starts in June" },
    { id:"avoid", type:"text", opt:true, q:'Any words you <em>never</em> use?', why:"Cadenzra already blocks hype words like \"game-changer\". Add your own.", ph:"cheap, guarantee, best" },
    { id:"pastposts", type:"area", opt:true, q:'Paste some of your <em>past posts</em>.', why:"Three to ten posts from any platform. Cadenzra reads how you write, what you have already covered and what is missing, then writes new posts in your voice that do not repeat them. Separate posts with a line containing ---.", ph:"Paste a post here.\n---\nPaste the next one here.", eg:"No past posts yet? Skip this and add them later." },
    { id:"platforms", type:"channels", q:'Where do you <em>post</em>?', why:"Pick every place you post. Add your handle if you like." }
  ];
  function getSteps(d){ d = d || {}; return DEF_A.concat(packSteps(d), DEF_B, qaSteps(d), DEF_C); }
  function steps(){ return getSteps(wiz.draft || {}); }
  var wiz = { i:0, draft:null, single:false };

  function draftFrom(p){
    var d = Object.assign({ goal:"Get more customers", tone:"Friendly" }, p || {});
    d.pastposts = ((state && state.posts) || []).map(function(x){ return x.text; }).join("\n---\n");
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
    var n = steps().length;
    kb.dataset.n = n;
    for(var i = 0; i < n; i++){ var k = document.createElement("span"); k.className = "wk"; kb.appendChild(k); }
    for(i = 0; i < n - 1; i++){ if([0,1,3,4,5].indexOf(i % 7) >= 0){ var b = document.createElement("span"); b.className = "bk"; b.style.left = ((i + 1) / n * 100) + "%"; kb.appendChild(b); } }
  }
  function paintKeys(){
    var bg = document.querySelectorAll("#wizbg i"), st = Math.min(bg.length - 1, Math.floor(wiz.i / (steps().length / bg.length)));
    for(var q = 0; q < bg.length; q++) bg[q].classList.toggle("on", q === st);
    var ws = $("kb-wiz").querySelectorAll(".wk");
    for(var i = 0; i < ws.length; i++){ ws[i].classList.toggle("on", i === wiz.i); ws[i].classList.toggle("done", i < wiz.i); }
  }
  function readStep(){
    var s = steps()[wiz.i], el = $("answer");
    if(s.type === "text" || s.type === "area") wiz.draft[s.id] = el.value.trim();
  }
  function renderStep(back){
    var s = steps()[wiz.i], d = wiz.draft, h = "";
    h += '<h1 class="wiz-q' + (plain(s.q).length > 55 ? ' long' : '') + '">' + s.q + '</h1><p class="wiz-why">' + s.why + '</p>';
    if(s.type === "text") h += '<input class="wiz-input" id="answer" autocomplete="off" placeholder="' + esc(s.ph || "") + '" value="' + esc(d[s.id] || "") + '">';
    if(s.type === "area") h += '<textarea class="wiz-area" id="answer" placeholder="' + esc(s.ph || "") + '">' + esc(d[s.id] || "") + '</textarea>';
    if(s.type === "choice") h += '<div class="choices" id="choices">' + s.options.map(function(o){ return '<button type="button" class="choice' + (d[s.id] === o ? " on" : "") + '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join("") + '</div>';
    if(s.type === "channels") h += '<div id="chans">' + KEYS.map(function(k){ var c = d.platforms[k]; return '<div class="chan"><button type="button" class="choice' + (c.on ? " on" : "") + '" data-k="' + k + '">' + P[k].name + '</button><input data-h="' + k + '" value="' + esc(c.handle) + '" placeholder="' + esc(P[k].handlePh) + '" aria-label="' + P[k].name + ' handle"></div>'; }).join("") + '</div>';
    if(s.eg) h += '<p class="wiz-eg">' + s.eg + '</p>';
    h += '<p class="err" id="werr" role="alert"></p>';
    var last = wiz.i === steps().length - 1;
    h += '<div class="wiz-nav">' + (wiz.i > 0 && !wiz.single ? '<button type="button" class="btn ghost" id="wback">Back</button>' : '') +
      '<button type="button" class="btn" id="wnext">' + (wiz.single ? "Save" : (last ? "Write my posts" : "Next")) + ' <span aria-hidden="true">→</span></button>' +
      (s.opt && !wiz.single ? '<button type="button" class="skip-link" id="wskip">Skip</button>' : '') +
      (wiz.single ? '<button type="button" class="skip-link" id="wcancel">Cancel</button>' : '') + '</div>';
    var st = $("step"); st.className = "wiz-step" + (back ? " back" : ""); st.innerHTML = h;
    if(parseInt($("kb-wiz").dataset.n, 10) !== steps().length) buildWizKeys();
    paintKeys(); renderPreview();
    var a = $("answer"); if(a){ a.focus(); try{ a.setSelectionRange(a.value.length, a.value.length); }catch(e){} }
  }
  function goNext(skip){
    var s = steps()[wiz.i], err = $("werr");
    if(!skip) readStep();
    if(s.type === "channels"){
      if(!KEYS.some(function(k){ return wiz.draft.platforms[k].on; })){ err.textContent = "Pick at least one place you post."; return; }
    } else if(s.req && !wiz.draft[s.id]){ err.textContent = "Write a few words to continue."; return; }
    note(midiFor(wiz.i));
    if(wiz.single || wiz.i === steps().length - 1){ finishWizard(); return; }
    wiz.i++; renderStep(false);
  }
  function goBack(){ readStep(); if(wiz.i > 0){ wiz.i--; note(midiFor(wiz.i)); renderStep(true); } }
  function commitProfile(draft){
    var st = getSteps(draft), p = {}, old = state.profile || {};
    st.forEach(function(s){
      if(s.type === "channels" || s.id === "pastposts") return;
      p[s.id] = (draft[s.id] || "").trim();
      if(/^x\d$/.test(s.id)) p["xq" + s.id.slice(1)] = s.label;
    });
    p.pack = packFor(draft).id;
    if(old.pack && old.pack !== p.pack){ [1,2,3].forEach(function(n){ if(p["x" + n] && p["x" + n] === old["x" + n]) p["x" + n] = ""; }); }
    p.website = old.website || "";
    p.platforms = {}; KEYS.forEach(function(k){ var c = draft.platforms[k]; p.platforms[k] = { on: c.on, handle: (c.handle || "").trim() }; });
    var changed = JSON.stringify(old) !== JSON.stringify(p);
    state.profile = p; if(!state.seed) state.seed = (Date.now() % 90000) + 1;
    if(typeof draft.pastposts === "string"){
      var favs = {}; (state.posts || []).forEach(function(x){ if(x.fav) favs[x.id] = 1; });
      var parsed = CadenzraVoice.parsePosts(draft.pastposts).map(function(x){ x.fav = !!favs[x.id]; return x; });
      if(JSON.stringify(parsed.map(function(x){ return x.id; })) !== JSON.stringify((state.posts || []).map(function(x){ return x.id; }))) changed = true;
      state.posts = parsed;
    }
    if(changed) state.ideas = [];
    save();
    return changed;
  }
  function finishWizard(){ commitProfile(wiz.draft); show(wiz.single ? "edit" : "ideas"); }
  function onStepClick(e){
    var s = steps()[wiz.i];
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
    if(d.name){ try{ item = CadenzraWriter.generate(d, { seed: seed, posts: [] }, ["li"], 1)[0]; }catch(e){} }
    if(!item){ box.innerHTML = '<span class="mono"><span>Your first post</span><span>Preview</span></span><div class="ghost-line"></div><div class="ghost-line"></div><div class="ghost-line"></div><p style="margin-top:10px">Answer a few questions and a post starts to appear here.</p>'; return; }
    var lines = item.body.split("\n").filter(Boolean).slice(0, 5).join("\n");
    box.innerHTML = '<span class="mono"><span>' + esc(d.name) + '</span><span>' + esc(item.format) + '</span></span><b>' + esc(item.title) + '</b><p>' + esc(lines) + '</p>';
  }

  // ---------- your business: every answer, editable in place ----------
  var biz = null;
  function plain(h){ return h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"); }
  function renderBiz(keepFocus){
    if(!biz) biz = draftFrom(state.profile);
    var box = $("bizform"), fa = document.activeElement && document.activeElement.id, scroll = window.scrollY;
    var h = "", groups = [["The basics", ["name","industry","place","offer","audience"]], ["Only you know this", []], ["How you sound", ["goal","tone","face","pace"]], ["What customers ask", []], ["Proof", ["problems","myths","mistake","proof","numbers","words"]], ["What makes you different", ["different","process","story","price","notfor","topics","seasons","avoid"]], ["Where you post", ["platforms"]]];
    var st = getSteps(biz), byId = {}; st.forEach(function(s){ byId[s.id] = s; });
    groups[1][1] = st.filter(function(s){ return /^x\d$/.test(s.id); }).map(function(s){ return s.id; });
    groups[3][1] = ["questions"].concat(st.filter(function(s){ return /^qa\d$/.test(s.id); }).map(function(s){ return s.id; }));
    groups.forEach(function(g){
      var items = g[1].map(function(id){ return byId[id]; }).filter(Boolean); if(!items.length) return;
      h += '<div class="biz-group"><h3>' + g[0] + '</h3>';
      items.forEach(function(s){
        var title = plain(s.q), v = biz[s.id] || "", fid = "biz-" + s.id;
        h += '<div class="biz-f"><label for="' + fid + '">' + esc(title) + '</label>';
        if(s.type === "text") h += '<input id="' + fid + '" data-f="' + s.id + '" value="' + esc(v) + '" placeholder="' + esc(s.ph || "") + '">';
        else if(s.type === "area") h += '<textarea id="' + fid + '" data-f="' + s.id + '" rows="' + (s.id === "questions" ? 4 : 3) + '" placeholder="' + esc(s.ph || "") + '">' + esc(v) + '</textarea>';
        else if(s.type === "choice") h += '<div class="choices" data-c="' + s.id + '">' + s.options.map(function(o){ return '<button type="button" class="choice' + (v === o ? " on" : "") + '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join("") + '</div>';
        else if(s.type === "channels") h += '<div id="biz-chans">' + KEYS.map(function(k){ var c = biz.platforms[k]; return '<div class="chan"><button type="button" class="choice' + (c.on ? " on" : "") + '" data-k="' + k + '">' + P[k].name + '</button><input data-h="' + k + '" value="' + esc(c.handle) + '" placeholder="' + esc(P[k].handlePh) + '" aria-label="' + P[k].name + ' handle"></div>'; }).join("") + '</div>';
        h += '</div>';
      });
      h += '</div>';
    });
    box.innerHTML = h;
    if(keepFocus && fa && $(fa)){ $(fa).focus(); try{ var el = $(fa); el.setSelectionRange(el.value.length, el.value.length); }catch(e){} }
    window.scrollTo(0, scroll);
  }
  function onBizInput(e){
    var f = e.target.dataset && e.target.dataset.f, hnd = e.target.dataset && e.target.dataset.h;
    if(f){ biz[f] = e.target.value; $("biz-status").textContent = "Unsaved changes"; if(f === "industry" || f === "offer" || f === "questions"){ clearTimeout(bizT); bizT = setTimeout(function(){ renderBiz(true); }, 700); } }
    if(hnd){ biz.platforms[hnd].handle = e.target.value; $("biz-status").textContent = "Unsaved changes"; }
  }
  var bizT = null;
  function onBizClick(e){
    var c = e.target.closest(".choice"); if(!c) return;
    var grp = c.closest("[data-c]");
    if(grp){ biz[grp.dataset.c] = c.dataset.v; grp.querySelectorAll(".choice").forEach(function(x){ x.classList.toggle("on", x === c); }); }
    else if(c.dataset.k){ biz.platforms[c.dataset.k].on = !biz.platforms[c.dataset.k].on; c.classList.toggle("on", biz.platforms[c.dataset.k].on); }
    $("biz-status").textContent = "Unsaved changes";
  }
  function saveBiz(){
    if(!KEYS.some(function(k){ return biz.platforms[k].on; })){ $("biz-status").textContent = "Pick at least one place you post."; return; }
    var miss = ["name","industry","offer","audience","questions"].filter(function(id){ return !(biz[id] || "").trim(); });
    if(miss.length){ $("biz-status").textContent = "Fill in: " + miss.join(", ") + "."; return; }
    var changed = commitProfile(Object.assign({}, biz, { pastposts: undefined }));
    biz = null; renderBiz(false);
    $("biz-status").textContent = changed ? "Saved. Your next ideas use the new answers." : "Nothing changed.";
    renderPast();
  }

  // ---------- past posts: the library ----------
  function renderPast(){
    var list = state.posts || [], v = voice();
    $("past-voice").innerHTML = v ? '<h3>How you write</h3><ul>' + v.summary.map(function(l){ return "<li>" + esc(l) + "</li>"; }).join("") + '</ul>' : '<p class="sub-note">Add a few posts and Cadenzra will describe how you write here.</p>';
    $("past-list").innerHTML = list.length ? list.map(function(p){
      return '<article class="past' + (p.fav ? " fav" : "") + '" data-id="' + p.id + '"><div class="pt">' + esc(p.text) + '</div><div class="acts"><button class="btn sm ' + (p.fav ? "" : "ghost") + '" data-pact="fav">' + (p.fav ? "Marked as a best post" : "This one did well") + '</button><button class="btn sm ghost" data-pact="del">Remove</button></div></article>';
    }).join("") : '<div class="empty">No past posts yet. Paste a few above.</div>';
  }
  function addPast(){
    var t = $("past-new").value; var more = CadenzraVoice.parsePosts(t.indexOf("---") < 0 && !/\n\s*\n/.test(t) ? t.trim() + "\n\n" : t);
    if(!more.length){ $("past-status").textContent = "Paste at least one post (a sentence or more)."; return; }
    var have = {}; state.posts.forEach(function(x){ have[x.id] = 1; });
    var fresh = more.filter(function(x){ return !have[x.id]; });
    state.posts = state.posts.concat(fresh).slice(-40); state.ideas = []; save();
    $("past-new").value = ""; $("past-status").textContent = fresh.length ? "Added " + fresh.length + ". New ideas will avoid repeating them." : "Those were already here.";
    renderPast();
  }
  function onPast(e){
    var b = e.target.closest("[data-pact]"); if(!b) return;
    var id = b.closest(".past").dataset.id;
    if(b.dataset.pact === "del") state.posts = state.posts.filter(function(x){ return x.id !== id; });
    else state.posts.forEach(function(x){ if(x.id === id) x.fav = !x.fav; });
    state.ideas = []; save(); renderPast();
  }

  // ---------- account ----------
  function signOut(e){
    if(e) e.preventDefault();
    var go = function(){ user = null; state = null; biz = null; location.hash = "#signin"; };
    (window.CZ ? CZ.signOut() : Promise.resolve()).then(go, go);
  }

  // ---------- start ----------
  function start(u){
    user = u;
    var who = u.displayName || u.email || "";
    $("who-w").textContent = who; $("who-d").textContent = who;
    state = readLocal() || blank();
    pullCloud().then(function(remote){
      if(remote && (remote._t || 0) > (state._t || 0)){ state = Object.assign(blank(), remote); if(!Array.isArray(state.ideas)) state.ideas = []; if(!Array.isArray(state.posts)) state.posts = []; try{ localStorage.setItem(localKey(), JSON.stringify(state)); }catch(e){} }
      else if(!remote && state.profile){ pushCloud(); }
      rollWeek();
      $("gate").hidden = true;
      if(!state.profile) openWizard(0, false); else show("ideas");
    });
  }
  function enter(u){
    if(user && user.uid === u.uid && state){ $("gate").hidden = true; if(state.profile){ if($("wizard").hidden) show(currentView || "ideas"); } else openWizard(0, false); return; }
    start(u);
  }
  var currentView = "ideas";
  function init(){
    ["cards","filters","plan-week","live","ideas-sub","plan-sub","meter-fill","meter-label","streak-label","ideas-status","ai-note"].forEach(function(id){ els[id.replace(/-(\w)/g, function(_, c){ return c.toUpperCase(); })] = $(id); });
    els.planWeek = $("plan-week"); els.streak = $("streak-label"); els.meterFill = $("meter-fill"); els.meterLabel = $("meter-label");
    $("step").addEventListener("click", onStepClick); $("step").addEventListener("input", onStepInput); $("step").addEventListener("keydown", onStepKey);
    els.cards.addEventListener("click", onCards);
    els.planWeek.addEventListener("click", onPlan); els.planWeek.addEventListener("change", onPlan);
    els.filters.addEventListener("click", function(e){ var b = e.target.closest("[data-filter]"); if(b){ filter = b.dataset.filter; renderIdeas(); } });
    $("nav").addEventListener("click", function(e){ var b = e.target.closest("button[data-view]"); if(b){ currentView = b.dataset.view; show(b.dataset.view); } });
    $("refresh-btn").addEventListener("click", function(){ generate(filter === "all" ? enabled() : [filter], 3, true); });
    $("more-btn").addEventListener("click", function(){ generate(filter === "all" ? enabled() : [filter], 2, false); });
    $("fb-go").addEventListener("click", function(){
      var t = $("fb-text").value.trim(); if(!t){ say("Type what to change first."); return; }
      state.feedback = t; save(); state.ideas = []; generate(enabled(), 3, true).then(function(){ say("Rewritten with: " + t); });
    });
    $("fb-text").addEventListener("keydown", function(e){ if(e.key === "Enter"){ e.preventDefault(); $("fb-go").click(); } });
    $("fb-clear").addEventListener("click", function(){ state.feedback = ""; $("fb-text").value = ""; save(); state.ideas = []; generate(enabled(), 3, true); });
    $("autofill-btn").addEventListener("click", autofill);
    $("clearplan-btn").addEventListener("click", function(){ state.plan = []; save(); renderPlan(); });
    $("bizform").addEventListener("input", onBizInput); $("bizform").addEventListener("click", onBizClick);
    $("biz-save").addEventListener("click", saveBiz);
    $("past-add").addEventListener("click", addPast); $("past-list").addEventListener("click", onPast);
    $("redo-btn").addEventListener("click", function(){ openWizard(0, false); });
    $("out-w").addEventListener("click", signOut); $("out-d").addEventListener("click", signOut);
  }
  window.CadenzraApp = { enter: enter };
  init();
})();
;(function(){ document.addEventListener("pointermove", function(e){ var c = e.target.closest && e.target.closest(".card"); if(!c) return; var r = c.getBoundingClientRect(); c.style.setProperty("--mx", (e.clientX - r.left) + "px"); c.style.setProperty("--my", (e.clientY - r.top) + "px"); }); })();
