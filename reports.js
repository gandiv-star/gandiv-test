// =============================================================
//  ફેઝ 1B ભાગ 6: રિપોર્ટ (સંચાલક = પોતાની શાખા, માસ્ટર = બધી શાખા)
//  નવું કંઈ સચવાતું નથી: હાલના documents માંથી ગણતરી. બટન દબાવો ત્યારે જ વંચાય.
// =============================================================
import { db, doc, getDoc, getDocs, collection, query, where } from "./fb.js";
import { $, $$, esc, S, isAdmin, isMaster, toast, fail, busy, page, ic, fmtD, ymd, waLink } from "./core.js";
import { ACADEMY } from "./config.js";
import { loadSched, dueInfo } from "./fees.js";
import { SRC, WHY } from "./crm.js";
import { CAT } from "./help.js";

const MON = ["જાન્યુઆરી", "ફેબ્રુઆરી", "માર્ચ", "એપ્રિલ", "મે", "જૂન", "જુલાઈ", "ઑગસ્ટ", "સપ્ટેમ્બર", "ઑક્ટોબર", "નવેમ્બર", "ડિસેમ્બર"];
const z2 = n => String(n).padStart(2, "0");
export const ymLabel = ym => ym === "year" ? "આખું વર્ષ" : `${MON[+ym.slice(5) - 1]} ${ym.slice(0, 4)}`;
const money = n => "₹ " + Math.round(n || 0).toLocaleString("en-IN");
const lakh = n => n >= 1e5 ? `₹ ${(n / 1e5).toFixed(1).replace(/\.0$/, "")} લાખ` : money(n);
const pct = (a, b) => b ? Math.round(a * 100 / b) : null;
const get = async r => { try { const s = await getDoc(r); return s.exists() ? s.data() : null; } catch { return null; } };
const prevYm = (ym, k = 1) => { const d = new Date(+ym.slice(0, 4), +ym.slice(5) - 1 - k, 1); return `${d.getFullYear()}-${z2(d.getMonth() + 1)}`; };
// વર્ષના મહિના (જૂન થી આજ સુધી)
const yearMonths = () => { const y0 = +String(S.year).slice(0, 4), out = [], now = ymd().slice(0, 7); for (let i = 0; i < 12; i++) { const d = new Date(y0, 5 + i, 1), ym = `${d.getFullYear()}-${z2(d.getMonth() + 1)}`; if (ym > now) break; out.push(ym); } return out; };
const daysIn = ym => { const n = new Date(+ym.slice(0, 4), +ym.slice(5), 0).getDate(), t = ymd(); return Array.from({ length: n }, (_, i) => `${ym}-${z2(i + 1)}`).filter(d => d <= t); };

// ================= ગણતરી (એક શાખા, એક સમયગાળો) =================
export async function compute(br, per) {
  const yr = S.year, months = per === "year" ? yearMonths() : [per];
  const inPer = d => !!d && (per === "year" ? true : String(d).startsWith(per));
  const [rs, bq, sched, crm, hi, ha] = await Promise.all([
    get(doc(db, "rosters", `${br}_${yr}`)),
    getDocs(query(collection(db, "batches"), where("branchId", "==", br), where("yearId", "==", yr))).catch(() => ({ docs: [] })),
    loadSched(br).catch(() => ({})), get(doc(db, "crm", `${br}_${yr}`)), get(doc(db, "helpIdx", `${br}_${yr}`)), get(doc(db, "helpAnon", `${br}_${yr}`))]);
  const roster = Object.entries(rs?.list || {}).map(([id, r]) => ({ id, ...r })).filter(r => r && r.x !== "cancelled");
  const batches = bq.docs.map(d => ({ id: d.id, ...d.data() })).filter(b => b.active !== false).sort((a, b) => String(a.start || "99").localeCompare(String(b.start || "99")));
  const [fds, atts, dias, tix] = await Promise.all([
    Promise.all(months.map(m => get(doc(db, "feeDays", `${br}_${m}`)))),
    Promise.all(batches.map(b => Promise.all(months.map(m => get(doc(db, "attendance", `${b.id}_${m}`)))))),
    Promise.all(batches.map(b => Promise.all(months.map(m => get(doc(db, "diary", `${b.id}_${m}`)))))),
    Promise.all(batches.map(b => get(doc(db, "testIdx", `${b.id}_${yr}`))))]);
  // ---- ફી ----
  const mode = { cash: 0, upi: 0, cheque: 0, bank: 0 }; let rc = 0;
  fds.forEach(fd => Object.values(fd?.days || {}).forEach(d => { Object.keys(mode).forEach(k => mode[k] += Number(d[k]) || 0); rc += Number(d.n) || 0; }));
  const coll = Object.values(mode).reduce((a, b) => a + b, 0);
  const dueL = roster.map(r => ({ id: r.id, n: r.n, bn: r.bn, m: r.m, p: +r.p || 0, pd: +r.pd || 0, left: Math.max(0, (+r.p || 0) - (+r.pd || 0)), over: (+r.p > +r.pd) && dueInfo({ pay: r.p, paid: r.pd, plan: r.pl }, sched).over }))
    .filter(x => x.left > 0).sort((a, b) => b.over - a.over || b.left - a.left);
  const fee = { coll, mode, rc, due: dueL.reduce((a, x) => a + x.left, 0), total: roster.reduce((a, r) => a + (+r.p || 0), 0), list: dueL, over: dueL.filter(x => x.over).length };
  // ---- હાજરી + શિક્ષકો ----
  const stu = {}, bat = [], tch = {};
  const T = (id, nm) => (tch[id || nm || "?"] = tch[id || nm || "?"] || { n: nm || id || "—", ae: 0, ad: 0, de: 0, dd: 0 });
  batches.forEach((b, bi) => {
    const kids = roster.filter(r => r.b === b.id); let bp = 0, bt = 0;
    const tt = b.tt || {}, hasTT = Object.values(tt).some(a => (a || []).length);
    months.forEach((m, mi) => {
      const A = atts[bi][mi]?.days || {}, Dy = dias[bi][mi]?.days || {};
      daysIn(m).forEach(dt => {
        const dd = dt.slice(8), wd = String(new Date(dt + "T12:00").getDay()), day = A[dd], slots = tt[wd] || [];
        if (day && !day.hol) kids.forEach(k => { const st = day.s?.[k.id] || "p"; if (st === "h") return; const s = stu[k.id] = stu[k.id] || { id: k.id, n: k.n, bn: b.name, m: k.m, p: 0, t: 0 }; s.t++; bt++; if (st !== "a") { s.p++; bp++; } });
        // શિક્ષકો: ટાઇમટેબલ હોય તે દિવસે હાજરી + દરેક તાસની ડાયરી
        const expect = hasTT ? slots.length > 0 : wd !== "0";
        if (!expect || day?.hol || !kids.length || dt === ymd()) return;   // આજનો દિવસ પૂરો થયો નથી
        if (b.teacherId || b.teacherName) { const at = T(b.teacherId, b.teacherName); at.ae++; if (day) at.ad++; }
        slots.forEach(sl => { const t = T(sl.t, sl.tn); t.de++; const e = Dy[dd]?.[String(sl.s || "").replace(":", "")]; if (e && (e.topic || e.hw)) t.dd++; });
      });
    });
    bat.push({ id: b.id, n: b.name, pct: pct(bp, bt), kids: kids.length });
  });
  const sl = Object.values(stu).filter(s => s.t >= 4).map(s => ({ ...s, pct: pct(s.p, s.t) }));
  const tp = Object.values(stu).reduce((a, s) => a + s.p, 0), tt0 = Object.values(stu).reduce((a, s) => a + s.t, 0);
  const att = { pct: pct(tp, tt0), bat: bat.filter(b => b.pct != null), low: sl.filter(s => s.pct < 75).sort((a, b) => a.pct - b.pct) };
  const tl = Object.values(tch).filter(t => t.ae || t.de).map(t => ({ ...t, pct: pct(t.ad + t.dd, t.ae + t.de) })).sort((a, b) => a.pct - b.pct);
  const teach = { pct: pct(tl.reduce((a, t) => a + t.ad + t.dd, 0), tl.reduce((a, t) => a + t.ae + t.de, 0)), list: tl };
  // ---- પરિણામ ----
  const rb = []; let ps = 0, pn = 0, nt = 0;
  batches.forEach((b, bi) => {
    const ts = Object.values(tix[bi]?.list || {}).filter(t => t && t.n && t.max && inPer(t.date));
    if (!ts.length) return;
    const av = ts.reduce((a, t) => a + t.avg * 100 / t.max, 0) / ts.length, best = Math.max(...ts.map(t => t.hi * 100 / t.max));
    rb.push({ n: b.name, avg: Math.round(av), best: Math.round(best), tests: ts.length }); ps += av * ts.length; pn += ts.length; nt += ts.length;
  });
  const res = { avg: pn ? Math.round(ps / pn) : null, tests: nt, bat: rb.sort((a, b) => b.avg - a.avg) };
  // ---- પ્રવેશ (CRM) ----
  const L = Object.values(crm?.list || {}).filter(x => x && inPer(ymd(new Date(x.at || 0))));
  const bySrc = {}, why = {};
  L.forEach(x => { const k = x.src || "office"; bySrc[k] = bySrc[k] || { q: 0, j: 0 }; bySrc[k].q++; if (x.st === "joined") bySrc[k].j++; if (x.st === "no") why[x.why || "other"] = (why[x.why || "other"] || 0) + 1; });
  const adm = { q: L.length, j: L.filter(x => x.st === "joined").length, demo: L.filter(x => x.st === "demo").length, bySrc, why };
  // ---- મદદ ----
  const H = Object.values(hi?.list || {}).filter(x => x && inPer(ymd(new Date(x.at || 0))));
  const byCat = {}; H.forEach(x => { byCat[x.cat] = (byCat[x.cat] || 0) + 1; });
  const help = { n: H.length, ans: H.filter(x => x.st === "ans").length, anon: Object.values(ha?.list || {}).filter(a => a && inPer(ymd(new Date(a.at || 0)))).length, byCat };
  return { br, per, students: roster.length, batches: batches.length, fee, att, teach, res, adm, help };
}

// ================= Excel (CSV) અને PDF =================
function csv(name, rows) {
  const s = "﻿" + rows.map(r => r.map(c => { const t = String(c ?? ""); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; }).join(",")).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([s], { type: "text/csv;charset=utf-8" })); a.download = `${name}.csv`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  toast("ફાઇલ ડાઉનલોડ થઈ (Excel માં ખૂલશે).");
}
function printHtml(title, body) {
  const html = `<!doctype html><html lang="gu"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Gujarati:wght@400;700&display=swap" rel="stylesheet">
<style>body{font-family:"Noto Sans Gujarati",sans-serif;margin:24px;color:#0F172A}h1{margin:0;font-size:22px;color:#14225A}h2{font-size:16px;margin:18px 0 6px;color:#14225A}
.hd{display:flex;gap:12px;align-items:center;border-bottom:3px solid #F5C542;padding-bottom:10px}.hd img{width:54px;height:54px;border-radius:50%}.sub{color:#475569;font-size:13px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{border:1px solid #CBD5E1;padding:5px 7px;text-align:left}th{background:#EEF2FF}.num{text-align:right}
.k{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}.k div{border:1px solid #CBD5E1;border-radius:10px;padding:8px}.k b{display:block;font-size:18px}
.ft{margin-top:22px;font-size:12px;color:#475569;border-top:1px solid #CBD5E1;padding-top:8px}@media print{body{margin:10mm}}</style></head><body>
<div class="hd"><img src="${location.href.split("#")[0].replace(/[^/]*$/, "")}logo.png" alt=""><div><h1>${esc(ACADEMY.name)}</h1><div class="sub">${esc(ACADEMY.posterLine || "")}</div></div></div>
${body}<div class="ft">${esc(ACADEMY.address || "")} • 📞 ${esc(ACADEMY.phone)} • તૈયાર: ${fmtD(ymd())}</div>
<script>window.onload=()=>setTimeout(()=>print(),600)<\/script></body></html>`;
  const w = window.open(URL.createObjectURL(new Blob([html], { type: "text/html" })), "_blank");
  if (!w) toast("પૉપ-અપ બંધ છે. બ્રાઉઝરમાં પરવાનગી આપો.", true);
}
const tbl = (head, rows) => `<table><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i && typeof c === "number" ? "num" : ""}">${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;

// ================= રિપોર્ટ પાનું =================
let BRS = [];
page("reports", async v => {
  if (!isAdmin()) { location.hash = "#/home"; return; }
  const cur = ymd().slice(0, 7), pers = [cur, prevYm(cur), prevYm(cur, 2), "year"];
  let per = sessionStorage.getItem("gv_rper") || cur, open = sessionStorage.getItem("gv_ropen") || "", br = S.branchId, R = null, CMP = null;
  if (!pers.includes(per)) per = cur;
  BRS = isMaster() ? (S.branches || []).filter(b => b.active !== false) : [];
  const bname = id => (S.branches || []).find(b => b.id === id)?.name || "";
  const load = async () => { v.innerHTML = `<div class="empty">ગણતરી થાય છે…</div>`; try { R = br === "all" ? null : await compute(br, per); if (br === "all") CMP = await Promise.all((BRS || []).map(async b => ({ b, r: await compute(b.id, per) }))); } catch (e) { fail(e); } draw(); };
  const tile = (k, e, l, val, sub) => `<button type="button" class="rtile ${open === k ? "on" : ""}" data-open="${k}"><span>${e} ${l}</span><b>${val}</b><span class="sub">${sub}</span></button>`;
  const draw = () => {
    const P = per, top = `
      <div class="row-between"><h1 class="page-title" style="margin:0">📊 રિપોર્ટ</h1><a class="btn line" href="#/msum/${P === "year" ? prevYm(cur) : P}">📄 સારાંશ</a></div>
      ${isMaster() && (BRS || []).length > 1 ? `<div class="hscroll">${BRS.map(b => `<button type="button" class="chip ${br === b.id ? "on" : ""}" data-br="${esc(b.id)}">${esc(b.name)}</button>`).join("")}<button type="button" class="chip ${br === "all" ? "on" : ""}" data-br="all">બધી શાખાઓ</button></div>` : ""}
      <div class="hscroll">${pers.map(p => `<button type="button" class="chip ${per === p ? "on" : ""}" data-per="${p}">${ymLabel(p)}</button>`).join("")}</div>`;
    if (br === "all") {
      const rows = (CMP || []).map(({ b, r }) => [b.name, money(r.fee.coll), lakh(r.fee.due), r.att.pct == null ? "-" : r.att.pct + "%", r.res.avg == null ? "-" : r.res.avg + "%", `${r.adm.j}/${r.adm.q}`, r.students]);
      const sum = (CMP || []).reduce((a, { r }) => ({ c: a.c + r.fee.coll, d: a.d + r.fee.due, j: a.j + r.adm.j, q: a.q + r.adm.q, s: a.s + r.students }), { c: 0, d: 0, j: 0, q: 0, s: 0 });
      v.innerHTML = top + `<div class="card" style="overflow-x:auto;padding:10px"><table class="rtbl"><tr><th>શાખા</th><th>ફી જમા</th><th>બાકી</th><th>હાજરી</th><th>પરિણામ</th><th>પ્રવેશ</th><th>વિદ્યાર્થી</th></tr>
        ${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}<tr class="tot"><td>કુલ</td><td>${money(sum.c)}</td><td>${lakh(sum.d)}</td><td></td><td></td><td>${sum.j}/${sum.q}</td><td>${sum.s}</td></tr></table></div>
        <button type="button" class="btn line" id="cmpx">⬇ Excel</button>`;
      wire(); $("#cmpx", v).onclick = () => csv(`ગાંડિવ_શાખાઓ_${per}`, [["શાખા", "ફી જમા", "બાકી", "હાજરી %", "પરિણામ %", "પ્રવેશ/પૂછપરછ", "વિદ્યાર્થી"], ...(CMP || []).map(({ b, r }) => [b.name, r.fee.coll, r.fee.due, r.att.pct ?? "", r.res.avg ?? "", `${r.adm.j}/${r.adm.q}`, r.students])]);
      return;
    }
    if (!R) { v.innerHTML = top; wire(); return; }
    const r = R;
    v.innerHTML = top + `
      <div class="rgrid">
        ${tile("fee", "💰", "ફી", lakh(r.fee.coll), `${per === "year" ? "વર્ષમાં" : "આ મહિને"} જમા • ${lakh(r.fee.due)} બાકી`)}
        ${tile("att", "✅", "હાજરી", r.att.pct == null ? "—" : r.att.pct + "%", r.att.low.length ? `${r.att.low.length} વિદ્યાર્થી 75% થી ઓછી` : "બધા 75% થી વધુ")}
        ${tile("res", "🏆", "પરિણામ", r.res.avg == null ? "—" : r.res.avg + "%", `સરેરાશ • ${r.res.tests} ટેસ્ટ`)}
        ${tile("adm", "📞", "પ્રવેશ", `${r.adm.j} / ${r.adm.q}`, "પ્રવેશ / પૂછપરછ")}
        ${tile("tch", "👩‍🏫", "શિક્ષકો", r.teach.pct == null ? "—" : r.teach.pct + "%", "હાજરી + ડાયરી સમયસર")}
        ${tile("help", "💬", "મદદ", r.help.n + r.help.anon, r.help.n ? `${r.help.ans} ને જવાબ${r.help.n > r.help.ans ? ` • ${r.help.n - r.help.ans} બાકી` : " ✓"}` : "કોઈ વાત નથી")}
      </div>
      <div id="rdet">${open ? detail(open, r) : ""}</div>`;
    wire();
  };
  const bar = (p, c = "#16A34A") => `<div class="pgb"><i style="width:${Math.max(0, Math.min(100, p || 0))}%;background:${c}"></i></div>`;
  const tools = k => `<div class="rtools"><button type="button" class="btn line" data-csv="${k}">⬇ Excel</button><button type="button" class="btn line" data-pdf="${k}">🖨 PDF / પ્રિન્ટ</button></div>`;
  const detail = (k, r) => {
    if (k === "fee") return `<div class="card" style="gap:6px"><h2>💰 ફી • ${ymLabel(per)}</h2>
      <div class="grid2 stat4"><div class="card"><span class="sub">જમા</span><b>${money(r.fee.coll)}</b><span class="sub">${r.fee.rc} પહોંચ</span></div><div class="card"><span class="sub">કુલ બાકી (વર્ષ)</span><b style="color:#DC2626">${money(r.fee.due)}</b><span class="sub">${r.fee.over} ની મુદત વીતી</span></div></div>
      <span class="sub">રોકડ ${money(r.fee.mode.cash)} • UPI ${money(r.fee.mode.upi)} • ચેક ${money(r.fee.mode.cheque)} • બેંક ${money(r.fee.mode.bank)}</span>
      <h3 style="margin:8px 0 0">બાકી ફીની યાદી • ${r.fee.list.length}</h3>
      ${r.fee.list.slice(0, 40).map(x => `<div class="srow" style="min-height:44px"><a class="grow" href="#/student/${encodeURIComponent(x.id)}" style="color:inherit;text-decoration:none"><b>${esc(x.n)}</b><span class="sub" style="display:block">${esc(x.bn || "")}${x.over ? " • <b style='color:#DC2626'>મુદત વીતી</b>" : ""}</span></a><b>${money(x.left)}</b></div>`).join("") || `<p class="muted">કોઈ બાકી નથી 🎉</p>`}
      ${r.fee.list.length > 40 ? `<p class="sub">…બાકીના ${r.fee.list.length - 40} Excel માં</p>` : ""}${tools("fee")}</div>`;
    if (k === "att") return `<div class="card" style="gap:6px"><h2>✅ હાજરી • ${ymLabel(per)}</h2>
      ${r.att.bat.map(b => `<div><div class="row-between"><span>${esc(b.n)}</span><b>${b.pct}%</b></div>${bar(b.pct, b.pct < 75 ? "#DC2626" : "#16A34A")}</div>`).join("") || `<p class="muted">હજુ હાજરી લેવાઈ નથી.</p>`}
      ${r.att.low.length ? `<h3 style="margin:10px 0 0">75% થી ઓછી હાજરી • ${r.att.low.length}</h3>
      ${r.att.low.map(s => `<div class="srow" style="min-height:44px"><span class="grow"><b>${esc(s.n)}</b><span class="sub" style="display:block">${esc(s.bn)} • ${s.p}/${s.t} દિવસ</span></span><b style="color:#DC2626;margin-right:8px">${s.pct}%</b>
        ${s.m ? `<a class="btn wa" style="min-height:38px;padding:0 10px" target="_blank" rel="noopener" href="${waLink(s.m, `${ACADEMY.name}\nનમસ્તે! ${String(s.n).split(" ")[1] || s.n} ની ${ymLabel(per)} ની હાજરી ${s.pct}% છે (${s.p}/${s.t} દિવસ). નિયમિત હાજરી ખૂબ જરૂરી છે, ધ્યાન રાખવા વિનંતી 🙏\n📞 ${ACADEMY.phone}`)}">${ic("wa", 16)}</a>` : ""}</div>`).join("")}` : ""}${tools("att")}</div>`;
    if (k === "res") return `<div class="card" style="gap:6px"><h2>🏆 પરિણામ • ${ymLabel(per)}</h2>
      ${r.res.bat.map(b => `<div><div class="row-between"><span>${esc(b.n)} <span class="sub">• ${b.tests} ટેસ્ટ • ઊંચા ${b.best}%</span></span><b>${b.avg}%</b></div>${bar(b.avg, "#7C3AED")}</div>`).join("") || `<p class="muted">આ સમયમાં ગુણ ભરેલી કોઈ ટેસ્ટ નથી.</p>`}${tools("res")}</div>`;
    if (k === "adm") return `<div class="card" style="gap:6px"><h2>📞 પ્રવેશ • ${ymLabel(per)}</h2>
      <span class="sub">${r.adm.q} પૂછપરછ • ${r.adm.j} પ્રવેશ (${pct(r.adm.j, r.adm.q) ?? 0}%) • ${r.adm.demo} ડેમો બાકી</span>
      ${Object.entries(r.adm.bySrc).sort((a, b) => b[1].q - a[1].q).map(([k2, s]) => `<div class="row-between"><span>${esc(SRC[k2] || k2)}</span><span class="sub">${s.q} → <b style="color:#15803D">${s.j}</b></span></div>`).join("")}
      ${Object.keys(r.adm.why).length ? `<h3 style="margin:8px 0 0">ના પાડવાનાં કારણો</h3>${Object.entries(r.adm.why).sort((a, b) => b[1] - a[1]).map(([k2, c]) => `<div class="row-between"><span>${esc(WHY[k2] || k2)}</span><b>${c}</b></div>`).join("")}` : ""}
      <a class="btn line" href="#/crm-rep">CRM નો વિગતવાર રિપોર્ટ</a>${tools("adm")}</div>`;
    if (k === "tch") return `<div class="card" style="gap:6px"><h2>👩‍🏫 શિક્ષકો • ${ymLabel(per)}</h2><span class="sub">ટાઇમટેબલ પ્રમાણે: હાજરી લીધી અને દરેક તાસની ડાયરી લખી. ફક્ત સંચાલક જુએ.</span>
      ${r.teach.list.map(t => `<div><div class="row-between"><span><b>${esc(t.n)}</b><span class="sub" style="display:block">${t.ae ? `હાજરી ${t.ad}/${t.ae}` : ""}${t.ae && t.de ? " • " : ""}${t.de ? `ડાયરી ${t.dd}/${t.de}` : ""}</span></span><b>${t.pct}%</b></div>${bar(t.pct, t.pct < 80 ? "#F59E0B" : "#16A34A")}</div>`).join("") || `<p class="muted">ટાઇમટેબલ ગોઠવાય એટલે અહીં દેખાશે.</p>`}${tools("tch")}</div>`;
    if (k === "help") return `<div class="card" style="gap:6px"><h2>💬 મદદ • ${ymLabel(per)}</h2>
      <span class="sub">${r.help.n} વાત • ${r.help.ans} ને જવાબ • 🔒 ${r.help.anon} નામ વગર</span>
      ${Object.entries(r.help.byCat).sort((a, b) => b[1] - a[1]).map(([k2, c]) => `<div class="row-between"><span>${CAT[k2]?.[0] || ""} ${esc(CAT[k2]?.[1] || k2)}</span><b>${c}</b></div>`).join("")}
      <a class="btn line" href="#/helpdesk">💬 મદદ ઇનબોક્સ</a></div>`;
    return "";
  };
  const rowsOf = (k, r) => k === "fee" ? [["વિદ્યાર્થી", "બેચ", "મોબાઇલ", "કુલ ફી", "ભરેલી", "બાકી", "મુદત વીતી"], ...r.fee.list.map(x => [x.n, x.bn, x.m, x.p, x.pd, x.left, x.over ? "હા" : ""])]
    : k === "att" ? [["બેચ / વિદ્યાર્થી", "હાજર દિવસ", "કુલ દિવસ", "%"], ...r.att.bat.map(b => [b.n, "", "", b.pct]), [""], ...Object.values(r.att.low).map(s => [s.n + " (" + s.bn + ")", s.p, s.t, s.pct])]
    : k === "res" ? [["બેચ", "ટેસ્ટ", "સરેરાશ %", "ઊંચા %"], ...r.res.bat.map(b => [b.n, b.tests, b.avg, b.best])]
    : k === "adm" ? [["ક્યાંથી", "પૂછપરછ", "પ્રવેશ"], ...Object.entries(r.adm.bySrc).map(([k2, s]) => [SRC[k2] || k2, s.q, s.j])]
    : k === "tch" ? [["શિક્ષક", "હાજરી લીધી", "હાજરી કુલ", "ડાયરી લખી", "ડાયરી કુલ", "%"], ...r.teach.list.map(t => [t.n, t.ad, t.ae, t.dd, t.de, t.pct])] : [];
  const titles = { fee: "બાકી ફીની યાદી", att: "હાજરી રિપોર્ટ", res: "પરિણામ રિપોર્ટ", adm: "પ્રવેશ રિપોર્ટ", tch: "શિક્ષકોનો રિપોર્ટ" };
  const wire = () => {
    $$("[data-per]", v).forEach(c => c.onclick = () => { per = c.dataset.per; sessionStorage.setItem("gv_rper", per); load(); });
    $$("[data-br]", v).forEach(c => c.onclick = () => { br = c.dataset.br; load(); });
    $$("[data-open]", v).forEach(c => c.onclick = () => { open = open === c.dataset.open ? "" : c.dataset.open; sessionStorage.setItem("gv_ropen", open); draw(); if (open) $("#rdet", v)?.scrollIntoView({ behavior: "smooth", block: "start" }); });
    $$("[data-csv]", v).forEach(b => b.onclick = () => csv(`ગાંડિવ_${titles[b.dataset.csv]}_${per}`.replace(/\s+/g, "_"), rowsOf(b.dataset.csv, R)));
    $$("[data-pdf]", v).forEach(b => b.onclick = () => { const k = b.dataset.pdf, rows = rowsOf(k, R);
      printHtml(titles[k], `<h2>${esc(titles[k])} • ${esc(ymLabel(per))}${bname(br) ? " • " + esc(bname(br)) : ""}</h2>${tbl(rows[0], rows.slice(1).filter(x => x.length > 1))}`); });
  };
  load();
});

// ================= મહિનાનો સારાંશ (એક પાનું, બ્રાન્ડ સાથે) =================
page("msum", async v => {
  if (!isAdmin()) { location.hash = "#/home"; return; }
  const ym = decodeURIComponent(location.hash.split("/")[2] || "") || prevYm(ymd().slice(0, 7));
  v.innerHTML = `<div class="empty">સારાંશ તૈયાર થાય છે…</div>`;
  let r; try { r = await compute(S.branchId, ym); } catch (e) { return fail(e); }
  const L = ymLabel(ym), bn = (S.branches || []).find(b => b.id === S.branchId)?.name || "";
  const kpi = [["💰 ફી જમા", money(r.fee.coll)], ["⏳ બાકી ફી", lakh(r.fee.due)], ["✅ હાજરી", r.att.pct == null ? "—" : r.att.pct + "%"], ["🏆 પરિણામ", r.res.avg == null ? "—" : r.res.avg + "%"], ["📞 પ્રવેશ", `${r.adm.j} / ${r.adm.q}`], ["👩‍🏫 શિક્ષકો", r.teach.pct == null ? "—" : r.teach.pct + "%"]];
  const body = `<h2>📄 ${esc(L)} નો સારાંશ${bn ? " • " + esc(bn) : ""}</h2>
    <div class="k">${kpi.map(([a, b]) => `<div>${a}<b>${b}</b></div>`).join("")}</div>
    <h2>વિદ્યાર્થી</h2><p>કુલ ${r.students} વિદ્યાર્થી • ${r.batches} બેચ • ${r.fee.over} ની ફીની મુદત વીતી • ${r.att.low.length} ની હાજરી 75% થી ઓછી</p>
    ${r.att.bat.length ? `<h2>બેચ પ્રમાણે હાજરી</h2>${tbl(["બેચ", "હાજરી %"], r.att.bat.map(b => [b.n, b.pct]))}` : ""}
    ${r.res.bat.length ? `<h2>બેચ પ્રમાણે પરિણામ</h2>${tbl(["બેચ", "ટેસ્ટ", "સરેરાશ %", "ઊંચા %"], r.res.bat.map(b => [b.n, b.tests, b.avg, b.best]))}` : ""}
    ${Object.keys(r.adm.bySrc).length ? `<h2>પૂછપરછ ક્યાંથી</h2>${tbl(["ક્યાંથી", "પૂછપરછ", "પ્રવેશ"], Object.entries(r.adm.bySrc).map(([k, s]) => [SRC[k] || k, s.q, s.j]))}` : ""}`;
  const text = `*${ACADEMY.name}*${bn ? " – " + bn : ""}\n📄 *${L} નો સારાંશ*\n\n${kpi.map(([a, b]) => `${a}: *${b}*`).join("\n")}\n\n👥 ${r.students} વિદ્યાર્થી • ${r.batches} બેચ\n⚠️ ${r.fee.over} ની ફીની મુદત વીતી • ${r.att.low.length} ની હાજરી 75% થી ઓછી`;
  v.innerHTML = `
    <div class="row-between"><a class="btn line" href="#/reports">${ic("back", 18)} રિપોર્ટ</a></div>
    <div class="hscroll">${[0, 1, 2].map(i => { const m = prevYm(ymd().slice(0, 7), i); return `<a class="chip ${m === ym ? "on" : ""}" href="#/msum/${m}">${ymLabel(m)}</a>`; }).join("")}</div>
    <div class="card msum">${body.replace(/<h2>/g, "<h3>").replace(/<\/h2>/g, "</h3>")}</div>
    <div class="grid2"><button type="button" class="btn line big" id="mpdf">🖨 PDF / પ્રિન્ટ</button><a class="btn wa big" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">${ic("wa", 18)} WhatsApp</a></div>`;
  $("#mpdf", v).onclick = () => printHtml(`${L} નો સારાંશ`, body);
});

// ડેશબોર્ડ: મહિનાની 1 થી 5 તારીખ સુધી "ગયા મહિનાનો સારાંશ તૈયાર"
export function summaryTodo() {
  if (!isAdmin()) return null;
  const t = ymd(); if (+t.slice(8) > 5) return null;
  const pm = prevYm(t.slice(0, 7));
  return [1, "#0EA5E9", `${ymLabel(pm)} નો સારાંશ તૈયાર`, "PDF કે WhatsApp પર મોકલો", `#/msum/${pm}`];
}
