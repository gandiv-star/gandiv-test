// =============================================================
//  સમયપત્રક (સંચાલક): વર્ગખંડ × સમય, તારીખ પ્રમાણે
//  dayplan/{શાખા}_rooms  = { branchId, rooms:["મોટો હોલ A", ...], br:{ બેચID: "વર્ગખંડ" } }
//  dayplan/{શાખા}_{તારીખ} = { branchId, date, hol, slots:[{ r,b,bn,s,e,sub,t,tn }], pub:{ t,s,p }, at, by }
//  પ્રકાશિત (pub.t) થાય એટલે એ દિવસની ડાયરી/હાજરી પણ આ જ તાસ પ્રમાણે ચાલે (diary.js → slotsFor)
// =============================================================
import { db, collection, doc, getDoc, getDocs, setDoc, query, where, serverTimestamp } from "./fb.js";
import { $, $$, esc, S, isAdmin, toast, fail, page, ic, route, fmtD, ymd, z2, modal, closeModal, buzz, chime, waLink } from "./core.js";
import { subjectsFor, dropPlan, loadPlan, slotsFor, getDiary, keyOf } from "./diary.js";
import { sendPush } from "./notify.js";

const roomsRef = () => doc(db, "dayplan", `${S.branchId}_rooms`);
const planRef = date => doc(db, "dayplan", `${S.branchId}_${date}`);
const addDays = (date, n) => { const d = new Date(date + "T00:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
const toM = t => { const [h, m] = String(t || "0:0").split(":").map(Number); return h * 60 + (m || 0); };
const toT = m => `${z2(Math.floor(m / 60) % 24)}:${z2(m % 60)}`;
const DAYS = ["રવિવાર", "સોમવાર", "મંગળવાર", "બુધવાર", "ગુરુવાર", "શુક્રવાર", "શનિવાર"];
const COLORS = ["#2563EB", "#059669", "#D97706", "#7C3AED", "#DB2777", "#0E7490", "#B45309", "#4F46E5", "#16A34A", "#C2410C"];
const first = n => String(n || "").split(" ")[0];
const over = (a, b) => toM(a.s) < toM(b.e) && toM(b.s) < toM(a.e);
const PX = 52; // 1 કલાક

async function loadBase() {
  const [rs, bq, tq] = await Promise.all([
    getDoc(roomsRef()).catch(() => null),
    getDocs(query(collection(db, "batches"), where("branchId", "==", S.branchId), where("yearId", "==", S.year))),
    getDocs(query(collection(db, "users"), where("branchId", "==", S.branchId), where("role", "==", "teacher"))).catch(() => ({ docs: [] }))
  ]);
  const R = rs?.exists() ? rs.data() : { rooms: [], br: {} };
  const batches = bq.docs.map(d => ({ id: d.id, ...d.data() })).filter(b => b.active !== false).sort((a, b) => String(a.start || "99").localeCompare(String(b.start || "99")));
  const teachers = tq.docs.map(d => d.data()).filter(u => u.active !== false).sort((a, b) => String(a.name).localeCompare(String(b.name), "gu"));
  return { R: { rooms: R.rooms || [], br: R.br || {} }, batches, teachers };
}

// ---------- વર્ગખંડ: શરૂઆતમાં એક જ વાર ----------
function roomsForm(v, R, back) {
  const L = R.rooms.length ? [...R.rooms] : [];
  const draw = () => {
    v.innerHTML = `<h1 class="page-title">વર્ગખંડ</h1>
      <div class="card"><p>તમારી શાખામાં કેટલા વર્ગખંડ છે? આ એક જ વાર કરવાનું છે. નામ ગમે ત્યારે બદલી શકાશે.</p>
        <div class="chips" style="margin-top:6px">${[1, 2, 3, 4, 5, 6].map(n => `<button type="button" class="chip ${L.length === n ? "on" : ""}" data-n="${n}">${n}</button>`).join("")}</div>
        <div class="stack" style="margin-top:12px">${L.map((r, i) => `<label class="field" style="margin:0"><span class="lbl">વર્ગખંડ ${i + 1}</span><input data-i="${i}" value="${esc(r)}" maxlength="24"></label>`).join("")}</div>
        ${L.length ? `<button type="button" class="btn line" id="radd" style="margin-top:8px">${ic("plus", 18)} વધુ એક</button>` : ""}
      </div>
      <div class="fbar" style="grid-template-columns:1fr"><button type="button" class="btn primary" id="rsave" ${L.length ? "" : "disabled"}>${ic("check", 18)} સાચવો</button></div>`;
    $$("[data-n]", v).forEach(b => b.onclick = () => { const n = +b.dataset.n; while (L.length < n) L.push(`વર્ગખંડ ${String.fromCharCode(65 + L.length)}`); L.length = n; draw(); });
    $$("input[data-i]", v).forEach(x => x.oninput = () => { L[+x.dataset.i] = x.value; });
    $("#radd", v)?.addEventListener("click", () => { L.push(`વર્ગખંડ ${String.fromCharCode(65 + L.length)}`); draw(); });
    $("#rsave", v).onclick = async () => {
      const rooms = L.map(x => String(x || "").trim()).filter(Boolean);
      if (!rooms.length || new Set(rooms).size !== rooms.length) return toast("દરેક વર્ગખંડનું નામ અલગ અને ભરેલું હોવું જોઈએ.", true);
      try { await setDoc(roomsRef(), { branchId: S.branchId, rooms, br: R.br || {} }, { merge: true }); R.rooms = rooms; chime(); toast("વર્ગખંડ સચવાયા ✓"); back(); }
      catch (e) { fail(e); }
    };
  };
  draw();
}

page("plan", async v => {
  if (!isAdmin()) { location.hash = "#/home"; return; }
  const base = await loadBase();
  const { R, batches, teachers } = base;
  if (!R.rooms.length) return roomsForm(v, R, () => route());
  const col = {}; batches.forEach((b, i) => col[b.id] = COLORS[i % COLORS.length]);
  const tName = id => first(teachers.find(t => t.loginId === id)?.name || "");
  let date = sessionStorage.getItem("gv_pdate") || addDays(ymd(), 1); if (date < ymd()) date = addDays(ymd(), 1);
  let P, dirty = false, PLN = {};
  const load = async () => {
    const s = await getDoc(planRef(date)).catch(() => null);
    P = s?.exists() ? { hol: false, slots: [], pub: {}, ...s.data() } : { hol: false, slots: [], pub: { t: true, s: true, p: false } };
    P.slots = (P.slots || []).map(x => ({ ...x }));
    dirty = false;
    const ym = date.slice(0, 7), dd = date.slice(8, 10); PLN = {};
    await Promise.all(batches.map(async b => { const D = await getDiary(b.id, ym); Object.entries(D?.days?.[dd] || {}).forEach(([k, e]) => { if (e?.pl) PLN[b.id + "_" + k] = e.pl; }); })).catch(() => {});
  };
  // ટકરાવ: એક જ શિક્ષક/વર્ગખંડ/બેચ એક સમયે બે જગ્યાએ
  const clashes = () => {
    const bad = new Set(), msg = [];
    P.slots.forEach((a, i) => P.slots.forEach((b, j) => {
      if (j <= i || !over(a, b)) return;
      if (a.t && a.t === b.t) { bad.add(i); bad.add(j); msg.push(`${esc(tName(a.t) || a.tn)} ${a.s} એ બે જગ્યાએ છે: ${esc(a.r)} અને ${esc(b.r)}.`); }
      if (a.r === b.r) { bad.add(i); bad.add(j); msg.push(`${esc(a.r)} માં ${a.s} એ બે વર્ગ છે.`); }
      if (a.b === b.b && a.r !== b.r) { bad.add(i); bad.add(j); msg.push(`${esc(a.bn)} એક સમયે બે વર્ગખંડમાં છે.`); }
    }));
    return { bad, msg: [...new Set(msg)] };
  };
  const draw = () => {
    const { bad, msg } = clashes();
    const mins = P.slots.length ? Math.min(...P.slots.map(s => toM(s.s))) : 7 * 60, maxs = P.slots.length ? Math.max(...P.slots.map(s => toM(s.e))) : 19 * 60;
    const H0 = Math.min(7, Math.floor(mins / 60)), H1 = Math.max(19, Math.ceil(maxs / 60) + 1);
    const load = {}; P.slots.forEach(s => { if (s.t) load[s.t] = (load[s.t] || 0) + 1; });
    const d0 = new Date(date + "T00:00:00"), wd = DAYS[d0.getDay()];
    const dchip = (dt, l) => `<button type="button" class="pldc ${dt === date ? "on" : ""}" data-d="${dt}">${l}<b>${fmtD(dt).slice(0, 5)}</b></button>`;
    v.innerHTML = `<div class="row-between"><h1 class="page-title" style="margin:0">સમયપત્રક</h1><button type="button" class="icon-btn boxed" id="prooms" aria-label="વર્ગખંડ બદલો">${ic("gear")}</button></div>
      <div class="pldates">${dchip(ymd(), "આજે")}${dchip(addDays(ymd(), 1), "કાલે")}${dchip(addDays(ymd(), 2), "પરમદિવસ")}<label class="pldc pldi"><span>📅 બીજી</span><input type="date" id="pdate" min="${ymd()}" value="${date}"></label></div>
      <div class="sub" style="margin:-2px 4px 0">${wd}, ${fmtD(date)}${P.at ? ` • ${P.pub?.t || P.pub?.s || P.pub?.p ? "મોકલેલું ✓" : "સાચવેલું, હજુ મોકલ્યું નથી"}` : " • નવું"}</div>
      <div class="plqa"><button type="button" id="pweek">📋 રોજનું સમયપત્રક લાવો</button><button type="button" id="plast">↩ ગયા ${wd} જેવું</button><button type="button" id="phol" class="${P.hol ? "on" : ""}">🏖 ${P.hol ? "રજા છે ✓" : "આખો દિવસ રજા"}</button></div>
      ${P.hol ? `<div class="card center"><b>🏖 ${fmtD(date)} ના દિવસે રજા</b><span class="sub">કોઈ વર્ગ નહીં. "મોકલો" દબાવશો એટલે બધાને ખબર પડશે.</span></div>` : `
      <div class="plgrid"><div class="plgh" style="grid-template-columns:42px repeat(${R.rooms.length},minmax(96px,1fr))"><span></span>${R.rooms.map(r => `<span>${esc(r)}</span>`).join("")}</div>
        <div class="plgb" style="grid-template-columns:42px repeat(${R.rooms.length},minmax(96px,1fr))"><div class="pltm">${Array.from({ length: H1 - H0 }, (_, i) => `<div style="height:${PX}px">${z2(H0 + i)}:00</div>`).join("")}</div>
        ${R.rooms.map(r => `<div class="plcol" data-r="${esc(r)}" style="height:${(H1 - H0) * PX}px;background-size:100% ${PX}px">${P.slots.map((s, i) => s.r !== r ? "" :
          `<button type="button" class="plslot ${bad.has(i) ? "bad" : ""}" data-i="${i}" style="top:${(toM(s.s) - H0 * 60) * PX / 60 + 1}px;height:${Math.max(22, (toM(s.e) - toM(s.s)) * PX / 60 - 3)}px;background:${col[s.b] || "#475569"}"><b>${esc(s.sub || "વિષય?")}</b>${esc(s.bn)}<br>${esc(tName(s.t) || s.tn || "શિક્ષક?")}${PLN[s.b + "_" + keyOf(s.s)] ? `<i class="plnote">📘 ${esc(PLN[s.b + "_" + keyOf(s.s)])}</i>` : ""}</button>`).join("")}</div>`).join("")}
        </div></div>
      <p class="sub center" style="margin-top:-4px">ખાલી જગ્યા પર દબાવો એટલે તાસ ઉમેરાય • તાસ પર દબાવો એટલે બદલાય</p>
      ${msg.length ? `<div class="note warn">${ic("info", 20)}<div>${msg.map(m => `⚠️ ${m}`).join("<br>")}</div></div>` : ""}
      ${teachers.length ? `<div class="plload">${teachers.map(t => `<span>${esc(first(t.name))} <b>${load[t.loginId] || 0}</b></span>`).join("")}</div>` : ""}`}
      <div class="plpub"><b>📣 ${date === ymd() ? "આજનું" : date === addDays(ymd(), 1) ? "કાલનું" : fmtD(date) + " નું"} સમયપત્રક કોને બતાવવું?</b>
        <div class="plck">${[["t", "શિક્ષકો"], ["s", "વિદ્યાર્થી"], ["p", "વાલી"]].map(([k, l]) => `<button type="button" data-p="${k}" class="${P.pub?.[k] ? "on" : ""}">${P.pub?.[k] ? "✓ " : ""}${l}</button>`).join("")}</div>
        <button type="button" class="plgo" id="psend">${msg.length ? "⚠️ પહેલાં લાલ તાસ સુધારો" : "સાચવો અને મોકલો"}</button>
        ${dirty ? `<button type="button" class="link-btn" id="psave" style="color:#FDE68A;margin-top:6px">ફક્ત સાચવો (હજુ મોકલવું નથી)</button>` : ""}</div>`;
    wire();
  };
  const save = async (send) => {
    const { msg } = clashes();
    if (send && msg.length && !P.hol) { buzz("err"); return toast("પહેલાં લાલ દેખાતા તાસ સુધારો.", true); }
    const pub = send ? { t: !!P.pub?.t, s: !!P.pub?.s, p: !!P.pub?.p } : { t: false, s: false, p: false };
    const data = { branchId: S.branchId, date, hol: !!P.hol, slots: P.hol ? [] : P.slots, pub, at: serverTimestamp(), by: S.me.loginId };
    try {
      await setDoc(planRef(date), data);
      // દરેક બેચ કયા વર્ગખંડમાં બેસે છે તે યાદ રાખો (આવતી વખતે આપોઆપ)
      const br = { ...R.br }; P.slots.forEach(s => br[s.b] = s.r);
      if (JSON.stringify(br) !== JSON.stringify(R.br)) { R.br = br; setDoc(roomsRef(), { branchId: S.branchId, br }, { merge: true }).catch(() => {}); }
      dropPlan(date); P.at = 1; P.pub = send ? pub : P.pub; dirty = false; chime();
      if (send && (pub.t || pub.s || pub.p)) {
        const lbl = date === ymd() ? "આજનું" : date === addDays(ymd(), 1) ? "કાલનું" : fmtD(date).slice(0, 5) + " નું", msgs = [];
        if (pub.t) { const ts = [...new Set(P.slots.map(s => s.t).filter(Boolean))];
          ts.forEach(t => { const my = P.slots.filter(s => s.t === t).sort((a, b) => toM(a.s) - toM(b.s));
            msgs.push({ to: { lids: [t] }, tag: `plan_${date}_${t}`, link: "#/home", title: `${lbl} સમયપત્રક`, body: P.hol ? `${fmtD(date)} ના દિવસે રજા છે.` : `તમારા ${my.length} તાસ: ` + my.map(s => `${s.s} ${s.bn} (${s.r})`).join(", ") }); }); }
        if (pub.s || pub.p) { const bs = P.hol ? batches.map(b => b.id) : [...new Set(P.slots.map(s => s.b))];
          if (bs.length) msgs.push({ to: { batches: bs }, tag: `plan_${date}`, link: "#/home", title: `${lbl} સમયપત્રક`, body: P.hol ? `${fmtD(date)} ના દિવસે રજા છે. વર્ગ નહીં.` : `${fmtD(date)} નું સમયપત્રક આવી ગયું છે. એપમાં જુઓ.` }); }
        sendPush(msgs);
        toast(P.hol ? "રજાની જાણ મોકલાઈ ✓" : "સમયપત્રક મોકલાયું ✓");
      } else toast("સચવાયું ✓");
      draw();
    } catch (e) { fail(e); }
  };
  const sheet = (i, room, start) => {
    const cur = i >= 0 ? P.slots[i] : null;
    let st = { r: cur?.r || room || R.rooms[0], b: cur?.b || "", sub: cur?.sub || "", t: cur?.t || "", s: cur?.s || start || "08:00", e: cur?.e || toT(toM(start || "08:00") + 60) };
    const busyT = t => P.slots.some((x, j) => j !== i && x.t === t && over(x, st));
    const busyR = r => P.slots.some((x, j) => j !== i && x.r === r && over(x, st));
    const body = () => { const b = batches.find(x => x.id === st.b), subs = b ? subjectsFor(b) : [], dur = toM(st.e) - toM(st.s);
      return `<div class="stack">
        <div class="field"><span class="lbl">વર્ગખંડ</span><div class="chips">${R.rooms.map(r => `<button type="button" class="chip ${st.r === r ? "on" : ""} ${busyR(r) && st.r !== r ? "busy" : ""}" data-sr="${esc(r)}">${esc(r)}</button>`).join("")}</div></div>
        <div class="field"><span class="lbl">બેચ</span><div class="chips">${batches.map(x => `<button type="button" class="chip ${st.b === x.id ? "on" : ""}" data-sb="${esc(x.id)}">${esc(x.name)}</button>`).join("")}</div></div>
        ${b ? `<div class="field"><span class="lbl">વિષય</span><div class="chips">${subs.map(x => `<button type="button" class="chip ${st.sub === x ? "on" : ""}" data-ss="${esc(x)}">${esc(x)}</button>`).join("")}</div></div>` : ""}
        <div class="grid2"><div class="field"><label for="pst">શરૂ</label><input id="pst" type="time" value="${st.s}" step="300"></div><div class="field"><label for="pen">પૂરું</label><input id="pen" type="time" value="${st.e}" step="300"></div></div>
        <div class="chips">${[30, 60, 90, 120].map(m => `<button type="button" class="chip ${dur === m ? "on" : ""}" data-dm="${m}">${m === 30 ? "30 મિ." : m === 60 ? "1 કલાક" : m === 90 ? "1½ કલાક" : "2 કલાક"}</button>`).join("")}</div>
        <div class="field"><span class="lbl">શિક્ષક <span class="sub">(એ સમયે રોકાયેલા હોય તે છેકાયેલા)</span></span><div class="chips">${teachers.length ? teachers.map(t => `<button type="button" class="chip ${st.t === t.loginId ? "on" : ""} ${busyT(t.loginId) ? "busy" : ""}" data-st="${esc(t.loginId)}" ${busyT(t.loginId) && st.t !== t.loginId ? "disabled" : ""}>${esc(first(t.name))}</button>`).join("") : `<span class="sub">હજુ કોઈ શિક્ષકનું લોગિન નથી.</span>`}</div></div>
        <div class="grid2">${cur ? `<button type="button" class="btn line danger" id="pdel">${ic("trash", 18)} કાઢો</button>` : "<span></span>"}<button type="button" class="btn primary" id="pok">${ic("check", 18)} ${cur ? "બદલો" : "ઉમેરો"}</button></div></div>`; };
    const d = modal(cur ? "તાસ બદલો" : `તાસ ઉમેરો • ${st.r}`, body());
    const rewire = () => {
      const m = d.querySelector(".m-body");
      $$("[data-sr]", m).forEach(x => x.onclick = () => { buzz(); st.r = x.dataset.sr; m.innerHTML = body(); rewire(); });
      $$("[data-sb]", m).forEach(x => x.onclick = () => { buzz(); st.b = x.dataset.sb; const b = batches.find(y => y.id === st.b); if (!subjectsFor(b).includes(st.sub)) st.sub = ""; if (!cur && R.br[st.b] && !busyR(R.br[st.b])) st.r = R.br[st.b]; m.innerHTML = body(); rewire(); });
      $$("[data-ss]", m).forEach(x => x.onclick = () => { buzz(); st.sub = x.dataset.ss; m.innerHTML = body(); rewire(); });
      $$("[data-st]", m).forEach(x => x.onclick = () => { buzz(); st.t = st.t === x.dataset.st ? "" : x.dataset.st; m.innerHTML = body(); rewire(); });
      $$("[data-dm]", m).forEach(x => x.onclick = () => { buzz(); st.e = toT(toM(st.s) + +x.dataset.dm); m.innerHTML = body(); rewire(); });
      $("#pst", m).onchange = e => { const dur = toM(st.e) - toM(st.s); st.s = e.target.value || st.s; st.e = toT(toM(st.s) + Math.max(30, dur)); m.innerHTML = body(); rewire(); };
      $("#pen", m).onchange = e => { st.e = e.target.value || st.e; m.innerHTML = body(); rewire(); };
      $("#pdel", m)?.addEventListener("click", () => { P.slots.splice(i, 1); dirty = true; closeModal(); buzz(); draw(); });
      $("#pok", m).onclick = () => {
        if (!st.b) return toast("બેચ પસંદ કરો.", true);
        if (toM(st.e) <= toM(st.s)) return toast("પૂરા થવાનો સમય શરૂ પછીનો હોવો જોઈએ.", true);
        const b = batches.find(x => x.id === st.b), t = teachers.find(x => x.loginId === st.t);
        const slot = { r: st.r, b: st.b, bn: b?.name || "", s: st.s, e: st.e, sub: st.sub || "", t: st.t || "", tn: t?.name || "" };
        if (i >= 0) P.slots[i] = slot; else P.slots.push(slot);
        P.slots.sort((x, y) => toM(x.s) - toM(y.s)); dirty = true; closeModal(); chime([660, 990]); draw();
      };
    };
    rewire();
  };
  const wire = () => {
    $$("[data-d]", v).forEach(b => b.onclick = async () => { if (dirty && !confirm("ફેરફાર સાચવ્યા નથી. છોડી દેવા છે?")) return; date = b.dataset.d; sessionStorage.setItem("gv_pdate", date); await load(); draw(); });
    $("#pdate", v).onchange = async e => { if (!e.target.value) return; if (dirty && !confirm("ફેરફાર સાચવ્યા નથી. છોડી દેવા છે?")) return; date = e.target.value; sessionStorage.setItem("gv_pdate", date); await load(); draw(); };
    $("#prooms", v).onclick = () => { if (dirty && !confirm("ફેરફાર સાચવ્યા નથી. છોડી દેવા છે?")) return; roomsForm(v, R, () => route()); };
    $("#phol", v).onclick = () => { buzz(); P.hol = !P.hol; dirty = true; draw(); };
    $("#pweek", v).onclick = () => {
      const wd = new Date(date + "T00:00:00").getDay(), L = [];
      batches.forEach(b => (b.tt?.[wd] || []).forEach(s => L.push({ b, s })));
      if (!L.length) return toast(`કોઈ બેચના ટાઇમટેબલમાં ${DAYS[wd]} ના તાસ નથી.`, true);
      if (P.slots.length && !confirm("હાલના તાસ કાઢીને રોજનું સમયપત્રક લાવવું છે?")) return;
      P.slots = []; P.hol = false;
      L.sort((x, y) => toM(x.s.s) - toM(y.s.s)).forEach(({ b, s }) => {
        const sl = { b: b.id, bn: b.name, s: s.s, e: s.e || toT(toM(s.s) + 60), sub: s.sub || "", t: s.t || "", tn: s.tn || "" };
        const free = r => !P.slots.some(x => x.r === r && over(x, sl));
        const same = P.slots.find(x => x.b === b.id && free(x.r));
        sl.r = same?.r || (R.br[b.id] && free(R.br[b.id]) ? R.br[b.id] : R.rooms.find(free) || R.rooms[0]);
        P.slots.push(sl);
      });
      dirty = true; chime([660, 990]); draw(); toast("રોજનું સમયપત્રક આવ્યું. ફક્ત ફેરફાર કરો.");
    };
    $("#plast", v).onclick = async () => {
      const s = await getDoc(planRef(addDays(date, -7))).catch(() => null);
      if (!s?.exists() || !(s.data().slots || []).length) return toast("ગયા અઠવાડિયે આ દિવસનું સમયપત્રક બનાવ્યું નહોતું.", true);
      if (P.slots.length && !confirm("હાલના તાસ કાઢીને ગયા અઠવાડિયા જેવું લાવવું છે?")) return;
      P.slots = s.data().slots.map(x => ({ ...x })); P.hol = false; dirty = true; chime([660, 990]); draw();
    };
    $$("[data-p]", v).forEach(b => b.onclick = () => { buzz(); P.pub = { ...(P.pub || {}), [b.dataset.p]: !P.pub?.[b.dataset.p] }; dirty = true; draw(); });
    $("#psend", v).onclick = () => save(true);
    $("#psave", v)?.addEventListener("click", () => save(false));
    $$(".plslot", v).forEach(b => b.onclick = e => { e.stopPropagation(); buzz(); sheet(+b.dataset.i); });
    $$(".plcol", v).forEach(c => c.onclick = e => {
      if (e.target.closest(".plslot")) return;
      const rect = c.getBoundingClientRect(), y = e.clientY - rect.top, H0 = +(c.parentElement.querySelector(".pltm div")?.textContent.slice(0, 2) || 7);
      const m = H0 * 60 + Math.floor(y / PX * 2) * 30; buzz(); sheet(-1, c.dataset.r, toT(m));
    });
  };
  await load(); draw();
});

// ---------- શિક્ષક/વિદ્યાર્થી/વાલી માટે: પ્રકાશિત સમયપત્રક ----------
export async function publishedPlan(date, who) {
  try { const s = await getDoc(planRef(date)); if (!s.exists()) return null; const p = s.data(); return p.pub?.[who] ? p : null; } catch { return null; }
}
export function planCard(p, slots, title) {
  if (!p) return "";
  return `<div class="plcard"><div class="plh"><b>🗓 ${esc(title)}</b><span>${fmtD(p.date).slice(0, 5)}</span></div>
    ${p.hol ? `<div class="plr"><em>🏖</em><span>રજા છે. કોઈ વર્ગ નથી.</span></div>`
      : slots.length ? slots.map(s => `<div class="plr"><em>${esc(s.s)}–${esc(s.e)}</em><span><b>${esc(s.sub || s.bn)}</b>${s.sub ? ` • ${esc(s.bn)}` : ""} • ${esc(s.r)}${s.tn ? ` • ${esc(first(s.tn))}` : ""}</span></div>`).join("")
      : `<div class="plr"><em>—</em><span>તમારો કોઈ તાસ નથી.</span></div>`}</div>`;
}

// =============================================================
//  કાલે શું ભણાવીશ? (શિક્ષક નોંધે, સંચાલક જુએ)
//  diary/{બેચ}_{yyyy-mm}.days.DD.{k}.pl = "પ્રકરણ 4.2 …"  (at વગર = હજુ ભણાવ્યું નથી)
//  બીજા દિવસે ડાયરી લખતી વખતે આ જ લખાણ પહેલેથી ભરાયેલું આવે
// =============================================================
const shiftYm = (ym, k) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + k, 1); return `${d.getFullYear()}-${z2(d.getMonth() + 1)}`; };
export const nextDay = () => { let d = addDays(ymd(), 1); if (new Date(d + "T00:00:00").getDay() === 0) d = addDays(d, 1); return d; };
let BCACHE = null;
async function allBatches() {
  if (BCACHE?.k === S.branchId + S.year) return BCACHE.v;
  const q = await getDocs(query(collection(db, "batches"), where("branchId", "==", S.branchId), where("yearId", "==", S.year)));
  const v = q.docs.map(d => ({ id: d.id, ...d.data() })).filter(b => b.active !== false); BCACHE = { k: S.branchId + S.year, v }; return v;
}
// કાલના તાસ + નોંધ + છેલ્લે શું ભણાવ્યું
export async function lessonRows(date, who) {
  const plan = await loadPlan(date);
  if (plan?.hol) return { hol: true, rows: [] };
  const bs = await allBatches(), ym = date.slice(0, 7), dd = date.slice(8, 10);
  const L = [];
  bs.forEach(b => slotsFor(b, date).forEach(s => { const t = s.t || b.teacherId || ""; if (!who || t === who) L.push({ b, s: { ...s, t, tn: s.tn || (t === b.teacherId ? b.teacherName : "") || "" }, k: keyOf(s.s) }); }));
  if (!L.length) return { hol: false, rows: [] };
  const ids = [...new Set(L.map(x => x.b.id))];
  const docs = {}; await Promise.all(ids.map(async id => { const [a, p] = await Promise.all([getDiary(id, ym), getDiary(id, shiftYm(ym, -1))]); docs[id] = [p, a]; }));
  L.forEach(r => {
    const e = docs[r.b.id][1]?.days?.[dd]?.[r.k] || {}; r.pl = e.pl || ""; r.done = !!e.at;
    let best = null; docs[r.b.id].forEach(X => X && Object.entries(X.days || {}).forEach(([d2, day]) => { const dt = `${X.ym}-${d2}`; if (dt >= date) return;
      Object.entries(day || {}).forEach(([k, x]) => { if (x?.at && x.topic && (!r.s.sub || x.sub === r.s.sub) && (!best || dt + k > best.o)) best = { o: dt + k, t: x.topic }; }); }));
    r.last = best?.t || "";
  });
  L.sort((x, y) => String(x.s.s).localeCompare(String(y.s.s)));
  return { hol: false, rows: L };
}
// ગયા વખતના લખાણ પરથી ઝડપી વિકલ્પો: 4.2 → "4.2 ચાલુ", "4.3", "પ્રકરણ 5.1"
export function lessonChips(last) {
  const m = String(last || "").match(/(\d+)\s*[.\-]\s*(\d+)/) || String(last || "").match(/(\d+)/);
  const c = m ? +m[1] : 0, t = m && m[2] ? +m[2] : 0;
  const L = [];
  if (c && t) L.push([`${c}.${t} ચાલુ`, `પ્રકરણ ${c}.${t} (ચાલુ) `], [`${c}.${t + 1}`, `પ્રકરણ ${c}.${t + 1} `], [`પ્રકરણ ${c + 1}`, `પ્રકરણ ${c + 1}.1 `]);
  else if (c) L.push([`પ્રકરણ ${c} ચાલુ`, `પ્રકરણ ${c} (ચાલુ) `], [`${c}.1`, `પ્રકરણ ${c}.1 `], [`પ્રકરણ ${c + 1}`, `પ્રકરણ ${c + 1}.1 `]);
  else L.push(["પ્રકરણ 1", "પ્રકરણ 1.1 "]);
  L.push(["પુનરાવર્તન", "પુનરાવર્તન: "], ["ટેસ્ટ", "ટેસ્ટ: "]);
  return L;
}
export function lessonSheet(r, date, onDone) {
  const chips = lessonChips(r.last);
  const d = modal(`${r.s.s} • ${r.b.name}`, `<div class="stack">
    <p class="sub" style="margin:0">${[r.s.sub, r.s.r, fmtD(date)].filter(Boolean).map(esc).join(" • ")}</p>
    ${r.last ? `<div class="note" style="margin:0"><div><span class="sub">ગયા વખતે ભણાવ્યું</span><b style="display:block">${esc(r.last)}</b></div></div>` : ""}
    <div class="chips">${chips.map(([l, v], i) => `<button type="button" class="chip" data-lc="${i}">${esc(l)}</button>`).join("")}</div>
    <div class="field" style="margin:0"><label for="lpl">કાલે શું ભણાવશો? <span class="sub">(પ્રકરણ.ટોપિક, જેમ કે 4.2)</span></label>
      <input id="lpl" value="${esc(r.pl)}" maxlength="120" placeholder="પ્રકરણ 4.2 દ્વિઘાત સમીકરણ"></div>
    <button type="button" class="btn primary" id="lsave">${ic("check", 18)} સાચવો</button></div>`);
  const inp = d.querySelector("#lpl");
  $$("[data-lc]", d).forEach(b => b.onclick = () => { buzz(); const v = chips[+b.dataset.lc][1]; inp.value = /^(પુનરાવર્તન|ટેસ્ટ)/.test(v) && inp.value && !/^(પુનરાવર્તન|ટેસ્ટ)/.test(inp.value) ? v + inp.value : v; inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); });
  d.querySelector("#lsave").onclick = async () => {
    const pl = inp.value.trim(); if (!pl) return toast("શું ભણાવશો તે લખો.", true);
    const ym = date.slice(0, 7), dd = date.slice(8, 10);
    try {
      await setDoc(doc(db, "diary", `${r.b.id}_${ym}`), { branchId: S.branchId, yearId: S.year, batchId: r.b.id, batchName: r.b.name, ym,
        days: { [dd]: { [r.k]: { pl, plBy: S.me.loginId, sub: r.s.sub || "", s: r.s.s || "", e: r.s.e || "", t: r.s.t || "", tn: r.s.tn || "" } } } }, { merge: true });
      r.pl = pl; closeModal(); chime([660, 990]); toast("નોંધ સચવાઈ ✓"); onDone?.();
    } catch (e) { fail(e); }
  };
}
// શિક્ષકના હોમ માટે
export async function lessonCardT(host) {
  const date = nextDay(), R = await lessonRows(date, S.me.loginId).catch(() => null);
  if (!R || (!R.hol && !R.rows.length)) { host.innerHTML = ""; return; }
  const draw = () => {
    const left = R.rows.filter(r => !r.pl).length;
    host.innerHTML = `<div class="plcard lcard"><div class="plh"><b>🗓 ${date === addDays(ymd(), 1) ? "કાલે" : "સોમવારે"} તમારા ${R.rows.length} તાસ</b><span>${fmtD(date).slice(0, 5)}</span></div>
      ${R.hol ? `<div class="plr"><em>🏖</em><span>રજા છે. કોઈ વર્ગ નથી.</span></div>` : R.rows.map((r, i) => `<div class="plr lrow"><em>${esc(r.s.s)}</em><span class="grow"><b>${esc(r.s.sub || "તાસ")}</b> • ${esc(r.b.name)}${r.s.r ? ` • ${esc(r.s.r)}` : ""}
        ${r.pl ? `<span class="lok">✓ ${esc(r.pl)}</span>` : ""}</span><button type="button" class="${r.pl ? "lgo2" : "lgo"}" data-li="${i}">${r.pl ? "✏️" : "શું ભણાવશો?"}</button></div>`).join("")}
      ${!R.hol && !left ? `<span class="sub" style="color:#166534">બધા તાસની તૈયારી નોંધાઈ ગઈ 👍</span>` : ""}</div>`;
    $$("[data-li]", host).forEach(b => b.onclick = () => { buzz(); lessonSheet(R.rows[+b.dataset.li], date, draw); });
  };
  draw();
}
// સંચાલકના હોમ માટે
export async function prepCardA(host) {
  const date = nextDay(), R = await lessonRows(date).catch(() => null);
  if (!R || R.hol || !R.rows.length) { host.innerHTML = ""; return; }
  const ts = await getDocs(query(collection(db, "users"), where("branchId", "==", S.branchId), where("role", "==", "teacher"))).catch(() => ({ docs: [] }));
  const T = {}; ts.docs.forEach(d => T[d.id] = d.data());
  const done = R.rows.filter(r => r.pl).length, rows = [...R.rows].sort((a, b) => (a.pl ? 1 : 0) - (b.pl ? 1 : 0));
  const day = date === addDays(ymd(), 1) ? "કાલની" : "સોમવારની";
  host.innerHTML = `<div class="plcard pcard"><div class="plh"><b>📘 ${day} તૈયારી</b><span class="pcnt ${done === R.rows.length ? "ok" : ""}">${R.rows.length} માંથી ${done}</span></div>
    ${rows.slice(0, 8).map(r => { const tn = first(T[r.s.t]?.name || r.s.tn) || "શિક્ષક?", mob = T[r.s.t]?.mobile;
      return `<div class="plr"><em>${esc(r.s.s)}</em><span class="grow"><b>${esc(tn)}</b> • ${esc(r.b.name)}${r.s.sub ? " • " + esc(r.s.sub) : ""}<br>${r.pl ? `<span class="lok">${esc(r.pl)}</span>` : `<span class="lno">હજુ નથી લખ્યું</span>`}</span>
        ${!r.pl && mob ? `<a class="lwa" target="_blank" rel="noopener" href="${waLink(mob, `${tn}, ${fmtD(date)} ના ${r.s.s} ના ${r.b.name} ના તાસમાં શું ભણાવશો તે ગાંડિવ એપમાં નોંધી દેજો. આભાર 🙏`)}">યાદ</a>` : ""}</div>`; }).join("")}
    ${rows.length > 8 ? `<span class="sub">બીજા ${rows.length - 8} તાસ…</span>` : ""}</div>`;
}
