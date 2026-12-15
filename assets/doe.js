/* Plans d'expériences : moteur de calcul partagé (génération des plans, ajustement, graphiques SVG).
   Aucune dépendance. Utilisé par plans-experiences-generateur.html et plans-experiences-analyse.html. */
(function (root) {
'use strict';
const D = {};
D.LET = 'ABCDEFGHJKLMNOPQ'; // la lettre I est réservée à l'identité (I = ABCD...)

/* ---------- Formatage ---------- */
D.fmt = (x, d = 4) => Number.isFinite(x) ? x.toLocaleString('fr-FR', { maximumFractionDigits: d }) : '—';
D.fmtP = p => !Number.isFinite(p) ? '—' : p < 0.0001 ? '< 0,0001' : p.toLocaleString('fr-FR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
D.num = s => { if (s == null) return NaN; if (typeof s === 'number') return s; s = String(s).trim().replace(/[\s ]/g, '').replace(',', '.'); return s === '' ? NaN : Number(s); };
D.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
D.csvNum = x => Number.isFinite(x) ? String(+x.toFixed(6)).replace('.', ',') : '';

/* ---------- Lois statistiques ---------- */
function lnGamma(z) {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
  z -= 1; let x = c[0]; for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}
function betacf(a, b, x) {
  const FP = 1e-300; let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap;
  if (Math.abs(d) < FP) d = FP; d = 1 / d; let h = d;
  for (let m = 1; m <= 400; m++) {
    const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c;
    aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d;
    const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-15) break;
  }
  return h;
}
function ibeta(a, b, x) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
D.pT = (t, df) => ibeta(df / 2, 0.5, df / (df + t * t));          // p bilatérale de Student
D.pF = (F, d1, d2) => F <= 0 ? 1 : ibeta(d2 / 2, d1 / 2, d2 / (d2 + d1 * F)); // P(F > f)
D.tInv = (alpha, df) => { let lo = 0, hi = 1e4; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (D.pT(m, df) > alpha) lo = m; else hi = m; } return (lo + hi) / 2; };
D.normInv = p => { // Acklam
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
    d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], pl = 0.02425;
  let q, r;
  if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
};
const median = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };

/* ---------- Algèbre linéaire ---------- */
D.inv = A => {
  const n = A.length, M = A.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => +(i === j))));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]]; const v = M[c][c]; for (let j = 0; j < 2 * n; j++) M[c][j] /= v;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c]; if (f) for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j]; }
  }
  return M.map(r => r.slice(n));
};
D.eigSym = A => { // valeurs propres d'une matrice symétrique (Jacobi)
  const n = A.length, a = A.map(r => r.slice());
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += a[i][j] ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(a[p][q]) < 1e-30) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
    }
  }
  return a.map((r, i) => r[i]).sort((x, y) => x - y);
};

/* ---------- Génération des plans ---------- */
D.full2k = k => Array.from({ length: 2 ** k }, (_, r) => Array.from({ length: k }, (_, j) => (r >> j) & 1 ? 1 : -1)); // ordre de Yates
D.maskName = (m, k) => { let s = ''; for (let j = 0; j < k; j++) if (m >> j & 1) s += D.LET[j]; return s || 'I'; };
const popc = m => { let c = 0; while (m) { c += m & 1; m >>= 1; } return c; };
D.popc = popc;
// Générateurs recommandés (résolution maximale, aberration minimale) pour 2^(k-p)
D.DEFAULT_GENS = {
  '3-1': ['AB'], '4-1': ['ABC'], '5-1': ['ABCD'], '5-2': ['AB', 'AC'], '6-1': ['ABCDE'], '6-2': ['ABC', 'BCD'], '6-3': ['AB', 'AC', 'BC'],
  '7-1': ['ABCDEF'], '7-2': ['ABCD', 'ABDE'], '7-3': ['ABC', 'BCD', 'ACD'], '7-4': ['AB', 'AC', 'BC', 'ABC']
};
D.parseWord = (w, nb) => {
  w = String(w).toUpperCase().replace(/[^A-Z]/g, ''); let m = 0;
  for (const ch of w) { const j = D.LET.indexOf(ch); if (j < 0 || j >= nb) throw new Error(`La lettre ${ch} n'est pas un facteur de base (facteurs de base : ${D.LET.slice(0, nb).split('').join(', ')}).`); if (m >> j & 1) throw new Error(`La lettre ${ch} apparaît deux fois dans « ${w} ».`); m |= 1 << j; }
  if (popc(m) < 2) throw new Error(`Le générateur « ${w || '∅'} » doit contenir au moins deux facteurs de base.`);
  return m;
};
D.fractional = (k, p, words) => {
  const nb = k - p, base = D.full2k(nb), masks = words.map(w => D.parseWord(w, nb));
  const rows = base.map(r => r.concat(masks.map(m => r.reduce((pr, v, j) => m >> j & 1 ? pr * v : pr, 1))));
  const genWords = masks.map((m, i) => m | 1 << (nb + i));
  const sub = [0]; for (const g of genWords) { const L = sub.length; for (let i = 0; i < L; i++) sub.push(sub[i] ^ g); }
  const defining = sub.filter(x => x).sort((a, b) => popc(a) - popc(b) || a - b);
  return { rows, masks, genWords, defining, resolution: Math.min(...defining.map(popc)), sub };
};
D.aliasChains = (k, sub, maxShow = 3) => {
  const seen = new Set(), chains = [];
  const all = []; for (let m = 1; m < 1 << k; m++) all.push(m);
  all.sort((a, b) => popc(a) - popc(b) || a - b);
  for (const m of all) {
    if (seen.has(m)) continue;
    const mem = sub.map(s => m ^ s).filter(x => x); mem.forEach(x => seen.add(x));
    mem.sort((a, b) => popc(a) - popc(b) || a - b);
    if (popc(mem[0]) > 2) continue;
    chains.push({ lead: mem[0], members: mem, shown: mem.filter(x => popc(x) <= maxShow), hidden: mem.filter(x => popc(x) > maxShow).length });
  }
  return chains;
};
// Tables de Taguchi
D.taguchi2 = n => { // L4 (n=2), L8 (n=3), L16 (n=4) : colonnes dans l'ordre standard de Taguchi
  const N = 2 ** n, rows = [];
  for (let r = 0; r < N; r++) { const bits = Array.from({ length: n }, (_, t) => (r >> (n - 1 - t)) & 1), row = [];
    for (let j = 1; j < N; j++) { let x = 0; for (let t = 0; t < n; t++) if (j >> t & 1) x ^= bits[t]; row.push(1 + x); } rows.push(row); }
  return rows;
};
D.TAGUCHI = {
  L4: { levels: 2, rows: () => D.taguchi2(2), def: [1, 2, 3] },
  L8: { levels: 2, rows: () => D.taguchi2(3), def: [1, 2, 4, 7, 3, 5, 6] },
  L16: { levels: 2, rows: () => D.taguchi2(4), def: [1, 2, 4, 8, 15, 3, 5, 6, 7, 9, 10, 11, 12, 13, 14] },
  L9: { levels: 3, rows: () => [[1,1,1,1],[1,2,2,2],[1,3,3,3],[2,1,2,3],[2,2,3,1],[2,3,1,2],[3,1,3,2],[3,2,1,3],[3,3,2,1]], def: [1, 2, 3, 4] }
};
D.ccd = (k, alpha) => {
  const rows = D.full2k(k).map(r => ({ x: r, type: 'Factoriel' }));
  for (let j = 0; j < k; j++) for (const s of [-1, 1]) rows.push({ x: Array.from({ length: k }, (_, i) => i === j ? s * alpha : 0), type: 'Axial' });
  return rows;
};
D.bbd = k => {
  const rows = [];
  for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) for (const a of [-1, 1]) for (const b of [-1, 1]) { const x = Array(k).fill(0); x[i] = a; x[j] = b; rows.push({ x, type: 'Arête' }); }
  return rows;
};
D.shuffle = n => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- Modèle ---------- */
// Un terme = liste d'indices de facteurs (produit) ; sq = carré d'un facteur
D.termName = (t, labels) => t.sq ? labels[t.f[0]] + '²' : t.f.map(i => labels[i]).join('·');
D.termVal = (t, x) => t.sq ? x[t.f[0]] ** 2 : t.f.reduce((p, i) => p * x[i], 1);
D.buildTerms = (k, nLevels, mode) => {
  const T = [];
  for (let i = 0; i < k; i++) T.push({ f: [i], order: 1 });
  if (mode === 'int2' || mode === 'quad') for (let i = 0; i < k; i++) for (let j = i + 1; j < k; j++) T.push({ f: [i, j], order: 2 });
  if (mode === 'full') for (let o = 2; o <= k; o++) for (let m = 1; m < 1 << k; m++) if (popc(m) === o) { const f = []; for (let j = 0; j < k; j++) if (m >> j & 1) f.push(j); T.push({ f, order: o }); }
  if (mode === 'quad') for (let i = 0; i < k; i++) if (nLevels[i] >= 3) T.push({ f: [i], sq: true, order: 2 });
  return T;
};
D.fit = (X, y, terms) => {
  const n = y.length, cols = [Array(n).fill(1)], kept = [], aliased = [], basis = [];
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const tryAdd = (v) => { let r = v.slice(); for (const q of basis) { const c = dot(q, r); r = r.map((x, i) => x - c * q[i]); } const nr = Math.sqrt(dot(r, r)), nv = Math.sqrt(dot(v, v)); if (nr < 1e-8 * Math.max(1, nv)) return false; basis.push(r.map(x => x / nr)); return true; };
  tryAdd(cols[0]);
  for (const t of terms) {
    const v = X.map(x => D.termVal(t, x));
    if (tryAdd(v)) { kept.push(t); cols.push(v); }
    else { // identifier un terme déjà retenu identique au signe près
      let with_ = null; for (let j = 0; j < cols.length; j++) { const c = cols[j]; if (c.every((u, i) => Math.abs(u - v[i]) < 1e-9)) with_ = { j, s: 1 }; else if (c.every((u, i) => Math.abs(u + v[i]) < 1e-9)) with_ = { j, s: -1 }; if (with_) break; }
      aliased.push({ t, with: with_ ? (with_.j === 0 ? { mean: true, s: with_.s } : { t: kept[with_.j - 1], s: with_.s }) : null });
    }
  }
  const p = cols.length, XtX = Array.from({ length: p }, (_, a) => Array.from({ length: p }, (_, b) => dot(cols[a], cols[b])));
  const Ci = D.inv(XtX); if (!Ci) return { error: 'Matrice X\'X singulière : le plan ne permet pas d\'estimer ce modèle.' };
  const Xty = cols.map(c => dot(c, y)), beta = Ci.map(r => dot(r, Xty));
  const yhat = y.map((_, i) => cols.reduce((s, c, j) => s + c[i] * beta[j], 0)), res = y.map((v, i) => v - yhat[i]);
  const ybar = y.reduce((s, v) => s + v, 0) / n, SST = y.reduce((s, v) => s + (v - ybar) ** 2, 0), SSE = res.reduce((s, v) => s + v * v, 0), SSR = SST - SSE;
  const dfE = n - p, dfR = p - 1, MSE = dfE > 0 ? SSE / dfE : NaN;
  const out = { n, p, beta, Ci, kept, aliased, yhat, res, ybar, SST, SSE, SSR, dfE, dfR, MSE };
  out.se = beta.map((_, j) => dfE > 0 ? Math.sqrt(MSE * Ci[j][j]) : NaN);
  out.t = beta.map((b, j) => b / out.se[j]);
  out.pv = out.t.map(t => dfE > 0 ? D.pT(Math.abs(t), dfE) : NaN);
  out.R2 = SST > 0 ? SSR / SST : NaN;
  out.R2adj = dfE > 0 && SST > 0 ? 1 - (SSE / dfE) / (SST / (n - 1)) : NaN;
  out.F = dfE > 0 && dfR > 0 ? (SSR / dfR) / MSE : NaN;
  out.pF = Number.isFinite(out.F) ? D.pF(out.F, dfR, dfE) : NaN;
  // Erreur pure (répétitions) et manque d'ajustement
  const g = new Map(); X.forEach((x, i) => { const key = x.map(v => v.toFixed(6)).join('|'); if (!g.has(key)) g.set(key, []); g.get(key).push(y[i]); });
  let SSPE = 0, dfPE = 0; for (const a of g.values()) { if (a.length > 1) { const m = a.reduce((s, v) => s + v, 0) / a.length; SSPE += a.reduce((s, v) => s + (v - m) ** 2, 0); dfPE += a.length - 1; } }
  out.SSPE = SSPE; out.dfPE = dfPE; out.dfLOF = dfE - dfPE; out.SSLOF = SSE - SSPE;
  if (dfPE > 0 && out.dfLOF > 0) { out.FLOF = (out.SSLOF / out.dfLOF) / (SSPE / dfPE); out.pLOF = D.pF(out.FLOF, out.dfLOF, dfPE); }
  // Méthode de Lenth (plans saturés)
  const c = beta.slice(1).map(Math.abs);
  if (c.length >= 3) { const s0 = 1.5 * median(c), small = c.filter(v => v < 2.5 * s0); out.PSE = 1.5 * median(small.length ? small : c); out.ME = D.tInv(0.05, c.length / 3) * out.PSE; }
  out.predict = x => { const v = [1, ...kept.map(t => D.termVal(t, x))]; const yh = v.reduce((s, u, j) => s + u * beta[j], 0); let se = NaN; if (dfE > 0) { let q = 0; for (let a = 0; a < p; a++) for (let b = 0; b < p; b++) q += v[a] * Ci[a][b] * v[b]; se = Math.sqrt(MSE * q); } return { y: yh, se }; };
  return out;
};
D.stationary = (fit, k) => {
  const b = Array(k).fill(0), B = Array.from({ length: k }, () => Array(k).fill(0)), hasSq = Array(k).fill(false);
  fit.kept.forEach((t, j) => { const c = fit.beta[j + 1]; if (t.sq) { B[t.f[0]][t.f[0]] = c; hasSq[t.f[0]] = true; } else if (t.f.length === 1) b[t.f[0]] = c; else if (t.f.length === 2) { B[t.f[0]][t.f[1]] = c / 2; B[t.f[1]][t.f[0]] = c / 2; } });
  if (!hasSq.every(Boolean)) return null;
  const Bi = D.inv(B); if (!Bi) return null;
  const xs = Bi.map(r => -0.5 * r.reduce((s, v, j) => s + v * b[j], 0));
  return { xs, eig: D.eigSym(B), y: fit.predict(xs).y };
};

/* ---------- Graphiques SVG ---------- */
D.C = { blue: '#145b88', blue2: '#2c83ac', orange: '#c56a1c', gray: '#9aabb8', ink: '#17283b', muted: '#5b7182', grid: '#e3eaf0', axis: '#8196a6' };
D.ticks = (a, b, n = 5) => {
  if (!(b > a)) { a -= 1; b += 1; }
  const step0 = (b - a) / n, mag = 10 ** Math.floor(Math.log10(step0)), f = step0 / mag, step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
  const t = []; for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + 1e-9 * step; v += step) t.push(+v.toFixed(10)); return t;
};
D.svgOpen = (W, H, label) => `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${D.esc(label)}" class="doe-svg" font-family="Inter,Segoe UI,Arial,sans-serif">`;
D.axes = (o) => { // o: {W,H,L,R,T,B,x0,x1,y0,y1,xl,yl,xt,yt}
  const X = v => o.L + (v - o.x0) / (o.x1 - o.x0) * (o.W - o.L - o.R), Y = v => o.H - o.B - (v - o.y0) / (o.y1 - o.y0) * (o.H - o.T - o.B);
  let s = '';
  for (const v of (o.yt || D.ticks(o.y0, o.y1))) if (v >= o.y0 - 1e-9 && v <= o.y1 + 1e-9) s += `<line x1="${o.L}" x2="${o.W - o.R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${D.C.grid}"/><text x="${o.L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="${D.C.muted}">${D.fmt(v, 3)}</text>`;
  for (const v of (o.xt || D.ticks(o.x0, o.x1))) if (v >= o.x0 - 1e-9 && v <= o.x1 + 1e-9) s += `<line x1="${X(v)}" x2="${X(v)}" y1="${o.H - o.B}" y2="${o.H - o.B + 4}" stroke="${D.C.axis}"/><text x="${X(v)}" y="${o.H - o.B + 17}" text-anchor="middle" font-size="11" fill="${D.C.muted}">${typeof v === 'string' ? D.esc(v) : D.fmt(v, 3)}</text>`;
  s += `<line x1="${o.L}" x2="${o.W - o.R}" y1="${o.H - o.B}" y2="${o.H - o.B}" stroke="${D.C.axis}"/>`;
  if (o.xl) s += `<text x="${(o.L + o.W - o.R) / 2}" y="${o.H - 6}" text-anchor="middle" font-size="12" fill="${D.C.ink}">${D.esc(o.xl)}</text>`;
  if (o.yl) s += `<text transform="translate(13 ${(o.T + o.H - o.B) / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="${D.C.ink}">${D.esc(o.yl)}</text>`;
  return { s, X, Y };
};
D.pad = (a, b, f = 0.08) => { const d = (b - a) || Math.abs(a) || 1; return [a - f * d, b + f * d]; };

D.svgPareto = (items, thr, thrLabel, xLabel) => { // items: {name, v (>=0), sig}
  const W = 720, rowH = 24, T = 30, B = 42, L = 120, R = 70, H = T + B + rowH * items.length;
  const vmax = Math.max(...items.map(i => i.v), thr || 0) * 1.08 || 1, X = v => L + v / vmax * (W - L - R);
  let s = D.svgOpen(W, H, 'Diagramme de Pareto des effets');
  for (const t of D.ticks(0, vmax)) if (t <= vmax) s += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${H - B}" stroke="${D.C.grid}"/><text x="${X(t)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="${D.C.muted}">${D.fmt(t, 3)}</text>`;
  items.forEach((it, i) => { const y = T + i * rowH + 4, w = Math.max(1, X(it.v) - L);
    s += `<g><title>${D.esc(it.name)} : ${D.fmt(it.v, 4)}${it.sig ? ' (significatif)' : ''}</title><rect x="${L}" y="${y - 2}" width="${W - L - R}" height="${rowH}" fill="transparent"/><path d="M${L} ${y}h${Math.max(0, w - 4)}a4 4 0 0 1 4 4v${rowH - 14}a4 4 0 0 1 -4 4h-${Math.max(0, w - 4)}z" fill="${it.sig ? D.C.blue : D.C.gray}"/>
    <text x="${L - 8}" y="${y + 12}" text-anchor="end" font-size="12" fill="${D.C.ink}">${D.esc(it.name)}</text><text x="${L + w + 6}" y="${y + 12}" font-size="11" fill="${D.C.muted}">${D.fmt(it.v, 3)}</text></g>`; });
  if (thr) s += `<line x1="${X(thr)}" x2="${X(thr)}" y1="${T - 4}" y2="${H - B}" stroke="${D.C.orange}" stroke-width="2" stroke-dasharray="6 4"/><text x="${Math.min(X(thr) + 4, W - 4)}" y="${T - 12}" font-size="11" fill="${D.C.ink}" text-anchor="${X(thr) > W - R - 60 ? 'end' : 'start'}">${D.esc(thrLabel)}</text>`;
  s += `<line x1="${L}" x2="${L}" y1="${T}" y2="${H - B}" stroke="${D.C.axis}"/><text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle" font-size="12" fill="${D.C.ink}">${D.esc(xLabel)}</text></svg>`;
  return s;
};
D.svgDaniel = (eff, pse) => { // eff: {name, v}
  const m = eff.length, s0 = [...eff].sort((a, b) => a.v - b.v), z = s0.map((_, i) => D.normInv((i + 0.5) / m));
  const W = 720, H = 360, vals = s0.map(e => e.v); let [x0, x1] = D.pad(Math.min(...vals, 0), Math.max(...vals, 0), 0.12), [y0, y1] = D.pad(Math.min(...z), Math.max(...z), 0.1);
  const a = D.axes({ W, H, L: 52, R: 20, T: 16, B: 44, x0, x1, y0, y1, xl: 'Effet (coefficient)', yl: 'Quantile normal' });
  let s = D.svgOpen(W, H, 'Droite de Henry des effets (diagramme de Daniel)') + a.s;
  if (pse) { const za = y0, zb = y1; s += `<line x1="${a.X(Math.max(x0, Math.min(x1, za * pse)))}" y1="${a.Y(Math.max(y0, Math.min(y1, Math.max(x0, Math.min(x1, za * pse)) / pse)))}" x2="${a.X(Math.max(x0, Math.min(x1, zb * pse)))}" y2="${a.Y(Math.max(y0, Math.min(y1, Math.max(x0, Math.min(x1, zb * pse)) / pse)))}" stroke="${D.C.orange}" stroke-width="2" stroke-dasharray="6 4"/>`; }
  s0.forEach((e, i) => { const far = pse && Math.abs(e.v) > 2.5 * pse; s += `<g><title>${D.esc(e.name)} : ${D.fmt(e.v, 4)}</title><circle cx="${a.X(e.v)}" cy="${a.Y(z[i])}" r="9" fill="transparent"/><circle cx="${a.X(e.v)}" cy="${a.Y(z[i])}" r="5" fill="${far ? D.C.blue : D.C.gray}" stroke="#fff" stroke-width="2"/></g>`;
    if (far || m <= 8) s += `<text x="${a.X(e.v) + (e.v < 0 ? -9 : 9)}" y="${a.Y(z[i]) + 4}" font-size="12" text-anchor="${e.v < 0 ? 'end' : 'start'}" fill="${D.C.ink}">${D.esc(e.name)}</text>`; });
  return s + '</svg>';
};
D.svgMainEffects = (panels, yl) => { // panels: {name, pts:[{x,label,y}]}
  const n = panels.length, pw = 190, W = Math.max(380, 60 + pw * n), H = 260; let all = panels.flatMap(p => p.pts.map(q => q.y)); let [y0, y1] = D.pad(Math.min(...all), Math.max(...all));
  let s = D.svgOpen(W, H, 'Graphe des effets principaux');
  const L0 = 60, T = 26, B = 40, Y = v => H - B - (v - y0) / (y1 - y0) * (H - T - B);
  for (const v of D.ticks(y0, y1)) if (v >= y0 && v <= y1) s += `<line x1="${L0}" x2="${W - 10}" y1="${Y(v)}" y2="${Y(v)}" stroke="${D.C.grid}"/><text x="${L0 - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="${D.C.muted}">${D.fmt(v, 3)}</text>`;
  s += `<text transform="translate(13 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="${D.C.ink}">${D.esc(yl)}</text>`;
  panels.forEach((p, i) => { const x0 = L0 + i * pw + 22, x1 = L0 + (i + 1) * pw - 22, xs = p.pts.map(q => q.x), mn = Math.min(...xs), mx = Math.max(...xs), X = v => mx > mn ? x0 + (v - mn) / (mx - mn) * (x1 - x0) : (x0 + x1) / 2;
    s += `<text x="${(x0 + x1) / 2}" y="16" text-anchor="middle" font-size="12" font-weight="700" fill="${D.C.ink}">${D.esc(p.name)}</text><line x1="${x0 - 12}" x2="${x1 + 12}" y1="${H - B}" y2="${H - B}" stroke="${D.C.axis}"/>`;
    s += `<polyline fill="none" stroke="${D.C.blue}" stroke-width="2" points="${p.pts.map(q => X(q.x) + ',' + Y(q.y)).join(' ')}"/>`;
    p.pts.forEach(q => { s += `<g><title>${D.esc(p.name)} = ${D.esc(q.label)} : moyenne ${D.fmt(q.y, 4)} (n = ${q.n})</title><circle cx="${X(q.x)}" cy="${Y(q.y)}" r="9" fill="transparent"/><circle cx="${X(q.x)}" cy="${Y(q.y)}" r="5" fill="${D.C.blue}" stroke="#fff" stroke-width="2"/></g><text x="${X(q.x)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="${D.C.muted}">${D.esc(q.label)}</text>`; }); });
  return s + '</svg>';
};
D.svgInteraction = (xs, xlabels, series, xl, yl) => { // series: [{name, ys}]
  const W = 720, H = 340, all = series.flatMap(s => s.ys); let [y0, y1] = D.pad(Math.min(...all), Math.max(...all), 0.12);
  const a = D.axes({ W, H, L: 60, R: 120, T: 16, B: 44, x0: -1.25, x1: 1.25, y0, y1, xl, yl, xt: [] });
  let s = D.svgOpen(W, H, 'Graphe d\'interaction') + a.s; const cols = [D.C.blue, D.C.orange];
  xs.forEach((x, i) => { s += `<text x="${a.X(x)}" y="${H - 44 + 17}" text-anchor="middle" font-size="11" fill="${D.C.muted}">${D.esc(xlabels[i])}</text>`; });
  series.forEach((se, k) => { s += `<polyline fill="none" stroke="${cols[k]}" stroke-width="2" ${k ? 'stroke-dasharray="7 4"' : ''} points="${xs.map((x, i) => a.X(x) + ',' + a.Y(se.ys[i])).join(' ')}"/>`;
    xs.forEach((x, i) => { s += `<g><title>${D.esc(se.name)}, x = ${D.esc(xlabels[i])} : ${D.fmt(se.ys[i], 4)}</title><circle cx="${a.X(x)}" cy="${a.Y(se.ys[i])}" r="9" fill="transparent"/><circle cx="${a.X(x)}" cy="${a.Y(se.ys[i])}" r="5" fill="${cols[k]}" stroke="#fff" stroke-width="2"/></g>`; });
    s += `<text x="${a.X(xs[xs.length - 1]) + 10}" y="${a.Y(se.ys[se.ys.length - 1]) + 4}" font-size="12" fill="${D.C.ink}">${D.esc(se.name)}</text>`; });
  return s + '</svg>';
};
D.svgScatter = (pts, xl, yl, zeroLine, diag) => {
  const W = 520, H = 300, xs = pts.map(p => p.x), ys = pts.map(p => p.y); let [x0, x1] = D.pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = D.pad(Math.min(...ys, zeroLine ? 0 : Infinity), Math.max(...ys, zeroLine ? 0 : -Infinity));
  if (diag) { x0 = y0 = Math.min(x0, y0); x1 = y1 = Math.max(x1, y1); }
  const a = D.axes({ W, H, L: 60, R: 16, T: 14, B: 44, x0, x1, y0, y1, xl, yl }); let s = D.svgOpen(W, H, yl + ' en fonction de ' + xl) + a.s;
  if (zeroLine) s += `<line x1="${a.X(x0)}" x2="${a.X(x1)}" y1="${a.Y(0)}" y2="${a.Y(0)}" stroke="${D.C.orange}" stroke-width="2" stroke-dasharray="6 4"/>`;
  if (diag) s += `<line x1="${a.X(x0)}" x2="${a.X(x1)}" y1="${a.Y(y0)}" y2="${a.Y(y1)}" stroke="${D.C.orange}" stroke-width="2" stroke-dasharray="6 4"/>`;
  pts.forEach(p => { s += `<g><title>${D.esc(p.label)}</title><circle cx="${a.X(p.x)}" cy="${a.Y(p.y)}" r="9" fill="transparent"/><circle cx="${a.X(p.x)}" cy="${a.Y(p.y)}" r="5" fill="${D.C.blue}" stroke="#fff" stroke-width="2"/></g>`; });
  return s + '</svg>';
};
// Isoréponses : carte de chaleur séquentielle + courbes de niveau (marching squares)
D.ramp = t => { const a = [234, 243, 250], b = [13, 62, 96]; t = Math.max(0, Math.min(1, t)); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`; };
D.svgContour = (o) => { // o: {f(x,y), xr:[a,b], yr:[a,b], xl, yl, xTick(v), yTick(v), pts:[{x,y,label}], mark:{x,y,label}}
  const W = 620, H = 500, L = 66, R = 96, T = 14, B = 48, N = 60;
  const X = v => L + (v - o.xr[0]) / (o.xr[1] - o.xr[0]) * (W - L - R), Y = v => H - B - (v - o.yr[0]) / (o.yr[1] - o.yr[0]) * (H - T - B);
  const g = []; let zmin = Infinity, zmax = -Infinity;
  for (let i = 0; i <= N; i++) { g.push([]); for (let j = 0; j <= N; j++) { const v = o.f(o.xr[0] + (o.xr[1] - o.xr[0]) * i / N, o.yr[0] + (o.yr[1] - o.yr[0]) * j / N); g[i].push(v); zmin = Math.min(zmin, v); zmax = Math.max(zmax, v); } }
  let s = D.svgOpen(W, H, 'Courbes isoréponses');
  const levels = zmax > zmin ? D.ticks(zmin, zmax, 8).filter(v => v > zmin && v < zmax) : [];
  const cw = (W - L - R) / N, ch = (H - T - B) / N;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const v = (g[i][j] + g[i + 1][j] + g[i][j + 1] + g[i + 1][j + 1]) / 4; s += `<rect x="${(L + i * cw).toFixed(2)}" y="${(H - B - (j + 1) * ch).toFixed(2)}" width="${(cw + 0.6).toFixed(2)}" height="${(ch + 0.6).toFixed(2)}" fill="${D.ramp(zmax > zmin ? (v - zmin) / (zmax - zmin) : 0.5)}"/>`; }
  const px = i => L + i * cw, py = j => H - B - j * ch;
  for (const lv of levels) {
    let d = '', segs = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = g[i][j], b = g[i + 1][j], c = g[i + 1][j + 1], e = g[i][j + 1];
      const idx = (a > lv ? 1 : 0) | (b > lv ? 2 : 0) | (c > lv ? 4 : 0) | (e > lv ? 8 : 0); if (idx === 0 || idx === 15) continue;
      const P = { b: [px(i + (lv - a) / (b - a)), py(j)], r: [px(i + 1), py(j + (lv - b) / (c - b))], t: [px(i + (lv - e) / (c - e)), py(j + 1)], l: [px(i), py(j + (lv - a) / (e - a))] };
      const center = (a + b + c + e) / 4 > lv;
      const map = { 1: ['l', 'b'], 2: ['b', 'r'], 3: ['l', 'r'], 4: ['r', 't'], 5: center ? ['l', 't', 'b', 'r'] : ['l', 'b', 'r', 't'], 6: ['b', 't'], 7: ['l', 't'], 8: ['l', 't'], 9: ['b', 't'], 10: center ? ['b', 'l', 't', 'r'] : ['b', 'r', 'l', 't'], 11: ['r', 't'], 12: ['l', 'r'], 13: ['b', 'r'], 14: ['l', 'b'] }[idx];
      for (let k = 0; k < map.length; k += 2) { const p1 = P[map[k]], p2 = P[map[k + 1]]; d += `M${p1[0].toFixed(1)} ${p1[1].toFixed(1)}L${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`; segs.push([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]); }
    }
    const dark = (lv - zmin) / (zmax - zmin) > 0.55;
    s += `<path d="${d}" stroke="${dark ? '#ffffff' : '#17283b'}" stroke-opacity=".85" stroke-width="1.2" fill="none"/>`;
    if (segs.length) { const m = segs[Math.floor(segs.length / 2)]; s += `<text x="${m[0]}" y="${m[1] + 4}" font-size="11" text-anchor="middle" fill="#17283b" stroke="#fff" stroke-width="3" paint-order="stroke">${D.fmt(lv, 3)}</text>`; }
  }
  for (const v of D.ticks(o.xr[0], o.xr[1])) s += `<line x1="${X(v)}" x2="${X(v)}" y1="${H - B}" y2="${H - B + 4}" stroke="${D.C.axis}"/><text x="${X(v)}" y="${H - B + 17}" text-anchor="middle" font-size="11" fill="${D.C.muted}">${D.esc(o.xTick(v))}</text>`;
  for (const v of D.ticks(o.yr[0], o.yr[1])) s += `<line x1="${L - 4}" x2="${L}" y1="${Y(v)}" y2="${Y(v)}" stroke="${D.C.axis}"/><text x="${L - 7}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="${D.C.muted}">${D.esc(o.yTick(v))}</text>`;
  s += `<rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="none" stroke="${D.C.axis}"/>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle" font-size="12" fill="${D.C.ink}">${D.esc(o.xl)}</text><text transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="${D.C.ink}">${D.esc(o.yl)}</text>`;
  (o.pts || []).forEach(p => { if (p.x >= o.xr[0] - 1e-9 && p.x <= o.xr[1] + 1e-9 && p.y >= o.yr[0] - 1e-9 && p.y <= o.yr[1] + 1e-9) s += `<g><title>${D.esc(p.label)}</title><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="8" fill="transparent"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="4" fill="#fff" stroke="#17283b" stroke-width="1.5"/></g>`; });
  if (o.mark && o.mark.x >= o.xr[0] && o.mark.x <= o.xr[1] && o.mark.y >= o.yr[0] && o.mark.y <= o.yr[1]) s += `<g><title>${D.esc(o.mark.label)}</title><path d="M${X(o.mark.x) - 7} ${Y(o.mark.y)}h14M${X(o.mark.x)} ${Y(o.mark.y) - 7}v14" stroke="${D.C.orange}" stroke-width="3"/></g>`;
  // légende de la rampe
  const lx = W - R + 26, lh = H - T - B; for (let i = 0; i < 40; i++) s += `<rect x="${lx}" y="${T + lh - (i + 1) * lh / 40}" width="16" height="${lh / 40 + 0.6}" fill="${D.ramp(i / 39)}"/>`;
  s += `<text x="${lx + 20}" y="${T + 10}" font-size="11" fill="${D.C.muted}">${D.fmt(zmax, 3)}</text><text x="${lx + 20}" y="${T + lh}" font-size="11" fill="${D.C.muted}">${D.fmt(zmin, 3)}</text>`;
  return s + '</svg>';
};

root.DOE = D;
if (typeof module !== 'undefined') module.exports = D;
})(typeof window !== 'undefined' ? window : globalThis);
