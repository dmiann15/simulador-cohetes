/* Dibujo del vuelo en un canvas. El fondo y las piezas se pintan una sola vez; cada cuadro solo los copia. */
(function (raiz) {
  const TAU = Math.PI * 2, fmt = (n, d = 0) => n.toLocaleString('es-AR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const azar = n => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };
  let c, ctx, W = 0, H = 0, q, v, op, dpr = 1, fondo, piezas, tr, humo, hitos, suelo;
  const lienzo = (w, h) => { const k = document.createElement('canvas'); k.width = Math.max(1, Math.ceil(w * dpr)); k.height = Math.max(1, Math.ceil(h * dpr)); const g = k.getContext('2d', { willReadFrequently: !!op.liviano }); g.scale(dpr, dpr); return [k, g]; };
  const grad = (g, x0, y0, x1, y1, ...cs) => { const r = g.createLinearGradient(x0, y0, x1, y1); cs.forEach((k, i) => r.addColorStop(Array.isArray(k) ? k[0] : i / (cs.length - 1), Array.isArray(k) ? k[1] : k)); return r; };

  // ---------- Paisaje ----------
  function nube(g, x, y, s, n) {
    // Base chata y copos de distinto tamaño arriba, con sombra celeste por debajo.
    for (let i = 0; i < 90; i++) {
      const u = azar(n * 31 + i) * 2 - 1, techo = Math.sqrt(1 - u * u) * s * (.3 + .22 * Math.sin(u * 5 + n * 2)), h = azar(n * 7 + i * 3), r = s * (.2 + .12 * azar(n * 17 + i)) * (1 - Math.abs(u) * .45), luz = i > 25;
      const cx = x + u * s * 1.3, cy = y - (luz ? h * techo : -r * .25), t = luz ? '255,255,255' : '205,224,241', k = g.createRadialGradient(cx, cy, 0, cx, cy, r); k.addColorStop(0, `rgba(${t},.3)`); k.addColorStop(.5, `rgba(${t},.17)`); k.addColorStop(1, `rgba(${t},0)`);
      g.fillStyle = k; g.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    }
  }
  let sellos = [];
  const sello = (g, x, y, s, n) => { const z = sellos[n] ||= (() => { const [k, h] = lienzo(s * 3.6, s * 2); nube(h, s * 1.8, s * 1.4, s, n); return { k, s }; })(); g.drawImage(z.k, x - z.s * 1.8, y - z.s * 1.4, z.s * 3.6, z.s * 2); };
  function cielo(g, h, y) { const a = Math.min(1, y / 1500), f = (p, s) => Math.round(p + (s - p) * a); g.fillStyle = grad(g, 0, 0, 0, h, `rgb(${f(22, 8)},${f(84, 40)},${f(158, 100)})`, [.55, `rgb(${f(76, 40)},${f(151, 105)},${f(214, 180)})`], [1, `rgb(${f(198, 150)},${f(228, 200)},${f(246, 235)})`]); g.fillRect(0, 0, W, h); }
  function sierra(g, base, alto, sem, arriba, abajo) {
    g.beginPath(); g.moveTo(0, base + 2);
    for (let x = 0; x <= W + 12; x += 12) g.lineTo(x, base - alto * (.45 + .28 * Math.sin(x / 97 + sem) + .17 * Math.sin(x / 41 + sem * 2.3) + .1 * Math.sin(x / 17 + sem * 5)));
    g.lineTo(W, base + 2); g.closePath(); g.fillStyle = grad(g, 0, base - alto, 0, base, arriba, abajo); g.fill();
  }
  function campo(g, y0) {
    const h = Math.max(H - y0, 1); g.fillStyle = grad(g, 0, y0, 0, y0 + Math.max(h, 40), '#7fa377', '#4b7a55', '#2f5a42'); g.fillRect(0, y0, W, h);
    g.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 1; i < 5; i++) g.fillRect(0, y0 + h * i * i / 25, W, 1.2 + i * .7);
    for (let i = 0; i < W / 26; i++) { const x = azar(i + 60) * W, r = 2.5 + azar(i + 9) * 4; g.fillStyle = azar(i) > .5 ? '#3f6b4c' : '#4f7d58'; g.beginPath(); g.ellipse(x, y0 + 1, r * 1.5, r, 0, Math.PI, TAU); g.fill(); }
  }
  function plataforma(g, x, y, k) {
    g.strokeStyle = '#26384f'; g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(x - 13 * k, y + 3 * k); g.lineTo(x, y - 5 * k); g.lineTo(x + 13 * k, y + 3 * k); g.moveTo(x, y - 5 * k); g.lineTo(x, y + 5 * k); g.stroke();
    g.save(); g.translate(x, y - 5 * k); g.rotate(-v.incl * Math.PI / 180); g.fillStyle = '#8ea0b5'; g.fillRect(-7 * k, -1.5 * k, 14 * k, 2.4 * k); g.fillStyle = '#dfe8f1'; g.fillRect(-4.5 * k, -46 * k, 1.3 * k, 46 * k); g.restore();
  }
  function manga(g, x, y) {
    const f = Math.min(1, v.viento / 28), a = (1 - f) * 1.25; g.strokeStyle = '#e8eef5'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 30); g.stroke();
    g.save(); g.translate(x, y - 29); g.rotate(a); for (let i = 0; i < 5; i++) { g.fillStyle = i % 2 ? '#fff' : '#ff7a45'; g.beginPath(); g.moveTo(i * 5, -4 + i * .5); g.lineTo(i * 5 + 5, -3.5 + i * .5); g.lineTo(i * 5 + 5, 3.5 - i * .5); g.lineTo(i * 5, 4 - i * .5); g.fill(); } g.restore();
  }

  // ---------- Piezas del cohete, con sus proporciones reales ----------
  function hacerPiezas(L) {
    const e = L / v.largo, R = Math.max(v.diam * e / 2, 2.6), ej = v.largo * e, on = v.ojiva * e, F = Math.max(v.env * e, 4), A = R + F + 3, cola = Math.max(ej, (v.pos + v.flecha + v.punta) * e) + 4;
    const tubo = g => grad(g, -R, 0, R, 0, [0, '#9fb3c8'], [.28, '#ffffff'], [.6, '#dfe9f3'], [1, '#6f86a0']), azul = g => grad(g, -R, 0, R, 0, [0, '#0a2550'], [.3, '#3f86d8'], [.6, '#1b62b4'], [1, '#071a3a']);
    const ojiva = g => { g.fillStyle = azul(g); g.beginPath(); g.moveTo(0, 0); if (op.forma === 'conica') { g.lineTo(R, on); g.lineTo(-R, on); } else { const t = op.forma === 'eliptica' ? .02 : .38; g.quadraticCurveTo(R, on * t, R, on); g.lineTo(-R, on); g.quadraticCurveTo(-R, on * t, 0, 0); } g.fill(); };
    const cuerpo = (g, d, h) => { g.fillStyle = tubo(g); g.fillRect(-R, d, 2 * R, h - d); };
    const aletas = g => {
      const y = v.pos * e, p = (s, k) => { g.beginPath(); g.moveTo(s * R * .9, y); g.lineTo(s * (R + F * k), y + v.flecha * e); g.lineTo(s * (R + F * k), y + (v.flecha + v.punta) * e); g.lineTo(s * R * .9, y + v.raiz * e); g.closePath(); };
      g.fillStyle = '#1b62b4'; p(-1, 1); g.fill(); g.fillStyle = '#0f3f80'; p(1, 1); g.fill();
      g.fillStyle = '#0a2550'; g.fillRect(-.8, y + v.flecha * e * .3, 1.6, v.raiz * e * .9);
    };
    const banda = (g, y, h, col) => { g.fillStyle = col; g.globalAlpha = .9; g.fillRect(-R, y, 2 * R, h); g.globalAlpha = .28; g.fillStyle = '#071a3a'; g.fillRect(R * .45, y, R * .55, h); g.globalAlpha = 1; };
    const base = g => { g.fillStyle = '#39465a'; g.fillRect(-R * .55, ej - 1, R * 1.1, 3); };
    const pieza = f => { const [k, g] = lienzo(2 * A, cola + 3); g.translate(A, 1); f(g); return { k, w: 2 * A, h: cola + 3 }; };
    const medio = on + (ej - on) * .42;
    return { L, R, A, on, ej, medio, largo: cola,
      entero: pieza(g => { cuerpo(g, on - .5, ej); banda(g, on + (ej - on) * .12, (ej - on) * .06, '#5fb4ec'); banda(g, on + (ej - on) * .2, (ej - on) * .02, '#1b62b4'); aletas(g); ojiva(g); base(g); }),
      ojiva: pieza(ojiva), cuerpo: pieza(g => { cuerpo(g, on - .5, ej); banda(g, on + (ej - on) * .12, (ej - on) * .06, '#5fb4ec'); aletas(g); base(g); g.fillStyle = '#26384f'; g.beginPath(); g.ellipse(0, on, R, R * .35, 0, 0, TAU); g.fill(); }),
      frente: pieza(g => { cuerpo(g, on - .5, medio); banda(g, on + (ej - on) * .12, (ej - on) * .06, '#5fb4ec'); ojiva(g); }), cola: pieza(g => { cuerpo(g, medio, ej); aletas(g); base(g); }) };
  }
  // Pega una pieza con el punto (0, oy) de la pieza en (x, y), girada. El ángulo 0 deja la punta hacia arriba.
  const pegar = (g, z, x, y, a, oy) => { g.save(); g.translate(x, y); g.rotate(a); g.drawImage(z.k, -z.w / 2, -oy - 1, z.w, z.h); g.restore(); };

  function tela(g, D, col) {      // campana abierta: el borde queda en y = 0 y las líneas se juntan en y = largo
    const r = D * .36, h = r * .95, l = D * .95, n = 6;
    g.strokeStyle = 'rgba(20,38,64,.75)'; g.lineWidth = .8; g.beginPath(); for (let i = 0; i <= n; i++) { g.moveTo(-r + 2 * r * i / n, 0); g.lineTo(0, l); } g.stroke();
    for (let i = 0; i < n; i++) {
      const x0 = -Math.cos(Math.PI * i / n) * r, x1 = -Math.cos(Math.PI * (i + 1) / n) * r; g.fillStyle = col[i % 2];
      g.beginPath(); g.moveTo(0, -h); g.bezierCurveTo(x0 * .75, -h, x0, -h * .5, x0, 0); g.quadraticCurveTo((x0 + x1) / 2, -r * .16, x1, 0); g.bezierCurveTo(x1, -h * .5, x1 * .75, -h, 0, -h); g.fill();
    }
    g.fillStyle = grad(g, -r, 0, r, 0, 'rgba(255,255,255,.35)', [.4, 'rgba(255,255,255,0)'], [1, 'rgba(7,26,58,.35)']); g.beginPath(); g.moveTo(-r, 0); g.bezierCurveTo(-r, -h * 1.33, r, -h * 1.33, r, 0); g.quadraticCurveTo(0, -r * .1, -r, 0); g.fill();
    return l;
  }
  const PRINCIPAL = ['#eaf5fd', '#4ea5e4'], DROGUE = ['#ff8a5c', '#e8562a'];
  const cuerda = (g, x0, y0, x1, y1, comba) => { g.strokeStyle = '#1c2f4a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + comba, (y0 + y1) / 2 + Math.abs(comba), x1, y1); g.stroke(); };

  function fuego(g, x, y, a, z, t) {
    const k = .82 + .18 * Math.sin(t * 91) * Math.cos(t * 57), l = z.L * .42 * k, r = z.R * .75;
    g.save(); g.translate(x, y); g.rotate(a); for (const [m, col] of [[1, 'rgba(255,122,30,.75)'], [.68, 'rgba(255,205,90,.95)'], [.36, '#fffbe6']]) { g.fillStyle = col; g.beginPath(); g.moveTo(-r * m, 0); g.quadraticCurveTo(-r * m * 1.3, l * m * .45, 0, l * m); g.quadraticCurveTo(r * m * 1.3, l * m * .45, r * m, 0); g.fill(); } g.restore();
  }
  // Dibuja el cohete según la etapa. (x, y) es su posición en pantalla.
  function cohete(g, z, x, y, s) {
    const L = z.L, vaiven = op.liviano ? 0 : Math.sin(s.t * 1.7) * .09;
    if (s.fin) {
      const D = Math.min(L * .8, Math.max(L * .35, L * v.pDiam * 10 / v.largo)); g.fillStyle = 'rgba(10,30,30,.25)'; g.beginPath(); g.ellipse(x, y + 1, L * .55, 3, 0, 0, TAU); g.fill();
      if (s.etapa === 2) { g.fillStyle = PRINCIPAL[1]; g.beginPath(); g.ellipse(x + L * .75, y, D * .38, D * .11, 0, Math.PI, TAU); g.fill(); g.fillStyle = PRINCIPAL[0]; g.beginPath(); g.ellipse(x + L * .75, y, D * .16, D * .11, 0, Math.PI, TAU); g.fill(); cuerda(g, x + L * .2, y - 2, x + L * .55, y - 1, 3); }
      return pegar(g, z.entero, x - L * .1, y - z.R, Math.PI / 2 - .02, L * .5);
    }
    if (!s.etapa) {
      if (s.motor) fuego(g, x - Math.sin(s.a) * L * .5, y + Math.cos(s.a) * L * .5, s.a, z, s.t);
      return pegar(g, z.entero, x, y, s.a, L * .5);
    }
    g.save(); g.translate(x, y); g.rotate(vaiven);
    if (s.etapa === 1) {
      const n = -L * .42;
      if (op.modo === 'altimetro') { const D = Math.max(L * .22, Math.min(L * .6, L * v.dDiam * 10 / v.largo)); g.save(); g.translate(0, n - D * .95 - 4); tela(g, D, DROGUE); g.restore(); }
      else { g.fillStyle = PRINCIPAL[1]; g.beginPath(); g.ellipse(2, n - 9, 4.5, 8, .2, 0, TAU); g.fill(); g.fillStyle = '#0a2550'; g.fillRect(-3, n - 11, 10, 3); }
      cuerda(g, 0, n, -L * .2, -L * .12, -4); cuerda(g, 0, n, L * .22, -L * .02, 5);
      if (op.modo === 'altimetro') { pegar(g, z.frente, -L * .2, -L * .12, Math.PI + .5, z.medio); pegar(g, z.cola, L * .22, -L * .02, .42, z.medio); }
      else { pegar(g, z.ojiva, -L * .2, -L * .12, Math.PI + .4, z.on); pegar(g, z.cuerpo, L * .22, -L * .02, .75, z.on); }
    } else {
      const D = Math.max(L * .4, Math.min(L * 1.3, L * v.pDiam * 10 / v.largo)), n = -L * .4; g.save(); g.translate(0, n - D * .95); tela(g, D, PRINCIPAL); g.restore();
      cuerda(g, 0, n, -L * .16, -L * .12, -4); cuerda(g, 0, n, L * .05, -L * .02, 5); pegar(g, z.ojiva, -L * .16, -L * .12, Math.PI + .12, z.on); pegar(g, z.cuerpo, L * .05, -L * .02, .06, z.on);
    }
    g.restore();
  }

  // ---------- Preparación ----------
  function texto(g, s, x, y, al = 'left', tam = 14, peso = 600) { g.font = `${peso} ${tam}px Barlow, system-ui, sans-serif`; g.textAlign = al; g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,30,66,.7)'; g.strokeText(s, x, y); g.fillStyle = '#fff'; g.fillText(s, x, y); }
  const estadoEn = i => { const p = q.puntos[Math.min(i, q.puntos.length - 1)]; return { t: p[0], x: p[1], y: p[2], a: p[4], etapa: p[5], motor: p[0] > 0 && p[0] < v.mTb, fin: false }; };
  const indice = (t, ps = q.puntos) => { let a = 0, b = ps.length - 1; while (a < b) { const m = (a + b + 1) >> 1; ps[m][0] <= t ? a = m : b = m - 1; } return a; };

  function preparar(canvas, datos) {
    c = canvas; op = datos; v = datos.v; q = datos.vuelo; W = c.clientWidth; H = c.clientHeight; if (!W || !H) return false;
    dpr = op.liviano ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(W * dpr), h = Math.round(H * dpr); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    ctx = c.getContext('2d', { willReadFrequently: !!op.liviano });   // en modo liviano se dibuja sin usar la placa de video
    suelo = H - 46; let g; [fondo, g] = lienzo(W, H);
    cielo(g, suelo, 0); const sol = g.createRadialGradient(W * .84, H * .21, 0, W * .84, H * .21, Math.min(96, H * .2)); sol.addColorStop(0, 'rgba(255,252,232,1)'); sol.addColorStop(.17, 'rgba(255,246,208,.9)'); sol.addColorStop(.24, 'rgba(255,240,200,.3)'); sol.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = sol; g.fillRect(0, 0, W, suelo);
    for (let i = 0; i < Math.ceil(W / 210) + 1; i++) nube(g, W * azar(i + 21), suelo * (.24 + .42 * azar(i + 4)), 34 + 38 * azar(i + 13), i + 1);
    sierra(g, suelo, 58, 1.2, '#8fb8dc', '#b6d3e8'); sierra(g, suelo, 32, 4.1, '#5f8fb0', '#86aebb'); campo(g, suelo);
    tr = null; sellos = []; if (!q) { pintarFondo(); return true; }

    const xs = q.puntos.map(p => p[1]), x0 = Math.min(0, ...xsMin(xs)), x1 = Math.max(0, ...xsMax(xs)), izq = 52, techo = 74;
    const e = Math.min((suelo - techo) / q.apogeo, (W - izq - 70) / Math.max(x1 - x0, 1)), ox = izq + (W - izq - 18) / 2 - (x0 + x1) / 2 * e; tr = { e, X: x => ox + x * e, Y: y => suelo - y * e };
    // Escala de altura
    const bruto = q.apogeo / 4, pot = 10 ** Math.floor(Math.log10(bruto)), paso = [1, 2, 5, 10].map(k => k * pot).find(k => k >= bruto);
    for (let y = paso; y * e < suelo - 34; y += paso) { g.setLineDash([2, 7]); g.strokeStyle = 'rgba(255,255,255,.42)'; g.lineWidth = 1; g.beginPath(); g.moveTo(izq, tr.Y(y)); g.lineTo(W - 10, tr.Y(y)); g.stroke(); g.setLineDash([]); texto(g, fmt(y) + ' m', izq - 6, tr.Y(y) + 5, 'right', 13, 400); }
    // Trayectoria simplificada: solo puntos separados al menos 1,5 píxeles.
    tr.linea = []; let ux = 1e9, uy = 1e9; q.puntos.forEach((p, i) => { const x = tr.X(p[1]), y = tr.Y(p[2]); if (Math.hypot(x - ux, y - uy) > 1.5 || i === q.puntos.length - 1) { tr.linea.push([x, y, p[0]]); ux = x; uy = y; } });
    g.setLineDash([1, 6]); g.lineCap = 'round'; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.85)'; trazo(g, Infinity); g.stroke(); g.setLineDash([]);
    manga(g, Math.max(20, Math.min(W - 40, tr.X(0) + (x1 > -x0 ? -58 : 58))), suelo + 5); plataforma(g, tr.X(0), suelo + 4, 1);

    piezas = { chica: hacerPiezas(Math.max(56, Math.min(88, H * .16))), grande: null };
    humo = []; const hasta = indice(v.mTb), salto = Math.max(1, Math.ceil(hasta / (op.liviano ? 14 : 46))); for (let i = 0; i <= hasta; i += salto) humo.push(q.puntos[i]);
    const L = [['Fin del motor', q.tQuemado], ['Apogeo', q.tApogeo], ...q.eventos.map(z => [z.etapa === 2 ? (op.modo === 'simple' ? 'Paracaídas' : 'Principal') : op.modo === 'altimetro' ? 'Drogue' : 'Separación', z.t])].map(([n, t]) => { const p = q.puntos[indice(t)]; return { n, t, x: tr.X(p[1]), y: tr.Y(p[2]), alt: n === 'Apogeo' ? q.apogeo : p[2] }; });
    // Se juntan los hitos que caen en el mismo lugar y se separan los carteles.
    hitos = []; L.sort((a, b) => a.t - b.t).forEach(z => { const j = hitos.find(k => Math.hypot(k.x - z.x, k.y - z.y) < 13 && Math.abs(k.alt - z.alt) < q.apogeo * .015); if (j) { j.n += ` y ${z.n[0].toLowerCase()}${z.n.slice(1)}`; j.alt = Math.max(j.alt, z.alt); } else hitos.push(z); });
    g.font = '600 14px Barlow, system-ui, sans-serif'; let ant = {}; hitos.sort((a, b) => a.y - b.y).forEach(z => { z.s = `${z.n}: ${fmt(z.alt)} m`; const an = g.measureText(z.s).width + 16; z.lado = z.x + an + 30 < W ? 1 : z.x - an - 30 > izq ? -1 : 1; if (z.n.startsWith('Apogeo')) { z.lado = 0; z.cx = Math.max(an / 2 + 6, Math.min(W - an / 2 - 6, z.x)); z.ty = Math.max(20, z.y - 44); } else { z.ty = Math.max(z.y + 5, (ant[z.lado] ?? -99) + 20); ant[z.lado] = z.ty; } });
    const cae = Math.abs(q.xFinal); tr.cae = [`Cae a ${fmt(cae)} m`, Math.max(62, Math.min(W - 56, tr.X(q.xFinal)))];
    return true;
  }
  const xsMin = a => [a.reduce((m, x) => Math.min(m, x), Infinity)], xsMax = a => [a.reduce((m, x) => Math.max(m, x), -Infinity)];
  function trazo(g, t, x, y) { g.beginPath(); const l = tr.linea; g.moveTo(l[0][0], l[0][1]); for (let i = 1; i < l.length && l[i][2] <= t; i++) g.lineTo(l[i][0], l[i][1]); if (x !== undefined) g.lineTo(x, y); }
  const pintarFondo = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fondo, 0, 0, c.width, c.height); };
  function nubeHumo(g, X, Y, e, t) { for (const p of humo) { const ed = t - p[0]; if (ed < 0 || ed > 14) continue; const r = 2.5 + Math.sqrt(ed) * (e.k || 5), al = .5 * Math.exp(-ed / 4.5); if (al < .02) continue; g.fillStyle = `rgba(244,248,252,${al.toFixed(3)})`; g.beginPath(); g.arc(X(p[1] + v.viento / 3.6 * ed), Y(p[2]), r, 0, TAU); g.fill(); } }

  // ---------- Cuadros ----------
  function completo(s) {
    pintarFondo(); const g = ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); const { X, Y } = tr, inicio = s.t <= 0;
    if (!inicio) nubeHumo(g, X, Y, { k: 5 }, s.t);
    if (!inicio) { trazo(g, s.t, X(s.x), Y(s.y)); g.lineWidth = 2.6; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = '#fff'; g.stroke(); }
    const z = piezas.chica;
    if (inicio) {      // antes de lanzar se muestran las etapas del vuelo, como en una lámina
      const poses = [q.tQuemado * .8, q.tApogeo]; let previo = null; q.eventos.forEach((k, i) => { const sig = q.eventos[i + 1]?.t ?? q.tTotal; poses.push(k.t + (sig - k.t) * (i || q.eventos.length === 1 ? .55 : .5)); });
      for (const t of poses) { const k = estadoEn(indice(t)), x = X(k.x), y = Y(k.y); if (y > suelo - z.L * .55 || (previo && Math.hypot(previo[0] - x, previo[1] - y) < z.L * 1.15)) continue; if (t === q.tApogeo) { k.etapa = 0; } cohete(g, z, x, y, k); previo = [x, y]; }
      const f = estadoEn(q.puntos.length - 1); if (Math.abs(X(f.x) - X(0)) > z.L * 1.2) cohete(g, z, X(f.x), suelo + 8, { ...f, fin: true });
    }
    for (const h of hitos) if (inicio || s.t >= h.t) { g.fillStyle = '#fff'; g.strokeStyle = '#0a2550'; g.lineWidth = 1.5; g.beginPath(); g.arc(h.x, h.y, 4, 0, TAU); g.fill(); g.stroke(); if (h.lado) { const d = inicio ? 24 : 14; texto(g, h.s, h.x + h.lado * d, h.ty, h.lado > 0 ? 'left' : 'right'); } else texto(g, h.s, h.cx, h.ty, 'center', 16); }
    if (inicio || s.fin) texto(g, tr.cae[0], tr.cae[1], H - 10, 'center');
    if (inicio) cohete(g, z, X(0), suelo - z.L * .5 - 2, { t: 0, a: -v.incl * Math.PI / 180, etapa: 0 });
    else cohete(g, z, X(s.x), s.fin ? suelo + 8 : Math.min(Y(s.y), suelo - z.L * .5 - 2), s);
  }
  function seguir(s) {
    const g = ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); piezas.grande ||= hacerPiezas(Math.max(120, Math.min(190, H * .34))); const z = piezas.grande;
    const e = H / 90, cy = H * .56, pisoY = cy + z.L * .5 + 6 + s.y * e, X = x => W / 2 + (x - s.x) * e, Y = y => pisoY - y * e - z.L * .5 - 6;
    cielo(g, H, s.y);
    for (let i = 0; i < 7; i++) { const tam = 50 + 60 * azar(i + 3), per = H + 260, y = (((azar(i + 31) * per + s.y * e * (.25 + .3 * azar(i))) % per) + per) % per - 130, xp = W + 320, x = (((azar(i + 77) * xp - s.x * e * .4) % xp) + xp) % xp - 160; if (s.y * e > 60 || y < H * .5) sello(g, x, y, tam, i + 1); }
    const hor = Math.min(H + 400, H * .8 + s.y * 1.1); if (hor - 70 < H) { sierra(g, hor, 66, 1.2, '#8fb8dc', '#b6d3e8'); sierra(g, hor, 36, 4.1, '#5f8fb0', '#86aebb'); g.fillStyle = grad(g, 0, hor, 0, hor + 200, '#8fb087', '#4b7a55'); g.fillRect(0, hor, W, Math.max(0, H - hor)); }
    if (pisoY < H + 60) { g.fillStyle = grad(g, 0, pisoY, 0, pisoY + 120, '#5d8c62', '#2f5a42'); g.fillRect(0, pisoY, W, Math.max(0, H - pisoY)); plataforma(g, X(0), pisoY, z.L / 62); }
    const paso = 20; for (let y = Math.max(0, Math.ceil((s.y - 60) / paso) * paso); y < s.y + 60; y += paso) { const py = pisoY - y * e; if (y && py > 16 && py < H - 8) { g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, py); g.lineTo(14, py); g.stroke(); texto(g, fmt(y) + ' m', 20, py + 5, 'left', 13, 400); } }
    if (s.t > 0) nubeHumo(g, X, y => Y(y) + z.L * .5, { k: 13 }, s.t);
    cohete(g, z, W / 2, s.fin ? pisoY + 2 : cy, s);
    if (s.etapa && !s.fin) texto(g, s.etapa === 2 ? 'Paracaídas abierto' : op.modo === 'altimetro' ? 'Cae con el drogue' : 'Cae con el paracaídas retenido', W / 2, H - 14, 'center');
  }
  const dibujar = s => { if (!c || !q || !tr) return; op.vista === 'seguir' ? seguir(s) : completo(s); };
  raiz.Escena = { preparar, dibujar, indice };
})(this);
