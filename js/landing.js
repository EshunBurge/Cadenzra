/* Cadenzra landing: black stars, a beat you can make, a week that plays like a sequence */
(function(){
  "use strict";
  var $ = function(id){ return document.getElementById(id); };
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var body = document.body;

  // ---------- drum sounds (only after the visitor presses a pad) ----------
  var ac = null, master = null;
  function ensureAudio(){
    if(ac) return ac;
    try{ var AC = window.AudioContext || window.webkitAudioContext; ac = new AC(); master = ac.createGain(); master.gain.value = 0.8; master.connect(ac.destination); }catch(e){ ac = null; }
    return ac;
  }
  var noiseBuf = null;
  function noise(){
    if(noiseBuf) return noiseBuf;
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    var d = noiseBuf.getChannelData(0); for(var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function hit(kind, vel){
    if(!ensureAudio()) return;
    if(ac.state === "suspended") ac.resume();
    var t = ac.currentTime, g = ac.createGain(), v = vel || 1;
    g.connect(master);
    if(kind === "kick"){
      var o = ac.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(0.95 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4); o.connect(g); o.start(t); o.stop(t + 0.42);
    } else if(kind === "snare"){
      var n = ac.createBufferSource(); n.buffer = noise(); var f = ac.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 1400;
      g.gain.setValueAtTime(0.5 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2); n.connect(f); f.connect(g); n.start(t); n.stop(t + 0.22);
      var o2 = ac.createOscillator(); o2.type = "triangle"; o2.frequency.setValueAtTime(220, t); o2.frequency.exponentialRampToValueAtTime(120, t + 0.1);
      var g2 = ac.createGain(); g2.gain.setValueAtTime(0.35 * v, t); g2.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o2.connect(g2); g2.connect(master); o2.start(t); o2.stop(t + 0.14);
    } else {
      var n3 = ac.createBufferSource(); n3.buffer = noise(); var f3 = ac.createBiquadFilter(); f3.type = "highpass"; f3.frequency.value = 7000;
      g.gain.setValueAtTime(0.22 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05); n3.connect(f3); f3.connect(g); n3.start(t); n3.stop(t + 0.06);
    }
  }

  var soundOn = false;

  // ---------- intro: the wordmark draws itself, then the page opens ----------
  var intro = $("intro");
  function markEntered(){ body.classList.remove("locked"); body.classList.add("entered"); startReveals(); }
  var entered = false;
  function enter(){
    if(entered) return; entered = true;
    intro.classList.add("gone");
    try{ sessionStorage.setItem("cz_entered", "5"); }catch(e){}
    setTimeout(function(){ intro.style.display = "none"; }, 1000);
    markEntered();
  }
  var seen = false; try{ seen = sessionStorage.getItem("cz_entered") === "5"; }catch(e){}
  intro.addEventListener("click", enter);
  if(!seen && !location.hash) setTimeout(enter, reduce ? 300 : 3000);

  // ---------- split headings ----------
  document.querySelectorAll("h2.split").forEach(function(h2){
    var out = [], i = 0;
    function word(text, isEm){
      var w = document.createElement("span"); w.className = "w";
      var s = document.createElement("span"); s.style.setProperty("--i", i++);
      if(isEm){ var em = document.createElement("em"); em.textContent = text; s.appendChild(em); } else s.textContent = text;
      w.appendChild(s); return w;
    }
    Array.prototype.slice.call(h2.childNodes).forEach(function(n){
      var em = n.nodeType === 1 && n.tagName === "EM";
      if(n.nodeType !== 3 && !em) return;
      n.textContent.split(/(\s+)/).forEach(function(t){ if(!t) return; if(/^\s+$/.test(t)) out.push(document.createTextNode(" ")); else out.push(word(t, em)); });
    });
    h2.textContent = ""; out.forEach(function(n){ h2.appendChild(n); });
  });

  // ---------- reveals, nav highlight, typed demo ----------
  var typedStarted = false;
  function typeIt(){
    if(typedStarted) return; typedStarted = true;
    var el = $("typed"), txt = "Do you charge for quotes?", i = 0;
    if(reduce){ el.textContent = txt; return; }
    (function step(){ el.textContent = txt.slice(0, ++i); if(i < txt.length) setTimeout(step, 70); })();
  }
  var started = false;
  function startReveals(){
    if(started) return; started = true;
    var items = document.querySelectorAll(".reveal, .split");
    if(!("IntersectionObserver" in window)){ items.forEach(function(el){ el.classList.add("in"); }); return; }
    var io = new IntersectionObserver(function(entries){ entries.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add("in"); io.unobserve(en.target); } }); }, {threshold:0.15});
    items.forEach(function(el){ io.observe(el); });
    var links = document.querySelectorAll(".nav-top a[href^='#']");
    var so = new IntersectionObserver(function(entries){ entries.forEach(function(en){ if(en.isIntersecting){ links.forEach(function(a){ a.classList.toggle("on", a.getAttribute("href") === "#" + en.target.id); }); } }); }, {rootMargin:"-45% 0px -50% 0px"});
    document.querySelectorAll("section.block[id]").forEach(function(s){ so.observe(s); });
  }
  if(seen || location.hash){ intro.style.display = "none"; markEntered(); }

  // ---------- the week: each day is a pad that plays in turn ----------
  var days = Array.prototype.slice.call(document.querySelectorAll("#weekkeys .day")), wk = $("weekkeys"), ph = -1;
  var DAYHIT = ["kick","hat","snare","hat","kick"];
  if(!reduce) setInterval(function(){
    var r = wk.getBoundingClientRect(); if(r.bottom < 0 || r.top > innerHeight) return;
    ph = (ph + 1) % 5;
    days.forEach(function(g, i){ g.classList.toggle("lit", i === ph); });
    if(soundOn) hit(DAYHIT[ph], 1);
  }, 1100);
  var NOTES = [];
  // anatomy card: each part is highlighted in turn
  var al = [].slice.call(document.querySelectorAll("#anatlist li")), ar = [].slice.call(document.querySelectorAll("#anatcard .ac-row")), ai = 0, abox = $("anatcard");
  function anat(i){ al.forEach(function(e, k){ e.classList.toggle("hl", k === i); }); ar.forEach(function(e, k){ e.classList.toggle("hl", k === i); }); }
  al.forEach(function(e, k){ e.addEventListener("mouseenter", function(){ ai = k; anat(k); }); });
  setInterval(function(){ if(!abox) return; var r = abox.getBoundingClientRect(); if(r.bottom < 0 || r.top > innerHeight) return; ai = (ai + 1) % al.length; anat(ai); }, 2600);
  // words to avoid get struck out in turn
  var vw = [].slice.call(document.querySelectorAll("#vwords span")), vbox = $("vwords"), vi = 0;
  setInterval(function(){ if(!vbox) return; var r = vbox.getBoundingClientRect(); if(r.bottom < 0 || r.top > innerHeight) return; if(vi < vw.length) vw[vi++].classList.add("x"); else { vw.forEach(function(e){ e.classList.remove("x"); }); vi = 0; } }, 700);

  // ---------- starfield (fixed, scroll-linked) ----------
  var cv = $("stars"), ctx = cv.getContext("2d");
  var w = 0, h = 0, dpr = 1, stars = [], mx = 0.5, my = 0.5, sy = 0, shoot = null, nextShoot = 2500;
  function mkStars(){
    stars = []; var n = w < 700 ? 10 : 18, i;
    for(i = 0; i < n; i++){
      var big = false;
      stars.push({ x:Math.random(), y:Math.random() * 1.2, r:3 + Math.random() * 7,
        rot:Math.random() * 6.28, spin:(Math.random() - 0.5) * 0.004, depth:0.15 + Math.random() * 1.1,
        glow:false, pink:Math.random() < 0.18, tw:Math.random() * 6.28, hit:0, bright:Math.random() < 0.5 });
    }
    for(i = 0; i < 0; i++) stars.push({ bokeh:true, x:Math.random(), y:Math.random() * 1.2, r:12 + Math.random() * 34, depth:0.3 + Math.random(), tw:Math.random() * 6.28 });
  }
  function resize(){
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = innerWidth; h = innerHeight; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr,0,0,dpr,0,0);
    if(!stars.length) mkStars();
  }
  function starPath(x, y, r, rot){
    ctx.beginPath();
    for(var i = 0; i < 10; i++){ var a = rot + i * Math.PI / 5 - Math.PI / 2, rr = i % 2 ? r * 0.42 : r; ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath();
  }
  function draw(t, dt){
    ctx.clearRect(0, 0, w, h);
    var pulse = 0;
    var hero = Math.max(0, 1 - sy / (h * 0.9)), base = 0.55 + 0.45 * hero;   // quieter once you leave the hero
    stars.forEach(function(s){
      var span = h * 1.3;
      var py = (s.y * span) % span - h * 0.1;
      var px = s.x * w;
      if(s.bokeh){
        var g = ctx.createRadialGradient(px, py, 0, px, py, s.r), a = (0.09 + 0.07 * 0.3) * (0.5 + 0.5 * base);
        g.addColorStop(0, "rgba(255,255,255," + a + ")"); g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, s.r, 0, 6.283); ctx.fill(); return;
      }
            s.hit *= 0.93;
      var tw = 0.8, light = s.bright ? 238 : 150;
      var alpha = Math.min(1, ((s.bright ? 0.7 : 0.38) * tw + pulse) * base + s.hit);
      if(Math.abs(px - w / 2) < w * 0.32 && py > h * 0.18 && py < h * 0.9 && hero > 0.5) alpha *= 0.3;
      var r = s.r * (1 + s.hit * 0.5);
      if(s.glow || s.hit > 0.05){ ctx.shadowColor = s.pink ? "rgba(255,92,168," + (0.6 + s.hit) + ")" : "rgba(255,255,255," + (0.5 + s.hit) + ")"; ctx.shadowBlur = 18 + s.hit * 40; }
      ctx.fillStyle = s.pink ? "rgba(255,110,176," + alpha.toFixed(3) + ")" : "rgba(" + light + "," + light + "," + (light - 4) + "," + alpha.toFixed(3) + ")";
      starPath(px, py, r, s.rot); ctx.fill(); ctx.shadowBlur = 0;
      s._px = px; s._py = py;
    });
    // shooting star
    nextShoot -= dt;
    if(false){ shoot = { x:Math.random() * w * 0.7 + w * 0.2, y:Math.random() * h * 0.35, life:0 }; nextShoot = 5000 + Math.random() * 5000; }
    if(shoot){
      shoot.life += dt / 900; var k = shoot.life, hx = shoot.x + k * 380, hy = shoot.y + k * 190;
      var gr = ctx.createLinearGradient(hx, hy, hx - 160, hy - 80); gr.addColorStop(0, "rgba(255,255,255," + (0.9 * (1 - k)) + ")"); gr.addColorStop(1, "rgba(255,255,255,0)");
      ctx.strokeStyle = gr; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - 160, hy - 80); ctx.stroke();
      if(k >= 1) shoot = null;
    }
  }
  // ---------- scroll: the wordmark becomes a star and shoots away ----------
  var tx = 0, ty = 0, prog = $("prog"), last = 0, gx = 0, gy = 0, tgx = 0, tgy = 0, glow = $("glow");

  /* the stage: hero + musicians, driven by scroll */
  var pv = $("playvid"), pw = $("play"), pl = $("playline"), chaps = [].slice.call(document.querySelectorAll(".chap")), pcur = 0, bcur = 0, plast = -1;
  var hword = $("hword"), hcue = $("hcue"), shooter = $("shooter"), trail = shooter.querySelector(".trail"), starSvg = shooter.querySelector(".starsvg");
  function sm(x){ x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function playScroll(t){
    if(!pv || !pw || !pv.duration) return;
    var r = pw.getBoundingClientRect(), span = pw.offsetHeight - innerHeight;
    var p = Math.max(0, Math.min(1, -r.top / Math.max(1, span)));
    var P0 = 0.2, idle = reduce ? 0 : (0.5 - 0.5 * Math.cos((t || 0) / 1500 * Math.PI)) * 1.5 * (1 - Math.min(1, p / P0));
    var base = Math.max(0, (p - P0) / (0.97 - P0) * pv.duration);
    var target = Math.max(0, Math.min(pv.duration - 0.04, base + idle));
    pcur += (target - pcur) * 0.14; bcur += (base - bcur) * 0.14;
    if(Math.abs(pcur - plast) > 0.012){ try{ pv.currentTime = pcur; }catch(e){} plast = pcur; }
    pl.style.transform = "scaleX(" + p.toFixed(4) + ")";
    // wordmark becomes a star and shoots off
    var q = Math.min(1, p / P0), cx = innerWidth / 2, cy = innerHeight / 2;
    var t2 = sm((q - 0.12) / 0.43);
    hword.style.transform = "translate(-50%,-50%) scale(" + (1 - 0.8 * t2).toFixed(3) + ")";
    hword.style.opacity = (1 - sm((q - 0.28) / 0.25)).toFixed(3);
    hword.style.filter = t2 ? "blur(" + (t2 * 6).toFixed(1) + "px)" : "";
    var appear = sm((q - 0.3) / 0.25), fly = sm((q - 0.55) / 0.45), fly2 = fly * fly;
    var dx = fly2 * (innerWidth * 0.75), dy = -fly2 * (innerHeight * 0.6), size = 34 + appear * 56 * (1 - 0.4 * fly);
    shooter.style.opacity = (appear * (1 - sm((fly - 0.7) / 0.3))).toFixed(3);
    shooter.style.transform = "translate(" + (cx + dx - size / 2).toFixed(1) + "px," + (cy + dy - size / 2).toFixed(1) + "px)";
    starSvg.style.transform = "rotate(" + (q * 300).toFixed(1) + "deg)";
    shooter.style.width = shooter.style.height = size.toFixed(1) + "px";
    shooter.style.setProperty("--trail", (fly * Math.min(innerWidth, 900) * 0.9).toFixed(1) + "px");
    shooter.style.setProperty("--ang", Math.atan2(-innerHeight * 0.6, innerWidth * 0.75) + "rad");
    hcue.style.opacity = (1 - sm(p / 0.03)).toFixed(3);
    chaps.forEach(function(c){
      var a = parseFloat(c.getAttribute("data-a")), b = parseFloat(c.getAttribute("data-b")), ff = 0.4;
      var inn = Math.max(0, Math.min(1, (bcur - a) / ff)), out = Math.max(0, Math.min(1, (b - bcur) / ff));
      var o = Math.min(inn, out); o = o * o * (3 - 2 * o);
      var vis = (r.bottom > 0 && r.top < innerHeight) ? o : 0;
      c.style.opacity = vis.toFixed(3);
      var dy = (1 - inn) * 26 - (1 - out) * 18;
      c.style.transform = (innerWidth > 820 ? "translateY(calc(-50% + " + dy.toFixed(1) + "px))" : "translateY(" + dy.toFixed(1) + "px)");
      c.classList.toggle("on", o > 0.5);
    });
  }
  if(pv){ pv.addEventListener("loadedmetadata", function(){ plast = -1; }); try{ pv.load(); }catch(e){} }

  /* horizontal story of the four parts */
  var pr = $("parts"), ptrack = $("partstrack"), pcards = [].slice.call(document.querySelectorAll(".pc"));
  function partsScroll(){
    if(!pr) return;
    var r = pr.getBoundingClientRect(), span = pr.offsetHeight - innerHeight;
    var p = Math.max(0, Math.min(1, -r.top / Math.max(1, span))), max = Math.max(0, ptrack.scrollWidth - innerWidth);
    ptrack.style.transform = "translate3d(" + (-p * max).toFixed(1) + "px,0,0)";
    pcards.forEach(function(c){
      var b = c.getBoundingClientRect(), mid = b.left + b.width / 2, d = (mid - innerWidth / 2) / innerWidth;
      c.style.setProperty("--px", (d * -60).toFixed(1) + "px");
      c.classList.toggle("act", Math.abs(d) < 0.22);
    });
  }
  /* spotlight that follows the pointer on the cards */
  document.addEventListener("pointermove", function(e){
    var el = e.target.closest && e.target.closest(".pc, .anat-card, .stp, .how-panel"); if(!el) return;
    var b = el.getBoundingClientRect(); el.style.setProperty("--mx", (e.clientX - b.left) + "px"); el.style.setProperty("--my", (e.clientY - b.top) + "px");
  });

  /* statement: words light up as you scroll */
  var sayEl = $("saytext"), sayWords = [], sayBox = $("say");
  if(sayEl){
    var out = [];
    [].slice.call(sayEl.childNodes).forEach(function(n){
      if(n.nodeType === 3) n.textContent.split(/\s+/).filter(Boolean).forEach(function(w){ var s = document.createElement("span"); s.className = "sw"; s.textContent = w; out.push(s); });
      else { n.classList.add("sw"); out.push(n); }
    });
    sayEl.textContent = "";
    out.forEach(function(e, i){ sayEl.appendChild(e); sayEl.appendChild(document.createTextNode(" ")); sayWords.push(e); });
  }
  function sayScroll(){
    if(!sayBox) return;
    var r = sayBox.getBoundingClientRect(), span = sayBox.offsetHeight - innerHeight;
    var p = Math.max(0, Math.min(1, -r.top / Math.max(1, span))), n = sayWords.length, lit = p * 1.25 * n;
    sayWords.forEach(function(e, i){ e.style.opacity = (0.14 + 0.86 * Math.max(0, Math.min(1, lit - i))).toFixed(3); });
  }

  /* how it works: one panel, three states */
  var howEl = $("how"), howLis = [].slice.call(document.querySelectorAll("#howsteps li")), howPs = [].slice.call(document.querySelectorAll(".how-panel .hp")), howI = -1;
  function howScroll(){
    if(!howEl) return;
    var r = howEl.getBoundingClientRect(), span = howEl.offsetHeight - innerHeight;
    var p = Math.max(0, Math.min(0.999, -r.top / Math.max(1, span))), i = Math.floor(p * 3);
    if(i !== howI){ howI = i; howLis.forEach(function(e, k){ e.classList.toggle("on", k === i); }); howPs.forEach(function(e, k){ e.classList.toggle("on", k === i); }); }
  }
  function frame(t){
    var dt = Math.min(64, t - last); last = t;
    sy = window.scrollY || 0;
    draw(t, dt);
    // cursor glow
    
    // hero wordmark drifts and fades as you scroll away
    prog.style.transform = "scaleX(" + Math.min(1, sy / Math.max(1, document.documentElement.scrollHeight - innerHeight)) + ")";
    try{ playScroll(t); sayScroll(); howScroll(); partsScroll(); }catch(e){}
    requestAnimationFrame(frame);
  }
  function pick(e){
    var x = e.clientX, y = e.clientY, hit = null, best = 1e9;
    stars.forEach(function(s){ if(s.bokeh || s._px == null) return; var d = Math.hypot(s._px - x, s._py - y); if(d < s.r * 1.5 && d < best){ best = d; hit = s; } });
    return hit;
  }
  window.addEventListener("mousemove", function(e){
    mx = e.clientX / innerWidth; my = e.clientY / innerHeight; tgx = e.clientX; tgy = e.clientY;
    
    var over = e.target.closest && e.target.closest("a,button,summary,input");
    document.documentElement.style.cursor = (!over && pick(e)) ? "pointer" : "";
  });
  window.addEventListener("pointerdown", function(e){
    if(e.target.closest && e.target.closest("a,button,summary,input,.menu,.seq")) return;
    var s = pick(e); if(s){ s.hit = 1; hit("hat", 1); }
  });
  window.addEventListener("resize", function(){ stars = []; resize(); });
  resize();
  if(reduce){ draw(1500, 16); } else { requestAnimationFrame(frame); }
})();
