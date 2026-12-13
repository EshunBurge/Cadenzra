/* Cadenzra accounts and cloud save, using the same Firebase project as Aquanauts.
   Sign-in: Email/Password and Google. Data: one document per person at cadenzra_users/{uid}.
   These web config values are public by design. Access is protected by the rules in firestore.rules. */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence, browserPopupRedirectResolver, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithPopup,
  GoogleAuthProvider, signOut, updateProfile, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const config = {
  apiKey: "AIzaSyBIv0sUOGjv8Q1zGzAV4GNdxKO_JBK56xM",
  authDomain: "aquanauts-46de3.firebaseapp.com",
  projectId: "aquanauts-46de3",
  storageBucket: "aquanauts-46de3.firebasestorage.app",
  messagingSenderId: "524129296770",
  appId: "1:524129296770:web:c62c07f13c7de8b00f6f9b"
};
const COLLECTION = "cadenzra_users";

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

let app, auth, db;
const CZ = { ok: false, friendly };
try{
  app = initializeApp(config); auth = initializeAuth(app, { persistence:[indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence], popupRedirectResolver: browserPopupRedirectResolver }); db = getFirestore(app); CZ.ok = true;
}catch(e){ console.error(e); }

CZ.ready = new Promise(function(resolve){
  if(!CZ.ok) return resolve(null);
  const off = onAuthStateChanged(auth, function(u){ off(); resolve(u || null); }, function(){ resolve(null); });
});
CZ.user = function(){ return CZ.ok ? auth.currentUser : null; };
CZ.signUp = async function(name, email, pw){
  const r = await createUserWithEmailAndPassword(auth, email, pw);
  if(name){ try{ await updateProfile(r.user, { displayName: name }); }catch(e){} }
  return r.user;
};
CZ.signIn = async function(email, pw){ return (await signInWithEmailAndPassword(auth, email, pw)).user; };
CZ.google = async function(){ return (await signInWithPopup(auth, new GoogleAuthProvider())).user; };
CZ.reset = function(email){ return sendPasswordResetEmail(auth, email); };
CZ.signOut = function(){ return signOut(auth); };
CZ.load = async function(uid){
  const s = await getDoc(doc(db, COLLECTION, uid));
  return s.exists() ? s.data() : null;
};
CZ.save = function(uid, data){
  return setDoc(doc(db, COLLECTION, uid), { data: JSON.stringify(data), updatedAt: Date.now() });
};
window.CZ = CZ;
window.dispatchEvent(new Event("cz-ready"));
