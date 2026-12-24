/* Cadenzra accounts and cloud save.
   Real accounts use the same Firebase project as Aquanauts (Email/Password and Google, data at cadenzra_users/{uid}).
   If Firebase can't load (blocked network, a sandboxed preview), Cadenzra falls back to an account kept on this device only,
   so sign-up and setup still work. The web config values below are public by design; access is protected by firestore.rules. */
(function(){
"use strict";
var V = "https://www.gstatic.com/firebasejs/10.14.1/";
var config = {
  apiKey: "AIzaSyBIv0sUOGjv8Q1zGzAV4GNdxKO_JBK56xM",
  authDomain: "aquanauts-46de3.firebaseapp.com",
  projectId: "aquanauts-46de3",
  storageBucket: "aquanauts-46de3.firebasestorage.app",
  messagingSenderId: "524129296770",
  appId: "1:524129296770:web:c62c07f13c7de8b00f6f9b"
};
var COLLECTION = "cadenzra_users";

function friendly(e){
  const c = (e && e.code) || "";
  if(/invalid-email/.test(c)) return "That email address doesn't look right.";
  if(/email-already-in-use/.test(c)) return "There's already an account with that email. Try signing in.";
  if(/weak-password/.test(c)) return "Pick a password with at least 6 characters.";
  if(/invalid-credential|wrong-password|user-not-found/.test(c)) return "That email and password don't match.";
  if(/too-many-requests/.test(c)) return "Too many tries. Wait a minute and try again.";
  if(/popup-closed|cancelled-popup/.test(c)) return "The Google window was closed before finishing.";
  if(/popup-blocked/.test(c)) return "Your browser blocked the Google window. Allow pop-ups and try again.";
  if(/unauthorized-domain/.test(c)) return "This website address isn't approved for sign-in yet. Add it under Authentication, Settings, Authorized domains in Firebase.";
  if(/operation-not-allowed/.test(c)) return "That sign-in method isn't switched on in Firebase yet.";
  if(/network/.test(c)) return "Can't reach the sign-in service. Check your connection.";
  if(/api-key|configuration-not-found|admin-restricted/.test(c)) return "Sign-up is not set up on this Firebase project yet. Turn on Email/Password under Authentication, Sign-in method.";
  if(/web-storage-unsupported/.test(c)) return "This browser window blocks the storage sign-in needs. Open the site in its own tab.";
  if(/internal-error|requests-from-referer|app-not-authorized/.test(c)) return "Firebase refused this website. Check the allowed domains and the API key settings. (" + c + ")";
  return "Sign-in failed" + (c ? " (" + c.replace("auth/", "") + ")" : "") + ". Try again.";
}


/* ---- storage that never throws ---- */
var mem = {};
function sget(k){ try{ var v = localStorage.getItem(k); if(v !== null) return v; }catch(e){} return mem[k] == null ? null : mem[k]; }
function sset(k, v){ mem[k] = v; try{ localStorage.setItem(k, v); }catch(e){} }
function sdel(k){ delete mem[k]; try{ localStorage.removeItem(k); }catch(e){} }

var CZ = { ok:false, local:false, friendly:friendly }, fb = null, auth = null, db = null, localUser = null;

/* ---- device-only accounts ---- */
function accounts(){ try{ return JSON.parse(sget("cadenzra_local_accounts") || "{}"); }catch(e){ return {}; } }
function sha(text){
  try{
    if(window.crypto && crypto.subtle){
      return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)).then(function(b){ return Array.prototype.map.call(new Uint8Array(b), function(x){ return ("0" + x.toString(16)).slice(-2); }).join(""); });
    }
  }catch(e){}
  var h = 2166136261; for(var i = 0; i < text.length; i++){ h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Promise.resolve("f" + (h >>> 0).toString(16));
}
function lerr(code){ var e = new Error(code); e.code = "auth/" + code; return e; }
function localAPI(){
  CZ.local = true;
  var s = sget("cadenzra_local_session"); if(s){ var a = accounts()[s]; if(a) localUser = { uid:a.uid, email:s, displayName:a.name || "" }; }
  CZ.user = function(){ return localUser; };
  CZ.signUp = function(name, email, pw){
    email = email.toLowerCase();
    if(!/^\S+@\S+\.\S+$/.test(email)) return Promise.reject(lerr("invalid-email"));
    if(pw.length < 6) return Promise.reject(lerr("weak-password"));
    var all = accounts(); if(all[email]) return Promise.reject(lerr("email-already-in-use"));
    var salt = Math.random().toString(36).slice(2);
    return sha(salt + pw).then(function(h){
      all[email] = { uid:"l" + Math.random().toString(36).slice(2, 12), name:name || "", salt:salt, h:h };
      sset("cadenzra_local_accounts", JSON.stringify(all)); sset("cadenzra_local_session", email);
      localUser = { uid:all[email].uid, email:email, displayName:name || "" }; return localUser;
    });
  };
  CZ.signIn = function(email, pw){
    email = email.toLowerCase(); var a = accounts()[email];
    if(!a) return Promise.reject(lerr("invalid-credential"));
    return sha(a.salt + pw).then(function(h){
      if(h !== a.h) throw lerr("invalid-credential");
      sset("cadenzra_local_session", email); localUser = { uid:a.uid, email:email, displayName:a.name || "" }; return localUser;
    });
  };
  CZ.google = function(){ return Promise.reject(lerr("local-only")); };
  CZ.reset = function(){ return Promise.reject(lerr("local-only")); };
  CZ.signOut = function(){ sdel("cadenzra_local_session"); localUser = null; return Promise.resolve(); };
  CZ.load = function(){ return Promise.resolve(null); };
  CZ.save = function(){ return Promise.resolve(); };
}

CZ.friendly = function(e){ if(e && e.code === "auth/local-only") return "That needs the live site. Use email and password here."; return friendly(e); };

function withTimeout(p, ms){ return Promise.race([p, new Promise(function(_, rej){ setTimeout(function(){ rej(new Error("timeout")); }, ms); })]); }

CZ.ready = (async function(){
  try{
    var m = await withTimeout(Promise.all([ import(V + "firebase-app.js"), import(V + "firebase-auth.js"), import(V + "firebase-firestore.js") ]), 7000);
    var A = m[1], F = m[2];
    fb = m[0].initializeApp(config);
    auth = A.initializeAuth(fb, { persistence:[A.indexedDBLocalPersistence, A.browserLocalPersistence, A.browserSessionPersistence, A.inMemoryPersistence], popupRedirectResolver: A.browserPopupRedirectResolver });
    db = F.getFirestore(fb);
    CZ.ok = true;
    CZ.user = function(){ return auth.currentUser; };
    CZ.token = function(){ return auth.currentUser.getIdToken(); };
    CZ.signUp = async function(name, email, pw){
      var r = await A.createUserWithEmailAndPassword(auth, email, pw);
      if(name){ try{ await A.updateProfile(r.user, { displayName: name }); }catch(e){} }
      return r.user;
    };
    CZ.signIn = async function(email, pw){ return (await A.signInWithEmailAndPassword(auth, email, pw)).user; };
    CZ.google = async function(){ return (await A.signInWithPopup(auth, new A.GoogleAuthProvider())).user; };
    CZ.reset = function(email){ return A.sendPasswordResetEmail(auth, email); };
    CZ.signOut = function(){ return A.signOut(auth); };
    CZ.load = async function(uid){ var s = await F.getDoc(F.doc(db, COLLECTION, uid)); return s.exists() ? s.data() : null; };
    CZ.save = function(uid, data){ return F.setDoc(F.doc(db, COLLECTION, uid), { data: JSON.stringify(data), updatedAt: Date.now() }); };
    return await new Promise(function(resolve){
      var off = A.onAuthStateChanged(auth, function(u){ off(); resolve(u || null); }, function(){ resolve(null); });
    });
  }catch(e){
    console.warn("Firebase unavailable, using device-only accounts:", e && (e.code || e.message));
    CZ.ok = false; localAPI(); return CZ.user();
  }
})();
window.CZ = CZ;
})();
