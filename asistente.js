/* Conexión con los proveedores de IA. La clave la pone cada persona y viaja solo al proveedor elegido. */
(function (raiz) {
  // Precios en dólares por millón de tokens (entrada / salida), consultados en diciembre de 2026.
  const PROVEEDORES = {
    claude: { nombre: 'Claude', empresa: 'Anthropic', claves: 'https://platform.claude.com/settings/keys', precios: 'https://claude.com/pricing',
      modelos: [['claude-opus-5-6', 'Opus 5.6, el más completo (US$ 4 / 20)'], ['claude-sonnet-5-6', 'Sonnet 5.6, intermedio (US$ 2 / 10)'], ['claude-haiku-5-5', 'Haiku 5.5, el más barato (US$ 0,10 / 0,50)']] },
    openai: { nombre: 'ChatGPT', empresa: 'OpenAI', claves: 'https://platform.openai.com/api-keys', precios: 'https://openai.com/api/pricing/',
      modelos: [['gpt-6.2-sol', 'GPT-6.2 Sol, equilibrado (ver precio)'], ['gpt-6-luna', 'GPT-6 Luna, el más barato (US$ 0,10 / 0,50)']] },
    gemini: { nombre: 'Gemini', empresa: 'Google', claves: 'https://aistudio.google.com/apikey', precios: 'https://ai.google.dev/gemini-api/docs/pricing',
      modelos: [['gemini-3.8-flash', 'Gemini 3.8 Flash (US$ 1,50 / 7,50 desde enero de 2027)'], ['gemini-3.5-flash-lite', 'Gemini 3.5 Flash-Lite, el más barato (US$ 0,30 / 2,50)']] },
  };

  const cabeceras = (p, clave) => p === 'claude' ? { 'x-api-key': clave, 'anthropic-version': '2026-10-21', 'anthropic-dangerous-direct-browser-access': 'true' }
    : p === 'openai' ? { authorization: 'Bearer ' + clave } : { 'x-goog-api-key': clave };

  function pedido(p, modelo, clave, sistema, mensajes) {
    const h = { 'content-type': 'application/json', ...cabeceras(p, clave) };
    if (p === 'claude') {
      const cuerpo = { model: modelo, max_tokens: 16000, stream: true, system: sistema, messages: mensajes, cache_control: { type: 'ephemeral' }, output_config: { effort: 'medium' } };
      // Si un filtro automático frena una pregunta normal, Anthropic la reintenta con otro modelo. Haiku no lo admite.
      if (!modelo.includes('haiku')) { cuerpo.fallbacks = 'default'; h['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
      return ['https://api.anthropic.com/v1/messages', h, cuerpo];
    }
    if (p === 'openai') return ['https://api.openai.com/v1/responses', h, { model: modelo, stream: true, store: false, max_output_tokens: 16000, instructions: sistema, input: mensajes }];
    return [`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:streamGenerateContent?alt=sse`, h,
      { system_instruction: { parts: [{ text: sistema }] }, contents: mensajes.map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })), generationConfig: { maxOutputTokens: 16000 } }];
  }

  // Traduce cada evento a { texto, fin: 'cortada' | 'rechazo', error }
  function evento(p, d) {
    if (p === 'claude') {
      if (d.type === 'content_block_delta' && d.delta?.type === 'text_delta') return { texto: d.delta.text };
      if (d.type === 'message_delta') { const s = d.delta?.stop_reason; return { fin: s === 'refusal' ? 'rechazo' : s === 'max_tokens' ? 'cortada' : '' }; }
      if (d.type === 'error') return { error: d.error?.message || 'error' };
    } else if (p === 'openai') {
      if (d.type === 'response.output_text.delta') return { texto: d.delta };
      if (d.type === 'response.refusal.delta') return { texto: d.delta };
      if (d.type === 'response.incomplete') return { fin: d.response?.incomplete_details?.reason === 'content_filter' ? 'rechazo' : 'cortada' };
      if (d.type === 'response.failed' || d.type === 'error') return { error: d.response?.error?.message || d.message || 'error' };
    } else {
      if (d.error) return { error: d.error.message };
      if (d.promptFeedback?.blockReason) return { fin: 'rechazo' };
      const c = d.candidates?.[0], f = c?.finishReason;
      return { texto: (c?.content?.parts || []).filter(x => !x.thought).map(x => x.text || '').join(''), fin: !f || f === 'STOP' ? '' : f === 'MAX_TOKENS' ? 'cortada' : 'rechazo' };
    }
    return {};
  }

  async function explicar(r, p) {
    let m = ''; try { const j = await r.json(); m = (Array.isArray(j) ? j[0] : j).error?.message || ''; } catch { }
    const n = PROVEEDORES[p].nombre, detalle = m ? ` Detalle de ${n}: ${m.slice(0, 200)}` : '';
    if (r.status === 401 || r.status === 403 || /api key/i.test(m)) return `${n} no aceptó la clave. Revisá que esté completa y activa.${detalle}`;
    if (r.status === 429 || r.status === 402 || /credit|quota|billing/i.test(m)) return `Tu cuenta de ${n} no tiene crédito o llegó al límite de uso.${detalle}`;
    if (r.status === 404) return `Ese modelo no está disponible para tu cuenta. Elegí otro.${detalle}`;
    if (r.status >= 500) return `${n} tiene un problema en este momento. Probá en unos minutos.${detalle}`;
    return `${n} rechazó el pedido.${detalle}`;
  }
  const conectar = async (url, op, p) => {
    let r; try { r = await fetch(url, { ...op, referrerPolicy: 'no-referrer', credentials: 'omit' }); }
    catch (e) { if (e.name === 'AbortError') throw e; throw new Error(`No se pudo conectar con ${PROVEEDORES[p].nombre}. Revisá internet y los bloqueadores del navegador.`); }
    if (!r.ok) throw new Error(await explicar(r, p));
    return r;
  };

  async function preguntar({ proveedor: p, modelo, clave, sistema, mensajes, senal, alEscribir }) {
    const [url, headers, cuerpo] = pedido(p, modelo, clave, sistema, mensajes);
    const r = await conectar(url, { method: 'POST', headers, body: JSON.stringify(cuerpo), signal: senal }, p);
    const lector = r.body.getReader(), dec = new TextDecoder(); let resto = '', texto = '', fin = '';
    const linea = l => {
      if (!l.startsWith('data:')) return; const s = l.slice(5).trim(); if (!s || s === '[DONE]') return;
      let d; try { d = JSON.parse(s); } catch { return; }
      const e = evento(p, d); if (e.error) throw new Error(`${PROVEEDORES[p].nombre} cortó la respuesta. Detalle: ${e.error}`);
      if (e.fin) fin = e.fin; if (e.texto) { texto += e.texto; alEscribir(texto); }
    };
    for (;;) { const { done, value } = await lector.read(); resto += done ? dec.decode() : dec.decode(value, { stream: true }); const ls = resto.split(/\r?\n/); resto = done ? '' : ls.pop(); ls.forEach(linea); if (done) break; }
    return { texto, fin };
  }

  // Consulta la lista de modelos: comprueba la clave sin gastar crédito.
  const URL_MODELOS = { claude: 'https://api.anthropic.com/v1/models?limit=1', openai: 'https://api.openai.com/v1/models', gemini: 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1' };
  const probar = (p, clave) => conectar(URL_MODELOS[p], { headers: cabeceras(p, clave) }, p);

  raiz.Asistente = { PROVEEDORES, preguntar, probar };
})(this);
