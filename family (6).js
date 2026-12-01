// =============================================================
//  વાલી / વિદ્યાર્થીની નવી એપ: હોમ • પ્રગતિ • સૂચના • મારું • સમયપત્રક
//  famInfo/{P101} = { branchId, nm, ph, job, dob, mob2, at }  ← વાલી પોતે ભરે (મરજિયાત), સ્ટાફ જુએ
//  ફોનમાં: gv_kid_ (પસંદ કરેલું બાળક), gv_fh_ (કાઢેલી સૂચના), gv_am_ (જૂના મહિનાનો સાર), gv_night
// =============================================================
import { db, auth, doc, getDoc, setDoc, updatePassword, signOut, serverTimestamp } from "./fb.js";
import { $, $$, esc, S, page, ic, ymd, z2, fmtD, money, toast, fail, busy, buzz, say, soundOn, modal, closeModal, clearSnap } from "./core.js";
import { ACADEMY } from "./config.js";
import { studentMonth, loadStudentAtt } from "./att.js";
import { getResults } from "./results.js";
import { getDiary, ytId } from "./diary.js";
import { loadSched, dueInfo } from "./fees.js";
import { myNotices, KINDS, pushAskHtml, wirePushAsk, refreshBell, seenSet, markSeen, setFamNotices } from "./notify.js";
import { isBday, loadFonts, loadImg } from "./home.js";
import { posterModal, TDESIGNS, topperPoster as drawTopper } from "./toppers.js";
import { QUOTES, festFor, ART, DARK_TH } from "./fest.js";

const FAM = () => ["student", "parent"].includes(S.me?.role);
const TCH = () => ["teacher", "master", "branchAdmin"].includes(S.me?.role);
// સંચાલક "વિદ્યાર્થી તરીકે જુઓ": VIEW = { kid } (ફક્ત જોવા માટે, કંઈ સચવાય નહીં)
let VIEW = null;
const ROLE = () => (VIEW ? "student" : S.me?.role);
const arg = i => decodeURIComponent(location.hash.split("/")[i] || "");
const addDays = (date, n) => { const d = new Date(date + "T00:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
const shiftYm = (ym, k) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${z2(d.getMonth() + 1)}`; };
const pct = (m, max) => (typeof m === "number" && max ? Math.round(m * 100 / max) : null);
const num = x => (Number.isInteger(x) ? String(x) : String(Math.round(x * 10) / 10));
const first = n => { const p = String(n || "").trim().split(/\s+/); return p.length > 1 ? p[1] : p[0]; };
const LS = { get: (k, d = null) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const DAY = ["રવિવાર", "સોમવાર", "મંગળવાર", "બુધવાર", "ગુરુવાર", "શુક્રવાર", "શનિવાર"];
const MON = ["જાન્યુઆરી", "ફેબ્રુઆરી", "માર્ચ", "એપ્રિલ", "મે", "જૂન", "જુલાઈ", "ઑગસ્ટ", "સપ્ટેમ્બર", "ઑક્ટોબર", "નવેમ્બર", "ડિસેમ્બર"];
const MS = ["જાન્યુ.", "ફેબ્રુ.", "માર્ચ", "એપ્રિલ", "મે", "જૂન", "જુલાઈ", "ઑગ.", "સપ્ટે.", "ઑક્ટો.", "નવે.", "ડિસે."];
const dayLabel = (d = new Date()) => `${DAY[d.getDay()]}, ${d.getDate()} ${MON[d.getMonth()]}`;

// ================= અવાજ અને ધ્રુજારી =================
let AC = null;
const ac = () => { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); return AC; };
function tone(f, t0, dur, type, vol, f2) {
  try {
    const a = ac(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + t0;
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.05);
  } catch {}
}
const bell = (f, t0, dur, vol) => [1, 2.76, 5.4].forEach((m, i) => tone(f * m, t0, dur / (i + 1), "sine", vol / (i * 1.6 + 1)));
// પરપોટાનો અવાજ (દરેક આઇકન)
export function bubble() { buzz(12); if (!soundOn()) return; tone(300, 0, .12, "sine", .28, 900); tone(600, .06, .08, "sine", .12, 1400); }
// સારા સમાચાર: હળવી બે ટપ • ચિંતાના: લાંબી
export function good() { buzz([15, 80, 15]); if (soundOn()) { tone(880, 0, .12, "sine", .2); tone(1320, .12, .18, "sine", .2); } }
export function concern() { buzz([200, 100, 200]); if (soundOn()) { tone(330, 0, .3, "triangle", .22); tone(262, .32, .4, "triangle", .22); } }
const welcomeTune = () => { if (soundOn()) [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => bell(f, i * .13, 1.4, .16)); };
const partyTune = () => { if (soundOn()) [784, 988, 1175, 1568].forEach((f, i) => bell(f, i * .09, .6, .1)); };

// ================= નામ =================
// વાલી: મારું પાનું → નામ, નહીં તો બાળકના નામમાંથી પિતાનું નામ ("પટેલ જહાનવી ગોપાલભાઈ" → ગોપાલભાઈ)
export function famName() {
  if (VIEW) return first(VIEW.kid.name);
  if (ROLE() === "student") return first(S.profile?.name);
  if (ROLE() === "master") return "બાવળિયા સર";
  if (["teacher", "branchAdmin"].includes(ROLE())) { const n = String(S.profile?.name || "").trim().split(/\s+/)[0] || ""; return !n || /(ભાઈ|ભાઇ|બેન|બહેન|જી|સર)$/.test(n) ? n : n + (S.profile?.gender === "f" ? "બેન" : S.profile?.gender === "m" ? "ભાઈ" : ""); }
  const fi = LS.get("gv_fi_" + S.me?.loginId) || {};
  if (fi.nm) return fi.nm;
  const p = String((S.profile?.childNames || [])[0] || "").trim().split(/\s+/), f = p[2] || "";
  if (!f) return "";
  return /(ભાઈ|ભાઇ|બેન|બહેન|જી)$/.test(f) ? f : f + "ભાઈ";
}
// ---------- બોલવાની કતાર: એક પૂરું થાય પછી જ બીજું (સ્વાગત પહેલાં, અભિનંદન પછી) ----------
const SQ = []; let sqBusy = false, sqArmed = false;
const guV = () => (window.speechSynthesis?.getVoices() || []).find(v => /^gu/i.test(v.lang));
export function speakQ(text, pre = null) { if (!soundOn()) { try { pre?.(); } catch {} return; } SQ.push({ text, pre }); sqRun(); }
function sqRun() {
  if (sqBusy || !SQ.length) return;
  // બ્રાઉઝર પહેલા ટચ પછી જ અવાજ વગાડવા દે
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
    if (!sqArmed) { sqArmed = true; addEventListener("pointerdown", () => { sqArmed = false; sqRun(); }, { once: true }); }
    return;
  }
  sqBusy = true; const it = SQ.shift(); let fin = false;
  const done = () => { if (fin) return; fin = true; sqBusy = false; setTimeout(sqRun, 500); };
  const talk = (tries = 0) => {
    const ss = window.speechSynthesis;
    if (ss && !ss.getVoices().length && tries < 8) return setTimeout(() => talk(tries + 1), 150);
    const v = guV(); if (!ss || !v || !it.text) return setTimeout(done, 300);
    const u = new SpeechSynthesisUtterance(it.text); u.voice = v; u.lang = v.lang; u.rate = .95; u.onend = done; u.onerror = done;
    ss.speak(u); setTimeout(done, 3000 + it.text.length * 120);   // અવાજ અટકે તો પણ આગળ વધો
  };
  if (it.pre) { try { it.pre(); } catch {} setTimeout(talk, 1200); } else talk();
}
// એપ ખોલે ત્યારે દર વખતે: પહેલાં મધુર સ્વર, પછી બોલીને સ્વાગત
export function famWelcome() {
  try { const k = "gv_fw_" + (S.me?.loginId || ""); if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch {}
  const nm = famName();
  if (!soundOn()) return buzz([20, 60, 20]);
  SQ.unshift({ text: `${nm ? nm + ", " : ""}ગાંડિવ એકેડેમીમાં આપનું સ્વાગત છે`, pre: () => { buzz([20, 60, 20]); welcomeTune(); } }); sqRun();
}

// ================= રાતનો રંગ =================
export function applyNight() {
  const v = LS.get("gv_night", "auto"), h = new Date().getHours();
  document.documentElement.classList.toggle("fnight", FAM() && (v === "on" || (v === "auto" && (h >= 21 || h < 5))));
}
setInterval(applyNight, 10 * 60 * 1000);
window.addEventListener("gv:shell", () => { if (FAM()) { applyNight(); famWelcome(); } else { document.documentElement.classList.remove("fnight"); if (TCH()) famWelcome(); } });
// દરેક આઇકન/ટેબ: પરપોટો
document.addEventListener("click", e => {
  if ((FAM() || TCH()) && e.target.closest(".ft, .fkid, .bottom a, .fchip, .fbadge, .fh-today, .fset button, .tbtns a, .trow, .tch .srow, .tch .bday, .tch .link-btn, .bcd, .adm .todo, .adm .bday, .afab, .amenu a, .lgo, .lgo2, .lwa")) bubble();
}, { capture: true, passive: true });

// ================= રંગીન કાગળની વર્ષા =================
export function confetti() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = document.createElement("canvas"); c.className = "fconf"; document.body.appendChild(c);
  const x = c.getContext("2d"); c.width = innerWidth; c.height = innerHeight;
  const C = ["#F5C542", "#FDE68A", "#22357F", "#EF4444", "#86EFAC", "#F472B6"];
  const P = Array.from({ length: 110 }, () => ({ x: innerWidth / 2, y: innerHeight * .4, vx: (Math.random() - .5) * 11, vy: -Math.random() * 12 - 4, s: Math.random() * 6 + 4, c: C[Math.random() * C.length | 0], r: Math.random() * 6 }));
  let n = 0;
  (function f() { x.clearRect(0, 0, c.width, c.height); P.forEach(p => { p.vy += .35; p.x += p.vx; p.y += p.vy; p.r += .2; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); x.restore(); });
    if (++n < 110) requestAnimationFrame(f); else c.remove(); })();
  partyTune();
}

// ================= માહિતી લાવો =================
let kidsC = null;
async function myKids() {
  if (VIEW) return [VIEW.kid];
  if (kidsC?.who === S.me.loginId && Date.now() - kidsC.at < 60000) return kidsC.list;
  const ids = ROLE() === "student" ? [S.me.loginId] : (S.profile?.childIds || []);
  const list = (await Promise.all(ids.map(async id => {
    const [x, p] = await Promise.all([getDoc(doc(db, "students", id)).catch(() => null), getDoc(doc(db, "photos", id)).catch(() => null)]);
    return x?.exists() ? { id, ...x.data(), photo: p?.exists() ? p.data().data : "" } : null;
  }))).filter(k => k && k.status !== "cancelled");
  kidsC = { who: S.me.loginId, at: Date.now(), list }; return list;
}
const kidKey = () => "gv_kid_" + S.me.loginId;
const pickKid = (kids, want) => kids.find(k => k.id === want) || kids.find(k => k.id === LS.get(kidKey())) || kids[0];
async function famInfo() {
  if (S.me.role !== "parent") return {};
  try { const s = await getDoc(doc(db, "famInfo", S.me.loginId)); const d = s.exists() ? s.data() : {}; LS.set("gv_fi_" + S.me.loginId, { ...d, ph: "" }); return d; }
  catch { return LS.get("gv_fi_" + S.me.loginId) || {}; }
}
async function settings() {
  const k = "gv_set", c = LS.get(k);
  if (c && Date.now() - c.at < 6 * 3600e3) return c.d;
  try { const s = await getDoc(doc(db, "meta", "settings")); const d = s.exists() ? s.data() : {}; LS.set(k, { at: Date.now(), d }); return d; } catch { return c?.d || {}; }
}
// ડાયરીની બધી નોંધો (તારીખ સાથે)
const diaryRows = docs => { const all = []; docs.forEach(X => X && Object.entries(X.days || {}).forEach(([dd, day]) => Object.entries(day || {}).forEach(([k, e]) => e?.at && all.push({ date: `${X.ym}-${dd}`, k, ...e })))); return all.sort((a, b) => (b.date + b.k).localeCompare(a.date + a.k)); };
// મહિનાનો સાર (હાજરીનો ક્રમ + ગૃહકાર્ય)
function monthSum(att, D, sid, ym) {
  const m = studentMonth(att, sid, ym);
  const hw = diaryRows([D]).filter(e => e.hw && e.chkBy);
  return { pct: m.pct, c: m.c, seq: m.list.filter(x => x.st !== "hol" && x.st !== "h").map(x => x.st).join(""), days: m.list, hwT: hw.length, hwD: hw.filter(e => !e.chk?.[sid]).length };
}
// જૂનો મહિનો: એક જ વાર વાંચો, પછી ફોનમાંથી
async function pastMonth(k, ym) {
  const key = `gv_am_${k.id}_${ym}`, c = LS.get(key);
  if (c) return c;
  const [att, D] = await Promise.all([loadStudentAtt(k, ym).catch(() => null), k.batchId ? getDiary(k.batchId, ym) : null]);
  const s = monthSum(att, D, k.id, ym); delete s.days;
  if (att || D) LS.set(key, s);
  return s;
}
const streakOf = seq => { let n = 0; for (let i = seq.length - 1; i >= 0; i--) { if (seq[i] === "a") break; n++; } return n; };
const maxStreak = seq => { let n = 0, b = 0; for (const c of seq) { if (c === "a") n = 0; else b = Math.max(b, ++n); } return b; };

// એક બાળકની આજની બધી માહિતી
async function kidData(k) {
  const today = ymd(), ym = today.slice(0, 7), dd = today.slice(8), pym = shiftYm(ym, -1);
  const [att, R, D, Dp, prev] = await Promise.all([
    loadStudentAtt(k, ym).catch(() => null), getResults(k.id),
    k.batchId ? getDiary(k.batchId, ym) : null, k.batchId && +dd <= 7 ? getDiary(k.batchId, pym) : null,
    +dd <= 20 ? pastMonth(k, pym).catch(() => null) : null
  ]);
  const ms = monthSum(att, D, k.id, ym), day = att?.days?.[dd];
  const st = !day ? "" : day.hol ? "hol" : (day.s?.[k.id] || "p");
  const res = Object.entries(R?.list || {}).filter(([, t]) => t && t.n).map(([id, t]) => ({ id, ...t })).sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));
  const nums = res.filter(t => typeof t.m === "number");
  const last5 = nums.slice(-5), resAvg = last5.length ? Math.round(last5.reduce((a, t) => a + pct(t.m, t.max), 0) / last5.length) : null;
  const rows = diaryRows([D, Dp]);
  const hwDue = rows.filter(e => e.hw && ((e.due && e.due >= today) || (!e.due && e.date >= addDays(today, -1))));
  const hwMiss = rows.filter(e => e.date >= addDays(today, -7) && e.chk?.[k.id]);
  const lec = rows.find(e => ytId(e.vid) && e.date === today);
  const from10 = addDays(today, -10), seen = LS.get("gv_rseen_" + k.id, []);
  const fresh = res.filter(t => t.date >= from10 && t.m != null).reverse();
  return { k, att, st, late: day?.t?.[k.id] || "", ms, prev, streak: streakOf((prev?.seq || "") + ms.seq), res, resAvg, rows, hwDue, hwMiss, lec,
    fresh, freshNew: fresh.filter(t => !seen.includes(t.id)), today };
}

// ================= હોમ =================
const SVGI = {
  att: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M16 3v4M8 3v4M4 11h16M8 15h2v2H8z"/>',
  hw: '<path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 18a2 2 0 0 1 2-2h11M10 8h5M10 11h3"/>',
  res: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 6h2a2 2 0 0 1 0 4h-2M7 6H5a2 2 0 0 0 0 4h2"/>',
  fee: '<path d="M7 5h10M7 9h10M14 5a4 4 0 0 1 0 8H7l7 7"/>',
  tt: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  prog: '<path d="M4 19h16M5 15l4-4 3 3 6-7"/><path d="M15 7h3v3"/>',
  help: '<path d="M4 18V7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H8z"/><path d="M8 9h8M8 12h5"/>',
  diary: '<path d="M6 4h11a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2z"/><path d="M6 18a2 2 0 0 1 2-2h11M10 9l2 2 3-3"/>',
  chk: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12l2 2 4-4"/>',
  test: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="2"/><path d="M9 14l2 2 4-4"/>',
  cake: '<path d="M3 20h18v-8a3 3 0 0 0-3-3H6a3 3 0 0 0-3 3z"/><path d="M3 15c3 1.5 6 1.5 9 0s6-1.5 9 0M12 4v5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  wa: '<path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21"/><path d="M9 10a5 5 0 0 0 5 5"/>',
  rep: '<path d="M9 17V11M13 17V7M17 17v-4M4 4v16h16"/>',
  mega: '<path d="M18 8a3 3 0 0 1 0 6M10 8v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-5M12 8l4.5-3.4A.9.9 0 0 1 18 5.2v12.6a.9.9 0 0 1-1.5.6L12 15H4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h8"/>',
  grid: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16M15 4v16"/>',
  bell: '<path d="M10 5a2 2 0 1 1 4 0 7 7 0 0 1 4 6v3a4 4 0 0 0 2 3H4a4 4 0 0 0 2-3v-3a7 7 0 0 1 4-6M9 17v1a3 3 0 0 0 6 0v-1"/>',
  ref: '<rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M12 9v11M4 13h16M12 9c-2-4-6-4-6-1.5S9 9 12 9c3 0 6-.5 6-1.5S14 5 12 9"/>'
};
const gi = (n, s = 30) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="url(#fgold)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVGI[n]}</svg>`;
export const GRAD = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><linearGradient id="fgold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF3B0"/><stop offset=".55" stop-color="#F5C542"/><stop offset="1" stop-color="#C8901A"/></linearGradient><radialGradient id="fg_s" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFF3B0"/><stop offset="1" stop-color="#F5C542"/></radialGradient><radialGradient id="fg_e" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#FFD08A"/><stop offset="1" stop-color="#F26B1D"/></radialGradient><linearGradient id="fg_b" x1="0" x2="1"><stop offset="0" stop-color="#E9B52E"/><stop offset=".5" stop-color="#FDE68A"/><stop offset="1" stop-color="#E9B52E"/></linearGradient></defs></svg>`;
const period = () => { const h = new Date().getHours(); return h >= 5 && h < 11 ? "m" : h < 16 ? "n" : h < 20 ? "e" : "r"; };
const HELLO = { m: "સુપ્રભાત", n: "શુભ બપોર", e: "શુભ સાંજ", r: "શુભ રાત્રી" };
const dayOfYear = () => { const d = new Date(); return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5); };
const ring = (v, max, color, label, txt) => {
  const L = 94.2, a = v == null ? 0 : Math.min(1, v / max) * L;
  return `<div class="fring"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="4"/><circle class="arc" cx="18" cy="18" r="15" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="0 ${L}" data-a="${a}" transform="rotate(-90 18 18)"/><text x="18" y="21.5" text-anchor="middle" font-size="${txt.length > 3 ? 8 : 9}" font-weight="800" fill="#fff">${esc(txt)}</text></svg>${label}</div>`;
};
const grow = root => requestAnimationFrame(() => requestAnimationFrame(() => {
  $$(".arc", root).forEach(c => c.setAttribute("stroke-dasharray", c.dataset.a + " 94.2"));
  $$("[data-h]", root).forEach(c => c.style.height = c.dataset.h + "%"); $$("[data-w]", root).forEach(c => c.style.width = c.dataset.w + "%");
}));
const ph = (k, cls = "") => k.photo ? `<img class="${cls}" src="${k.photo}" alt="${esc(k.name)} નો ફોટો">` : `<span class="${cls} fav">${esc(String(first(k.name) || "?")[0])}</span>`;

// શિક્ષકના હોમ માટે: શુભેચ્છા + સોનેરી આઇકન
export async function staffKit(name) { const set = await settings(); return { greet: greetHtml({ name, shift: set.fshift || {} }).html, gi, GRAD, ring, grow }; }
// ઉપરનો શુભેચ્છા ભાગ (સમય / તહેવાર / જન્મદિવસ)
function greetHtml({ name, kid, rel, shift, fi }) {
  const today = ymd(), d = new Date();
  const kb = kid && isBday(kid.dob), pb = ROLE() === "parent" && fi?.dob && fi.dob.slice(5) === today.slice(5);
  const f = !kb && !pb ? festFor(today, rel, shift) : null;
  let th, art, hello, sub = dayLabel(d), q;
  if (kb) { th = "bday"; art = ART.bday; hello = ROLE() === "student" ? `${esc(name)},<br>જન્મદિવસની શુભકામના 🎂` : `${esc(first(kid.name))}ને<br>જન્મદિવસની શુભકામના 🎂`; sub = "ગાંડિવ પરિવાર તરફથી"; q = "આજનો દિવસ ખાસ છે. ભગવાન ખૂબ ખુશી, સારું સ્વાસ્થ્ય અને સફળતા આપે."; }
  else if (pb) { th = "bday"; art = ART.bday; hello = `${esc(name)},<br>જન્મદિવસની શુભકામના 🎂`; sub = "ગાંડિવ પરિવાર તરફથી"; q = "આપનું વર્ષ સ્વાસ્થ્ય, સુખ અને સંતોષથી ભરેલું રહે."; }
  else if (f) { th = f.th; art = ART[f.a] || ART.star; hello = `${esc(f.t)}${name ? `,<br>${esc(name)}` : ""} ${f.e}`; sub = f.sub ? `${dayLabel(d)} • ${f.sub}` : dayLabel(d); q = f.m; }
  else { const p = period(); th = "t" + p; art = ART[p]; hello = `${HELLO[p]}${name ? `,<br>${esc(name)}` : ""} 🙏`; q = QUOTES[dayOfYear() % QUOTES.length]; }
  return { html: `<div class="fh-greet th-${th} ${DARK_TH.includes(th) || th === "tr" ? "dark" : ""}"><svg class="fh-art" viewBox="0 0 160 110" aria-hidden="true">${art}</svg>
    <h1 class="fh-hello">${hello}<small>${esc(sub)}</small></h1><p class="fh-q">💡 ${esc(q)}</p></div>`, kb, pb, f };
}

// "આજે" નું સૌથી જરૂરી એક
function todayItem(D, notes) {
  const k = D.k, nm = first(k.name), who = ROLE() === "student" ? "તમે" : nm, sid = encodeURIComponent(k.id), ym = D.today.slice(0, 7);
  if (D.st === "a") return { ic: "❗", t: `આજે ${who} ક્લાસમાં ગેરહાજર ${ROLE() === "student" ? "છો" : "છે"}`, s: k.batchName || "", href: `#/attrep/${sid}/${ym}`, tone: "bad" };
  if (D.st === "l") return { ic: "⏰", t: `આજે ${who} મોડા આવ્યા`, s: D.late ? `આવ્યા ${D.late}` : "", href: `#/attrep/${sid}/${ym}`, tone: "warn" };
  const r = D.freshNew[0];
  if (r) { const p = pct(r.m, r.max); return { ic: r.rank ? "🏆" : "📝", t: r.m === "ab" ? `${r.sub}ની ટેસ્ટમાં ગેરહાજર` : `${r.sub}માં ${num(r.m)}/${num(r.max)}${r.rank === 1 ? " • વર્ગમાં પ્રથમ 🎉" : r.rank ? ` • ક્રમ ${r.rank} 🎉` : ""}`, s: `${r.name || "ટેસ્ટ"} • ${fmtD(r.date)}${p != null ? " • " + p + "%" : ""}`, href: `#/myresults/${sid}`, tone: r.rank || p >= 80 ? "good" : "" }; }
  const m = D.hwMiss[0];
  if (m) return { ic: "📘", t: `${m.date === addDays(D.today, -1) ? "ગઈકાલનું" : fmtD(m.date) + " નું"} ${m.sub} ગૃહકાર્ય ${m.chk[k.id] === "n" ? "નથી કર્યું" : "અધૂરું છે"}`, s: ROLE() === "parent" ? nm : "", href: `#/mydiary/${sid}`, tone: "warn" };
  const n = notes[0];
  if (n) return { ic: KINDS[n.k]?.[1] || "📢", t: n.t, s: `${KINDS[n.k]?.[0] || "નોટિસ"} • નવી સૂચના`, href: `#/notice/${encodeURIComponent(n.id)}`, tone: "" };
  if (D.hwDue.length) { const h = D.hwDue[0]; return { ic: "📘", t: `${h.sub}: ${h.hw}`, s: `ગૃહકાર્ય${h.due ? " • જમા " + fmtD(h.due) : ""}${D.hwDue.length > 1 ? ` • બીજાં ${D.hwDue.length - 1}` : ""}`, href: `#/mydiary/${sid}`, tone: "" }; }
  if (D.lec) return { ic: "▶️", t: `આજનો લેક્ચર: ${D.lec.sub}`, s: D.lec.topic || "વિડિયો જુઓ", href: `#/mydiary/${sid}`, tone: "" };
  return { ic: "🙂", t: "આજે કોઈ નવી વાત નથી", s: "નવું આવશે એટલે અહીં દેખાશે", href: "", tone: "" };
}

export async function famHome(v) {
  const kids = await myKids();
  if (!kids.length) { v.innerHTML = `${GRAD}<div class="empty">હજુ કોઈ બાળક જોડાયેલું નથી. શાખાનો સંપર્ક કરો.</div>`; return; }
  const k = pickKid(kids, null);
  const who = ROLE() === "student" ? "s" : "p", tmr = addDays(ymd(), 1);
  const [D, sched, fi, set, notes, PL] = await Promise.all([kidData(k), loadSched(), famInfo(), settings(), VIEW ? [] : myNotices().catch(() => []),
    import("./plan.js").then(async m => { const [a, b] = await Promise.all([m.publishedPlan(ymd(), who), m.publishedPlan(tmr, who)]); return { m, a, b }; }).catch(() => null)]);
  const planHtml = (() => { if (!PL) return ""; const mine = p => (p?.slots || []).filter(x => x.b === k.batchId);
    return (PL.a ? PL.m.planCard(PL.a, mine(PL.a), "આજનું સમયપત્રક") : "") + (PL.b ? PL.m.planCard(PL.b, mine(PL.b), "કાલનું સમયપત્રક") : ""); })();
  const seen = seenSet(), unseen = notes.filter(n => !seen.has(n.id) && n.by !== S.me.loginId);
  const name = famName(), ym = D.today.slice(0, 7), sid = encodeURIComponent(k.id);
  const bk = isBday(k.dob) ? k : kids.find(x => isBday(x.dob)) || k;
  const G = greetHtml({ name, kid: bk, rel: k.rel || kids.find(x => x.rel)?.rel || "", shift: set.fshift || {}, fi });
  const fee = dueInfo(k.fee, sched), feeBadge = fee.over || (fee.next && fee.next.d <= addDays(D.today, 7));
  const stdN = parseInt(k.std), bd = stdN === 10 ? set.board10 : stdN === 12 ? set.board12 : "";
  const left = bd ? Math.ceil((new Date(bd + "T00:00:00") - new Date(D.today + "T00:00:00")) / 864e5) : 0;
  const T = todayItem(D, unseen);
  const sunday = new Date().getDay() === 0;
  const week = sunday ? weekSum(D) : null;
  const filled = ROLE() === "parent" ? [fi.ph, fi.job, fi.dob, fi.mob2].filter(Boolean).length : 4;
  const prof = Math.min(100, 20 + filled * 20);
  const todayBox = { p: ["✅", "હાજર", ""], l: ["⏰", "મોડા", "warn"], a: ["❌", "ગેરહાજર", "bad"], h: ["📝", "રજા", ""], hol: ["🏖️", "વર્ગ નથી", ""] }[D.st] || ["⏳", "હજુ નહીં", "none"];
  const tiles = [
    ["att", "હાજરી", `#/attrep/${sid}/${ym}`, ""],
    ["hw", "ગૃહકાર્ય", `#/mydiary/${sid}`, D.hwDue.length ? String(D.hwDue.length) : ""],
    ["res", "પરિણામ", `#/myresults/${sid}`, D.freshNew.length ? "નવું" : ""],
    ["fee", "ફી", "#/myfees", feeBadge ? "₹" : ""],
    ["tt", "સમયપત્રક", `#/mytt/${sid}`, ""],
    ["prog", "પ્રગતિ", `#/prog/${sid}`, ""],
    ["help", "મદદ", "#/help", ""],
    ["ref", "ભલામણ", `#/refer/${sid}`, ""]
  ];
  v.innerHTML = `${GRAD}
    ${VIEW ? "" : pushAskHtml()}
    ${G.html}
    ${kids.length > 1 ? `<div class="fkids" role="tablist" aria-label="બાળક પસંદ કરો">${kids.map(x => `<button type="button" role="tab" class="fkid ${x.id === k.id ? "on" : ""}" data-kid="${esc(x.id)}" aria-selected="${x.id === k.id}">${ph(x)}${esc(first(x.name))}</button>`).join("")}</div>` : ""}
    <div class="fhero">
      <div class="fh-kid">${ph(k, "big")}<div class="grow"><b>${esc(first(k.name))}</b><span>${k.batchName ? esc(k.batchName) : "ધોરણ " + esc(k.std || "")}</span></div>
        <a class="fh-today ${todayBox[2]}" href="#/attrep/${sid}/${ym}">આજે<b>${todayBox[0]}</b>${todayBox[1]}</a></div>
      <div class="frings">
        ${ring(D.ms.pct, 100, "#FDE68A", "હાજરી", D.ms.pct == null ? "—" : D.ms.pct + "%")}
        ${ring(D.resAvg, 100, "#86EFAC", "પરિણામ", D.resAvg == null ? "—" : D.resAvg + "%")}
        ${ring(D.ms.hwT ? D.ms.hwD : null, D.ms.hwT || 1, "#BAE6FD", "ગૃહકાર્ય", D.ms.hwT ? `${D.ms.hwD}/${D.ms.hwT}` : "—")}
      </div>
      ${D.streak >= 5 ? `<div class="fstreak"><b>🔥</b>સતત ${D.streak} દિવસથી હાજર, શાબાશ!</div>` : ""}
      ${left > 0 && left <= 200 ? `<div class="fexam">📝 બોર્ડ પરીક્ષાને <b>${left}</b> દિવસ બાકી</div>` : ""}
    </div>
    <h2 class="fh2">શું જોવું છે?</h2>
    <nav class="ftiles">${tiles.map(([key, l, href, bd]) => `<a class="ft" href="${href}">${bd ? `<span class="fbd ${bd === "નવું" ? "n" : ""}">${bd}</span>` : ""}<i>${gi(key)}</i>${l}</a>`).join("")}</nav>
    <h2 class="fh2">આજે</h2>
    <${T.href ? "a" : "div"} class="fnews ${T.tone}" ${T.href ? `href="${T.href}"` : ""}><i>${T.ic}</i><span class="grow"><b>${esc(T.t)}</b>${T.s ? `<span>${esc(T.s)}</span>` : ""}</span>${T.href ? ic("chev", 18) : ""}</${T.href ? "a" : "div"}>
    ${planHtml}
    ${week ? weekHtml(week, k) : ""}
    ${prof < 100 ? `<a class="fslim" href="#/me"><span class="pc" style="--p:${prof}%"><span>📸</span></span><span class="grow"><b>તમારો ફોટો અને માહિતી ઉમેરો</b><span>પ્રોફાઇલ ${prof}% પૂર્ણ • 1 મિનિટનું કામ</span></span>${ic("chev", 18)}</a>` : ""}`;
  grow(v); wirePushAsk(v);
  $$("[data-kid]", v).forEach(b => b.onclick = () => { LS.set(kidKey(), b.dataset.kid); famHome(v); });
  $(".fnews", v)?.addEventListener("click", () => T.tone === "bad" || T.tone === "warn" ? concern() : T.tone === "good" ? good() : bubble());
  // જન્મદિવસ / નવું ટોપર પરિણામ: એક જ વાર ઉજવણી
  const once = (key, fn) => { if (VIEW) return; try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); fn(); } catch {} };
  if (G.kb) once(`gv_fb_${bk.id}_${D.today}`, () => speakQ(ROLE() === "student" ? `${name}, જન્મદિવસની ખૂબ ખૂબ શુભકામના` : `${first(bk.name)}ને જન્મદિવસની ખૂબ ખૂબ શુભકામના`, confetti));
  else if (G.pb) once(`gv_fb_${S.me.loginId}_${D.today}`, () => speakQ(`${name}, જન્મદિવસની ખૂબ ખૂબ શુભકામના`, confetti));
  const top = D.freshNew.find(t => t.rank);
  if (top) once(`gv_fc_${k.id}_${top.id}`, () => speakQ(`અભિનંદન! ${first(k.name)}ને ${top.sub}માં ${num(top.m)} ગુણ, વર્ગમાં ${top.rank} મો ક્રમ!`, confetti));
}

// ---------- રવિવારનો અઠવાડિયાનો હિસાબ ----------
function weekSum(D) {
  const from = addDays(D.today, -6);
  const days = D.ms.days.filter(x => x.d >= from && x.st !== "hol" && x.st !== "h");
  const tests = D.res.filter(t => t.date >= from).length;
  const hw = D.rows.filter(e => e.date >= from && e.hw && e.chkBy), hwD = hw.filter(e => !e.chk?.[D.k.id]).length;
  return { p: days.filter(x => x.st !== "a").length, n: days.length, tests, hwD, hwT: hw.length, miss: hw.length - hwD, abs: days.filter(x => x.st === "a").length };
}
function weekHtml(w, k) {
  const nm = ROLE() === "student" ? "તમારું" : first(k.name) + "નું";
  const line = w.abs ? `આ અઠવાડિયે ${w.abs} દિવસ ગેરહાજરી રહી. નિયમિતતા પર ધ્યાન આપીએ.`
    : w.miss ? `અઠવાડિયું સારું ગયું. ${w.miss} ગૃહકાર્ય બાકી રહ્યું, તે પૂરું કરાવી દઈએ.`
    : w.n ? `👏 ${nm} અઠવાડિયું ખૂબ સરસ ગયું. આવી જ મહેનત ચાલુ રાખીએ.` : "આ અઠવાડિયે વર્ગ નહોતા.";
  return `<div class="fweek"><div class="row-between"><b>📅 આ અઠવાડિયાનો હિસાબ</b><span class="sub">દર રવિવારે</span></div>
    <div class="fwg"><div><b>${w.n ? `${w.p}/${w.n}` : "—"}</b>દિવસ હાજર</div><div><b>${w.tests}</b>ટેસ્ટ</div><div><b>${w.hwT ? `${w.hwD}/${w.hwT}` : "—"}</b>ગૃહકાર્ય</div></div>
    <p>${esc(line)}</p></div>`;
}

// ================= પ્રગતિ =================
const BADGES = [
  { e: "⭐", n: "હાજરી સ્ટાર", d: "મહિનામાં 100% હાજરી" },
  { e: "🏆", n: "ટોપર", d: "ટેસ્ટમાં વર્ગમાં પ્રથમ" },
  { e: "📘", n: "ગૃહકાર્ય ચેમ્પિયન", d: "20 ગૃહકાર્ય સમયસર" },
  { e: "🔥", n: "30 દિવસ સતત", d: "30 દિવસ સતત હાજર" },
  { e: "💯", n: "પૂરા ગુણ", d: "કોઈ ટેસ્ટમાં 100%" },
  { e: "🚀", n: "સૌથી વધુ સુધારો", d: "મહિનામાં 10% વધારો" }
];
page("prog", async v => {
  const kids = await myKids();
  if (!kids.length) { v.innerHTML = `<div class="empty">હજુ કોઈ બાળક જોડાયેલું નથી.</div>`; return; }
  const k = pickKid(kids, arg(2)), today = ymd(), ym = today.slice(0, 7);
  const y0 = Number(String(S.year).slice(0, 4)), startYm = `${y0}-06`;
  const months = []; for (let m = ym; m >= startYm && months.length < 12; m = shiftYm(m, -1)) months.unshift(m);
  const [D, ...past] = await Promise.all([kidData(k), ...months.slice(0, -1).map(m => pastMonth(k, m).catch(() => null))]);
  const M = [...past, D.ms].map((s, i) => ({ ym: months[i], ...(s || {}) }));
  const nums = D.res.filter(t => typeof t.m === "number"), six = nums.slice(-6);
  // વિષય પ્રમાણે
  const subs = {}; nums.forEach(t => { (subs[t.sub] ||= []).push(pct(t.m, t.max)); });
  const SUB = Object.entries(subs).map(([s, a]) => [s, Math.round(a.reduce((x, y) => x + y, 0) / a.length)]).sort((a, b) => b[1] - a[1]);
  // બેજ
  const seq = M.map(m => m.seq || "").join(""), mx = maxStreak(seq), hwDone = M.reduce((a, m) => a + (m.hwD || 0), 0);
  const full = M.slice(0, -1).filter(m => m.pct === 100 && (m.c ? m.c.p + m.c.l + m.c.a : 0) >= 8);
  const byM = {}; nums.forEach(t => { (byM[t.date.slice(0, 7)] ||= []).push(pct(t.m, t.max)); });
  const mAvg = Object.keys(byM).sort().map(m => byM[m].reduce((a, b) => a + b, 0) / byM[m].length);
  const up = mAvg.some((a, i) => i && a >= mAvg[i - 1] + 10);
  const got = [full.length > 0, nums.some(t => t.rank === 1), hwDone >= 20, mx >= 30, nums.some(t => t.m === t.max), up];
  const prog = [Math.max(0, ...M.map(m => m.pct || 0)), 0, Math.min(100, hwDone * 5), Math.min(100, Math.round(D.streak * 100 / 30)), 0, 0];
  const sub2 = [full.length ? `${full.length} મહિના` : "", "", "", "", "", ""];
  const need = ["", "", `${Math.min(hwDone, 20)}/20`, `${Math.min(D.streak, 30)}/30 દિવસ`, "", ""];
  const W = 340, base = 160, top = 22, bw = 26, gap = six.length ? (W - 30) / Math.max(6, six.length) : 50;
  const H = p => (base - top) * p / 100;
  const bars = six.length ? `<svg viewBox="0 0 ${W} 190" class="fchart" role="img" aria-label="છેલ્લી ${six.length} ટેસ્ટના ટકા">
    ${[25, 50, 75, 100].map(p => `<line x1="24" x2="${W}" y1="${base - H(p)}" y2="${base - H(p)}" class="gl"/><text x="18" y="${base - H(p) + 4}" font-size="9" text-anchor="end" class="gt">${p}</text>`).join("")}
    ${six.map((t, i) => { const p = pct(t.m, t.max), x = 34 + i * gap, h = H(p), y = base - h;
      return `<g class="b3" style="transform-origin:${x}px ${base}px;animation-delay:${i * .08}s"><path d="M${x + bw} ${y} l8 -6 v${h} l-8 6z" fill="#B47A12"/><path d="M${x} ${y} l8 -6 h${bw} l-8 6z" fill="#FFF3B0"/><rect x="${x}" y="${y}" width="${bw}" height="${h}" fill="url(#fg_b)"/><text x="${x + bw / 2 + 3}" y="${y - 10}" font-size="11" font-weight="800" text-anchor="middle" class="bv">${p}</text></g>
        <text x="${x + bw / 2}" y="${base + 14}" font-size="9" text-anchor="middle" class="gt">${esc(String(t.sub).slice(0, 6))}</text><text x="${x + bw / 2}" y="${base + 25}" font-size="8" text-anchor="middle" class="gt">${+t.date.slice(8)}/${+t.date.slice(5, 7)}</text>`; }).join("")}
    <polyline points="${six.map((t, i) => `${34 + i * gap + bw / 2 + 4},${base - H(pct(t.avg, t.max) || 0)}`).join(" ")}" fill="none" class="avgl" stroke-width="2" stroke-dasharray="5 4"/></svg>` : "";
  const above = six.length && six.every(t => t.m >= t.avg), lastTop = six.length && pct(six.at(-1).m, six.at(-1).max) >= Math.max(...six.map(t => pct(t.m, t.max)));
  const tip = !six.length ? "" : above ? "👏 દરેક ટેસ્ટમાં વર્ગની સરેરાશ કરતાં આગળ છે." : lastTop ? "👏 છેલ્લી ટેસ્ટમાં અત્યાર સુધીના સૌથી વધુ ટકા આવ્યા છે." : "💪 નિયમિત વાંચનથી આગળની ટેસ્ટમાં ટકા વધશે.";
  const SC = ["linear-gradient(90deg,#1B2B6E,#3B54B8)", "linear-gradient(90deg,#0E7490,#22D3EE)", "linear-gradient(90deg,#C8901A,#F5C542)", "linear-gradient(90deg,#9D174D,#F472B6)", "linear-gradient(90deg,#15803D,#4ADE80)", "linear-gradient(90deg,#6D28D9,#A78BFA)"];
  const AM = M.slice(-6);
  v.innerHTML = `${GRAD}
    ${kids.length > 1 ? `<div class="fkids">${kids.map(x => `<a class="fkid ${x.id === k.id ? "on" : ""}" href="#/prog/${encodeURIComponent(x.id)}">${ph(x)}${esc(first(x.name))}</a>`).join("")}</div>` : ""}
    <div class="fph">${ph(k, "big")}<div><b>${esc(first(k.name))}${ROLE() === "student" ? "" : "ની"} પ્રગતિ</b><span>ધોરણ ${esc(k.std || "")} • ${esc(S.year)}</span></div></div>
    <div class="fcard"><div class="fch"><b>📈 ટેસ્ટનાં પરિણામ</b><span>છેલ્લી ${six.length || 0} ટેસ્ટ (%)</span></div>
      ${bars ? `${bars}<div class="fleg"><span><i class="g"></i>${esc(first(k.name))}</span><span><i class="dash"></i>વર્ગની સરેરાશ</span></div><p class="ftip">${tip}</p>` : `<p class="muted">હજુ કોઈ ટેસ્ટનું પરિણામ નથી.</p>`}</div>
    <div class="fcard"><div class="fch"><b>📅 મહિના પ્રમાણે હાજરી</b><span>${esc(S.year)}</span></div>
      ${AM.some(m => m.pct != null) ? `<div class="fatt">${AM.map(m => `<div><div class="col ${m.pct === 100 ? "full" : ""}" data-h="${m.pct == null ? 0 : Math.max(8, (m.pct - 50) * 2)}"><span>${m.pct == null ? "—" : m.pct + "%"}</span></div>${MS[+m.ym.slice(5) - 1]}</div>`).join("")}</div>` : `<p class="muted">હજુ હાજરી લેવાઈ નથી.</p>`}</div>
    ${SUB.length ? `<div class="fcard"><div class="fch"><b>📚 વિષય પ્રમાણે</b><span>સરેરાશ ટકા</span></div>
      ${SUB.map(([s, p], i) => `<div class="fsb"><span>${esc(s)}</span><div class="tr"><div class="fl" style="background:${SC[i % SC.length]}" data-w="${p}"></div></div><b>${p}</b></div>`).join("")}
      ${SUB.length > 1 ? `<div class="ftip2"><span>🌟 સૌથી સારું: <b>${esc(SUB[0][0])}</b></span><span>💪 વધુ મહેનત: <b>${esc(SUB.at(-1)[0])}</b></span></div>` : ""}</div>` : ""}
    <div class="fcard"><div class="fch"><b>🏅 સિદ્ધિના બેજ</b><span>${got.filter(Boolean).length} મળ્યા</span></div>
      <div class="fbadges">${BADGES.map((b, i) => `<button type="button" class="fbadge ${got[i] ? "" : "lock"}" data-b="${i}"><span class="md">${b.e}</span>${b.n}<small>${got[i] ? (sub2[i] || "મળ્યો ✓") : need[i] || b.d}</small>${!got[i] && prog[i] ? `<span class="pg"><i data-w="${prog[i]}"></i></span>` : ""}</button>`).join("")}</div></div>`;
  grow(v);
  $$("[data-b]", v).forEach(b => b.onclick = () => { const i = +b.dataset.b, x = BADGES[i]; if (got[i]) { good(); confetti(); toast(`${x.e} ${x.n} મળ્યો! ${x.d}`); } else toast(`${x.n} મેળવવા: ${x.d}`); });
});

// ================= સૂચના (વાલી/વિદ્યાર્થી) =================
const hideKey = () => "gv_fh_" + S.me.loginId;
async function feedItems() {
  const [kids, notes, sched] = await Promise.all([myKids(), myNotices().catch(() => []), loadSched()]);
  const seen = seenSet(), now = Date.now(), items = [];
  notes.forEach(n => items.push({ id: "n:" + n.id, nid: n.id, at: n.at, ic: KINDS[n.k]?.[1] || "📢", bg: { rja: "g", exam: "b", fee: "r", event: "p" }[n.k] || "n", t: (n.pin ? "📌 " : "") + n.t, p: n.b, href: `#/notice/${encodeURIComponent(n.id)}`, unread: !seen.has(n.id) && n.by !== S.me.loginId, tone: n.k === "fee" ? "bad" : "" }));
  const many = kids.length > 1;
  await Promise.all(kids.map(async k => {
    const D = await kidData(k), nm = first(k.name), sid = encodeURIComponent(k.id), who = ROLE() === "student" ? "તમે" : nm, tag = many ? ` • ${nm}` : "";
    const atDay = (d, h = 12) => new Date(d + `T${z2(h)}:00:00`).getTime();
    if (D.st === "a") items.push({ id: `a:${k.id}:${D.today}`, at: now, ic: "❗", bg: "r", t: "ગેરહાજરી" + tag, p: `આજે ${who} ક્લાસમાં ગેરહાજર ${ROLE() === "student" ? "છો" : "છે"}. કારણ જણાવવા "મદદ" માંથી સંદેશ મોકલો.`, href: `#/attrep/${sid}/${D.today.slice(0, 7)}`, unread: true, tone: "bad" });
    if (D.st === "l") items.push({ id: `l:${k.id}:${D.today}`, at: now, ic: "⏰", bg: "o", t: "મોડા આવ્યા" + tag, p: `આજે ${who} ${D.late ? D.late + " વાગ્યે" : "મોડા"} આવ્યા.`, href: `#/attrep/${sid}/${D.today.slice(0, 7)}`, unread: true, tone: "warn" });
    if (D.st === "p") items.push({ id: `p:${k.id}:${D.today}`, at: now - 1, ic: "✅", bg: "g", t: "હાજરી" + tag, p: `આજે ${who} સમયસર ક્લાસમાં હાજર ${ROLE() === "student" ? "છો" : "છે"}.`, href: `#/attrep/${sid}/${D.today.slice(0, 7)}`, unread: false, tone: "good" });
    D.fresh.forEach(t => { const p = pct(t.m, t.max);
      items.push({ id: `r:${k.id}:${t.id}`, at: atDay(t.date, 18), ic: t.rank ? "🏆" : "📝", bg: "y", t: "નવું પરિણામ" + tag,
        p: t.m === "ab" ? `${t.sub}ની ${t.name || "ટેસ્ટ"}માં ${who} ગેરહાજર હતા.` : `${t.sub}ની ${t.name || "ટેસ્ટ"}માં ${nm}ને ${num(t.max)} માંથી ${num(t.m)} ગુણ આવ્યા છે${t.rank === 1 ? " અને વર્ગમાં પ્રથમ નંબર આવ્યો છે" : t.rank ? ` અને વર્ગમાં ${t.rank} મો ક્રમ છે` : ""}. વર્ગની સરેરાશ ${num(t.avg)} છે.`,
        href: `#/myresults/${sid}`, unread: !LS.get("gv_rseen_" + k.id, []).includes(t.id), tone: t.rank || p >= 80 ? "good" : p != null && p < 35 ? "bad" : "", poster: typeof t.m === "number" && (t.rank || p >= 70) ? { k, t } : null }); });
    D.hwDue.slice(0, 4).forEach(e => { const same = kids.filter(o => o.batchId && o.batchId === k.batchId); if (same[0] && same[0].id !== k.id) return; items.push({ id: `h:${k.id}:${e.date}:${e.k}`, at: atDay(e.date, 19), ic: "📘", bg: "b", t: "નવું ગૃહકાર્ય" + tag, p: `${e.sub}: ${e.hw}.${e.due ? ` ${fmtD(e.due)} સુધીમાં જમા કરાવવાનું છે.` : ""}`, href: `#/mydiary/${sid}`, unread: e.date === D.today, tone: "", t: "નવું ગૃહકાર્ય" + (same.length > 1 ? "" : tag) }); });
    D.hwMiss.slice(0, 3).forEach(e => items.push({ id: `m:${k.id}:${e.date}:${e.k}`, at: atDay(e.date, 20), ic: "⚠️", bg: "o", t: "ગૃહકાર્ય બાકી" + tag, p: `${fmtD(e.date)} નું ${e.sub} ગૃહકાર્ય ${e.chk[k.id] === "n" ? "કર્યું નથી" : "અધૂરું છે"}. પૂરું કરાવી દેજો.`, href: `#/mydiary/${sid}`, unread: false, tone: "warn" }));
    const f = dueInfo(k.fee, sched);
    if (f.over) items.push({ id: `f:${k.id}:${f.over.d}`, at: now - 2, ic: "₹", bg: "r", t: "ફી યાદી" + tag, p: `${money(f.over.amt)} નો હપ્તો ${fmtD(f.over.d)} સુધીમાં ભરવાનો હતો. કુલ બાકી ${money(f.bal)} છે.`, href: "#/myfees", unread: true, tone: "bad" });
    else if (f.next && f.next.d <= addDays(D.today, 7)) items.push({ id: `f:${k.id}:${f.next.d}`, at: now - 2, ic: "₹", bg: "r", t: "ફી યાદી" + tag, p: `${money(f.next.amt)} નો હપ્તો ${fmtD(f.next.d)} સુધીમાં ભરવાનો બાકી છે.`, href: "#/myfees", unread: false, tone: "warn" });
    if (isBday(k.dob)) items.push({ id: `b:${k.id}:${D.today}`, at: now, ic: "🎂", bg: "p", t: "જન્મદિવસ" + tag, p: `આજે ${nm}નો જન્મદિવસ છે. ગાંડિવ પરિવાર તરફથી ખૂબ ખૂબ શુભકામના! પોસ્ટર તૈયાર છે.`, href: `#/bday/${sid}`, unread: true, tone: "good" });
  }));
  const hid = new Set(LS.get(hideKey(), []));
  return items.filter(x => !hid.has(x.id)).sort((a, b) => b.at - a.at);
}
const grpOf = at => { const d = ymd(new Date(at)), t = ymd(); return d === t ? "આજે" : d === addDays(t, -1) ? "ગઈકાલે" : "જૂની"; };
async function famNotices(v) {
  let items = await feedItems(), last = null;
  const draw = () => {
    let g = "";
    v.innerHTML = `<div class="row-between"><h1 class="page-title" style="margin:0">સૂચના</h1>${items.some(x => x.unread) ? `<button type="button" class="btn line" id="rdall">બધી વાંચી ✓</button>` : ""}</div>
      ${pushAskHtml()}
      ${items.length && !LS.get("gv_swhint") ? `<div class="fhint"><span class="hand">👈</span> સૂચનાને ડાબી બાજુ ખસેડો એટલે નીકળી જશે</div>` : ""}
      <div class="flist">${items.map((x, i) => { const gg = grpOf(x.at), head = gg !== g ? (g = gg, `<div class="fgrp">${gg}</div>`) : "";
        return `${head}<div class="fnw" data-i="${i}"><span class="del">🗑 કાઢો</span><div class="fni ${x.unread ? "unread" : ""}" role="link" tabindex="0">
          <span class="fic b-${x.bg}">${x.ic}</span><span class="grow"><b>${esc(x.t)}</b><p>${esc(x.p)}</p><small>${esc(when(x.at))}</small>${x.poster ? `<br><button type="button" class="fact" data-post="${i}">🎉 શાબાશી પોસ્ટર બનાવો</button>` : ""}</span></div></div>`; }).join("")}</div>
      ${items.length ? "" : `<div class="empty">🎉 કોઈ નવી સૂચના નથી</div>`}`;
    wirePushAsk(v);
    $("#rdall", v)?.addEventListener("click", () => { markSeen(items.filter(x => x.nid).map(x => x.nid)); items.forEach(x => { if (x.id.startsWith("r:")) { const [, sid, tid] = x.id.split(":"); LS.set("gv_rseen_" + sid, [...new Set([...LS.get("gv_rseen_" + sid, []), tid])].slice(-80)); } x.unread = false; }); refreshBell(); good(); draw(); });
    $$(".fnw", v).forEach(w => {
      const c = $(".fni", w), x = items[+w.dataset.i];
      let x0 = null, y0 = 0, dx = 0, moved = false, onPost = false;
      c.addEventListener("pointerdown", e => { onPost = !!e.target.closest("[data-post]"); x0 = e.clientX; y0 = e.clientY; dx = 0; moved = false; c.style.transition = "none"; });
      c.addEventListener("pointermove", e => { if (x0 == null) return; const ddx = e.clientX - x0; if (!moved && Math.abs(e.clientY - y0) > 12 && Math.abs(ddx) < 12) { x0 = null; return; } dx = Math.min(0, ddx); if (dx < -8) { moved = true; try { c.setPointerCapture(e.pointerId); } catch {} } c.style.transform = `translateX(${dx}px)`; });
      const end = () => {
        if (x0 == null) return; x0 = null; c.style.transition = "transform .25s";
        if (dx < -90) {
          c.style.transform = "translateX(-110%)"; buzz(20); if (soundOn()) tone(500, 0, .15, "sine", .2, 180);
          LS.set("gv_swhint", 1);
          setTimeout(() => { w.style.height = w.offsetHeight + "px"; w.offsetHeight; w.classList.add("gone"); }, 180);
          setTimeout(() => { const i = items.indexOf(x); last = { x, i }; items.splice(i, 1); LS.set(hideKey(), [...LS.get(hideKey(), []), x.id].slice(-300)); if (x.nid) markSeen([x.nid]); refreshBell(); draw(); undo(); }, 460);
          return;
        }
        c.style.transform = "";
        if (moved) return;
        if (onPost && x.poster) { good(); shabashPoster(x.poster.k, x.poster.t); return; }
        x.tone === "bad" || x.tone === "warn" ? concern() : x.tone === "good" ? good() : bubble();
        if (x.id.startsWith("r:")) { const [, sid, tid] = x.id.split(":"); LS.set("gv_rseen_" + sid, [...new Set([...LS.get("gv_rseen_" + sid, []), tid])].slice(-80)); }
        if (x.href) setTimeout(() => (location.hash = x.href), 120);
      };
      c.addEventListener("pointerup", end); c.addEventListener("pointercancel", () => { x0 = null; c.style.transform = ""; });
      c.addEventListener("keydown", e => { if (e.key === "Enter" && x.href) location.hash = x.href; });
    });
  };
  const undo = () => {
    const t = $("#toast"); t.innerHTML = `સૂચના કાઢી નાખી • <button type="button" id="und">પાછી લાવો</button>`; t.className = "show act";
    clearTimeout(t._u); t._u = setTimeout(() => (t.className = ""), 4000);
    $("#und").onclick = () => { if (!last) return; items.splice(last.i, 0, last.x); LS.set(hideKey(), LS.get(hideKey(), []).filter(i => i !== last.x.id)); last = null; t.className = ""; bubble(); draw(); };
  };
  draw();
}
const when = ms => { const d = new Date(ms), t = new Date(); const hm = `${z2(d.getHours())}:${z2(d.getMinutes())}`;
  return d.toDateString() === t.toDateString() ? `આજે ${hm}` : fmtD(ymd(d)); };
setFamNotices(famNotices);

// ================= શાબાશી પોસ્ટર =================
async function drawShabash({ name, photo, sub, test, m, max, rank, date, adj = { z: 1, dx: 0, dy: 0 } }) {
  await loadFonts();
  const [pi, logo] = await Promise.all([loadImg(photo), loadImg("logo.png")]);
  const c = document.createElement("canvas"); c.width = 1080; c.height = 1920; const x = c.getContext("2d");
  const GU = '"Baloo Bhai 2","Noto Sans Gujarati",sans-serif';
  let g = x.createLinearGradient(0, 0, 1080, 1920); g.addColorStop(0, "#22357F"); g.addColorStop(.6, "#14225A"); g.addColorStop(1, "#0B1440"); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
  let r = x.createRadialGradient(900, 180, 10, 900, 180, 640); r.addColorStop(0, "rgba(245,197,66,.45)"); r.addColorStop(1, "rgba(245,197,66,0)"); x.fillStyle = r; x.fillRect(0, 0, 1080, 1920);
  x.strokeStyle = "#F5C542"; x.lineWidth = 9; x.strokeRect(42, 42, 996, 1836); x.lineWidth = 3; x.strokeRect(63, 63, 954, 1794);
  let s = 7; const R = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const CL = ["#F5C542", "#FDE68A", "#EF4444", "#86EFAC", "#F472B6", "#60A5FA"];
  for (let i = 0; i < 80; i++) { x.save(); x.translate(90 + R() * 900, 90 + R() * 640); x.rotate(R() * 6); x.fillStyle = CL[i % 6]; x.fillRect(-10, -4, 20, 9); x.restore(); }
  if (logo) { x.save(); x.beginPath(); x.arc(540, 210, 93, 0, 7); x.clip(); x.drawImage(logo, 447, 117, 186, 186); x.restore(); }
  x.textAlign = "center"; x.textBaseline = "alphabetic";
  x.fillStyle = "#FDE68A"; x.font = `800 60px ${GU}`; x.fillText(ACADEMY.name, 540, 375);
  x.fillStyle = "#fff"; x.font = `800 138px ${GU}`; x.fillText("શાબાશ!", 540, 600);
  const cx = 540, cy = 885, RR = 225;
  x.save(); x.shadowColor = "rgba(245,197,66,.8)"; x.shadowBlur = 60; x.beginPath(); x.arc(cx, cy, RR + 15, 0, 7); x.fillStyle = "#F5C542"; x.fill(); x.restore();
  x.save(); x.beginPath(); x.arc(cx, cy, RR, 0, 7); x.clip();
  if (pi) { const sc = Math.max(2 * RR / pi.width, 2 * RR / pi.height) * (adj.z || 1), w = pi.width * sc, h = pi.height * sc;
    x.drawImage(pi, cx - w / 2 + (adj.dx || 0) * 2 * RR, cy - RR - (h - 2 * RR) * .3 + (adj.dy || 0) * 2 * RR, w, h); }
  else { x.fillStyle = "#E0E7FF"; x.fillRect(cx - RR, cy - RR, 2 * RR, 2 * RR); x.fillStyle = "#3730A3"; x.font = `800 210px ${GU}`; x.fillText(String(name)[0] || "", cx, cy + 75); }
  x.restore();
  x.fillStyle = "#FDE68A"; x.font = `800 105px ${GU}`; x.fillText(name, 540, 1260);
  x.fillStyle = "#E0E7FF"; x.font = `600 51px ${GU}`; x.fillText(`${sub}${test ? " • " + test : ""}`, 540, 1350);
  x.fillStyle = "rgba(255,255,255,.1)"; x.beginPath(); x.roundRect ? x.roundRect(225, 1410, 630, 225, 45) : x.rect(225, 1410, 630, 225); x.fill(); x.strokeStyle = "rgba(245,197,66,.6)"; x.lineWidth = 3; x.stroke();
  x.fillStyle = "#fff"; x.font = `800 120px ${GU}`; x.fillText(`${m} / ${max}`, 540, 1545);
  x.fillStyle = "#FDE68A"; x.font = `700 48px ${GU}`; x.fillText(rank === 1 ? "🏆 વર્ગમાં પ્રથમ" : rank ? `🏆 વર્ગમાં ${rank} મો ક્રમ` : `⭐ ${Math.round(m * 100 / max)}% ગુણ`, 540, 1612);
  x.fillStyle = "#C7D2FE"; x.font = `500 39px ${GU}`; x.fillText(`${ACADEMY.name} • ખૂબ ખૂબ અભિનંદન${date ? " • " + date : ""}`, 540, 1770);
  return c;
}
async function shabashPoster(k, t) {
  const nm = first(k.name), designs = t.rank ? [["sh", "શાબાશ ⭐"], ...TDESIGNS] : [["sh", "શાબાશ ⭐"]];
  await posterModal({ title: "શાબાશી પોસ્ટર", designs, hasPhoto: !!k.photo, adjKey: "gv_badj_" + k.id, fileName: `શાબાશ_${nm}_${t.sub}`,
    text: `${ACADEMY.name}\n⭐ ${nm}ને ${t.sub}માં ${num(t.m)}/${num(t.max)} ગુણ. શાબાશ! 🎉`,
    build: async (kind, adj) => kind === "sh"
      ? [await drawShabash({ name: nm, photo: k.photo, sub: t.sub, test: t.name, m: num(t.m), max: num(t.max), rank: t.rank, date: fmtD(t.date), adj })]
      : [await drawTopper(kind, { title: "", sub: t.sub, chapter: t.name || "", std: k.std ? `ધોરણ ${k.std}` : "", date: fmtD(t.date), photo: k.photo, list: [{ name: nm, m: num(t.m), max: num(t.max), pct: pct(t.m, t.max), rank: t.rank }], adj })] });
}

// ================= મારું =================
const JOBS = ["ખેતી", "નોકરી", "ધંધો", "શિક્ષક", "ડૉક્ટર", "મજૂરી", "ગૃહિણી", "બીજું"];
function shrinkSq(file, z = 240) {
  return new Promise((res, rej) => { const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => { const c = document.createElement("canvas"); c.width = c.height = z; const s = Math.max(z / im.width, z / im.height);
      c.getContext("2d").drawImage(im, (z - im.width * s) / 2, (z - im.height * s) * .3, im.width * s, im.height * s); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", .8)); };
    im.onerror = rej; im.src = u; });
}
page("me", async v => {
  const parent = ROLE() === "parent", fi = parent ? await famInfo() : {};
  const kids = parent ? [] : await myKids(), me = kids[0];
  const F = { nm: fi.nm || famName(), ph: fi.ph || "", job: fi.job || "", dob: fi.dob || "", mob2: fi.mob2 || "" };
  const pc = () => Math.min(100, 20 + [F.ph, F.job, F.dob, F.mob2].filter(Boolean).length * 20);
  const night = LS.get("gv_night", "auto"), vib = (() => { try { return localStorage.getItem("gv_vib") !== "off"; } catch { return true; } })();
  v.innerHTML = `
    <div class="fcard fme">
      ${parent ? `<label class="mepic" for="mgal" aria-label="ફોટો બદલો"><span class="fav big" id="mav" ${F.ph ? `style="background-image:url(${F.ph})"` : ""}>${F.ph ? "" : esc(String(F.nm || "વ")[0])}</span><span class="cam">📷</span></label>
        <input type="file" id="mself" accept="image/*" capture="user" hidden><input type="file" id="mgal" accept="image/*" hidden>
        <div class="phb"><label for="mself" class="fchip gold">🤳 સેલ્ફી લો</label><label for="mgal" class="fchip">🖼️ ગેલેરીમાંથી</label></div>`
      : `<span class="mepic">${me ? ph(me, "big") : ""}</span>`}
      <b>${esc(parent ? F.nm || S.profile?.name || "" : S.profile?.name || "")}</b><span class="sub">ID: ${esc(S.me.loginId)}${S.profile?.mobile ? " • 📞 " + esc(S.profile.mobile) : ""}</span>
      ${parent ? `<div class="pbar"><i id="pbar" style="width:${pc()}%"></i></div><span class="sub" id="ptxt">પ્રોફાઇલ ${pc()}% પૂર્ણ</span>` : ""}
    </div>
    ${parent ? `<form class="fcard form" id="mf" novalidate><div class="fch"><b>👤 મારી માહિતી</b><span>બધું મરજિયાત</span></div>
      <div class="field"><label for="mnm">મારું નામ (એપમાં આ નામથી નમસ્તે થશે)</label><input id="mnm" value="${esc(F.nm)}" placeholder="ગોપાલભાઈ"></div>
      <div class="field"><span class="lbl">વ્યવસાય</span><div class="chips">${JOBS.map(j => `<button type="button" class="chip ${F.job === j ? "on" : ""}" data-job="${j}">${j}</button>`).join("")}</div></div>
      <div class="field"><label for="mdob">મારી જન્મ તારીખ <span class="sub">(આપને પણ શુભકામના મળશે 🎂)</span></label><input id="mdob" type="date" value="${esc(F.dob)}"></div>
      <div class="field"><label for="mm2">બીજો મોબાઇલ નંબર (ઘરના બીજા સભ્યનો)</label><input id="mm2" type="tel" inputmode="numeric" maxlength="10" value="${esc(F.mob2)}" placeholder="10 આંકડા"></div>
      <button class="btn primary big" type="submit" id="msave">સાચવો</button></form>` : ""}
    <div class="fcard fset">
      <div class="set"><span>🔊 અવાજ</span><button type="button" class="switch ${soundOn() ? "on" : ""}" data-set="snd" aria-pressed="${soundOn()}"><i></i></button></div>
      <div class="set"><span>📳 ધ્રુજારી</span><button type="button" class="switch ${vib ? "on" : ""}" data-set="vib" aria-pressed="${vib}"><i></i></button></div>
      <div class="set"><span>🌙 રાતનો રંગ</span><div class="seg">${[["auto", "આપોઆપ"], ["on", "હંમેશાં"], ["off", "બંધ"]].map(([k, l]) => `<button type="button" class="${night === k ? "on" : ""}" data-night="${k}">${l}</button>`).join("")}</div></div>
      <p class="hint">રાતનો રંગ "આપોઆપ" હોય તો રાત્રે 9 થી સવારે 5 સુધી એપ ઘેરા રંગમાં દેખાય, જેથી આંખને ભાર ન લાગે.</p>
    </div>
    <div class="fcard" style="gap:8px"><button type="button" class="btn line big" id="mpw">🔑 પાસવર્ડ બદલો</button><button type="button" class="btn line big danger" id="meOut">${ic("out", 18)} બહાર નીકળો</button></div>`;
  const savePic = async e => { const f = e.target.files[0]; if (!f) return; try { F.ph = await shrinkSq(f); const m = $("#mav", v); m.style.backgroundImage = `url(${F.ph})`; m.textContent = ""; upd(); await save(true); } catch { toast("ફોટો ખૂલ્યો નહીં. બીજો ફોટો પસંદ કરો.", true); } };
  const upd = () => { const b = $("#pbar", v); if (b) { b.style.width = pc() + "%"; $("#ptxt", v).textContent = `પ્રોફાઇલ ${pc()}% પૂર્ણ`; } };
  const save = async quiet => {
    try {
      F.nm = ($("#mnm", v)?.value || "").trim(); F.dob = $("#mdob", v)?.value || ""; F.mob2 = ($("#mm2", v)?.value || "").replace(/\D/g, "").slice(-10);
      if (F.mob2 && F.mob2.length !== 10) return toast("બીજો મોબાઇલ નંબર 10 આંકડાનો લખો.", true);
      await setDoc(doc(db, "famInfo", S.me.loginId), { branchId: S.profile?.branchId || S.branchId, ...F, at: serverTimestamp() }, { merge: true });
      LS.set("gv_fi_" + S.me.loginId, { ...F, ph: "" }); upd(); const hb = $(".fme > b", v); if (hb && F.nm) hb.textContent = F.nm; good(); toast(quiet ? "ફોટો મુકાયો 👍" : "માહિતી સચવાઈ ગઈ, આભાર 🙏");
    } catch (e) { fail(e); }
  };
  $("#mself", v)?.addEventListener("change", savePic); $("#mgal", v)?.addEventListener("change", savePic);
  $$("[data-job]", v).forEach(b => b.onclick = () => { F.job = F.job === b.dataset.job ? "" : b.dataset.job; $$("[data-job]", v).forEach(x => x.classList.toggle("on", x.dataset.job === F.job)); upd(); });
  $("#mm2", v)?.addEventListener("input", e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10); F.mob2 = e.target.value.length === 10 ? e.target.value : ""; upd(); });
  $("#mdob", v)?.addEventListener("change", e => { F.dob = e.target.value; upd(); });
  $("#mf", v)?.addEventListener("submit", e => { e.preventDefault(); busy($("#msave", v), () => save(false)); });
  $$("[data-set]", v).forEach(b => b.onclick = () => {
    const on = !b.classList.contains("on"); b.classList.toggle("on", on); b.setAttribute("aria-pressed", on);
    try { localStorage.setItem(b.dataset.set === "snd" ? "gv_snd" : "gv_vib", on ? "on" : "off"); } catch {}
    if (b.dataset.set === "snd") { const sb = $("#sndBtn"); if (sb) sb.innerHTML = ic(on ? "snd" : "mute"); if (!on) window.speechSynthesis?.cancel(); }
  });
  $$("[data-night]", v).forEach(b => b.onclick = () => { LS.set("gv_night", b.dataset.night); $$("[data-night]", v).forEach(x => x.classList.toggle("on", x === b)); applyNight(); });
  $("#mpw", v).onclick = () => {
    const d = modal("પાસવર્ડ બદલો", `<form class="form" id="pwf" novalidate>
      <div class="field"><label for="pw1">નવો પાસવર્ડ (ઓછામાં ઓછા 6 અક્ષર)</label><input id="pw1" type="password" autocomplete="new-password"></div>
      <div class="field"><label for="pw2">ફરી એ જ પાસવર્ડ</label><input id="pw2" type="password" autocomplete="new-password"></div>
      <p class="hint">આ પાસવર્ડ ફક્ત તમે જાણશો. સંચાલક પણ જોઈ શકશે નહીં.</p>
      <button class="btn primary big" type="submit" id="pwb">સાચવો</button></form>`);
    $("#pwf", d).onsubmit = e => { e.preventDefault(); const a = $("#pw1", d).value, b = $("#pw2", d).value;
      if (a.length < 6) return toast("પાસવર્ડ ઓછામાં ઓછો 6 અક્ષરનો રાખો.", true); if (a !== b) return toast("બંને પાસવર્ડ સરખા નથી.", true);
      busy($("#pwb", d), async () => { try { await updatePassword(auth.currentUser, a); closeModal(); toast("નવો પાસવર્ડ સચવાયો."); } catch (e2) { fail(e2); } }); };
  };
  $("#meOut", v).onclick = async () => { if (confirm("બહાર નીકળવું છે?")) { clearSnap(); try { sessionStorage.removeItem("gv_fw"); } catch {} await signOut(auth); location.hash = ""; } };
});

// ================= સમયપત્રક =================
page("mytt", async v => {
  const kids = await myKids(), k = pickKid(kids, arg(2));
  if (!k?.batchId) { v.innerHTML = `<div class="empty">બેચ નક્કી નથી.</div>`; return; }
  const bs = await getDoc(doc(db, "batches", k.batchId)).catch(() => null), b = bs?.exists() ? bs.data() : null;
  const today = new Date().getDay(), order = [1, 2, 3, 4, 5, 6, 0];
  const rows = order.map(dw => ({ dw, sl: [...(b?.tt?.[dw] || [])].sort((x, y) => String(x.s).localeCompare(String(y.s))) })).filter(r => r.sl.length);
  v.innerHTML = `<div class="row-between"><a class="btn line" href="#/home">${ic("back", 18)} હોમ</a><span class="sub">${esc(first(k.name))} • ${esc(k.batchName || "")}</span></div>
    <h1 class="page-title" style="margin:0">સમયપત્રક</h1>
    ${b?.start ? `<div class="fcard"><div class="row-between"><b>🕘 બેચનો સમય</b><b>${esc(b.start)}${b.end ? " થી " + esc(b.end) : ""}</b></div></div>` : ""}
    ${rows.map(r => `<div class="fcard ${r.dw === today ? "tday" : ""}" style="gap:0"><div class="fch"><b>${DAY[r.dw]}${r.dw === today ? " • આજે" : ""}</b><span>${r.sl.length} તાસ</span></div>
      ${r.sl.map(x => `<div class="srow" style="min-height:48px"><span class="tm">${esc(x.s)}<small>${esc(x.e || "")}</small></span><span class="grow"><b>${esc(x.sub)}</b>${x.tn ? `<span class="sub" style="display:block">${esc(x.tn)}</span>` : ""}</span></div>`).join("")}</div>`).join("")
    || `<div class="empty">ટાઇમટેબલ હજુ ગોઠવાયું નથી.</div>`}`;
});

// સંચાલક: વિદ્યાર્થીને હોમ કેવું દેખાય છે (ફક્ત જોવા માટે)
export async function famPreview(v, kid) {
  VIEW = { kid };
  try { await famHome(v); } finally { VIEW = null; }
}
