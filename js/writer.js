/* Cadenzra writer: turns a person's specific answers, plus how they already write, into finished posts.
   No [bracket] placeholders. It only uses facts the person gave. When there is nothing real to say, it writes nothing. */
(function(root){
  "use strict";
  var E = root.Cadenzra, V = root.CadenzraVoice, PLAT = E.PLATFORMS;

  function lines(s){ return String(s || "").split(/\n+/).map(function(x){ return x.trim(); }).filter(Boolean); }
  function cap(s){ s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function trimEnd(s){ return String(s || "").replace(/[\s.!?:;,]+$/, ""); }
  function dot(s){ s = String(s || "").trim(); return /[.!?…"”)]$/.test(s) ? s : s + "."; }
  function endp(s){ s = trimEnd(s); return s + (/\?$/.test(String(s)) ? "" : ""); }
  function lowerFirst(s){ return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
  function q(s){ s = trimEnd(s); return /\?$/.test(s) ? s : s + "?"; }
  function mulberry(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function clip(s, n){ s = String(s); if(s.length <= n) return s; return s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…"; }
  function sents(text){ return V.sentences(text).map(function(x){ return x.trim(); }).filter(Boolean); }
  function splitPair(t){
    var m = String(t).split(/\s*(?:->|→|=>|\|)\s*/);
    if(m.length >= 2 && m[0] && m[1]) return [m[0].trim(), m.slice(1).join(" ").trim()];
    return [String(t).trim(), ""];
  }

  /* ---------- what the person has to say ---------- */
  function materials(p){
    var out = [], qs = lines(p.questions), n = 0;
    function add(kind, label, a, extra){ out.push(Object.assign({ kind: kind, label: label, answer: a || "", id: kind + n++ }, extra || {})); }
    qs.slice(0, 6).forEach(function(t, i){ add("question", t, (p["qa" + i] || "").trim()); });
    [1, 2, 3].forEach(function(i){ var a = (p["x" + i] || "").trim(), l = (p["xq" + i] || "").trim(); if(a && l) add("expert", l, a); });
    lines(p.myths).forEach(function(t){ var pr = splitPair(t); if(pr[1]) add("myth", pr[0], pr[1]); });
    lines(p.mistake).forEach(function(t){ var pr = splitPair(t); if(pr[1]) add("mistake", pr[0], pr[1]); });
    var nums = lines(p.numbers);
    lines(p.proof).forEach(function(t){ add("proof", t, ""); });
    nums.forEach(function(t){ add("number", t, ""); });
    var diff = lines(p.different), proc = lines(p.process);
    lines(p.problems).forEach(function(t, i){ if(diff.length || proc.length) add("problem", t, diff.length ? diff[i % diff.length] : "", { proc: !diff.length }); });
    if(proc.length >= 2) add("process", "How it works", proc.join("\n"));
    diff.forEach(function(t){ add("different", t, ""); });
    lines(p.words).forEach(function(t){ add("words", t.replace(/^["“”']+|["“”']+$/g, ""), ""); });
    var nf = lines(p.notfor); if(nf.length) add("notfor", "Who it is not for", nf.join("\n"));
    if((p.price || "").trim()) add("price", "What it costs", p.price.trim());
    if((p.story || "").trim()) add("story", "Why we started", p.story.trim());
    if((p.seasons || "").trim()) add("season", p.seasons.trim(), "");
    return out;
  }
  function textOf(m){ return m.label + " " + m.answer; }

  /* ---------- feedback ("shorter", "more about pricing", "no hashtags") ---------- */
  var CMD = /\b(shorter|short|longer|long|more|less|about|no|not|too|salesy|pushy|hashtags?|hashtag|emojis?|tags|please|make|them|it|the|a|an|posts?|ideas?|and|but|talk|write|focus|on|with|without|casual|formal|friendly|personal|sound|sounds)\b/gi;
  function parseFeedback(f){
    f = String(f || "").toLowerCase(); if(!f.trim()) return {};
    var o = {};
    if(/shorter|too long|trim|brief|concise/.test(f)) o.short = true;
    if(/longer|more detail|too short|expand/.test(f)) o.long = true;
    if(/no hashtags?|without hashtags?|too many hashtags?|fewer hashtags?/.test(f)) o.noTags = true;
    if(/salesy|pushy|too sales|no cta|less selling|soft(er)? sell/.test(f)) o.noCta = true;
    var m = f.match(/(?:more|about|focus on|talk about|write about)\s+([a-z0-9' ,\-]+)/);
    if(m){ var w = V.content(m[1].replace(CMD, " ")); if(w.length) o.topic = w; }
    return o;
  }

  /* ---------- scoring: gaps, repeats, what worked ---------- */
  function score(m, p, posts, favs, fb, rnd){
    var s = 1, why = "";
    var t = textOf(m);
    var base = { question: 1.0, expert: 1.0, myth: 0.9, mistake: 0.9, proof: 0.9, number: 0.8, problem: 0.8, process: 0.7, words: 0.8, story: 0.6, notfor: 0.6, price: 0.6, different: 0.5, season: 0.4 }[m.kind] || 0.5;
    s = base + (m.answer ? 0.5 : 0) + rnd() * 0.35;
    var cov = posts.length ? V.coverage(t, posts) : { score: 0, post: null };
    m.cov = cov;
    if(posts.length){
      if(cov.score >= 0.6){ s -= 1.6; m.repeat = cov.post; }
      else if(cov.score < 0.25){ s += 0.5; m.gap = true; }
    }
    if(favs.length){ var fc = V.coverage(t, favs); if(fc.score >= 0.25){ s += 0.5; m.fav = fc.post; } }
    if(fb && fb.topic){ var tc = V.coverage(t, [{ text: fb.topic.join(" ") }]); var hit = fb.topic.some(function(w){ return V.content(t).indexOf(w) >= 0; }); if(hit) s += 1.5; }
    return s;
  }
  var WHY = {
    question: "A real question your customers ask, answered in your own words.",
    expert: "Something only you know from the work, so nobody else can post it.",
    myth: "Corrects something people get wrong about your work.",
    mistake: "Helps customers avoid a mistake you actually see.",
    proof: "A real result from your work, which is the strongest kind of post.",
    number: "A real number from your work. Numbers get read.",
    problem: "Starts with a problem in your customer's own words and shows what you do about it.",
    process: "Shows what happens after someone contacts you, which removes doubt.",
    words: "A real customer saying it, not you.",
    story: "Why you started. People buy from people they know.",
    notfor: "Saying who it is not for builds trust.",
    price: "People always wonder about price. Answering it first earns trust.",
    different: "Something you do that a customer would notice next to a competitor.",
    season: "Ties to what is coming up for you."
  };
  function whyFor(m, hasPosts){
    var w = WHY[m.kind] || "";
    if(m.repeat) return "Close to a post you already made (\"" + V.snippet(m.repeat.text, 60) + "\"), so this is a fresh angle on it. " + w;
    if(m.fav) return "Close to the topic of one of your best posts (\"" + V.snippet(m.fav.text, 60) + "\"). " + w;
    if(m.gap && hasPosts) return "You haven't posted about this yet. " + w;
    return w;
  }

  /* ---------- voice defaults ---------- */
  function voiceOf(p, voice){
    var v = voice || {};
    var tone = p.tone || "Friendly";
    return {
      pov: v.pov || "we", length: v.length || "medium", cta: v.cta || "", hashAvg: voice ? v.hashAvg : null,
      tags: v.tags || [], youHeavy: !!v.youHeavy, tone: tone, emoji: !!voice && v.emojiRate >= 0.5
    };
  }
  var GOAL_CTA = {
    "Get more customers": ["Message {co} if you want a straight answer for your own situation.", "Want this looked at? Send {co} a message.", "If this sounds like your situation, get in touch with {co}.", "Questions? Message {co}. We reply."],
    "Grow my audience": ["Follow {co} for one of these every week.", "More like this from {co} every week. Follow along.", "Save this and follow {co} for the next one."],
    "Build credibility": ["We share what we have learned at {co}, including what went wrong.", "That is how we work at {co}. Ask us anything.", "This is what we do at {co}, in plain words."],
    "Drive signups": ["Ready to start? {co} takes it from here. Link in bio.", "Want to try it? Start with {co}. Link in bio.", "Sign up with {co}. Link in bio."],
    "Hire talent": ["We are hiring at {co}. If this sounds like you, get in touch.", "Want to work with us at {co}? Send us a message."]
  };
  function ctaFor(p, v, fb, rnd){
    if(fb && fb.noCta) return "";
    if(v.cta) return v.cta;
    var opts = GOAL_CTA[p.goal] || GOAL_CTA["Grow my audience"];
    return opts[Math.floor(rnd() * opts.length)].replace("{co}", p.name || "us");
  }
  function hashtags(p, plat, v, fb){
    if(fb && fb.noTags) return [];
    var max = plat === "ig" ? 5 : plat === "tt" ? 3 : 0;
    if(plat === "li") max = (v.hashAvg != null && v.hashAvg >= 1) ? 2 : 0;
    if(v.hashAvg != null && plat !== "li"){ max = v.hashAvg < 0.5 ? 0 : Math.min(max, Math.max(2, Math.round(v.hashAvg))); }
    if(!max) return [];
    var base = v.tags.slice(0, 2).concat(String(p.topics || "").split(/[,\n;]+/), [p.place ? p.place + " " + p.industry : "", p.industry, p.name]);
    var seen = {}, out = [];
    base.forEach(function(s){
      s = String(s || "").trim(); if(!s) return;
      var t = /^#/.test(s) ? s : "#" + s.replace(/[^a-z0-9 ]/gi, " ").trim().split(/\s+/).map(cap).join("");
      if(t.length > 2 && !seen[t.toLowerCase()]){ seen[t.toLowerCase()] = 1; out.push(t); }
    });
    return out.slice(0, max);
  }

  /* ---------- writing ---------- */
  function trimSent(list, v, fb, min){
    var n = list.length, lim = n;
    if(v.length === "short") lim = 2; else if(v.length === "medium") lim = 5; else lim = 9;
    if(fb && fb.short) lim = Math.min(lim, 2); if(fb && fb.long) lim = 12;
    return list.slice(0, Math.max(min || 1, lim));
  }

  /* hook and body-sentences per kind. Returns { hook, sentences, title, format, pillar, closer } */
  function shape(m, p, v, rnd){
    var S = v.pov === "I" ? "I" : "We", s = v.pov === "I" ? "I" : "we", my = v.pov === "I" ? "my" : "our", co = p.name || "us";
    var aud = p.audience || "customers", A = sents(m.answer), hook = "", body = [], title = "", fmt = "", pillar = "", lead = "";
    switch(m.kind){
      case "question":
        title = clip(cap(q(m.label)), 80); pillar = "Customer question"; fmt = "Answer";
        hook = [ "Customers ask us this again and again: \"" + q(m.label) + "\"", q(m.label), S + " get asked this a lot: \"" + q(m.label) + "\"" ][Math.floor(rnd() * 3)];
        if(v.pov === "we" && /^Customers/.test(hook) === false && hook.indexOf("We get") === 0) hook = hook;
        if(!A.length){ body = [ "Here is what " + s + " want to know: what is the first thing you wonder about " + (p.offer || "this") + "?", "Ask in the comments and " + s + " will answer in a post." ]; fmt = "Ask"; lead = ""; }
        else body = A;
        break;
      case "expert":
        title = clip(cap(q(m.label)), 80); pillar = "From the work"; fmt = "Explainer";
        hook = q(m.label); body = A; break;
      case "myth":
        title = "Myth: " + clip(trimEnd(m.label), 70); pillar = "Myth"; fmt = "Myth vs truth";
        hook = "Myth: " + dot(m.label); body = [ "What is actually true: " + dot(m.answer) ]; break;
      case "mistake":
        title = "Mistake: " + clip(trimEnd(m.label), 66); pillar = "Mistake to avoid"; fmt = "Advice";
        hook = "A mistake " + s + " see " + aud + " make: " + trimEnd(lowerFirst(m.label)) + ".";
        body = [ "Do this instead: " + dot(m.answer) ]; break;
      case "proof":
        title = "Result: " + clip(trimEnd(m.label), 70); pillar = "Result"; fmt = "Story";
        hook = dot(cap(m.label));
        body = m.answer ? [ dot(m.answer), "That is the kind of work " + s + " do at " + co + " for " + aud + "." ] : [ "That is the kind of work " + s + " do at " + co + " for " + aud + "." ];
        break;
      case "number":
        title = "By the numbers: " + clip(trimEnd(m.label), 60); pillar = "Numbers"; fmt = "Stat";
        hook = dot(cap(m.label)); body = [ "That comes from real work at " + co + ", not a guess." ]; break;
      case "problem":
        title = "\"" + clip(trimEnd(m.label), 70) + "\""; pillar = "Customer problem"; fmt = "Problem and fix";
        hook = "\"" + trimEnd(m.label) + ".\" If that sounds like you, read on.";
        body = m.proc ? [] : [ "Here is how " + s + " handle it at " + co + ": " + dot(lowerFirst(m.answer)) ];
        if(m.proc) body = [ "Here is what " + s + " do about it at " + co + "." ];
        break;
      case "process":
        title = "What happens after you contact " + co; pillar = "How it works"; fmt = "Step by step";
        hook = "What happens after you contact " + co + ", step by step."; body = lines(m.answer).map(function(t, i){ return (i + 1) + ". " + trimEnd(t) + "."; }); body.listed = true; break;
      case "different":
        title = "What we do differently"; pillar = "Different"; fmt = "Point of view";
        hook = S + " " + trimEnd(lowerFirst(m.label).replace(/^we /i, "").replace(/^i /i, "")) + ".";
        hook = (/^we |^i /i.test(m.label) ? dot(cap(m.label)) : cap(my) + " way: " + dot(lowerFirst(m.label)));
        body = [ "That is how " + s + " deliver " + (p.offer || "the work") + " for " + aud + "." ]; break;
      case "words":
        title = "A customer said"; pillar = "Customer words"; fmt = "Review";
        hook = "“" + trimEnd(m.label) + ".”"; body = [ "A customer, about working with " + co + "." ]; break;
      case "notfor":
        title = "Who we are not the right fit for"; pillar = "Honest fit"; fmt = "Honest fit";
        hook = "Who we are not the right fit for."; body = lines(m.answer).map(function(t){ return "• " + cap(trimEnd(t)); }); body.listed = true;
        break;
      case "price":
        title = "What it costs"; pillar = "Price"; fmt = "Straight answer";
        hook = "What does it cost to work with " + co + "?"; body = [ "Typically " + dot(lowerFirst(m.answer.replace(/^\s*(about|around|roughly)\s+/i, ""))), cap(s) + " would rather say it up front than have you guess." ]; break;
      case "story":
        title = "Why " + co + " exists"; pillar = "Our story"; fmt = "Story";
        hook = "Why " + s + " started " + co + "."; body = A.length ? A : [ dot(m.answer) ]; break;
      case "season":
        title = "Coming up: " + clip(trimEnd(m.label), 60); pillar = "Coming up"; fmt = "Heads up";
        hook = "Coming up: " + dot(lowerFirst(m.label)); body = [ "If this affects you, get in touch with " + co + " early." ]; break;
    }
    var core = body.listed ? body : (m.kind === "question" || m.kind === "expert" || m.kind === "story" || m.kind === "problem" || m.kind === "proof" ? body : body);
    return { hook: hook, body: body, title: title, format: fmt, pillar: pillar, m: m };
  }

  function caption(h){ var t = clip(String(h).replace(/^"|"$/g, ""), 120); return /[.!?"”]$/.test(t) ? t : t + "."; }
  function write(plat, sh, p, v, fb, rnd){
    var hook = sh.hook, body = sh.body.slice(), cta = ctaFor(p, v, fb, rnd), tags = hashtags(p, plat, v, fb), m = sh.m;
    if(!body.listed && (m.kind === "question" || m.kind === "expert" || m.kind === "story")) body = trimSent(body, v, fb, 1);
    var listed = !!sh.body.listed, out = { format: sh.format, pillar: sh.pillar, title: sh.title, tags: tags, hook: "", body: "" };
    var face = /^Nobody/.test(p.face || "");
    var say = face ? "Voiceover" : "Say to camera";
    if(plat === "li"){
      out.hook = hook;
      var paras = listed ? [ body.join("\n") ] : body.slice();
      out.body = [hook].concat(paras).concat(cta ? [cta] : []).join("\n\n") + (tags.length ? "\n\n" + tags.join(" ") : "");
      out.format = "Text post";
    } else if(plat === "ig"){
      var list = listed ? body.slice() : body.slice();
      if(!listed && list.length >= 2 && m.kind !== "words"){
        out.format = "Carousel";
        var slides = [ "Slide 1: " + hook ]; list.forEach(function(t, i){ slides.push("Slide " + (i + 2) + ": " + t); });
        if(cta) slides.push("Slide " + (slides.length + 1) + ": " + cta);
        out.hook = hook; out.body = slides.join("\n") + "\n\nCaption: " + caption(hook) + " Swipe for the answer." + (tags.length ? "\n" + tags.join(" ") : "");
      } else if(listed){
        out.format = "Carousel"; var sl = [ "Slide 1: " + hook ]; body.forEach(function(t, i){ sl.push("Slide " + (i + 2) + ": " + t.replace(/^\d+\.\s*|^•\s*/, "")); }); if(cta) sl.push("Slide " + (sl.length + 1) + ": " + cta);
        out.hook = hook; out.body = sl.join("\n") + "\n\nCaption: " + caption(hook) + (tags.length ? "\n" + tags.join(" ") : "");
      } else {
        out.format = m.kind === "words" ? "Quote post" : "Reel";
        out.hook = hook;
        out.body = "On screen: " + hook + "\n" + (face ? "Voiceover: " : "Say: ") + list.join(" ") + (cta ? "\nEnd card: " + cta : "") + (tags.length ? "\n\nCaption tags: " + tags.join(" ") : "");
      }
    } else if(plat === "x"){
      var rest = body.slice(), first = hook;
      if(listed){ out.hook = clip(first, 270); rest = [ rest.join("\n") ]; }
      else {
        var cur = first, used = 0;
        while(used < rest.length && (cur + "\n\n" + rest[used]).length <= 270){ cur += "\n\n" + rest[used]; used++; }
        if(used === 0){ out.hook = clip(first, 270); } else { out.hook = cur; rest = rest.slice(used); }
      }
      var thread = rest.concat(cta ? [cta] : []);
      if(!rest.length && cta && (out.hook + "\n\n" + cta).length <= 270){ out.hook += "\n\n" + cta; thread = []; }
      var chunks = thread.map(function(t){ return clip(t, 270); });
      out.body = out.hook + chunks.map(function(t, i){ return "\n\nPost " + (i + 2) + ": " + t; }).join("");
      out.format = chunks.length ? "Thread" : "Single post"; if(tags.length) out.body += "\n\n" + tags[0];
    } else if(plat === "yt"){
      out.format = "Video";
      var isQ = (m.kind === "question" || m.kind === "expert");
      var openLine = isQ ? q(m.label) : trimEnd(hook).replace(/^"|"$/g, "") + (/[?]$/.test(hook) ? "" : ".");
      out.title = clip(isQ ? q(m.label) : sh.title, 65);
      out.hook = openLine;
      var ans = body.map(function(t){ return t.replace(/^\d+\.\s*|^•\s*/, ""); });
      var steps = [ "0:00  " + (face ? "Voiceover opens" : "Look at the camera and say") + ": \"" + openLine + "\"" ];
      if(listed || ans.length > 3) { var t0 = 10; ans.forEach(function(t){ steps.push(Math.floor(t0 / 60) + ":" + (t0 % 60 < 10 ? "0" : "") + (t0 % 60) + "  " + t); t0 += 20; }); }
      else steps.push("0:10  " + (isQ ? "Answer: " : "") + ans.join(" "));
      if(cta) steps.push("Last 10 seconds  " + cta);
      out.body = steps.join("\n") + "\nThumbnail: the words \"" + clip(trimEnd(m.label).replace(/^[\"\u201C]|[\"\u201D]$/g, ""), 40) + "\" in large type.";
    } else if(plat === "tt"){
      out.format = "Short video";
      var isQ2 = (m.kind === "question" || m.kind === "expert");
      var open2 = isQ2 ? q(m.label) : trimEnd(hook).replace(/^"|"$/g, "") + ".";
      var lines3 = trimSent(body, v, { short: true }, 1).map(function(t){ return t.replace(/^\d+\.\s*|^•\s*/, ""); });
      out.hook = open2;
      out.body = "0–3s  " + say + ": \"" + open2 + "\"\n3–22s  " + lines3.join(" ") + (cta ? "\n22–28s  " + cta : "") + "\nOn-screen text: " + clip(open2.replace(/[.]$/, ""), 60) + (tags.length ? "\n\n" + tags.join(" ") : "");
    }
    return out;
  }

  /* generate({profile, posts, voice, seed, feedback, avoid}, platformKeys, n) -> ideas */
  function generate(profile, o, keys, n){
    o = o || {};
    var posts = o.posts || [], favs = posts.filter(function(x){ return x.fav; }), v = voiceOf(profile, o.voice), fb = parseFeedback(o.feedback);
    var seed = o.seed || 1, rnd = mulberry(seed * 2654435761 >>> 0);
    var avoidSet = {}; (o.avoid || []).forEach(function(t){ avoidSet[t] = 1; });
    var mats = materials(profile).filter(function(m){ return !E.bannedIn(textOf(m), profile.avoid); });
    mats.forEach(function(m){ m.s = score(m, profile, posts, favs, fb, rnd); });
    var out = [], used = {};
    keys.forEach(function(k){
      var pool = mats.slice().sort(function(a, b){ return (b.s - (used[b.id] ? 1.2 : 0)) - (a.s - (used[a.id] ? 1.2 : 0)); });
      var made = 0;
      for(var i = 0; i < pool.length && made < n; i++){
        var m = pool[i];
        if((k === "yt" || k === "tt") && m.kind === "question" && !m.answer) continue;
        if((k === "yt" || k === "tt") && (m.kind === "words" || m.kind === "number" || m.kind === "season")) continue;
        var sh = shape(m, profile, v, rnd), w = write(k, sh, profile, v, fb, rnd);
        if(avoidSet[w.title] || avoidSet[k + "|" + w.title]) continue;
        if(E.bannedIn([w.title, w.hook, w.body].join(" "), profile.avoid)) continue;
        var it = { platform: k, format: w.format, pillar: w.pillar, title: w.title, hook: w.hook, body: w.body, tags: w.tags, slot: PLAT[k].slot, source: "template", why: whyFor(m, posts.length > 0) };
        it.id = E.hash(k + "|" + it.title + "|" + it.body.length + "|" + m.id);
        out.push(it); used[m.id] = 1; made++;
      }
    });
    return out;
  }

  /* ---------- the AI prompt ---------- */
  var GUIDE = {
    yt: "YouTube video. title (under 65 characters), hook (the first spoken line), body (a timed outline: what to say and what to show, using the company's own sentences, ending with a 'Thumbnail:' line).",
    ig: "Instagram Carousel or Reel. title, hook (first line on screen), body (slide-by-slide text with a 'Caption:' line, or a timed Reel script), tags (3 to 5 hashtags, only if the company's past posts use hashtags).",
    li: "LinkedIn text post. title, hook (first line, must stand alone), body (the COMPLETE post, ready to paste, 600 to 1200 characters, short paragraphs, ends with one plain ask).",
    x: "X post or thread. title, hook (first post under 270 characters), body (the first post, then 'Post 2:', 'Post 3:' if a thread).",
    tt: "TikTok. title, hook (first spoken line), body (timed script under 30 seconds: what to say and what to show)."
  };
  function buildPrompt(profile, platform, n, avoid, o){
    o = o || {}; var posts = o.posts || [], voice = o.voice, P = PLAT[platform];
    var L = function(label, s){ var v = lines(s); return v.length ? label + ":\n- " + v.join("\n- ") : ""; };
    var qa = lines(profile.questions).map(function(qq, i){ var a = (profile["qa" + i] || "").trim(); return a ? "Q: " + qq + "\n  The owner's real answer: " + a : "Q: " + qq; }).join("\n");
    var ex = [1, 2, 3].map(function(i){ return profile["x" + i] ? "Q: " + profile["xq" + i] + "\n  The owner's real answer: " + profile["x" + i] : ""; }).filter(Boolean).join("\n");
    var company = [
      "Company: " + profile.name, "Field: " + profile.industry, "Customers: " + profile.audience, "What they sell: " + profile.offer,
      profile.place ? "Location: " + profile.place : "", "Goal: " + (profile.goal || "Grow my audience"), "Tone: " + (profile.tone || "Friendly"),
      qa ? "Questions customers ask, with the owner's answers:\n" + qa : "", ex ? "Expert knowledge from the owner:\n" + ex : "",
      L("Problems customers describe", profile.problems), L("Myths -> truth", profile.myths), L("Mistakes -> what to do instead", profile.mistake),
      L("Real results", profile.proof), L("Real numbers", profile.numbers), L("Real customer words (quote only these)", profile.words),
      L("What the company does differently", profile.different), L("How it works, step by step", profile.process),
      profile.story ? "Why it started: " + profile.story.replace(/\n+/g, " ") : "", profile.price ? "Price: " + profile.price : "",
      L("Who it is NOT for", profile.notfor), profile.seasons ? "Busy season or upcoming: " + profile.seasons : ""
    ].filter(Boolean).join("\n");
    var voiceTxt = "";
    if(posts.length){
      var best = posts.filter(function(x){ return x.fav; }), rest = posts.filter(function(x){ return !x.fav; });
      var sample = best.concat(rest).slice(0, 6).map(function(x, i){ return "[" + (x.fav ? "BEST " : "") + "POST " + (i + 1) + "]\n" + clip(x.text, 500); }).join("\n\n");
      var topics = V.analyze(posts);
      voiceTxt = "\n\nTHEIR PAST POSTS (match this voice: sentence length, punctuation, how they open and close. Do NOT repeat what these already say):\n" + sample +
        (topics ? "\n\nVoice notes: " + topics.summary.join(" ") : "");
    }
    var bad = E.BANNED.slice(0, 20).concat(lines((profile.avoid || "").replace(/,/g, "\n"))).join(", ");
    return "You are a sharp social media writer for a small business. Write " + n + " finished posts for " + P.name + " only.\n\nCOMPANY\n" + company + voiceTxt +
      "\n\nFORMAT\n" + GUIDE[platform] +
      "\n\nQUALITY BAR (read twice)\n" +
      "1. Every post must be COMPLETE and ready to publish. No [brackets], no 'insert here', no outlines of what to write.\n" +
      "2. Build each post from the owner's real answers, results, numbers and words above. Use their specifics. Never invent facts, numbers, names or quotes.\n" +
      "3. If a post could be posted by any other company in this field, rewrite it until it could not.\n" +
      "4. Write like the owner, not like marketing. Concrete nouns, short sentences, one idea per post. Ban these words and anything like them: " + bad + ". No 'secrets', 'hacks', 'in today's world', no rhetorical 'Ready to...?' openers.\n" +
      "5. Open with the most interesting true sentence, not with the company name.\n" +
      "6. Cover different angles. " + (posts.length ? "Avoid topics their past posts already cover; prefer gaps, and build on what their best posts did well." : "") + "\n" +
      (o.feedback ? "7. The owner asked for this change, apply it: " + o.feedback + "\n" : "") +
      (avoid && avoid.length ? "8. Do not repeat these earlier ideas:\n- " + avoid.slice(0, 20).join("\n- ") + "\n" : "") +
      "\nReturn ONLY JSON: {\"ideas\":[{\"format\":\"\",\"pillar\":\"2-3 word angle\",\"title\":\"\",\"hook\":\"\",\"body\":\"\",\"tags\":[],\"why\":\"one sentence on why this post is worth making for THIS company, naming the gap or the real answer it uses\"}]}";
  }

  root.CadenzraWriter = { generate: generate, buildPrompt: buildPrompt, materials: materials, parseFeedback: parseFeedback };
})(window);
