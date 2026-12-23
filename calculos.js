/* Cálculos de vuelo. Todo en unidades SI (m, kg, s, N) salvo que se aclare. Sin dependencias. */
(function (raiz) {
  const G = 9.80665;

  // Clases de motor por impulso total (N·s) y tamaño mínimo de campo (m).
  // Los campos son los del Model Rocket Safety Code de la NAR, pasados de pies a metros.
  const CLASES = [
    { letra: '1/4A y 1/2A', max: 1.25, campo: 15 },
    { letra: 'A', max: 2.5, campo: 30 },
    { letra: 'B', max: 5, campo: 60 },
    { letra: 'C', max: 10, campo: 120 },
    { letra: 'D', max: 20, campo: 150 },
    { letra: 'E', max: 40, campo: 300 },
    { letra: 'F', max: 80, campo: 300 },
    { letra: 'G', max: 160, campo: 300 },
  ];
  const clase = I => CLASES.find(c => I <= c.max) || null;

  // Densidad del aire con atmósfera estándar para la presión y la temperatura medida en el lugar.
  function densidad(alturaMar, tempC) {
    const p = 101325 * Math.pow(1 - 2.25577e-5 * alturaMar, 5.25588);
    return p / (287.05 * (tempC + 273.15));
  }

  // Centro de presión con las ecuaciones de Barrowman: ojiva + cuerpo recto + un juego de aletas.
  // Longitudes en cualquier unidad, siempre la misma.
  const FORMAS = { ojival: 0.466, conica: 2 / 3, parabolica: 0.5, eliptica: 1 / 3 };
  function centroPresion({ forma, largoOjiva, diametro, n, raiz, punta, envergadura, flecha, posAletas }) {
    const R = diametro / 2, s = envergadura, suma = raiz + punta;
    const cnOjiva = 2, xOjiva = FORMAS[forma] * largoOjiva;
    const medio = Math.hypot(s, flecha + punta / 2 - raiz / 2);      // línea de media cuerda
    const interferencia = 1 + (n > 4 ? 0.5 : 1) * R / (s + R);
    const cnAletas = interferencia * 4 * n * (s / diametro) ** 2 / (1 + Math.sqrt(1 + (2 * medio / suma) ** 2));
    const xAletas = posAletas + flecha / 3 * (raiz + 2 * punta) / suma + (suma - raiz * punta / suma) / 6;
    return { cp: (cnOjiva * xOjiva + cnAletas * xAletas) / (cnOjiva + cnAletas), cnAletas, xAletas, xOjiva };
  }

  // Curva de empuje simplificada. Con empuje máximo: un pico al comienzo y después una meseta,
  // conservando el impulso total. Sin ese dato: empuje promedio constante.
  function empuje(m) {
    const prom = m.impulso / m.quemado;
    if (!m.empujeMax) return t => (t < m.quemado ? prom : 0);
    const a = 0.1 * m.quemado, b = 0.2 * m.quemado, meseta = (prom - 0.1 * m.empujeMax) / 0.85;
    return t => t < a ? m.empujeMax * t / a
      : t < b ? m.empujeMax + (meseta - m.empujeMax) * (t - a) / (b - a)
      : t < m.quemado ? meseta : 0;
  }

  const velocidadDescenso = (masa, diam, cd, rho) => Math.sqrt(2 * masa * G / (rho * cd * Math.PI * diam * diam / 4));
  const diametroPara = (masa, v, cd, rho) => Math.sqrt(8 * masa * G / (Math.PI * rho * cd * v * v));

  // Área de arrastre (m²) de un cohete que cae separado y dando vueltas, sin tela abierta.
  // Coeficientes medidos para OpenRocket: 0,56 el tubo de costado y 1,42 las aletas.
  const ALETAS_EFECTIVAS = { 3: 1.5, 4: 1.41, 6: 1.73 };
  const arrastreTumbo = (largo, diametro, areaAleta, n) => 0.56 * largo * diametro + 1.42 * ALETAS_EFECTIVAS[n] * areaAleta;

  // Vuelo en dos dimensiones. x positivo = a favor del viento. Mientras sube, el cohete es un cuerpo que
  // puede cabecear: la fuerza lateral del aire actúa en el centro de presión y lo gira hacia el viento.
  // p.cuerpo trae { cn, cp, cnAletas, xAletas, cg, xMotor, largo } en metros desde la punta. Sin él, se alinea al instante.
  // Modos: 'simple' (la eyección del motor abre el único paracaídas), 'altimetro' (drogue en el apogeo y
  // principal a la altura elegida) y 'liberador' (eyección del motor y un paracaídas retenido hasta esa altura).
  // Cada punto guardado es [t, x, y, velocidad, ángulo desde la vertical, etapa].
  function volar(p, abrir) {
    const F = empuje(p.motor), tb = p.motor.quemado, modo = p.modo || 'simple';
    const tMotor = modo === 'altimetro' && !p.motor.retardo ? Infinity : tb + p.motor.retardo;   // con altímetro, 0 = motor sin eyección
    const disco = d => Math.PI * d * d / 4, w = p.viento;
    const cdaCohete = p.cd * disco(p.diametro);
    const cdaEtapa = [cdaCohete, cdaCohete + (modo === 'altimetro' ? p.cdDrogue * disco(p.drogue) : p.cdaTumbo || 0), cdaCohete + p.cdParacaidas * disco(p.paracaidas)];
    const m0 = p.masa + p.motor.masa, mp = p.motor.propelente;
    const ang = p.inclinacion * Math.PI / 180, ux = -Math.sin(ang), uy = Math.cos(ang);
    let t = 0, x = 0, y = 0, vx = 0, vy = 0, enGuia = true, etapa = 0, sig = 0, a = -ang, giro = 0;
    const r = { puntos: [], eventos: [], apogeo: 0, tApogeo: 0, xApogeo: 0, vMax: 0, vGuia: 0 };
    const pasar = (n, causa) => { etapa = n; const e = { etapa: n, causa, t, x, y, v: Math.hypot(vx, vy), va: Math.hypot(vx - w, vy) }; r.eventos.push(e); r.puntos.push([t, x, y, e.v, a, n]); sig = t + 0.05; };
    while (t < 1800) {
      const v = Math.hypot(vx, vy);
      if (t >= sig) { r.puntos.push([t, x, y, v, a, etapa]); sig += etapa ? 0.2 : 0.05; }
      if (abrir && !enGuia) {
        const cae = vy < 0 && t > r.tApogeo;
        if (!etapa && t >= tMotor) pasar(modo === 'simple' ? 2 : 1, 'motor');
        if (!etapa && modo === 'altimetro' && cae && t >= r.tApogeo + p.demora) pasar(1, 'altimetro');
        if (etapa === 1 && cae && y <= p.alturaPrincipal) pasar(2, 'altura');
      }
      const dt = etapa ? 0.004 : 0.001;
      const m = m0 - mp * Math.min(t / tb, 1), f = F(t);
      if (enGuia) {
        const k = 0.5 * p.rho * cdaCohete / m;
        const s = Math.max(0, (v + (f / m - G * uy) * dt) / (1 + k * v * dt));
        vx = s * ux; vy = s * uy;
        if (s === 0 && t > tb) return { ...r, noDespega: true };
        if (Math.hypot(x, y) >= p.guia) { enGuia = false; r.vGuia = s; }
      } else {
        const rx = vx - w, ry = vy, rel = Math.hypot(rx, ry) || 1e-9;
        const k = 0.5 * p.rho * cdaEtapa[etapa] / m * rel * dt;
        let empX = 0, empY = 0;
        if (!etapa) {
          const b = p.cuerpo;
          if (b) {
            const mot = p.motor.masa - mp * Math.min(t / tb, 1), cg = (p.masa * b.cg + mot * b.xMotor) / m;
            const inercia = m * (b.largo ** 2 / 12 + p.diametro ** 2 / 16), qA = 0.5 * p.rho * rel * rel * disco(p.diametro);
            const ataque = a - Math.atan2(rx, ry), lateral = qA * b.cn * Math.sin(ataque);
            const freno = 0.5 * p.rho * rel * disco(p.diametro) * b.cnAletas * (b.xAletas - cg) ** 2 / inercia;
            giro = (giro - lateral * (b.cp - cg) / inercia * dt) / (1 + freno * dt); a += giro * dt;
            const sus = lateral * Math.cos(ataque) / m; empX = sus * ry / rel; empY = -sus * rx / rel;
          } else a = Math.atan2(rx, ry);
          empX += f / m * Math.sin(a); empY += f / m * Math.cos(a);
        }
        vx = (vx + empX * dt + k * w) / (1 + k);
        vy = (vy + (empY - G) * dt) / (1 + k);
      }
      x += vx * dt; y += vy * dt; t += dt;
      if (vy > 0 && !etapa) r.vMax = Math.max(r.vMax, Math.hypot(vx, vy));   // solo en el ascenso
      if (t <= tb) { r.xQuemado = x; r.yQuemado = y; r.tQuemado = t; }
      if (y > r.apogeo) { r.apogeo = y; r.tApogeo = t; r.xApogeo = x; }
      if (y < 0 || (y <= 0 && t > tb) || (p.soloSubida && vy < 0 && t > tb && !enGuia)) break;
    }
    if (r.vGuia === 0) return { ...r, noDespega: true };
    const vf = Math.hypot(vx, vy); r.puntos.push([t, x, 0, vf, a, etapa]);
    const pr = r.eventos.find(e => e.etapa === 2);
    return { ...r, tTotal: t, xFinal: x, vFinal: vf, abrio: !!pr, primera: r.eventos[0] || null, principal: pr || null };
  }

  function simular(p) {
    const real = volar(p, true);
    if (real.noDespega) return real;
    const libre = volar(p, false);                 // sin apertura, para saber el retardo ideal
    return { ...real, tApogeoLibre: libre.tApogeo, retardoIdeal: Math.max(0, libre.tApogeo - p.motor.quemado) };
  }

  // Solo la altura máxima, sin calcular la bajada: es lo que se repite al ajustar el arrastre.
  const apogeo = p => { const r = volar({ ...p, soloSubida: true }, true); return r.noDespega ? 0 : r.apogeo; };

  // Orificios de toma de presión de la bahía del altímetro, en mm. Regla del manual del StratoLogger,
  // pasada de pulgadas: uno solo, o cuatro de la mitad del diámetro.
  const orificio = (diametroMm, largoMm) => diametroMm ** 2 * largoMm * 0.0016 / 25.4 ** 2;

  // Área de la tela (m²). Hexágono y octógono se miden entre lados opuestos; el hueco central es circular.
  const AREAS = { hexagono: Math.sqrt(3) / 2, octogono: 2 * (Math.SQRT2 - 1), circulo: Math.PI / 4, cuadrado: 1 };
  const areaTela = (forma, d, hueco = 0) => AREAS[forma] * d * d - Math.PI * hueco * hueco / 4;
  const ladoTela = (forma, d) => ({ hexagono: d * Math.tan(Math.PI / 6), octogono: d * Math.tan(Math.PI / 8), cuadrado: d })[forma] || 0;
  const velocidadTela = (masa, area, cd, rho) => Math.sqrt(2 * masa * G / (rho * cd * area));
  const cdMedido = (masa, v, area, rho) => 2 * masa * G / (rho * v * v * area);
  // Tirón de apertura con masa infinita y coeficiente 1,7 (tela plana circular). Da de más a propósito.
  const tiron = (v, area, cd, rho) => 1.7 * 0.5 * rho * v * v * cd * area;

  const API = { G, CLASES, FORMAS, clase, densidad, centroPresion, empuje, velocidadDescenso, diametroPara, simular, apogeo, AREAS, areaTela, ladoTela, velocidadTela, cdMedido, tiron, arrastreTumbo, orificio };
  if (typeof module !== 'undefined') module.exports = API; else raiz.Calculos = API;
})(this);
