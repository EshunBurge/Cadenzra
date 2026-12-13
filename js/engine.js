/* Cadenzra idea engine, v2.
   Two ways to get ideas:
   1) AI: buildPrompt() + parseAI() turn the company profile into a strict prompt and check the answer.
   2) Built-in: generateLocal() builds ideas from the customer's OWN words (questions, problems, results,
      differences) so nothing is filler. Both paths reject buzzwords. */
(function(root){
  "use strict";

  var PLATFORMS = {
    yt: { key:"yt", name:"YouTube",   color:"#FF4B4B", slot:"Wed or Thu, 2–4 pm",     days:[2,3],   handlePh:"@yourchannel" },
    ig: { key:"ig", name:"Instagram", color:"#E24FA9", slot:"Tue–Fri, 11 am or 7 pm", days:[1,4,2], handlePh:"@yourbrand" },
    li: { key:"li", name:"LinkedIn",  color:"#4D9BFF", slot:"Tue–Thu, 8–10 am",       days:[0,3,1], handlePh:"linkedin.com/company/…" },
    x:  { key:"x",  name:"X",         color:"#CFCFCF", slot:"Weekdays, 9 am",         days:[1,2,4], handlePh:"@yourbrand" },
    tt: { key:"tt", name:"TikTok",    color:"#3CE0D0", slot:"Evenings, 6–9 pm",       days:[3,5],   handlePh:"@yourbrand" }
  };

  // Words that make posts sound like every other company. Ideas containing them are thrown away.
  var BANNED = ["unlock","game-changer","game changer","game-changing","leverage","elevate","supercharge","journey","synergy",
    "revolutionize","revolutionary","cutting-edge","cutting edge","next level","next-level","ecosystem","empower","seamless",
    "robust","innovative","holistic","fast-paced","delve","unleash","transform your","skyrocket","10x","secret sauce",
    "take it to the next","dive in","deep dive","level up","best-in-class","world-class","state-of-the-art","unparalleled","thought leader"];

  // ---------- helpers ----------
  function mulberry32(a){ return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function hash(str){ var h = 2166136261; for(var i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function shuffle(arr, rnd){ var a = arr.slice(); for(var i = a.length - 1; i > 0; i--){ var j = Math.floor(rnd() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function cap(s){ s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function tagify(s){ return "#" + String(s).replace(/[^a-z0-9 ]/gi, " ").trim().split(/\s+/).map(cap).join(""); }
  function lines(s){ return String(s || "").split(/\n+/).map(function(x){ return x.trim(); }).filter(Boolean); }
  function splitList(s){ return String(s || "").split(/[,\n;]+/).map(function(x){ return x.trim(); }).filter(Boolean); }
  function trimEnd(s){ return String(s).replace(/[\s.!?]+$/, ""); }
  function bannedIn(text, extra){
    var t = String(text || "").toLowerCase();
    var list = BANNED.concat(splitList(extra).map(function(x){ return x.toLowerCase(); }));
    for(var i = 0; i < list.length; i++){ if(list[i] && t.indexOf(list[i]) >= 0) return list[i]; }
    return "";
  }

  var GOAL_CTA = {
    "Get more customers": "If you want help with this, message {co}.",
    "Grow my audience":   "Follow {co}. We post one of these every week.",
    "Build credibility":  "We write about what we've learned at {co}, including what went wrong.",
    "Drive signups":      "Want to try it? Start with {co}. Link in bio.",
    "Hire talent":        "We're hiring at {co}. If this sounds like you, get in touch."
  };

  function ctx(profile){
    var co = (profile.name || "our company").trim();
    return {
      co: co,
      ind: (profile.industry || "our industry").trim(),
      aud: (profile.audience || "our customers").trim(),
      offer: (profile.offer || "what we sell").trim(),
      price: (profile.price || "").trim(),
      place: (profile.place || "").trim(),
      face: (profile.face || "").trim(),
      season: (profile.seasons || "").trim(),
      cv: /s$/i.test((profile.offer || "").trim()) ? "cost" : "costs",
      topics: splitList(profile.topics),
      cta: (GOAL_CTA[profile.goal] || GOAL_CTA["Grow my audience"]).replace("{co}", co)
    };
  }

  // ---------- built-in engine: one renderer per platform, driven by what the customer told us ----------
  // kinds: question, problem, proof, different (from the customer's words), then included, notfor, day, price (always available)
  var R = {};

  R.yt = function(kind, t, c){
    var q = trimEnd(t);
    switch(kind){
      case "question": return { f:"Video", p:"Answer a question",
        title: q + "? The straight answer",
        hook: "Someone asked us this: \"" + q + "?\" Here is the answer, with no sales pitch.",
        body: "Outline\n1. Answer in the first 10 seconds: [your direct answer]\n2. Why it depends: [factor one], [factor two]\n3. Show it: film [a real example, or your screen]\n4. One step to take next\n5. " + c.cta + "\n\nThumbnail: the question in big text, your face on one side." };
      case "problem": return { f:"Video", p:"Solve a problem",
        title: "What to do when \"" + q + "\"",
        hook: "You've probably said it yourself: \"" + q + ".\" Here is what we would check first.",
        body: "Outline\n1. Say the problem in your customers' words\n2. Three things we check first: [check one], [check two], [check three]\n3. Show one real case: [a job or customer, with permission]\n4. The smallest fix to try this week\n5. " + c.cta + "\n\nThumbnail: the quote on screen, one crossed-out word." };
      case "proof": return { f:"Video", p:"Show the result",
        title: "How it happened: " + q,
        hook: "Here is exactly what happened, including the part that didn't go to plan.",
        body: "Outline\n1. Where they started: [the situation]\n2. What we did, in order: [step one], [step two], [step three]\n3. The result: " + q + "\n4. What didn't work at first: [an honest detail]\n5. " + c.cta + "\n\nThumbnail: the result as a number or a before/after." };
      case "different": return { f:"Video", p:"Say what's different",
        title: "Why we do this: " + q,
        hook: "Most " + c.ind + " businesses don't do this: " + q + ". Here is why we do.",
        body: "Outline\n1. What most people in " + c.ind + " do instead\n2. What we do: " + q + "\n3. What it costs us\n4. What it means for " + c.aud + "\n5. " + c.cta + "\n\nThumbnail: two options, ours circled." };
      case "included": return { f:"Video", p:"Explain the offer",
        title: "What you get with " + c.offer + ", line by line",
        hook: "Before you buy anything, here is exactly what is in it.",
        body: "Outline\n1. Item by item, shown on screen: [item one], [item two], [item three]\n2. What is NOT included: [be honest]\n3. How long it takes\n4. What " + c.aud + " usually ask next\n5. " + c.cta };
      case "notfor": return { f:"Video", p:"Say who it's not for",
        title: "Who " + c.offer + " is not for",
        hook: "If this describes you, save your money.",
        body: "Outline\n1. The person it doesn't fit: [describe them]\n2. Why it won't work for them\n3. What to do instead\n4. Who it does fit\n5. " + c.cta };
      case "day": return { f:"Video", p:"Behind the scenes",
        title: "A normal day at " + c.co + ", unedited",
        hook: "No script. This is what we did today.",
        body: "Outline\n1. Film four real moments with timestamps: [morning], [a customer moment], [a problem], [a small win]\n2. Talk over it, plainly\n3. End on one thing you'd change\n4. " + c.cta };
      default: return { f:"Video", p:"Pricing",
        title: "What " + c.offer + " " + c.cv + ", and what changes the price",
        hook: "Here are the real numbers: [your typical range].",
        body: "Outline\n1. The range: [low] to [high]\n2. The three things that move the price: [one], [two], [three]\n3. A worked example with real figures\n4. How to get a quote\n5. " + c.cta };
    }
  };

  R.ig = function(kind, t, c){
    var q = trimEnd(t);
    switch(kind){
      case "question": return { f:"Reel", p:"Answer a question",
        title: "Reel: \"" + q + "?\"", hook: q + "? Short answer:",
        body: "Reel (25s)\n0:00 On-screen text: " + q + "?\n0:03 Say the answer in one sentence: [your answer]\n0:12 Show it: [what to film]\n0:22 " + c.cta + "\n\nCaption: The longer answer is in the comments. Ask us the next one." };
      case "problem": return { f:"Carousel", p:"Solve a problem",
        title: "Carousel: \"" + q + "\"", hook: "\"" + q + ".\" Start here.",
        body: "Slide 1: \"" + q + ".\"\nSlide 2: Check this first: [check one]\nSlide 3: Then this: [check two]\nSlide 4: Then this: [check three]\nSlide 5: " + c.cta + "\n\nCaption: Which one did you miss?" };
      case "proof": return { f:"Reel", p:"Show the result",
        title: "Reel: " + q, hook: q,
        body: "Reel (20s)\n0:00 On-screen text: " + q + "\n0:03 The before: film [where they started]\n0:10 What we did: [one line]\n0:16 The after: film [the result]\n\nAsk the customer first, and tag them." };
      case "different": return { f:"Reel", p:"Say what's different",
        title: "Reel: what we do differently", hook: "Most " + c.ind + " businesses don't: " + q + ".",
        body: "Reel (20s)\n0:00 The line above, on screen\n0:04 Show yourself actually doing it\n0:14 Say why in one sentence\n0:18 " + c.cta };
      case "included": return { f:"Carousel", p:"Explain the offer",
        title: "Carousel: what's in " + c.offer, hook: "What you get, line by line.",
        body: "Slide 1: What's in " + c.offer + "\nSlides 2 to 5: one item each with a photo\nSlide 6: What's not included\nSlide 7: " + c.cta };
      case "notfor": return { f:"Reel", p:"Say who it's not for",
        title: "Reel: who it's not for", hook: "Skip " + c.offer + " if this is you.",
        body: "Reel (15s)\n0:00 The hook, to camera\n0:04 Describe who it doesn't fit: [describe them]\n0:11 Say what to do instead\n\nCaption: Honest answers get more trust than sales talk." };
      case "day": return { f:"Reel", p:"Behind the scenes",
        title: "Reel: a normal day", hook: "No script. A normal day at " + c.co + ".",
        body: "Reel (20s)\nFour clips: [arriving], [a real task], [a problem], [a small win]. Cut on the beat of the audio. No filters." };
      default: return { f:"Carousel", p:"Pricing",
        title: "Carousel: what " + c.offer + " " + c.cv + "", hook: "The real price range: [low] to [high].",
        body: "Slide 1: What " + c.offer + " " + c.cv + "\nSlide 2: The range\nSlides 3 to 5: what moves the price\nSlide 6: " + c.cta };
    }
  };

  R.li = function(kind, t, c){
    var q = trimEnd(t);
    switch(kind){
      case "question": return { f:"Text post", p:"Answer a question",
        title: "Answer: " + q + "?", hook: q + "?",
        body: q + "?\n\nShort answer: [your direct answer].\n\nWhy it depends:\n• [factor one]\n• [factor two]\n• [factor three]\n\nWhat we'd do: [your advice, one sentence].\n\n" + c.cta };
      case "problem": return { f:"Text post", p:"Solve a problem",
        title: "A problem we hear: \"" + q + "\"", hook: "\"" + q + ".\"",
        body: "\"" + q + ".\"\n\nWe hear this from " + c.aud + ". Here is what we check first:\n\n1. [check one]\n2. [check two]\n3. [check three]\n\nMost of the time the answer is [the usual cause].\n\n" + c.cta };
      case "proof": return { f:"Text post", p:"Show the result",
        title: "Result: " + q, hook: q + ".",
        body: q + ".\n\nHere's how it went.\n\nBefore: [where they started].\nWhat we changed: [two or three steps].\nWhat didn't work: [an honest detail].\n\nIf you're in a similar spot, here is the first thing to try: [one step].\n\n" + c.cta };
      case "different": return { f:"Text post", p:"Say what's different",
        title: "How we work: " + q, hook: "We do this differently: " + q + ".",
        body: "We do this differently: " + q + ".\n\nMost " + c.ind + " businesses [what the usual way is].\n\nWe chose this because [your honest reason].\nIt costs us [the downside].\nIt gives you [the upside].\n\n" + c.cta };
      case "included": return { f:"Text post", p:"Explain the offer",
        title: "What's in " + c.offer, hook: "What " + c.offer + " includes, and what it doesn't.",
        body: "What " + c.offer + " includes:\n• [item one]\n• [item two]\n• [item three]\n\nWhat it doesn't include:\n• [item]\n\nWho it's for: " + c.aud + " who [their situation].\n\n" + c.cta };
      case "notfor": return { f:"Text post", p:"Say who it's not for",
        title: "Who " + c.offer + " is not for", hook: "We turn some people away. Here's who.",
        body: "We turn some people away. " + cap(c.offer) + " is not for you if:\n\n• [reason one]\n• [reason two]\n• [reason three]\n\nIt works well if you [the good fit].\n\n" + c.cta };
      case "day": return { f:"Text post", p:"Behind the scenes",
        title: "A week at " + c.co, hook: "What we did this week, including what we got wrong.",
        body: "This week at " + c.co + ":\n\nShipped: [thing].\nLearned: [thing].\nGot wrong: [thing].\n\nNext week: [one thing].\n\n" + c.cta };
      default: return { f:"Text post", p:"Pricing",
        title: "What " + c.offer + " " + c.cv + "", hook: "People ask what " + c.offer + " " + c.cv + ". Here are real numbers.",
        body: "What " + c.offer + " " + c.cv + ": [low] to [high].\n\nThe three things that move the price:\n1. [one]\n2. [two]\n3. [three]\n\nA recent example: [real job, with permission, with figures].\n\n" + c.cta };
    }
  };

  R.x = function(kind, t, c){
    var q = trimEnd(t);
    switch(kind){
      case "question": return { f:"Post", p:"Answer a question", title: "Answer: " + q + "?", hook: q + "? [Your direct answer in one sentence.]", body: q + "? [Your direct answer in one sentence.]\n\nThe longer answer, in a reply: [two or three lines]." };
      case "problem": return { f:"Thread", p:"Solve a problem", title: "Thread: \"" + q + "\"", hook: "\"" + q + ".\" Here's what we check first:",
        body: "Post 1: \"" + q + ".\" Here's what we check first:\nPost 2: [check one]\nPost 3: [check two]\nPost 4: [check three]\nPost 5: " + c.cta };
      case "proof": return { f:"Post", p:"Show the result", title: "Result: " + q, hook: q + ". Here's what we did:", body: q + ". Here's what we did:\n\n[step one]\n[step two]\n[step three]" };
      case "different": return { f:"Post", p:"Say what's different", title: "We do this differently", hook: "Most " + c.ind + " businesses don't " + q + ". We do. Here's why: [reason].", body: "Most " + c.ind + " businesses don't " + q + ". We do. Here's why: [reason]." };
      case "included": return { f:"Post", p:"Explain the offer", title: "What's in " + c.offer, hook: "What's in " + c.offer + ": [item one], [item two], [item three]. What's not: [item].", body: "What's in " + c.offer + ": [item one], [item two], [item three]. What's not: [item]." };
      case "notfor": return { f:"Post", p:"Say who it's not for", title: "Who it's not for", hook: c.offer + " is not for you if [reason].", body: cap(c.offer) + " is not for you if [reason]. It's great if [reason]." };
      case "day": return { f:"Post", p:"Build in public", title: "This week at " + c.co, hook: "This week at " + c.co + ": shipped [thing], got [thing] wrong.", body: "This week at " + c.co + ": shipped [thing], got [thing] wrong, learned [thing]." };
      default: return { f:"Post", p:"Pricing", title: "What it costs", hook: c.offer + " " + c.cv + " [low] to [high]. The price moves with [factor].", body: cap(c.offer) + " " + c.cv + " [low] to [high]. The price moves with [factor]." };
    }
  };

  R.tt = function(kind, t, c){
    var q = trimEnd(t);
    switch(kind){
      case "question": return { f:"Short video", p:"Answer a question", title: "Answering: " + q + "?", hook: q + "?",
        body: "Script (25s)\n0-3s Text on screen: " + q + "?\n3-15s Answer plainly: [your answer]\n15-22s Show it: [what to film]\n22-25s " + c.cta };
      case "problem": return { f:"Short video", p:"Solve a problem", title: "Fix: \"" + q + "\"", hook: "\"" + q + ".\" Try this first.",
        body: "Script (25s)\n0-3s Say the line above\n3-18s The first check: [check one], shown on screen\n18-25s " + c.cta };
      case "proof": return { f:"Short video", p:"Show the result", title: "Result: " + q, hook: q + ".",
        body: "Script (20s)\n0-3s " + q + ".\n3-14s Show the before and the after\n14-20s Say the one thing that made the difference: [detail]" };
      case "different": return { f:"Short video", p:"Say what's different", title: "What we do differently", hook: "Most " + c.ind + " businesses don't " + q + ".",
        body: "Script (20s)\n0-3s The line above\n3-14s Show yourself doing it\n14-20s Say why: [reason]" };
      case "included": return { f:"Short video", p:"Explain the offer", title: "What's in " + c.offer, hook: "Here's everything in " + c.offer + ".",
        body: "Script (25s)\n0-3s The line above\n3-20s Show each item for two seconds, name it out loud\n20-25s " + c.cta };
      case "notfor": return { f:"Short video", p:"Say who it's not for", title: "Who it's not for", hook: "Don't buy " + c.offer + " if you [reason].",
        body: "Script (20s)\n0-3s The line above\n3-15s Explain why in plain words\n15-20s Say who it IS for" };
      case "day": return { f:"Short video", p:"Behind the scenes", title: "A normal day", hook: "A normal day at " + c.co + ".",
        body: "Script (20s)\nFour real clips with a caption each: [start of day], [customer], [problem], [win]. No music edits needed." };
      default: return { f:"Short video", p:"Pricing", title: "What it costs", hook: "What " + c.offer + " " + c.cv + ", in 20 seconds.",
        body: "Script (20s)\n0-3s The line above\n3-15s Say the range: [low] to [high], and what moves it\n15-20s " + c.cta };
    }
  };

  // ---------- extra angles that use the newer answers: myths, who it is not for, real prices ----------
  function X(k, kind, t, c){
    var q = trimEnd(t), reel = (k === "ig" || k === "tt"), vid = reel ? (k === "ig" ? "Reel" : "Short video") : "Video";
    if(kind === "myth"){
      if(k === "yt") return { f:"Video", p:"Clear up a myth", title:"Myth: \"" + q + "\"", hook:"People tell us \"" + q + ".\" That is not how it works.",
        body:"Outline\n1. Say the myth exactly: \"" + q + "\"\n2. Why people believe it: [why it sounds true]\n3. What is actually true: [your answer]\n4. Show it: film [a real example]\n5. " + c.cta + "\n\nThumbnail: the myth in quotes with a red line through it." };
      if(reel) return { f:vid, p:"Clear up a myth", title:"Myth: " + q, hook:"\"" + q + ".\" Not quite.",
        body:"(20s)\n0:00 On screen: \"" + q + "\"\n0:03 Say \"Not quite.\" then the truth in one sentence: [what is true]\n0:12 Show the proof: [what to film]\n0:18 " + c.cta };
      if(k === "li") return { f:"Text post", p:"Clear up a myth", title:"Myth: " + q, hook:"\"" + q + ".\" We hear this a lot.",
        body:"\"" + q + ".\"\n\nWe hear this from " + c.aud + " all the time.\n\nWhy it sounds true: [the reason].\nWhat is actually true: [your answer].\nWhat to do instead: [one step].\n\n" + c.cta };
      return { f:"Post", p:"Clear up a myth", title:"Myth: " + q, hook:"\"" + q + ".\" Not quite. [What is actually true, in one sentence.]", body:"\"" + q + ".\" Not quite. [What is actually true, in one sentence.]\n\nReply: [the reason people believe it]." };
    }
    if(kind === "notfor_real"){
      if(k === "yt") return { f:"Video", p:"Say who it's not for", title:"Not for you if: " + q, hook:"If this sounds like you, save your money: " + q + ".",
        body:"Outline\n1. Say it plainly: " + q + "\n2. Why " + c.offer + " will not work then: [your reason]\n3. What to do instead: [honest advice]\n4. Who it does fit: [the good fit]\n5. " + c.cta };
      if(reel) return { f:vid, p:"Say who it's not for", title:"Not for you if: " + q, hook:"Skip " + c.offer + " if " + q + ".",
        body:"(15s)\n0:00 The line above, to camera\n0:05 Say why in one sentence: [your reason]\n0:11 Say who it does fit: [the good fit]" };
      if(k === "li") return { f:"Text post", p:"Say who it's not for", title:"We turn some people away", hook:"We turn some people away. Here is one reason: " + q + ".",
        body:"We turn some people away.\n\n" + cap(c.offer) + " is not for you if " + q + ".\n\nWhy: [your reason].\nWhat we tell them to do instead: [honest advice].\n\n" + c.cta };
      return { f:"Post", p:"Say who it's not for", title:"Who it's not for", hook:cap(c.offer) + " is not for you if " + q + ". [Why, in one line.]", body:cap(c.offer) + " is not for you if " + q + ". [Why, in one line.]" };
    }
    if(kind === "story"){
      if(k === "yt") return { f:"Video", p:"Our story", title:"Why we started " + c.co, hook:"Here is why " + c.co + " exists.",
        body:"Outline\n1. The moment it started: " + q + "\n2. What you saw that others missed: [what you noticed]\n3. What you did about it: [your answer]\n4. Where things are now: [one real fact]\n5. " + c.cta };
      if(reel) return { f:vid, p:"Our story", title:"Why we started", hook:"Why we started " + c.co + ".",
        body:"(25s)\n0:00 The line above\n0:04 Say it plainly: " + q + "\n0:16 What changed because of it: [real result]\n0:22 " + c.cta };
      if(k === "li") return { f:"Text post", p:"Our story", title:"Why we started " + c.co, hook:"Here is why " + c.co + " exists.",
        body:"Here is why " + c.co + " exists.\n\n" + q + "\n\nWhat we do differently because of it: [one thing].\n\n" + c.cta };
      return { f:"Post", p:"Our story", title:"Why we started", hook:"Why " + c.co + " exists: " + q, body:"Why " + c.co + " exists: " + q };
    }
    if(kind === "process"){
      if(k === "yt") return { f:"Video", p:"How it works", title:"How " + c.offer + " works, step by step", hook:"Here is exactly what happens when you hire us, in order.",
        body:"Outline\n1. Start with the line above\n2. Step: " + q + "\n3. Show it: film [that step]\n4. Next step: [the following line from your list]\n5. Finish with what the customer ends up with\n6. " + c.cta };
      if(reel) return { f:k === "ig" ? "Carousel" : "Short video", p:"How it works", title:"What happens next: " + q, hook:"Step by step: here is what happens after you call.",
        body:(k === "ig" ? "Slide 1: What happens after you call\nSlide 2: " + q + "\nSlides 3 to 5: the next steps from your list\nSlide 6: " + c.cta : "(25s)\n0:00 The line above\n0:04 Show the step: " + q + "\n0:12 Show the next step\n0:20 " + c.cta) };
      if(k === "li") return { f:"Text post", p:"How it works", title:"What to expect when you work with us", hook:"People worry about what happens after they call. Here it is.",
        body:"People worry about what happens after they call. Here it is.\n\nStep: " + q + "\n[Next step]\n[Next step]\n\nQuestions about any step? Ask below.\n\n" + c.cta };
      return { f:"Post", p:"How it works", title:"What happens next", hook:"After you call: " + q + ". Then [next step].", body:"After you call: " + q + ". Then [next step]." };
    }
    if(kind === "words"){
      if(k === "yt") return { f:"Video", p:"Customer words", title:"What our customers say", hook:"A customer told us: " + (/^["“]/.test(q) ? q : "\"" + q + "\"") + ".",
        body:"Outline\n1. Read the words on screen: " + q + "\n2. Say what the job was: [the job]\n3. Show it: film [the finished work]\n4. Say what you did that earned it\n5. " + c.cta };
      if(reel) return { f:vid, p:"Customer words", title:"In their words", hook:q.replace(/^["“]|["”]$/g, ""),
        body:"(15s)\n0:00 The words on screen, plain text\n0:05 Show the work behind it: [what to film]\n0:11 " + c.cta };
      if(k === "li") return { f:"Text post", p:"Customer words", title:"What a customer told us", hook:"A customer sent us this.",
        body:"A customer sent us this:\n\n" + (/^["“]/.test(q) ? q : "\"" + q + "\"") + "\n\nThe job: [what you did, with their permission].\nWhat we took from it: [one lesson].\n\n" + c.cta };
      return { f:"Post", p:"Customer words", title:"In their words", hook:(/^["“]/.test(q) ? q : "\"" + q + "\"") + " [Say thanks, name the job if you may.]", body:(/^["“]/.test(q) ? q : "\"" + q + "\"") + " [Say thanks, name the job if you may.]" };
    }
    if(kind === "season"){
      if(k === "yt") return { f:"Video", p:"Ahead of the season", title:"Before " + q + ": what to do now", hook:"Before " + q + ", do this.",
        body:"Outline\n1. Say what is coming: " + q + "\n2. The three things to do before it: [one], [two], [three]\n3. Show each one\n4. What happens if you wait: [real example]\n5. " + c.cta };
      if(reel) return { f:vid, p:"Ahead of the season", title:"Before " + q, hook:"Before " + q + ", do this.",
        body:"(20s)\n0:00 The line above\n0:04 Thing one: [what to do]\n0:10 Thing two: [what to do]\n0:16 " + c.cta };
      if(k === "li") return { f:"Text post", p:"Ahead of the season", title:"Before " + q, hook:"Before " + q + ", here is what we tell " + c.aud + ".",
        body:"Before " + q + ", here is what we tell " + c.aud + ".\n\n1. [One]\n2. [Two]\n3. [Three]\n\n" + c.cta };
      return { f:"Post", p:"Ahead of the season", title:"Before " + q, hook:"Before " + q + ": [the one thing to do now].", body:"Before " + q + ": [the one thing to do now]." };
    }
    // price_real
    var pr = c.price || "[low] to [high]";
    if(k === "yt") return { f:"Video", p:"Pricing", title:"What " + c.offer + " " + c.cv + ", and why", hook:"Here is the real range: " + pr + ".",
      body:"Outline\n1. The range: " + pr + "\n2. The three things that move the price: [one], [two], [three]\n3. A worked example with real figures\n4. What is not included\n5. How to get a quote\n6. " + c.cta };
    if(reel) return { f:k === "ig" ? "Carousel" : "Short video", p:"Pricing", title:"What " + c.offer + " " + c.cv + "", hook:"The real range: " + pr + ".",
      body:(k === "ig" ? "Slide 1: What " + c.offer + " " + c.cv + "\nSlide 2: " + pr + "\nSlides 3 to 5: what moves the price\nSlide 6: " + c.cta : "(20s)\n0:00 The line above\n0:03 Say the range: " + pr + "\n0:12 Name what moves it: [one], [two]\n0:18 " + c.cta) };
    if(k === "li") return { f:"Text post", p:"Pricing", title:"What " + c.offer + " " + c.cv + "", hook:"People ask what " + c.offer + " " + c.cv + ". " + pr + ".",
      body:"What " + c.offer + " " + c.cv + ": " + pr + ".\n\nThe three things that move the price:\n1. [one]\n2. [two]\n3. [three]\n\nA recent example: [real job, with permission].\n\n" + c.cta };
    return { f:"Post", p:"Pricing", title:"What it costs", hook:cap(c.offer) + " " + c.cv + " " + pr + ". The price moves with [factor].", body:cap(c.offer) + " " + c.cv + " " + pr + ". The price moves with [factor]." };
  }
  var EXTRA = { myth:1, notfor_real:1, price_real:1, story:1, process:1, words:1, season:1 };

  function hashtags(c, platform){
    if(platform !== "ig" && platform !== "tt") return [];
    var base = c.topics.concat([c.ind, c.co]); if(c.place) base.splice(1, 0, c.place + " " + c.ind);
    var seen = {}, out = [];
    base.forEach(function(s){ var t = tagify(s); if(t.length > 2 && !seen[t.toLowerCase()]){ seen[t.toLowerCase()] = 1; out.push(t); } });
    return out.slice(0, platform === "ig" ? 5 : 3);
  }

  function angles(profile, rnd){
    var out = [];
    lines(profile.questions).forEach(function(t){ out.push(["question", t]); });
    lines(profile.problems).forEach(function(t){ out.push(["problem", t]); });
    lines(profile.proof).forEach(function(t){ out.push(["proof", t]); });
    lines(profile.different).forEach(function(t){ out.push(["different", t]); });
    lines(profile.myths).forEach(function(t){ out.push(["myth", t]); });
    lines(profile.notfor).forEach(function(t){ out.push(["notfor_real", t]); });
    lines(profile.story).slice(0,1).forEach(function(t){ out.push(["story", t.length > 140 ? t.slice(0,140).replace(/\s+\S*$/, "") : t]); });
    lines(profile.process).slice(0,3).forEach(function(t){ out.push(["process", t]); });
    lines(profile.words).forEach(function(t){ out.push(["words", t]); });
    if((profile.seasons || "").trim()) out.push(["season", profile.seasons.trim()]);
    if((profile.price || "").trim()) out.push(["price_real", ""]);
    out = shuffle(out, rnd);
    var gen = [["included",""],["day",""]];
    if(!lines(profile.notfor).length) gen.push(["notfor",""]);
    if(!(profile.price || "").trim()) gen.push(["price",""]);
    var generic = shuffle(gen, rnd);
    return { real: out, generic: generic };
  }

  /* generateLocal(profile, seed, perPlatform) -> ideas built from the customer's own words */
  function generateLocal(profile, seed, perPlatform){
    var c = ctx(profile), out = [], seenIds = {};
    var enabled = Object.keys(PLATFORMS).filter(function(k){ return profile.platforms && profile.platforms[k] && profile.platforms[k].on; });
    enabled.forEach(function(k, pi){
      var rnd = mulberry32((seed * 7919 + pi * 104729) >>> 0);
      var a = angles(profile, rnd);
      // different platforms start at different angles so the same question is not on every channel
      var pool = a.real.slice(pi % Math.max(1, a.real.length)).concat(a.real.slice(0, pi % Math.max(1, a.real.length))).concat(a.generic);
      for(var i = 0; i < Math.min(perPlatform, pool.length); i++){
        var kd = pool[i][0], item = EXTRA[kd] ? X(k, kd, pool[i][1], c) : R[k](kd, pool[i][1], c);
        if(c.price){ ["hook","body","title"].forEach(function(f){ item[f] = item[f].replace(/\[low\] to \[high\]|\[your typical range\]/g, c.price); }); }
        if((kd === "question" || kd === "problem" || kd === "proof" || kd === "different") && rnd() < 0.75){
          var qq = trimEnd(pool[i][1]), hv = {
            question:["Asked this week: \"" + qq + "?\"", "The honest answer to \"" + qq + "?\"", qq + "? Here is what we tell everyone."],
            problem:["\"" + qq + ".\" If that's you, read this.", "Heard it again today: \"" + qq + ".\"", "You're not the only one who says \"" + qq + ".\""],
            proof:[qq + ". Here is how.", "What happened: " + qq + ".", qq + ". It did not go to plan at first."],
            different:["We do this differently: " + qq + ".", "Why we " + qq.charAt(0).toLowerCase() + qq.slice(1) + ", when others don't.", "Not every " + c.ind + " business does this: " + qq + "."]
          }[kd];
          if(k === "li" || k === "x") item.hook = hv[Math.floor(rnd() * hv.length)];
        }
        if(c.face && /^Nobody/.test(c.face)){ ["hook","body","title"].forEach(function(f){ item[f] = item[f].replace(/to camera/g, "as a voiceover").replace(/On camera/g, "On screen"); }); }
        if(profile.avoid && bannedIn([item.title, item.hook, item.body].join(" "), profile.avoid)) continue;
        var it = { platform:k, format:item.f, pillar:item.p, title:item.title, hook:item.hook, body:item.body, tags:hashtags(c, k), slot:PLATFORMS[k].slot, source:"template" };
        it.id = hash(k + "|" + it.title + "|" + it.hook);
        if(!seenIds[it.id]){ seenIds[it.id] = 1; out.push(it); }
      }
    });
    return out;
  }

  function richness(profile){
    return lines(profile.questions).length + lines(profile.problems).length + lines(profile.proof).length + lines(profile.different).length + lines(profile.myths).length + lines(profile.notfor).length + lines(profile.words).length + lines(profile.process).length + lines(profile.story).length;
  }

  // ---------- AI path ----------
  var GUIDE = {
    yt: "YouTube video ideas. Fields: title (under 65 characters, a plain promise or a real question), hook (what is said in the first 15 seconds), body (outline in 4 to 6 numbered lines saying what to say AND what to show on screen, then one line starting 'Thumbnail:').",
    ig: "Instagram Reels or Carousels. Fields: title, hook (the first line on screen), body (for a Reel: a timed shot list, for a Carousel: the text for each slide, then a 'Caption:' line). tags: 4 or 5 specific hashtags.",
    li: "LinkedIn text posts or polls. Fields: title, hook (the first line, which must make sense alone), body (the full post, 500 to 1000 characters, short paragraphs, first person plural, ends with one plain ask). No more than 2 hashtags inside the body.",
    x:  "X posts or threads. Fields: title, hook (the first post, under 270 characters), body (the first post plus the rest of the thread as 'Post 2:', 'Post 3:' and so on, or the follow-up reply).",
    tt: "TikTok short videos. Fields: title, hook (the first spoken line), body (a timed script under 30 seconds saying what to say and what to show). tags: 3 hashtags."
  };

  function buildPrompt(profile, platform, n, avoid){
    var c = ctx(profile), P = PLATFORMS[platform];
    var L = function(label, s){ var v = lines(s); return v.length ? label + ":\n- " + v.join("\n- ") : ""; };
    var company = [
      "Company: " + c.co, "Field: " + c.ind, "Customers: " + c.aud, "What they sell: " + c.offer,
      profile.website ? "Website: " + profile.website : "",
      "Main goal: " + (profile.goal || "Grow my audience"), "Tone of voice: " + (profile.tone || "Friendly"),
      c.topics.length ? "Topics: " + c.topics.join(", ") : "",
      L("Real questions customers ask", profile.questions), L("Real problems customers describe", profile.problems),
      L("Real results and stories", profile.proof), L("What the company does differently", profile.different),
      L("Myths customers believe that the company wants to correct", profile.myths), L("Who the offer is NOT for", profile.notfor),
      profile.price ? "Typical price: " + profile.price : "",
      c.place ? "Location: " + c.place : "", c.face ? "Who can be on camera: " + c.face : "",
      c.season ? "Busy season or upcoming: " + c.season : "",
      L("Real customer words (quote only these, never invent)", profile.words), L("How a job goes, step by step", profile.process),
      profile.story ? "Why the company started: " + profile.story.replace(/\n+/g, " ") : ""
    ].filter(Boolean).join("\n");
    var avoidWords = BANNED.slice(0, 18).concat(splitList(profile.avoid)).join(", ");
    return "You write social media ideas for a small company. Write " + n + " ideas for " + P.name + " only.\n\n" +
      "COMPANY\n" + company + "\n\n" +
      "FORMAT FOR " + P.name.toUpperCase() + "\n" + GUIDE[platform] + "\n\n" +
      "RULES\n" +
      "1. Every idea must be about something specific to THIS company. If an idea could be posted by any company, throw it away.\n" +
      "2. Start from the real questions, problems, results and differences above whenever they exist. Use the customers' own words.\n" +
      "3. Plain, concrete language. Short sentences. Say what to film, what to say, what to show.\n" +
      "4. Never invent facts, numbers, customer names or quotes. For anything only the company knows, write a [bracketed placeholder] such as [your real number].\n" +
      "5. Do not use these words or anything like them: " + avoidWords + ". No hype, no 'secrets', no 'hacks', no 'mistakes everyone makes', no 'in today's world'.\n" +
      "6. Each idea must take a different angle from the others. Vary the formats.\n" +
      "7. Match the tone of voice. Do not use emojis unless the tone is Playful.\n" +
      (avoid && avoid.length ? "8. Do NOT repeat or closely echo these earlier ideas:\n- " + avoid.slice(0, 20).join("\n- ") + "\n" : "") +
      "\nReturn ONLY JSON, no other text, shaped exactly like this:\n" +
      '{"ideas":[{"format":"","pillar":"a 2 to 3 word label for the angle","title":"","hook":"","body":"","tags":[]}]}';
  }

  function extractJSON(text){
    var s = String(text || "");
    var a = s.indexOf("{"), b = s.lastIndexOf("}");
    if(a < 0 || b <= a) throw new Error("no json");
    return JSON.parse(s.slice(a, b + 1));
  }

  /* parseAI(text, platform, profile) -> validated ideas; buzzword ideas are dropped */
  function parseAI(text, platform, profile){
    var data = typeof text === "string" ? extractJSON(text) : text;
    var list = (data && data.ideas) || [];
    var out = [], dropped = 0;
    list.forEach(function(i){
      if(!i || !i.title || !i.body) return;
      var joined = [i.title, i.hook, i.body].join(" ");
      if(bannedIn(joined, profile && profile.avoid)){ dropped++; return; }
      var it = {
        platform: platform, format: String(i.format || ""), pillar: String(i.pillar || ""),
        title: String(i.title), hook: String(i.hook || ""), body: String(i.body), why: String(i.why || ""),
        tags: Array.isArray(i.tags) ? i.tags.slice(0, 6).map(String) : [], slot: PLATFORMS[platform].slot, source: "ai"
      };
      it.id = hash(platform + "|" + it.title + "|" + it.hook + "|" + Date.now() + Math.random());
      out.push(it);
    });
    out.dropped = dropped;
    return out;
  }

  root.Cadenzra = {
    PLATFORMS: PLATFORMS, BANNED: BANNED, hash: hash, splitList: splitList, lines: lines,
    generateLocal: generateLocal, richness: richness, buildPrompt: buildPrompt, parseAI: parseAI, bannedIn: bannedIn
  };
})(window);
