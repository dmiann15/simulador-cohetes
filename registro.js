/* Registro de lanzamientos y motores: cargar, comparar y caracterizar el cohete. Todo queda en el dispositivo. */
(function (raiz) {
  const A = Analisis, C = Calculos;
  let _, $, fmt, esc, num, coma, vuelos = [], editando = null, base = null, serie = null, csv = null, grupo = '';
  let sel = [null, null, null, null], selM = [null, null, null, null];     // cada elegido conserva su color aunque cambie el resto
  const COLOR = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'], MAX = 200;
  // id, etiqueta, unidad, mínimo, máximo, valor inicial
  const COND = [['lViento', 'Viento', 'km/h', 0, 60], ['lTemp', 'Temperatura', '°C', -20, 50], ['lMasa', 'Masa sin motor', 'g', 5, 1500]].map(c => [...c, '']);
  const MED = [['lAlt', 'Altura máxima', 'm', 2, 3000], ['lAp', 'Tiempo hasta el apogeo', 's, opcional', 0.3, 60], ['lTot', 'Tiempo total de vuelo', 's, opcional', 1, 1800], ['lBaj', 'Velocidad de bajada', 'm/s, opcional', 0.5, 50], ['lDist', 'Distancia de caída', 'm, opcional', 0, 5000]].map(c => [...c, '']);
  const CLAVE = { lAlt: 'alt', lAp: 'tAp', lTot: 'tTot', lBaj: 'vBaj', lDist: 'dist' }, DECI = { lAlt: 1, lAp: 1, lTot: 1, lBaj: 1, lDist: 0 };
  const NM = [['nImp', 'Impulso total', 'N·s', 0.1, 160], ['nTb', 'Tiempo de quemado', 's', 0.1, 10], ['nMax', 'Empuje máximo', 'N, opcional', 0, 1000], ['nRet', 'Retardo', 's', 0, 20], ['nMasa', 'Masa del motor', 'g', 1, 500], ['nProp', 'Masa de propelente', 'g', 0.1, 125], ['nLargo', 'Largo del motor', 'mm', 10, 400]].map(c => [...c, '']);

  // ---------- Datos ----------
  const texto = (x, n) => String(x ?? '').slice(0, n), numero = (x, a, b) => (typeof x === 'number' && x >= a && x <= b ? x : null);
  // Todo lo que viene del almacenamiento o de un archivo se revisa campo por campo.
  function limpiar(o) {
    if (!o || typeof o !== 'object' || !o.s || typeof o.s !== 'object') return null;
    const s = {}; for (const k in _.EJEMPLO) if (['string', 'number'].includes(typeof o.s[k])) s[k] = texto(o.s[k], 20);
    const med = {}; for (const [id, , , a, b] of MED) med[CLAVE[id]] = numero(o.med?.[CLAVE[id]], a, b);
    if (med.alt === null) return null;
    const se = Array.isArray(o.serie) ? o.serie.filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)).slice(0, 400).sort((a, b) => a[0] - b[0]) : [];
    return { id: /^[\w-]{1,40}$/.test(o.id) ? o.id : nuevoId(), cohete: texto(o.cohete, 40) || 'Sin nombre', fecha: /^\d{4}-\d\d-\d\d$/.test(o.fecha) ? o.fecha : '', nota: texto(o.nota, 200), s: _.sano(s), med, serie: se.length > 4 ? se : null, fuera: !!o.fuera, ejemplo: !!o.ejemplo };
  }
  let cuenta = 0; const nuevoId = () => 'v' + Date.now().toString(36) + (cuenta++).toString(36);
  const guardar = () => _.grabar('vuelos', vuelos);
  const memo = new Map();
  // Simulación y ajuste de un lanzamiento. Se guardan en memoria porque el ajuste repite el vuelo muchas veces.
  function estudio(v) {
    const k = JSON.stringify([v.s, v.med]); if (memo.has(k)) return memo.get(k);
    const r = _.evaluar(v.s), e = { r, q: r.vuelo || null };
    if (e.q) {
      const a = A.ajustarCd(r.datos, v.med.alt); e.cd = a.cd; e.falla = a.falla;
      let b = v.med.vBaj; if (!b && v.s.modo === 'simple' && v.med.tTot && v.med.tAp && v.med.tTot > v.med.tAp + 1) { b = v.med.alt / (v.med.tTot - v.med.tAp); e.derivada = true; }
      e.vBaj = b; if (b) { const c = A.cdParacaidas({ ...r.datos, cd: a.cd || r.datos.cd }, b); if (c > 0.1 && c < 5) e.cdP = c; else e.cdPraro = true; }
      e.simBaj = Math.sqrt(2 * (r.total - r.v.mProp) / 1e3 * C.G / (r.rho * (r.datos.cd * Math.PI * r.datos.diametro ** 2 / 4 + r.datos.cdParacaidas * Math.PI * r.datos.paracaidas ** 2 / 4)));
    }
    if (memo.size > 400) memo.clear(); memo.set(k, e); return e;
  }
  const fechaTxt = f => (f ? f.split('-').reverse().join('/') : 'sin fecha');
  const titulo = v => `${v.cohete}, ${fechaTxt(v.fecha)}`;
  const etiqueta = v => { const iguales = vuelos.filter(x => titulo(x) === titulo(v)); return titulo(v) + (iguales.length > 1 ? ` (${iguales.indexOf(v) + 1})` : ''); };
  const signo = (x, d = 0) => { const r = +x.toFixed(d) || 0; return (r > 0 ? '+' : '') + fmt(r, d); };
  const nivel = (x, mal, justo) => `<span class="${x < mal ? 'peligro' : x < justo ? 'revisar' : ''}">`;

  // ---------- Gráfico de varias líneas ----------
  // series: { n, color, pts, punteada, punto }
  function lineas(svg, ley, series) {
    svg.style.display = series.length ? '' : 'none'; const W = svg.clientWidth, H = 300; svg.onpointermove = svg.onpointerdown = svg.onpointerleave = null;
    if (!W || !series.length) { svg.innerHTML = ''; if (!series.length) ley.innerHTML = ''; return; }
    const todos = series.flatMap(s => [...(s.pts || []), ...(s.punto ? [s.punto] : [])]), xm = todos.reduce((m, p) => Math.max(m, p[0]), 1), ym = todos.reduce((m, p) => Math.max(m, p[1]), 1) * 1.08;
    const { X, Y, linea, fondo } = _.ejes(W, H, xm, ym); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = fondo + '<text x="4" y="13">m</text>' + series.map(s => (s.pts ? `<path d="${linea(s.pts)}" fill="none" stroke="${s.color}" stroke-width="${s.punteada ? 2 : 2.5}" stroke-linejoin="round" ${s.punteada ? 'stroke-dasharray="6 5"' : ''}/>` : '') + (s.punto ? `<circle cx="${X(s.punto[0])}" cy="${Y(s.punto[1])}" r="6" fill="${s.color}" stroke="var(--bg)" stroke-width="2"/>` : '')).join('') + '<g class="cur"></g>';
    ley.innerHTML = series.map(s => `<li><svg width="30" height="14" aria-hidden="true">${s.punto ? `<circle cx="15" cy="7" r="6" fill="${s.color}"/>` : `<path d="M1 7H29" stroke="${s.color}" stroke-width="3" ${s.punteada ? 'stroke-dasharray="6 5"' : ''}/>`}</svg><span>${esc(s.n)}</span> <b></b></li>`).join('');
    const val = [...ley.querySelectorAll('b')];
    svg.onpointermove = svg.onpointerdown = e => {
      const t = Math.min(xm, Math.max(0, (e.clientX - svg.getBoundingClientRect().left - 46) / (W - 62) * xm)); let puntos = '';
      series.forEach((s, i) => { if (!s.pts || t > s.pts.at(-1)[0]) { val[i].textContent = ''; return; } const k = Math.max(1, s.pts.findIndex(p => p[0] >= t)), a = s.pts[k - 1], b = s.pts[k], h = a[1] + (b[1] - a[1]) * (b[0] > a[0] ? (t - a[0]) / (b[0] - a[0]) : 0); val[i].textContent = fmt(h) + ' m'; puntos += `<circle cx="${X(t)}" cy="${Y(h)}" r="5" fill="${s.color}" stroke="var(--bg)" stroke-width="2"/>`; });
      svg.querySelector('.cur').innerHTML = `<path d="M${X(t)} 20V${H - 30}" stroke="var(--ink)"/>${puntos}<text x="${X(t) + (X(t) > W * .8 ? -8 : 8)}" y="16" text-anchor="${X(t) > W * .8 ? 'end' : 'start'}" style="font-weight:600">${fmt(t, 1)} s</text>`;
    };
    svg.onpointerleave = () => { svg.querySelector('.cur').innerHTML = ''; val.forEach(b => b.textContent = ''); };
  }
  const elegir = (lista, id, si) => { const i = lista.indexOf(id); if (!si) { if (i >= 0) lista[i] = null; return true; } if (i >= 0) return true; const l = lista.indexOf(null); if (l < 0) return false; lista[l] = id; return true; };
  const casilla = (id, clase, lista, nombre) => { const i = lista.indexOf(id); return `<label class="elige"><input type="checkbox" class="${clase}" value="${esc(id)}" ${i >= 0 ? 'checked' : ''} aria-label="Mostrar ${esc(nombre)} en el gráfico"><i style="background:${i >= 0 ? COLOR[i] : 'transparent'}"></i></label>`; };

  const preelegir = () => { if (sel.every(x => x === null)) [...vuelos].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 2).forEach(v => elegir(sel, v.id, true)); };

  // ---------- Lista y comparación de lanzamientos ----------
  function pintarLista() {
    sel = sel.map(id => (vuelos.some(v => v.id === id) ? id : null));
    $('vVacio').hidden = vuelos.length > 0; $('vCon').hidden = !vuelos.length; if (!vuelos.length) return;
    const orden = [...vuelos].sort((a, b) => b.fecha.localeCompare(a.fecha));
    const par = (med, sim, d, un) => (med === null || med === undefined ? `<span class="nota">simulado: ${fmt(sim, d)} ${un}</span>` : `<b>${fmt(med, d)} ${un}</b> <span class="nota">simulado: ${fmt(sim, d)}</span>`);
    $('vTabla').innerHTML = `<table class="stack ancha"><thead><tr><th>Lanzamiento</th><th>Altura</th><th>Diferencia</th><th>Hasta el apogeo</th><th>Tiempo total</th><th>Bajada</th><th>Cae a</th><th>Acciones</th></tr></thead><tbody>${orden.map(v => {
      const { q, r, simBaj } = estudio(v), n = etiqueta(v), dif = q ? (v.med.alt / q.apogeo - 1) * 100 : 0, k = Math.abs(dif) > 25 ? 'peligro' : Math.abs(dif) > 10 ? 'revisar' : 'bien';
      return `<tr><td><div class="fila" style="flex-wrap:nowrap;gap:8px">${casilla(v.id, 'vSel', sel, n)}<div>${esc(n)}<br><span class="nota">${esc(_.nombreMotor(v.s) || 'Motor cargado a mano')}, viento de ${esc(v.s.viento)} km/h${v.serie ? ', con archivo' : ''}${v.nota ? `. ${esc(v.nota)}` : ''}</span></div></div></td>` + (q
        ? [['Altura', par(v.med.alt, q.apogeo, 0, 'm')], ['Diferencia', `<b class="${k}">${signo(dif)} %</b>`], ['Hasta el apogeo', par(v.med.tAp, q.tApogeo, 1, 's')], ['Tiempo total', par(v.med.tTot, q.tTotal, 0, 's')], ['Bajada', par(v.med.vBaj, simBaj, 1, 'm/s')], ['Cae a', par(v.med.dist, Math.abs(q.xFinal), 0, 'm')]].map(([l, t]) => `<td data-l="${l}">${t}</td>`).join('')
        : `<td colspan="6" data-l="Medido" class="todo">${fmt(v.med.alt)} m. No se puede simular: ${esc(r.error)}</td>`)
        + `<td data-l="Acciones" class="todo"><div class="fila chica"><button data-ed="${esc(v.id)}" aria-label="Editar ${esc(n)}">Editar</button><button data-ver="${esc(v.id)}" aria-label="Simular ${esc(n)}">Simular</button><button data-bo="${esc(v.id)}" aria-label="Borrar ${esc(n)}">Borrar</button></div></td></tr>`;
    }).join('')}</tbody></table>`;
  }
  function graficar() {
    const conSim = $('vSim').checked, s = [];
    sel.forEach((id, i) => { const v = vuelos.find(x => x.id === id); if (!v) return; const { q } = estudio(v), n = etiqueta(v);
      s.push(v.serie ? { n: `${n}, medido`, color: COLOR[i], pts: v.serie } : { n: `${n}, altura medida: ${fmt(v.med.alt)} m`, color: COLOR[i], punto: [v.med.tAp || q?.tApogeo || 0, v.med.alt] });
      if (q && conSim) s.push({ n: `${n}, simulado`, color: COLOR[i], pts: q.puntos.map(p => [p[0], p[2]]), punteada: true }); });
    lineas($('vGraf'), $('vLey'), s); $('vGrafN').textContent = s.length ? '' : 'Marcá hasta cuatro lanzamientos en la tabla para ver sus curvas.';
    graficarMotores();
  }

  // ---------- Formulario ----------
  const leerCampos = (cs, obligatorio) => { let ok = true; const v = {}; for (const [id, , , a, b] of cs) { const t = $(id).value.trim(), n = num(t); let m = ''; if (!t) { if (id === obligatorio || obligatorio === true) m = 'Falta un número'; v[id] = null; } else if (Number.isNaN(n)) m = 'Falta un número'; else if (n < a || n > b) m = `Entre ${coma(a)} y ${coma(b)}`; else v[id] = n; $(id + 'E').textContent = m; $(id).setAttribute('aria-invalid', !!m); if (m) ok = false; } return ok ? v : null; };
  const limpiarErrores = cs => cs.forEach(([id]) => { $(id + 'E').textContent = ''; $(id).removeAttribute('aria-invalid'); });
  const ponerBase = (s, nombre) => { base = { ...s }; $('lViento').value = s.viento; $('lTemp').value = s.temp; $('lMasa').value = s.masa; if (nombre) $('lNombre').value = nombre; };
  function opciones() {
    const g = _.guardados(), antes = $('lDe').value; $('lDe').innerHTML = (editando ? '<option value="e">Los que ya tenía este registro</option>' : '') + '<option value="s">El que está en el simulador</option>' + Object.keys(g).map(k => `<option value="g${esc(k)}">${esc(k)}</option>`).join('');
    if ([...$('lDe').options].some(o => o.value === antes)) $('lDe').value = antes;
    const m = $('lMotor').value; $('lMotor').innerHTML = _.listaMotores('El que tiene ese cohete'); $('lMotor').value = m; if ($('lMotor').selectedIndex < 0) $('lMotor').value = '';
  }
  function vaciarForm() {
    editando = null; serie = null; csv = null; opciones(); $('lDe').value = 's'; $('lMotor').value = ''; ponerBase(_.actual()); const n = Object.entries(_.guardados()).find(([, s]) => JSON.stringify(_.sano(s)) === JSON.stringify(_.sano(_.actual())))?.[0]; $('lNombre').value = n || '';
    const h = new Date(); $('lFecha').value = `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`; $('lNota').value = ''; MED.forEach(([id]) => $(id).value = ''); limpiarErrores([...COND, ...MED]);
    $('lArchivo').value = ''; $('csvOpc').hidden = true; $('csvTxt').textContent = ''; $('lError').textContent = ''; $('lTitulo').textContent = 'Cargar un lanzamiento'; $('lGuardar').textContent = 'Guardar lanzamiento'; $('lCancelar').hidden = true;
  }
  function editar(v) {
    vaciarForm(); editando = v.id; opciones(); $('lDe').value = 'e'; ponerBase(v.s, v.cohete); $('lFecha').value = v.fecha; $('lNota').value = v.nota; serie = v.serie;
    for (const [id] of MED) { const x = v.med[CLAVE[id]]; $(id).value = x === null ? '' : coma(x); }
    $('csvTxt').textContent = serie ? 'Este lanzamiento ya tiene la curva de un archivo. Si cargás otro, la reemplaza.' : ''; $('lTitulo').textContent = 'Editar el lanzamiento'; $('lGuardar').textContent = 'Guardar cambios'; $('lCancelar').hidden = false; $('v-cargar').scrollIntoView(); $('lNombre').focus({ preventScroll: true });
  }
  function enviar(e) {
    e.preventDefault(); const c = leerCampos(COND, true), m = leerCampos(MED, 'lAlt'), nombre = $('lNombre').value.trim(); $('lError').textContent = '';
    const falla = t => { $('lError').textContent = t; };
    if (!nombre) { falla('Escribí el nombre del cohete. Los lanzamientos con el mismo nombre se analizan juntos.'); return $('lNombre').focus(); }
    if (!c || !m) { falla('Revisá los campos marcados.'); return document.querySelector('#lForm [aria-invalid=true]')?.focus(); }
    if (m.lAp && m.lTot && m.lTot <= m.lAp) return falla('El tiempo total tiene que ser mayor que el tiempo hasta el apogeo.');
    const s = _.sano({ ...base, viento: $('lViento').value.trim(), temp: $('lTemp').value.trim(), masa: $('lMasa').value.trim() }), mot = _.motores()[$('lMotor').value]; if (mot) mot.forEach((x, i) => s[_.IDM[i]] = coma(x));
    const r = _.evaluar(s); if (!r.vuelo) return falla(`Con esos datos no se puede simular el vuelo. ${r.error}`);
    if (!editando && vuelos.length >= MAX) return falla(`Llegaste al máximo de ${MAX} lanzamientos. Descargá una copia y borrá algunos.`);
    const antes = vuelos, viejo = vuelos.find(v => v.id === editando), med = {}; for (const [id] of MED) med[CLAVE[id]] = m[id];
    const v = { id: viejo?.id || nuevoId(), cohete: nombre.slice(0, 40), fecha: $('lFecha').value, nota: $('lNota').value.trim(), s, med, serie, fuera: viejo?.fuera || false, ejemplo: false };
    vuelos = viejo ? vuelos.map(x => (x === viejo ? v : x)) : [...vuelos, v]; elegir(sel, v.id, true); grupo = v.cohete;
    const ok = guardar(); vaciarForm(); pintar(); $('v-comparar').scrollIntoView();
    _.toast(ok ? 'Lanzamiento guardado.' : 'No se pudo guardar en este navegador. Descargá una copia antes de cerrar.', viejo ? () => { vuelos = antes; guardar(); pintar(); } : null);
  }

  // ---------- Archivo del altímetro ----------
  async function abrirCSV(f) {
    if (!f) return; $('csvOpc').hidden = true; csv = null;
    if (f.size > 2e7) { $('csvTxt').textContent = 'El archivo pesa más de 20 MB. Exportá solo el vuelo.'; return; }
    let t; try { t = await f.text(); } catch { $('csvTxt').textContent = 'No se pudo leer el archivo.'; return; }
    const r = A.leerCSV(t); if (r.error) { $('csvTxt').textContent = r.error; return; }
    csv = r; const op = r.cols.map((c, i) => `<option value="${i}">${esc(c)}</option>`).join(''); $('csvT').innerHTML = $('csvH').innerHTML = op; $('csvT').value = r.t; $('csvH').value = r.h; $('csvU').value = r.unidad; $('csvM').value = r.ms ? 'ms' : 's'; $('csvOpc').hidden = false; usarCSV();
  }
  function usarCSV() {
    if (!csv) return; const r = A.analizar(csv, { t: +$('csvT').value, h: +$('csvH').value, unidad: $('csvU').value, ms: $('csvM').value === 'ms' });
    if (r.error) { $('csvTxt').textContent = r.error; return; }
    if (r.alt > 3000) { $('csvTxt').textContent = `Da ${fmt(r.alt)} m de altura, fuera del rango de la aplicación. Revisá las columnas y las unidades.`; return; }
    serie = r.serie; const v = { lAlt: r.alt, lAp: r.tAp, lTot: r.tTot, lBaj: r.vBaj }; for (const k in v) $(k).value = v[k] ? coma(+v[k].toFixed(DECI[k])) : ''; limpiarErrores(MED);
    $('csvTxt').innerHTML = `Listo: ${fmt(csv.filas.length)} filas. Altura de <b>${fmt(r.alt)} m</b>, velocidad máxima de unos <b>${fmt(r.vMax)} m/s</b>${r.vBaj ? `, bajada a <b>${fmt(r.vBaj, 1)} m/s</b>` : ''}${r.vDrogue ? `. Bajó en dos etapas: primero a ${fmt(r.vDrogue, 1)} m/s y desde los ${fmt(r.hPrincipal)} m con el principal` : ''}.`
      + (csv.dudosa ? ' <b class="revisar">El archivo no dice la unidad de altura: confirmá si son metros o pies.</b>' : '') + (r.completo ? '' : ' <b class="revisar">El archivo termina antes del aterrizaje, así que falta el tiempo total.</b>');
  }

  // ---------- Caracterizar ----------
  let hallado = null;
  function caracterizar() {
    const nombres = [...new Set(vuelos.map(v => v.cohete))].sort(); if (!nombres.includes(grupo)) grupo = nombres[0] || '';
    $('cVacio').hidden = nombres.length > 0; $('cCon').hidden = !nombres.length; hallado = null; if (!nombres.length) return;
    $('cGrupo').innerHTML = nombres.map(n => `<option>${esc(n)}</option>`).join(''); $('cGrupo').value = grupo;
    const todos = vuelos.filter(v => v.cohete === grupo).map(v => ({ v, e: estudio(v) })), usados = todos.filter(x => !x.v.fuera), con = usados.filter(x => x.e.cd), cds = con.map(x => x.e.cd), E = A.estad(cds), P = A.estad(usados.filter(x => x.e.cdP).map(x => x.e.cdP)), md = cds.length ? A.mediana(cds) : 0;
    // Prueba honesta: cada vuelo se predice con el promedio de los otros, sin mirar su propio resultado.
    for (const x of con) if (con.length > 1) { const o = A.estad(con.filter(y => y !== x).map(y => y.e.cd)).media; x.prev = C.apogeo({ ...x.e.r.datos, cd: o }); }
    const abs = f => con.reduce((s, x) => s + Math.abs(f(x) / x.v.med.alt - 1), 0) / con.length * 100, antes = con.length ? abs(x => x.e.q.apogeo) : 0, despues = con.length > 1 ? abs(x => x.prev) : NaN;
    const mm = (e, d) => fmt(e.media, d) + (e.n > 1 ? ` <small>± ${fmt(e.desvio, d)}</small>` : '');
    $('cCifras').innerHTML = [E.n ? [mm(E, 2), 'coeficiente de arrastre del cohete'] : null, P.n ? [mm(P, 2), 'coeficiente del paracaídas'] : null, E.n ? [fmt(antes, 1) + ' %', 'error medio de altura con los datos cargados'] : null, E.n > 1 ? [fmt(despues, 1) + ' %', 'error medio al predecir cada vuelo con los otros'] : null].filter(Boolean).map(([a, z]) => `<div class="cifra"><b>${a}</b><span>${z}</span></div>`).join('');
    const raro = x => cds.length > 2 && Math.abs(x.e.cd / md - 1) > 0.25;
    $('cTabla').innerHTML = `<table class="stack ancha"><thead><tr><th>Lanzamiento</th><th>Altura medida</th><th>Arrastre ajustado</th><th>Paracaídas ajustado</th><th>Predicho con los otros</th><th>Usar</th></tr></thead><tbody>${todos.map(x => { const { v, e } = x, n = etiqueta(v); return `<tr><td>${esc(n)}</td><td data-l="Altura medida">${fmt(v.med.alt)} m</td><td data-l="Arrastre ajustado">${e.cd ? `<b>${fmt(e.cd, 2)}</b>${!v.fuera && raro(x) ? ' <span class="revisar">Muy distinto al resto</span>' : ''}` : `<span class="revisar">${!e.q ? 'No se puede simular' : e.falla === 'alto' ? 'Subió más de lo que permite el motor. Revisá la masa, el motor y la medición.' : 'Subió demasiado poco para explicarlo con el arrastre.'}</span>`}</td><td data-l="Paracaídas ajustado">${e.cdP ? fmt(e.cdP, 2) + (e.derivada ? ' <span class="nota">por los tiempos</span>' : '') : e.cdPraro ? '<span class="revisar">Valor imposible: revisá la bajada</span>' : '<span class="nota">falta la bajada</span>'}</td><td data-l="Predicho con los otros">${x.prev && !v.fuera ? `${fmt(x.prev)} m (${signo((x.prev / v.med.alt - 1) * 100)} %)` : '<span class="nota">sin dato</span>'}</td><td data-l="Usar"><label class="elige"><input type="checkbox" class="cUsa" value="${esc(v.id)}" ${v.fuera ? '' : 'checked'} aria-label="Usar ${esc(n)} en el promedio"></label></td></tr>`; }).join('')}</tbody></table>`;
    const T = [], cv = E.desvio / E.media;
    if (!E.n) T.push('Todavía no hay un lanzamiento que permita ajustar el arrastre.');
    else if (E.n === 1) T.push('<b class="revisar">Con un solo vuelo no alcanza.</b> El valor explica ese lanzamiento, pero no sabés si se repite. Cargá al menos tres.');
    else { T.push(E.n < 3 ? '<b class="revisar">Son pocos vuelos.</b> Con tres o más el promedio es más confiable.' : cv > 0.2 ? '<b class="revisar">Los vuelos son muy distintos entre sí.</b> Antes de usar el promedio, revisá las masas, los motores y cómo se midió la altura.' : '<b class="bien">Los vuelos son consistentes.</b> El promedio describe bien a este cohete.');
      if (despues < antes - 0.5) T.push(`Con el arrastre ajustado, el error medio baja de ${fmt(antes, 1)} % a ${fmt(despues, 1)} %.`); else T.push('El ajuste no mejora la predicción: los datos que ya tenías servían igual.'); }
    if (E.media > 2 || E.media < 0.2) T.push('<b class="revisar">El arrastre queda fuera de lo razonable, de 0,2 a 2.</b> Lo más probable es un error en la masa, el motor o la medición.');
    if (usados.some(x => x.v.ejemplo)) T.push('Estos lanzamientos son un ejemplo inventado.');
    $('cTexto').innerHTML = T.join(' ');
    const okC = E.n && E.media >= 0.2 && E.media <= 2, okP = P.n && P.media >= 0.3 && P.media <= 2.5; $('cUsar').disabled = !okC && !okP;
    hallado = { E, P, okC, okP, antes, despues, s: usados.at(-1)?.v.s };
  }

  // ---------- Motores ----------
  function pintarMotores() {
    const M = _.motores(), pr = _.propios(), s = _.actual(); selM = selM.map(n => (M[n] ? n : null));
    if (!selM.some(Boolean)) { const a = _.nombreMotor(s); if (a) selM[0] = a; else selM[0] = Object.keys(M)[0]; }
    const filas = Object.entries(M).map(([n, d]) => { const z = { ...s }; d.forEach((x, i) => z[_.IDM[i]] = coma(x)); return [n, d, _.evaluar(z), z]; });
    $('mTabla').innerHTML = `<table class="stack ancha"><thead><tr><th>Motor</th><th>Impulso</th><th>Empuje medio</th><th>Quemado</th><th>Altura</th><th>Empuje / peso</th><th>Sale de la guía a</th><th>Retardo ideal</th><th>Estabilidad</th><th>Acciones</th></tr></thead><tbody>${filas.map(([n, d, r]) => { const q = r.vuelo; return `<tr${n === _.nombreMotor(s) ? ' class="elegida"' : ''}><td><div class="fila" style="flex-wrap:nowrap;gap:8px">${casilla(n, 'mSel', selM, n)}<span>${esc(n)}${n === _.nombreMotor(s) ? ' (el tuyo)' : ''}</span></div></td>${[['Impulso', `${fmt(d[0], 1)} N·s, clase ${C.clase(d[0])?.letra || 'mayor a G'}`], ['Empuje medio', fmt(d[0] / d[1], 1) + ' N'], ['Quemado', fmt(d[1], 1) + ' s']].concat(q ? [['Altura', `<b>${fmt(q.apogeo)} m</b>`], ['Empuje / peso', nivel(r.prom / (r.total / 1e3 * C.G), 3, 5) + fmt(r.prom / (r.total / 1e3 * C.G), 1) + '</span>'], ['Sale de la guía a', nivel(q.vGuia, 10, 13.5) + fmt(q.vGuia, 1) + ' m/s</span>'], ['Retardo ideal', `${fmt(q.retardoIdeal, 1)} s <span class="nota">trae ${fmt(d[3], d[3] % 1 ? 1 : 0)}</span>`], ['Estabilidad', nivel(r.margen, 0, 1) + fmt(r.margen, 1) + ' calibres</span>']] : [['Con tu cohete', `<span class="revisar">${esc(r.error)}</span>`]]).map(([l, t]) => `<td data-l="${l}" ${l === 'Con tu cohete' ? 'colspan="5" class="todo"' : ''}>${t}</td>`).join('')}<td data-l="Acciones" class="todo"><div class="fila chica"><button data-usar="${esc(n)}" aria-label="Usar ${esc(n)} en el simulador">Usar</button>${pr[n] ? `<button data-mborrar="${esc(n)}" aria-label="Borrar ${esc(n)}">Borrar</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table>`;
  }
  function graficarMotores() {
    const M = _.motores(), s = _.actual(), L = []; selM.forEach((n, i) => { if (!M[n]) return; const z = { ...s }; M[n].forEach((x, k) => z[_.IDM[k]] = coma(x)); const q = _.evaluar(z).vuelo; if (q) L.push({ n, color: COLOR[i], pts: q.puntos.map(p => [p[0], p[2]]) }); });
    lineas($('mGraf'), $('mLey'), L); $('mGrafN').textContent = L.length ? '' : 'Marcá hasta cuatro motores que tu cohete pueda usar para ver sus vuelos.';
  }
  function agregarMotor(e) {
    e.preventDefault(); $('nMax').value ||= ''; const max = $('nMax').value.trim(), v = leerCampos(NM.filter(c => c[0] !== 'nMax' || max), true), n = $('nNombre').value.trim().slice(0, 40), falla = t => { $('nError').textContent = t; }; falla('');
    if (!n) { falla('Escribí la marca y el código del motor.'); return $('nNombre').focus(); } if (_.MOTORES[n]) return falla('Ese motor ya está incluido.');
    if (!v) return falla('Revisá los campos marcados.'); const prom = v.nImp / v.nTb;
    if (v.nProp >= v.nMasa) return falla('La masa de propelente tiene que ser menor que la del motor.'); if (v.nMax && (v.nMax < prom || v.nMax > 9 * prom)) return falla(`El empuje máximo no coincide con el promedio, de ${fmt(prom, 1)} N. Revisá los datos.`);
    if (!$('nCert').checked) return falla('Solo se pueden cargar motores comerciales certificados.');
    const antes = _.propios(); if (Object.keys(antes).length >= 60 && !antes[n]) return falla('Llegaste al máximo de 60 motores.');
    _.ponerPropios({ ...antes, [n]: [v.nImp, v.nTb, v.nMax || 0, v.nRet, v.nMasa, v.nProp, v.nLargo] }); elegir(selM, n, true); $('mForm').reset(); limpiarErrores(NM); opciones(); pintarMotores(); graficarMotores(); $('mTabla').scrollIntoView({ block: 'nearest' }); _.toast(`Agregaste «${n}». También aparece en el simulador.`, antes[n] ? () => { _.ponerPropios(antes); pintar(); } : null);
  }

  // ---------- Copias ----------
  function bajar(nombre, contenido, tipo) { const u = URL.createObjectURL(new Blob([contenido], { type: tipo })), a = document.createElement('a'); a.href = u; a.download = nombre; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
  // Si un texto empieza con un signo de fórmula, se le antepone un apóstrofo para que la planilla no lo ejecute.
  const celda = x => { const t = String(x ?? ''), s = /^[=+\-@\t]/.test(t) && !/^-?\d+(,\d+)?$/.test(t) ? "'" + t : t; return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const tabla = () => [['Cohete', 'Fecha', 'Motor', 'Masa sin motor (g)', 'Viento (km/h)', 'Temperatura (°C)', 'Altura medida (m)', 'Altura simulada (m)', 'Diferencia (%)', 'Hasta el apogeo (s)', 'Tiempo total (s)', 'Bajada (m/s)', 'Cae a (m)', 'Arrastre ajustado', 'Paracaídas ajustado', 'Nota'], ...vuelos.map(v => { const { q, cd, cdP } = estudio(v), n = (x, d) => (x === null || x === undefined ? '' : x.toFixed(d).replace('.', ',')); return [v.cohete, v.fecha, _.nombreMotor(v.s) || 'A mano', v.s.masa, v.s.viento, v.s.temp, n(v.med.alt, 1), n(q?.apogeo, 1), q ? n((v.med.alt / q.apogeo - 1) * 100, 1) : '', n(v.med.tAp, 1), n(v.med.tTot, 1), n(v.med.vBaj, 1), n(v.med.dist, 0), n(cd, 3), n(cdP, 3), v.nota]; })].map(f => f.map(celda).join(';')).join('\r\n');
  async function traer(f) {
    if (!f) return; $('vArch').value = ''; let j; try { if (f.size > 2e7) throw 0; j = JSON.parse(await f.text()); } catch { return _.toast('Ese archivo no es una copia del registro.'); }
    const nuevos = (Array.isArray(j?.vuelos) ? j.vuelos : []).slice(0, MAX).map(limpiar).filter(Boolean), M = {}; for (const [n, d] of Object.entries(j?.motores && typeof j.motores === 'object' ? j.motores : {}).slice(0, 60)) if (Array.isArray(d) && d.length === 7 && d.every((x, i) => Number.isFinite(x) && x >= NM[i][3] && x <= NM[i][4])) M[n.slice(0, 40)] = d;
    if (!nuevos.length && !Object.keys(M).length) return _.toast('Ese archivo no trae lanzamientos ni motores.');
    const antes = vuelos, pr = _.propios(), ids = new Set(nuevos.map(v => v.id)), junta = [...vuelos.filter(v => !ids.has(v.id)), ...nuevos]; if (junta.length > MAX) return _.toast(`Entre los dos registros hay más de ${MAX} lanzamientos. Borrá algunos primero.`);
    vuelos = junta; if (Object.keys(M).length) _.ponerPropios({ ...M, ...pr }); const ok = guardar(); preelegir(); opciones(); pintar(); _.toast(ok ? `Sumaste ${nuevos.length} lanzamientos y ${Object.keys(M).length} motores.` : 'No entran en este navegador: se pierden al cerrar.', () => { vuelos = antes; _.ponerPropios(pr); guardar(); opciones(); pintar(); });
  }
  // Tres vuelos inventados: salen de la simulación con otro arrastre y otro paracaídas, para mostrar cómo se ajusta.
  function ejemplo() {
    const lista = [[0.93, 0.66, 6, 16, 55], [0.88, 0.69, 11, 22, 56], [0.97, 0.63, 15, 19, 55]].map(([cd, pc, viento, temp, masa], i) => {
      const s = { ..._.EJEMPLO, viento: coma(viento), temp: coma(temp), masa: coma(masa) }, q = C.simular({ ..._.evaluar(s).datos, cd, cdParacaidas: pc }), pr = q.principal;
      return { id: nuevoId(), cohete: 'Ejemplo inventado', fecha: `2026-11-${['07', '14', '28'][i]}`, nota: '', s, med: { alt: +q.apogeo.toFixed(1), tAp: +q.tApogeo.toFixed(1), tTot: +q.tTotal.toFixed(1), vBaj: +(pr.y / (q.tTotal - pr.t)).toFixed(2), dist: Math.round(Math.abs(q.xFinal)) }, serie: i < 2 ? q.puntos.filter((p, k) => k % 3 === 0).map((p, k) => [+p[0].toFixed(2), +Math.max(0, p[2] + 0.8 * Math.sin(k * 2.7)).toFixed(1)]) : null, fuera: false, ejemplo: true };
    });
    vuelos = [...vuelos, ...lista]; elegir(sel, lista[0].id, true); elegir(sel, lista[1].id, true); grupo = 'Ejemplo inventado'; guardar(); pintar(); _.toast('Cargaste tres lanzamientos inventados. Podés borrarlos cuando quieras.', () => { vuelos = vuelos.filter(v => !lista.includes(v)); guardar(); pintar(); });
  }

  // ---------- Pantalla ----------
  function pintar() { if ($('registro').hidden) return; opciones(); if (!editando && $('lDe').value === 's' && !$('lAlt').value && !serie) ponerBase(_.actual()); pintarLista(); caracterizar(); pintarMotores(); graficar(); }
  function iniciar(deps) {
    _ = deps; ({ $, fmt, esc, num, coma } = deps); const g = _.leer('vuelos', []); vuelos = (Array.isArray(g) ? g : []).map(limpiar).filter(Boolean); preelegir();
    $('lCond').innerHTML = COND.map(c => _.campo(c, '')).join(''); $('lMed').innerHTML = MED.map(c => _.campo(c, '')).join(''); $('nCampos').innerHTML = NM.map(c => _.campo(c, '')).join('');
    vaciarForm();
    $('vSaltos').onclick = e => { const k = e.target.dataset.p; if (k) $('v-' + k).scrollIntoView(); };
    $('lForm').onsubmit = enviar; $('lCancelar').onclick = vaciarForm; $('lArchivo').onchange = e => abrirCSV(e.target.files[0]); $('csvOpc').onchange = usarCSV;
    $('lDe').onchange = e => { const k = e.target.value, v = vuelos.find(x => x.id === editando); k === 'e' && v ? ponerBase(v.s, v.cohete) : k[0] === 'g' ? ponerBase(_.sano(_.guardados()[k.slice(1)]), k.slice(1)) : ponerBase(_.actual()); };
    $('vEjemplo').onclick = ejemplo; $('vSim').onchange = graficar;
    $('registro').addEventListener('change', e => {
      const c = e.target; if (c.classList.contains('vSel') || c.classList.contains('mSel')) { const m = c.classList.contains('mSel'), l = m ? selM : sel; if (!elegir(l, c.value, c.checked)) { c.checked = false; return _.toast('El gráfico muestra hasta cuatro a la vez. Desmarcá uno primero.'); } c.nextElementSibling.style.background = c.checked ? COLOR[l.indexOf(c.value)] : 'transparent'; return m ? graficarMotores() : graficar(); }
      if (c.classList.contains('cUsa')) { const v = vuelos.find(x => x.id === c.value), id = c.value; v.fuera = !c.checked; guardar(); caracterizar(); [...document.querySelectorAll('.cUsa')].find(x => x.value === id)?.focus(); }
    });
    $('vTabla').onclick = e => { const d = e.target.dataset, v = vuelos.find(x => x.id === (d.ed || d.ver || d.bo)); if (!v) return;
      if (d.ed) return editar(v); if (d.ver) return _.alSim(v.s, `Cargaste el cohete de «${etiqueta(v)}».`);
      const antes = vuelos; vuelos = vuelos.filter(x => x !== v); if (editando === v.id) vaciarForm(); guardar(); pintar(); _.toast('Lanzamiento borrado.', () => { vuelos = antes; guardar(); pintar(); }); };
    $('cGrupo').onchange = e => { grupo = e.target.value; caracterizar(); };
    $('cUsar').onclick = () => { const h = hallado; if (!h?.s) return; _.alSim({ ...h.s, ...(h.okC ? { cd: coma(+h.E.media.toFixed(2)) } : {}), ...(h.okP ? { pCd: coma(+h.P.media.toFixed(2)) } : {}) }, `Cargaste el cohete con ${h.okC && h.okP ? 'los dos coeficientes ajustados' : h.okC ? 'el arrastre ajustado' : 'el paracaídas ajustado. El arrastre quedó como estaba'}.`); };
    $('mForm').onsubmit = agregarMotor;
    $('mTabla').onclick = e => { const d = e.target.dataset; if (d.usar) { const z = {}; _.motores()[d.usar].forEach((x, i) => z[_.IDM[i]] = coma(x)); return _.alSim(z, `Cargaste el motor ${d.usar}.`); } if (d.mborrar) { const antes = _.propios(), r = { ...antes }; delete r[d.mborrar]; _.ponerPropios(r); opciones(); pintarMotores(); graficarMotores(); _.toast(`Borraste «${d.mborrar}».`, () => { _.ponerPropios(antes); opciones(); pintar(); }); } };
    $('vBajar').onclick = () => bajar('registro-cohetes.json', JSON.stringify({ aplicacion: 'simulador-cohetes', version: 1, vuelos, motores: _.propios() }), 'application/json');
    $('vPlanilla').onclick = () => bajar('lanzamientos.csv', '\uFEFF' + tabla(), 'text/csv'); $('vTraer').onclick = () => $('vArch').click(); $('vArch').onchange = e => traer(e.target.files[0]);
  }
  // Lo que ve el asistente con IA
  function resumen() {
    if (!vuelos.length) return ''; const ult = [...vuelos].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 8), nombre = (v) => v.cohete.replace(/[<>\n]/g, ' ');
    return '\n\nLanzamientos registrados (medidos)\n' + ult.map(v => { const { q, cd, cdP } = estudio(v); return `- ${nombre(v)}, ${fechaTxt(v.fecha)}, ${_.nombreMotor(v.s).replace(/[<>\n]/g, ' ') || 'motor a mano'}: ${fmt(v.med.alt)} m medidos` + (q ? `, ${fmt(q.apogeo)} m simulados` : '') + (cd ? `, arrastre ajustado ${fmt(cd, 2)}` : '') + (cdP ? `, paracaídas ajustado ${fmt(cdP, 2)}` : ''); }).join('\n');
  }
  raiz.Registro = { iniciar, pintar, graficar, resumen };
})(this);
