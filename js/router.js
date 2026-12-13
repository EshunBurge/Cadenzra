/* Hash router: everything lives in index.html, so moving between the site, sign-in and the app never loads a new page.
   #home (or nothing) = the site, #start = create account, #signin = sign in, #app = the planner. */
(function(){
  "use strict";
  var $ = function(i){ return document.getElementById(i); };
  var landing = $("landing"), view = $("appview"), auth = $("authview"), gate = $("gate"), wizard = $("wizard"), dash = $("dash");
  var css = [$("css-landing"), $("css-app1"), $("css-app2")];
  var mode = "";
  function sheets(app){
    css[0].media = app ? "not all" : "all"; css[1].media = app ? "all" : "not all"; css[2].media = app ? "all" : "not all";
  }
  function setMode(m){
    var app = m !== "home";
    if(mode !== m){
      var wasApp = mode && mode !== "home";
      sheets(app); landing.hidden = app; view.hidden = !app;
      document.body.classList.toggle("in-app", app);
      if(app){ document.body.classList.remove("locked"); }
      else { document.body.classList.add("entered"); document.body.classList.remove("locked"); window.dispatchEvent(new Event("resize")); }
      if(wasApp !== app || !mode) window.scrollTo(0, 0);
      mode = m;
    }
  }
  function route(){
    var h = (location.hash || "").replace("#", "");
    if(h === "start" || h === "signin"){
      CZ.ready.then(function(){
        if(CZ.user()){ location.hash = "#app"; return; }
        setMode("auth"); auth.hidden = false; gate.hidden = true; wizard.hidden = true; dash.hidden = true;
        CadenzraAuth.setMode(h === "signin" ? "in" : "up"); document.title = "Cadenzra — " + (h === "signin" ? "sign in" : "create account");
      });
    } else if(h === "app"){
      setMode("app"); auth.hidden = true; gate.hidden = false; wizard.hidden = true; dash.hidden = true; document.title = "Cadenzra";
      CZ.ready.then(function(){
        var u = CZ.user();
        if(!u){ location.hash = "#signin"; return; }
        CadenzraApp.enter(u);
      });
    } else if(h === "home" || h === ""){
      setMode("home"); document.title = "Cadenzra — the right cadence turns marketing into music";
      if(h === "home") window.scrollTo(0, 0);
    } else { setMode("home"); }
  }
  window.addEventListener("hashchange", route);
  window.CadenzraRoute = route;
  route();
})();
