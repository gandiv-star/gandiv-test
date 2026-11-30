// Firebase શરૂઆત અને જરૂરી ફંક્શન
import { firebaseConfig, APPCHECK } from "./config.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, signOut,
  onAuthStateChanged, createUserWithEmailAndPassword, updatePassword, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, getDoc as _getDoc, getDocs as _getDocs, getDocFromCache, getDocsFromCache, setDoc, addDoc, updateDoc, onSnapshot,
  query, where, runTransaction, serverTimestamp, writeBatch, arrayUnion, increment, deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

export const app = initializeApp(firebaseConfig);
// એપ સુરક્ષા: ફક્ત આપણી એપ જ ડેટા સુધી પહોંચે
if (APPCHECK.key) {
  try {
    const m = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js");
    m.initializeAppCheck(app, { provider: new m.ReCaptchaV3Provider(APPCHECK.key), isTokenAutoRefreshEnabled: true });
  } catch (e) { console.warn("appcheck", e); }
}
export const auth = getAuth(app);
// ફોનમાં ડેટા સચવાય: નેટ ન હોય ત્યારે પણ એપ ચાલે
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});

// નેટ વગર: સર્વરની રાહ ન જુઓ, ફોનમાં સચવાયેલો ડેટા તરત વાપરો
// નેટ ધીમું હોય: 7 સેકન્ડ પછી ફોનનો ડેટા
const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;
const noDoc = ref => ({ id: ref.id, ref, exists: () => false, data: () => undefined, get: () => undefined, metadata: { fromCache: true } });
const cacheDoc = ref => getDocFromCache(ref).catch(() => noDoc(ref));
const late = (p, alt, ms = 7000) => new Promise((res, rej) => {
  let done = false;
  const t = setTimeout(() => { if (!done) { done = true; alt().then(res, rej); } }, ms);
  p.then(v => { if (!done) { done = true; clearTimeout(t); res(v); } },
    e => { if (!done) { done = true; clearTimeout(t); if (/offline|unavailable/i.test(e?.code || e?.message || "")) alt().then(res, rej); else rej(e); } });
});
export function getDoc(ref) {
  if (offline()) return cacheDoc(ref);
  return late(_getDoc(ref), () => cacheDoc(ref));
}
export function getDocs(q) {
  if (offline()) return getDocsFromCache(q);
  return late(_getDocs(q), () => getDocsFromCache(q));
}

// બીજાનું ખાતું બનાવતી વખતે પોતાનું લોગિન ન બદલાય તે માટે અલગ app
let _sec = null;
export function secondaryAuth() {
  if (!_sec) _sec = initializeAuth(initializeApp(firebaseConfig, "secondary"), { persistence: inMemoryPersistence });
  return _sec;
}

export {
  signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword,
  updatePassword, sendPasswordResetEmail,
  collection, doc, setDoc, addDoc, updateDoc, onSnapshot,
  query, where, runTransaction, serverTimestamp, writeBatch, arrayUnion, increment, deleteDoc
};
