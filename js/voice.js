/* Cadenzra voice reader: reads a person's past posts and works out how they write,
   what they have already said, and which posts did best. Everything runs in the browser. */
(function(root){
  "use strict";

  var STOP = ("a,an,the,and,or,but,if,so,of,to,in,on,at,for,with,from,by,as,is,are,was,were,be,been,it,its,this,that,these,those,i,we,you,they,he,she," +
    "my,our,your,their,me,us,them,not,no,do,does,did,have,has,had,will,would,can,could,just,get,got,than,then,when,what,which,who,how,why,all,any,one," +
    "more,most,very,about,into,out,up,down,over,here,there,also,too,still,even,only,every,again,really,like,make,made,need,want,know,see,say,said,new,got,going").split(",");
  var stopSet = {}; STOP.forEach(function(w){ stopSet[w] = 1; });

  function words(s){ return String(s || "").toLowerCase().match(/[a-z0-9']+/g) || []; }
  function stem(w){
    w = w.replace(/'s$/, "");
    if(w.length > 5 && /ing$/.test(w)) return w.slice(0, -3);
    if(w.length > 4 && /ed$/.test(w)) return w.slice(0, -2);
    if(w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
    return w;
  }
  function content(s){ return words(s).filter(function(w){ return w.length > 2 && !stopSet[w]; }).map(stem); }
  function sentences(t){
    var m = String(t || "").replace(/\s+/g, " ").trim().match(/[^.!?]+[.!?]+["')\]]*|[^.!?]+$/g) || [];
    return m.map(function(x){ return x.trim(); }).filter(Boolean);
  }
  var emojiRe; try{ emojiRe = new RegExp("\\p{Extended_Pictographic}", "u"); }catch(e){ emojiRe = /[☀-➿]|[\uD83C-\uD83E][\uDC00-\uDFFF]/; }
  function hash(str){ var h = 2166136261; for(var i = 0; i < str.length; i++){ h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

  /* Split pasted text into separate posts. Posts can be separated by a line of --- or by blank lines. */
  function parsePosts(raw){
    var t = String(raw || "").replace(/\r\n?/g, "\n").trim();
    if(!t) return [];
    var parts;
    if(/^\s*(-{3,}|={3,}|\*{3,})\s*$/m.test(t)) parts = t.split(/\n\s*(?:-{3,}|={3,}|\*{3,})\s*\n/);
    else if(/\n\s*\n\s*\n/.test(t)) parts = t.split(/\n\s*\n\s*\n+/);
    else {
      var blocks = t.split(/\n\s*\n/);
      // single blank lines: if blocks are long it's one post per block, if they're short lines treat each line as a post
      parts = blocks.length > 1 ? blocks : t.split(/\n/);
    }
    var seen = {}, out = [];
    parts.forEach(function(p){
      p = p.trim(); if(p.length < 25) return;
      var id = hash(p.toLowerCase()); if(seen[id]) return; seen[id] = 1;
      out.push({ id: id, text: p.slice(0, 2500), words: words(p).length });
    });
    return out.slice(0, 40);
  }

  function median(a){ if(!a.length) return 0; var s = a.slice().sort(function(x, y){ return x - y; }); return s[Math.floor(s.length / 2)]; }

  /* analyze(posts) -> measurements + plain-language summary lines */
  function analyze(posts){
    var n = posts.length; if(!n) return null;
    var wc = posts.map(function(p){ return p.words; });
    var sum = wc.reduce(function(a, b){ return a + b; }, 0);
    var emoji = 0, excl = 0, qopen = 0, hashN = 0, we = 0, I = 0, you = 0, paras = 0, shortLines = 0, sentN = 0, sentW = 0, tagCount = {};
    var openers = [], closers = {}, wordCount = {};
    posts.forEach(function(p){
      var t = p.text;
      if(emojiRe.test(t)) emoji++;
      if(/!/.test(t)) excl++;
      var ss = sentences(t);
      if(ss.length){
        if(/\?$/.test(ss[0])) qopen++;
        openers.push(ss[0]);
        var last = ss[ss.length - 1].replace(/#\w+/g, "").trim();
        if(last.length > 8 && last.length < 140){ var key = last.toLowerCase().replace(/[^a-z ]/g, "").split(" ").slice(0, 4).join(" "); if(key){ closers[key] = closers[key] || { n:0, text:last }; closers[key].n++; } }
      }
      ss.forEach(function(s){ sentN++; sentW += words(s).length; });
      var tags = t.match(/#[A-Za-z0-9_]+/g) || []; hashN += tags.length; tags.forEach(function(h){ tagCount[h] = (tagCount[h] || 0) + 1; });
      var low = " " + words(t).join(" ") + " ";
      we += (low.match(/ (we|our|us|we're|we've) /g) || []).length;
      I += (low.match(/ (i|my|me|i'm|i've) /g) || []).length;
      you += (low.match(/ (you|your|you're) /g) || []).length;
      var blocks = t.split(/\n\s*\n/).length; paras += blocks;
      shortLines += t.split(/\n/).filter(function(l){ return l.trim() && words(l).length <= 8; }).length;
      content(t.replace(/#\w+/g, "")).forEach(function(w){ wordCount[w] = (wordCount[w] || 0) + 1; });
    });
    var topWords = Object.keys(wordCount).filter(function(w){ return wordCount[w] >= 2 && w.length > 3; }).sort(function(a, b){ return wordCount[b] - wordCount[a]; }).slice(0, 8);
    var topTags = Object.keys(tagCount).sort(function(a, b){ return tagCount[b] - tagCount[a]; }).slice(0, 5);
    var cta = null; Object.keys(closers).forEach(function(k){ if(closers[k].n >= 2 && (!cta || closers[k].n > cta.n)) cta = closers[k]; });
    var avg = Math.round(sum / n);
    var v = {
      n: n, avgWords: avg, medianWords: median(wc), avgSentence: sentN ? Math.round(sentW / sentN) : 0,
      emojiRate: emoji / n, exclRate: excl / n, qOpenRate: qopen / n, hashAvg: hashN / n, tags: topTags,
      pov: I > we * 1.3 ? "I" : (we > 0 ? "we" : (I > 0 ? "I" : "we")), youHeavy: you > (we + I),
      parasAvg: paras / n, choppy: shortLines / Math.max(1, n) > 2.5, cta: cta ? cta.text : "", words: topWords, openers: openers.slice(0, 6),
      length: avg < 40 ? "short" : (avg > 110 ? "long" : "medium")
    };
    v.summary = describe(v);
    return v;
  }

  function pct(x){ return Math.round(x * 100); }
  function describe(v){
    var l = [];
    l.push("You write " + v.length + " posts: about " + v.avgWords + " words each, in sentences of about " + v.avgSentence + " words.");
    l.push("You mostly say \"" + (v.pov === "I" ? "I" : "we") + "\"" + (v.youHeavy ? " and talk straight to \"you\"" : "") + ".");
    if(v.qOpenRate >= 0.25) l.push("You open with a question in " + Math.max(1, Math.round(v.qOpenRate * v.n)) + " of " + v.n + " posts.");
    l.push(v.emojiRate >= 0.5 ? "You use emojis often." : (v.emojiRate > 0.1 ? "You use emojis now and then." : "You almost never use emojis."));
    if(v.hashAvg >= 1) l.push("You add about " + Math.round(v.hashAvg) + " hashtag" + (Math.round(v.hashAvg) === 1 ? "" : "s") + " a post" + (v.tags.length ? ", often " + v.tags.slice(0, 3).join(" ") : "") + ".");
    else l.push("You rarely use hashtags.");
    if(v.exclRate >= 0.5) l.push("You like exclamation marks.");
    if(v.cta) l.push("You often sign off with: \"" + v.cta + "\"");
    if(v.words.length) l.push("Words you come back to: " + v.words.slice(0, 5).join(", ") + ".");
    return l;
  }

  /* How much of `text` has already been said in `posts`? Returns {score 0..1, post}. */
  function coverage(text, posts){
    var a = {}, an = 0;
    content(text).forEach(function(w){ if(!a[w]){ a[w] = 1; an++; } });
    if(an < 3) return { score:0, post:null };
    var best = 0, bestPost = null;
    posts.forEach(function(p){
      var b = {}; content(p.text).forEach(function(w){ b[w] = 1; });
      var hit = 0; Object.keys(a).forEach(function(w){ if(b[w]) hit++; });
      var s = hit / an;
      if(s > best){ best = s; bestPost = p; }
    });
    return { score: best, post: bestPost };
  }

  function snippet(t, n){ t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "") + "…" : t; }

  root.CadenzraVoice = { parsePosts: parsePosts, analyze: analyze, coverage: coverage, sentences: sentences, content: content, words: words, snippet: snippet, hash: hash };
})(window);
