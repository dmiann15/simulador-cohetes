/* Lectura de archivos de altímetro y ajuste del modelo a los vuelos medidos. Sin pantalla: se puede probar aparte. */
(function (raiz) {
  const C = typeof module !== 'undefined' ? require('./calculos.js') : raiz.Calculos;
  const mediana = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };

  // Separa columnas y encuentra la tabla de números, aunque arriba haya títulos o comentarios.
  function leerCSV(texto) {
    const lineas = String(texto).replace(/^\uFEFF/, '').split(/\r\n|\n|\r/).filter(l => l.trim() && !/^\s*(\/\/|;)/.test(l)).slice(0, 200000);
    const mejor = [';', '\t', ',', /\s+/].map(sep => {
      const aNum = s => { const x = s.trim().replace(/^"|"$/g, ''), y = sep === ',' ? x : x.replace(',', '.'); return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(y) ? +y : NaN; };
      const celdas = lineas.map(l => (sep instanceof RegExp ? l.trim() : l).split(sep)), cuenta = new Map();
      const filas = celdas.map(f => f.map(aNum)); filas.forEach(f => { if (f.filter(Number.isFinite).length >= 2) cuenta.set(f.length, (cuenta.get(f.length) || 0) + 1); });
      const [ancho, n] = [...cuenta].sort((a, b) => b[1] - a[1])[0] || [0, 0]; return { celdas, filas, ancho, n };
    }).reduce((a, b) => (b.n > a.n ? b : a));
    if (mejor.n < 5) return { error: 'No encontré una tabla de números. El archivo necesita una columna de tiempo y otra de altura.' };
    const sirve = f => f.length === mejor.ancho && f.filter(Number.isFinite).length >= 2, prim = mejor.filas.findIndex(sirve);
    const titulo = mejor.celdas.slice(0, prim).reverse().find(f => f.length === mejor.ancho && f.some(x => /[a-z]/i.test(x)));
    const cols = Array.from({ length: mejor.ancho }, (_, i) => (titulo?.[i] || '').replace(/^[\s"#]+|[\s"]+$/g, '').slice(0, 40) || `Columna ${i + 1}`), filas = mejor.filas.filter(sirve);
    const col = i => filas.map(f => f[i]).filter(Number.isFinite), sube = i => { const c = col(i); return c.length > 4 && c.every((x, k) => !k || x >= c[k - 1]) && c.at(-1) > c[0]; };
    const busca = (re, otra = -1) => cols.findIndex((c, i) => i !== otra && re.test(c) && col(i).length > 4);
    let t = busca(/^\W*(t|time|tiempo|flight.?time|seconds?|segundos?|secs?|ms|milli\w*|milisegundos)\b/i); if (t < 0 || !sube(t)) t = cols.findIndex((_, i) => sube(i)); if (t < 0) t = 0;
    let h = busca(/height|altura|agl/i, t); if (h < 0) h = busca(/alt/i, t);
    if (h < 0) h = cols.map((_, i) => { if (i === t) return [-1, i]; const c = col(i); return [c.length > 4 ? Math.max(...c.slice(0, 1e4)) - Math.min(...c.slice(0, 1e4)) : -1, i]; }).sort((a, b) => b[0] - a[0])[0][1];
    const ct = col(t), saltos = ct.slice(1, 400).map((x, i) => x - ct[i]).filter(x => x > 0), pies = /ft|feet|foot|pies/i.test(cols[h]);
    return { cols, filas, t, h, unidad: pies ? 'ft' : 'm', dudosa: !pies && !/\bm\b|\(m|_m\b|metr|meter/i.test(cols[h]), ms: /\bms\b|milli|milis/i.test(cols[t]) || (saltos.length > 3 && mediana(saltos) >= 5) };
  }

  const recta = ps => { const n = ps.length, mt = ps.reduce((s, p) => s + p[0], 0) / n, mh = ps.reduce((s, p) => s + p[1], 0) / n; let a = 0, b = 0; for (const [t, h] of ps) { a += (t - mt) * (h - mh); b += (t - mt) ** 2; } const k = b ? a / b : 0; return { k, error: ps.reduce((s, [t, h]) => s + (h - mh - k * (t - mt)) ** 2, 0) }; };
  const cruce = (ps, i, nivel) => { const a = ps[i - 1], b = ps[i]; return b[1] === a[1] ? b[0] : a[0] + (nivel - a[1]) / (b[1] - a[1]) * (b[0] - a[0]); };

  // Devuelve los datos medidos del vuelo a partir de la tabla: altura máxima, tiempos y velocidades de bajada.
  function analizar(csv, { t, h, unidad, ms }) {
    if (t === h) return { error: 'Elegí columnas distintas para el tiempo y la altura.' };
    let ps = csv.filas.map(f => [f[t] / (ms ? 1000 : 1), f[h] * (unidad === 'ft' ? 0.3048 : 1)]).filter(p => p.every(Number.isFinite)).sort((a, b) => a[0] - b[0]).filter((p, i, a) => !i || p[0] > a[i - 1][0]);
    if (ps.length < 5) return { error: 'Hay muy pocos datos en esas columnas.' };
    // El cero es el suelo: las muestras parecidas a la primera, antes de despegar.
    let k = 0; while (k < ps.length && Math.abs(ps[k][1] - ps[0][1]) < 3) k++;
    const piso = mediana(ps.slice(0, Math.max(1, k - 1)).map(p => p[1])); ps = ps.map(p => [p[0], p[1] - piso]);
    // La mediana de cinco muestras saca los saltos de presión de la apertura.
    const s = ps.map((p, i) => [p[0], i < 2 || i > ps.length - 3 ? p[1] : mediana(ps.slice(i - 2, i + 3).map(q => q[1]))]);
    const ap = s.reduce((m, p, i) => (p[1] > s[m][1] ? i : m), 0), alt = s[ap][1];
    if (alt < 5) return { error: 'La altura nunca pasa de 5 m. Revisá las columnas y las unidades.' };
    // Despegue: con aceleración pareja, llegar al cuádruple de altura lleva el doble de tiempo.
    const u = Math.max(2, alt * 0.01), sube = n => { let i = ap; while (i > 0 && s[i - 1][1] >= n) i--; return i ? cruce(s, i, n) : s[0][0]; };
    const t1 = sube(u), t0 = Math.max(s[0][0], t1 - 1, Math.min(t1, 2 * t1 - sube(4 * u))), tA = s[ap][0];
    let fin = ap; while (fin < s.length && s[fin][1] > Math.max(3, alt * 0.02)) fin++;
    const completo = fin < s.length; let tFin = s[Math.min(fin, s.length - 1)][0];
    const tasa = (tFin - tA) / 200, baja = s.slice(ap, fin).filter(p => p[0] > tA + Math.min(1.5, (tFin - tA) * 0.15));
    const r = { alt, tAp: tA - t0 };
    if (baja.length > 5 && tFin - tA > 2 && tasa > 0) {
      let vb = -recta(baja).k, dos = null; const todo = recta(baja).error;
      if (baja.length >= 12) for (let j = 1; j < 60; j++) { const i = Math.round(baja.length * j / 60), a = baja.slice(0, i), b = baja.slice(i); if (a.length < 5 || b.length < 5 || a.at(-1)[0] - a[0][0] < 2 || b.at(-1)[0] - b[0][0] < 2) continue; const ra = recta(a), rb = recta(b), e = ra.error + rb.error; if (!dos || e < dos.e) dos = { e, a: -ra.k, b: -rb.k, h: b[0][1] }; }
      if (dos && dos.a > dos.b * 1.6 && dos.e < todo * 0.3) { r.vDrogue = dos.a; r.hPrincipal = dos.h; vb = dos.b; }
      if (vb > 0.3) { r.vBaj = vb; if (completo) tFin += s[fin][1] > 0 ? Math.min(3, s[fin][1] / vb) : 0; }
    }
    if (completo) r.tTot = tFin - t0;
    const sub = s.filter(p => p[0] >= t0 && p[0] <= tA); r.vMax = 0; for (let i = 0; i < sub.length; i += Math.ceil(sub.length / 300)) { const v = sub.filter(p => Math.abs(p[0] - sub[i][0]) <= 0.3); if (v.length >= 4 && v.at(-1)[0] - v[0][0] >= 0.45) r.vMax = Math.max(r.vMax, recta(v).k); }
    const util = ps.filter(p => p[0] >= t0 && p[0] <= tFin + 1), salto = Math.max(1, Math.ceil(util.length / 300)), red = [[0, 0], ...util.filter((p, i) => p[0] > t0 && i % salto === 0).map(p => [+(p[0] - t0).toFixed(2), +p[1].toFixed(1)])];
    return { ...r, completo, serie: red };
  }

  // Coeficiente de arrastre con el que la simulación llega a la altura medida. A más arrastre, menos altura.
  function ajustarCd(datos, altura) {
    const f = cd => C.apogeo({ ...datos, cd }); let a = 0.1, b = 4;
    if (!(f(a) > altura)) return { falla: 'alto' }; if (f(b) > altura) return { falla: 'bajo' };
    for (let i = 0; i < 22 && b - a > 0.0005; i++) { const m = (a + b) / 2; f(m) > altura ? a = m : b = m; }
    return { cd: (a + b) / 2 };
  }
  // Coeficiente del paracaídas (el principal, si hay dos) a partir de la velocidad vertical de bajada.
  function cdParacaidas(datos, v) {
    const m = datos.masa + datos.motor.masa - datos.motor.propelente, area = d => Math.PI * d * d / 4;
    return (2 * m * C.G / (datos.rho * v * v) - datos.cd * area(datos.diametro)) / area(datos.paracaidas);
  }
  const estad = xs => { const n = xs.length, media = n ? xs.reduce((a, b) => a + b, 0) / n : NaN; return { n, media, desvio: n > 1 ? Math.sqrt(xs.reduce((a, x) => a + (x - media) ** 2, 0) / (n - 1)) : NaN }; };

  const API = { leerCSV, analizar, ajustarCd, cdParacaidas, estad, mediana };
  if (typeof module !== 'undefined') module.exports = API; else raiz.Analisis = API;
})(this);
