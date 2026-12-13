/* sign in / create account (a view inside index.html) */
(function(){
  "use strict";
  var $ = function(i){ return document.getElementById(i); };
  var mode = "up", busy = false;
  var form = $("form"), err = $("err"), go = $("go");

  function setMode(m){
    mode = m;
    $("tab-up").classList.toggle("on", m === "up"); $("tab-in").classList.toggle("on", m === "in");
    $("name-field").style.display = m === "up" ? "" : "none";
    $("pw").autocomplete = m === "up" ? "new-password" : "current-password";
    go.textContent = m === "up" ? "Create account" : "Sign in";
    $("forgot").hidden = m === "up";
    $("title").innerHTML = m === "up" ? 'Create your <em class="script" style="color:var(--pink);text-transform:none;font-weight:400;font-size:1.15em">account</em>' : 'Welcome <em class="script" style="color:var(--pink);text-transform:none;font-weight:400;font-size:1.15em">back</em>';
    err.textContent = "";
  }
  $("tab-up").addEventListener("click", function(){ setMode("up"); });
  $("tab-in").addEventListener("click", function(){ setMode("in"); });

  function done(){ location.hash = "#app"; }
  function fail(e){ busy = false; go.disabled = false; err.style.color = ""; err.textContent = (window.CZ && CZ.friendly) ? CZ.friendly(e) : "Something went wrong. Try again."; }
  window.CadenzraAuth = { setMode: setMode, reset: function(){ busy = false; go.disabled = false; err.textContent = ""; } };

  function note(){
    var n = $("localnote"); if(!n) return;
    n.textContent = (window.CZ && CZ.local) ? "Preview mode: your account is saved on this device only. On the live site, accounts sync across devices." : "";
  }
  CZ.ready.then(function(){
    note();
    form.addEventListener("submit", function(ev){
      ev.preventDefault(); if(busy) return;
      var email = $("email").value.trim(), pw = $("pw").value;
      if(!email || !pw){ err.textContent = "Enter your email and a password."; return; }
      busy = true; go.disabled = true; err.textContent = "";
      var p = mode === "up" ? CZ.signUp($("acct-name").value.trim(), email, pw) : CZ.signIn(email, pw);
      p.then(function(){ busy = false; go.disabled = false; done(); }, fail);
    });
    $("gbtn").addEventListener("click", function(){ if(busy) return; busy = true; err.textContent = ""; CZ.google().then(function(){ busy = false; done(); }, fail); });
    $("forgot").addEventListener("click", function(ev){
      ev.preventDefault();
      var email = $("email").value.trim(); if(!email){ err.textContent = "Type your email above first."; return; }
      CZ.reset(email).then(function(){ err.style.color = "var(--text)"; err.textContent = "We sent a reset link to " + email + "."; }, fail);
    });
  });
})();
