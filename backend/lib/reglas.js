// Reglas de verificación de un plan de trabajo SCAMS (plantilla "MODELO DE PLAN DE TRABAJO SCAMS").
// Cada hallazgo tiene: nivel ('error' | 'revisar' | 'sugerencia'), seccion, regla, mensaje y evidencia.

const catalogo = require('../catalogo.json');

const norm = (t) => (t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/inorganic/g, 'inorg_').replace(/\s+/g, ' ').trim();
const corto = (t, n = 160) => { t = (t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
const esPlaceholder = (t) => /x\.?xxx|xx\.xxx|\$\s*x\b/i.test(t || '');
const sinContenido = (t) => !(t || '').replace(/[\s_\/\.\-:\(\)]/g, '');

function verificarPlan(bloques, nombreArchivo, opciones = {}) {
  const H = [];
  const add = (nivel, seccion, regla, mensaje, evidencia) => H.push({ nivel, seccion, regla, mensaje, evidencia: evidencia ? corto(evidencia) : '' });

  const parrafos = bloques.filter((b) => b.tipo === 'p').map((b) => b.texto);
  const tablas = bloques.filter((b) => b.tipo === 't');
  const todo = bloques.map((b) => (b.tipo === 'p' ? b.texto : b.filas.map((f) => f.join(' | ')).join('\n'))).join('\n');

  // ---------- Plantilla reconocida ----------
  const matrices = tablas.filter((t) => t.filas.length && /acci[oó]n t[eé]cnica/i.test(t.filas[0].join(' ')) && /fiscaliz/i.test(t.filas[0].join(' ')));
  const usaPlantilla = /modelo de plan de trabajo/i.test(todo) || matrices.length > 0;
  if (!usaPlantilla) {
    add('error', 'General', 'Plantilla', 'El documento no sigue la plantilla del plan de trabajo SCAMS (no se encontró la matriz de planificación). La verificación automática es limitada.', '');
  }

  // ---------- I. Identificación ----------
  const campo = (etiqueta) => {
    const re = new RegExp('^' + etiqueta + '\\s*:?\\s*(.*)$', 'i');
    for (let i = 0; i < parrafos.length; i++) {
      const m = parrafos[i].match(re);
      if (m) return m[1].trim();
    }
    return null;
  };
  const quitarAyuda = (v) => (v === null ? null : v.replace(/\(\s*inicial\s*\/\s*avanzado\s*\/\s*consolidado\s*\)/i, '').replace(/^_+|_+$/g, '').trim());
  const ident = {
    municipio: campo('Nombre del Municipio'),
    sello: campo('Sello Ambiental'),
    requisito: campo('Requisito T[eé]cnico'),
    nivel: quitarAyuda(campo('Nivel de Certificaci[oó]n')),
    unidad: campo('Unidad Municipal Responsable'),
  };
  for (const [k, etiqueta] of [['municipio', 'Nombre del Municipio'], ['sello', 'Sello Ambiental'], ['requisito', 'Requisito Técnico'], ['nivel', 'Nivel de Certificación'], ['unidad', 'Unidad Municipal Responsable']]) {
    if (ident[k] === null) add('revisar', 'I. Identificación', 'Campo faltante', `No se encontró el campo "${etiqueta}".`, '');
    else if (sinContenido(ident[k])) add('error', 'I. Identificación', 'Campo vacío', `El campo "${etiqueta}" está vacío.`, ident[k]);
  }

  // Municipio: comparar lo declarado con el municipio esperado y con el contenido del plan
  const lista = catalogo.municipios_participantes;
  const limpiarMuni = (t) => norm(t).replace(/^(la\s+)?(ilustre|i\.?)\s+/, '').replace(/^(municipalidad|municipio|comuna)\s+de\s+/, '').replace(/[.,;:]+$/, '').trim();
  const reconocer = (t) => {
    const n = limpiarMuni(t);
    const hits = lista.filter((m) => n === norm(m) || n.startsWith(norm(m) + ' ') || n.endsWith(' ' + norm(m)));
    return hits.sort((a, b) => b.length - a.length)[0] || null;
  };
  const muniDeclarado = ident.municipio && !sinContenido(ident.municipio) ? reconocer(ident.municipio) : null;
  if (ident.municipio && !sinContenido(ident.municipio) && !muniDeclarado) add('revisar', 'I. Identificación', 'Municipio', 'El municipio declarado no está entre los municipios participantes del piloto.', ident.municipio);
  if (opciones.municipio && muniDeclarado && norm(muniDeclarado) !== norm(opciones.municipio)) {
    add('error', 'I. Identificación', 'Municipio distinto', `El plan declara "${ident.municipio}", pero fue cargado como plan de ${opciones.municipio}.`, ident.municipio);
  }
  // Menciones del tipo "comuna de X" o "municipalidad de X" fuera del campo de identificación
  const cuerpo = norm(todo.replace(/^Nombre del Municipio.*$/im, ''));
  const menciones = {};
  for (const m of lista) {
    const re = new RegExp('(comuna|municipalidad|municipio|ciudad) de ' + norm(m).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![a-z])', 'g');
    const n = (cuerpo.match(re) || []).length;
    if (n) menciones[m] = n;
  }
  if (muniDeclarado && !menciones[muniDeclarado]) {
    const otros = Object.entries(menciones).filter(([m]) => m !== muniDeclarado && !(muniDeclarado.startsWith(m) || m.startsWith(muniDeclarado)));
    if (otros.length) add('revisar', 'I. Identificación', 'Municipio inconsistente', `El plan declara "${ident.municipio}", pero el texto se refiere a ${otros.map(([m, n]) => `la comuna de ${m} (${n} ${n === 1 ? 'vez' : 'veces'})`).join(' y ')}. Puede ser un plan copiado de otro municipio.`, ident.municipio);
  }

  // Sello
  let sello = null;
  if (ident.sello) {
    const s = norm(ident.sello);
    sello = catalogo.sellos.find((x) => x.claves.some((c) => s.includes(c))) || null;
    if (!sello && !sinContenido(ident.sello)) add('error', 'I. Identificación', 'Sello', 'El sello declarado no corresponde a ninguno de los 5 sellos del manual.', ident.sello);
  }

  // Requisito técnico (Tabla N°1, p. 10)
  let rt = null;
  if (ident.requisito && /\(?\s*ej\.?\s/i.test(ident.requisito)) {
    add('error', 'I. Identificación', 'Texto de la plantilla', 'El campo "Requisito Técnico" conserva el ejemplo de la plantilla ("Ej. …") en lugar del requisito del plan.', ident.requisito);
  } else if (ident.requisito && !sinContenido(ident.requisito)) {
    const r = norm(ident.requisito);
    const candidatos = sello ? [sello] : catalogo.sellos;
    for (const s of candidatos) {
      const hit = s.rt.find((x) => x.claves.some((c) => r.includes(c)));
      if (hit) { rt = { ...hit, sello: s.nombre }; break; }
    }
    if (!rt && sello) {
      for (const s of catalogo.sellos) {
        const hit = s.rt.find((x) => x.claves.some((c) => r.includes(c)));
        if (hit) { add('error', 'I. Identificación', 'Requisito técnico', `El requisito "${hit.nombre}" pertenece al sello "${s.nombre}", no al sello declarado.`, ident.requisito); rt = { ...hit, sello: s.nombre }; break; }
      }
    }
    if (!rt) add('error', 'I. Identificación', 'Requisito técnico', 'No se reconoce el requisito técnico. Debe usarse uno de los 19 de la Tabla N°1 del manual (p. 10).', ident.requisito);
    else if (norm(ident.requisito) !== norm(rt.nombre)) add('sugerencia', 'I. Identificación', 'Nombre oficial del RT', `Usar el nombre oficial de la Tabla N°1: "${rt.num} ${rt.nombre}".`, ident.requisito);
    if (/nivel|inicial|avanzad|consolidad/i.test(ident.requisito)) add('revisar', 'I. Identificación', 'Requisito técnico', 'El campo "Requisito Técnico" incluye el nivel de certificación; el nivel va en su propio campo.', ident.requisito);
  }

  // Nivel (sección 2.4, p. 16)
  const revisarNivel = (texto, origen) => {
    const n = norm(texto);
    for (const [clave, nombre] of Object.entries(catalogo.niveles_no_validos)) {
      if (n.includes(clave)) { add('error', 'I. Identificación', 'Nivel de certificación', `"${nombre}" no es un nivel del piloto. Los niveles válidos son Inicial, Avanzado y Consolidado (manual, sección 2.4).`, `${origen}: ${texto}`); return; }
    }
    if (!/inicial|avanzad|consolidad/.test(n)) add('revisar', 'I. Identificación', 'Nivel de certificación', 'No se identifica el nivel (Inicial, Avanzado o Consolidado).', `${origen}: ${texto}`);
  };
  if (ident.nivel && !sinContenido(ident.nivel)) revisarNivel(ident.nivel, 'Nivel');

  // ODS
  const ods = campo('ODS N[°º]');
  if (ods !== null && !/\d/.test(ods)) add('revisar', 'I. Identificación', 'ODS', 'No se indica el número de ODS al que contribuye el plan.', ods);

  // Año del plan
  const tablaAnio = tablas.find((t) => t.filas.length && /a[ñn]o 1/i.test(t.filas[0].join(' ')));
  if (tablaAnio && !tablaAnio.filas.flat().some((c) => /^x$/i.test(c.trim()))) add('revisar', 'I. Identificación', 'Año del plan', 'No se marcó el año del plan (Año 1, 2 o 3).', tablaAnio.filas[0].join(' | '));

  // ---------- II. Diagnóstico y línea base ----------
  const iDiag = parrafos.findIndex((p) => /situaci[oó]n actual|l[ií]nea base/i.test(p) && p.length < 60);
  const iMatriz = parrafos.findIndex((p) => /^III\.?\s/i.test(p) || /matriz de planificaci/i.test(p));
  if (iDiag >= 0) {
    const diag = parrafos.slice(iDiag + 1, iMatriz > iDiag ? iMatriz : undefined).join(' ');
    if (diag.replace(/\s/g, '').length < 200) add('error', 'II. Diagnóstico', 'Línea base', 'El diagnóstico y la línea base están vacíos o son muy breves.', diag);
    else if (!/\d/.test(diag)) add('revisar', 'II. Diagnóstico', 'Línea base', 'La línea base no contiene ningún dato numérico (toneladas, cobertura, número de beneficiarios, etc.).', diag);
  }

  // ---------- III. Matriz de planificación ----------
  matrices.forEach((m, mi) => {
    const sec = matrices.length > 1 ? `III. Matriz ${mi + 1}` : 'III. Matriz';
    const enc = m.filas[0];
    const cols = [];
    enc.forEach((h, j) => {
      if (/t[eé]cnica/i.test(h)) cols.push({ j, tipo: 'Técnica' });
      else if (/educativa|difusi/i.test(h)) cols.push({ j, tipo: 'Educativa' });
      else if (/fiscaliz/i.test(h)) cols.push({ j, tipo: 'Fiscalización' });
    });
    const fila = (re) => m.filas.find((f) => re.test(f[0] || ''));
    const F = {
      objetivo: fila(/objetivo/i), descripcion: fila(/descripci/i), cronograma: fila(/cronograma/i),
      indicador: fila(/nombre del indicador|^4\./i), formula: fila(/f[oó]rmula/i), meta: fila(/meta/i), medio: fila(/medio de prueba|verificador/i),
    };
    const etiquetas = { objetivo: 'Objetivo específico', descripcion: 'Descripción de actividad', cronograma: 'Cronograma', indicador: 'Nombre del indicador', formula: 'Fórmula del indicador', meta: 'Meta', medio: 'Medio de prueba' };
    for (const [k, f] of Object.entries(F)) if (!f) add('revisar', sec, 'Estructura', `No se encontró la fila "${etiquetas[k]}" en la matriz.`, '');

    // Columna 0 trae la etiqueta y a veces el inicio del texto ("1. Objetivo Específico / ...")
    const val = (f, j) => (f && f[j] !== undefined ? f[j] : '');

    for (const { j, tipo } of cols) {
      const acc = { 'Técnica': 'técnica', 'Educativa': 'educativa', 'Fiscalización': 'de fiscalización' }[tipo];
      const desc = val(F.descripcion, j);
      const textoAccion = Object.values(F).map((f) => val(f, j)).join(' ');
      if (/\bno aplica\b/i.test(desc + ' ' + val(F.objetivo, j))) {
        const just = norm(desc + ' ' + val(F.objetivo, j)).replace(/no aplica/g, '').replace(/^[\s.,;:-]*(la|el)?\s*(fiscalizacion|accion)?\s*/,'').trim();
        if (just.length < 25) add('revisar', sec, 'Acción "No aplica"', `La acción ${acc} se declara "No aplica" sin justificarlo.`, desc || val(F.objetivo, j));
        else add('revisar', sec, 'Acción "No aplica"', `La acción ${acc} se declara "No aplica". Hay una justificación, pero no se propone otra forma de cumplirla.`, desc || val(F.objetivo, j));
        continue;
      }
      if (sinContenido(textoAccion)) { add('error', sec, 'Acción sin completar', `No se declara ninguna acción ${acc}: la columna está vacía.`, ''); continue; }
      const vacios = Object.entries(F).filter(([, f]) => f && sinContenido(val(f, j))).map(([k]) => etiquetas[k].toLowerCase());
      if (vacios.length) add('error', sec, 'Campos vacíos', `Acción ${acc}: ${vacios.length === 1 ? 'falta' : 'faltan'} ${vacios.join(', ')}.`, '');
      const meta = val(F.meta, j);
      if (meta && !sinContenido(meta) && !/\d/.test(meta)) add('revisar', sec, 'Meta sin umbral', `La meta de la acción ${acc} no tiene un valor numérico, por lo que no se puede verificar su cumplimiento.`, meta);
      const ind = val(F.indicador, j); const form = val(F.formula, j);
      if (/%|porcentaje|tasa/i.test(ind + ' ' + meta) && form && !sinContenido(form) && !/\/|÷|dividid|sobre el total/i.test(form)) {
        add('revisar', sec, 'Fórmula del indicador', `El indicador de la acción ${acc} se expresa en porcentaje, pero la fórmula no divide por un total.`, form);
      }
      const mDen = form.match(/\/\s*(\d+)\s*\)?\s*[x×*]\s*100/i);
      if (mDen) add('revisar', sec, 'Fórmula del indicador', `La fórmula divide por un número fijo (${mDen[1]}); si participan más personas el resultado supera el 100%.`, form);
      if (tipo === 'Fiscalización') {
        const t = norm(desc + ' ' + val(F.objetivo, j));
        const control = catalogo.palabras_control_en_terreno.some((p) => t.includes(p));
        const medio = catalogo.palabras_medio_de_verificacion.some((p) => t.includes(p));
        if (medio && !control) add('revisar', sec, 'Fiscalización', 'La acción de fiscalización parece un medio de verificación (fotos, listas o informes) y no un control en terreno.', desc);
      }
    }
    // Mismo indicador o meta en las tres acciones
    for (const k of ['indicador', 'meta']) {
      const vals = cols.map(({ j }) => norm(val(F[k], j))).filter((v) => v && v !== 'no aplica');
      if (vals.length >= 2 && new Set(vals).size === 1) add('revisar', sec, 'Indicador repetido', `Las acciones comparten exactamente el mismo ${etiquetas[k].toLowerCase()}, aunque son actividades distintas.`, cols.map(({ j }) => val(F[k], j))[0]);
    }
  });

  // ---------- Recursos ----------
  const tRec = tablas.find((t) => t.filas.length && (/^presupuesto\s*\/?\s*recursos/i.test(t.filas[0][0] || '') || /^recursos externos/im.test(t.filas.flat().join('\n'))));
  if (!tRec) add('revisar', 'Recursos', 'Cuadro de recursos', 'No se encontró el cuadro de recursos (externos, municipales y valorados).', '');
  else {
    const celdas = tRec.filas.flat();
    const leer = (re, pos) => celdas.find((c) => re.test(c)) || celdas[pos] || '';
    const rec = { Externos: leer(/^recursos externos/i, 1), Municipales: leer(/^recursos municipales/i, 2), Valorados: leer(/^recursos valori?[zs]?ad/i, 3) };
    const montos = {};
    for (const [k, c] of Object.entries(rec)) {
      if (esPlaceholder(c)) { add('error', 'Recursos', 'Texto de la plantilla', `Recursos ${k.toLowerCase()}: conserva el texto de ejemplo de la plantilla ("$ X.XXX.XXX").`, c); montos[k] = null; continue; }
      const sinEtiqueta = c.replace(/recursos (externos|municipales|valorad\w*|valorizad\w*)/i, '');
      const m = sinEtiqueta.match(/total\s*:?\s*\$\s*([\d.]+(?:,\d+)?)/i) || sinEtiqueta.match(/\$\s*([\d.]+(?:,\d+)?)/);
      montos[k] = m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : null;
      const resto = c.replace(/recursos (externos|municipales|valorad\w*|valorizad\w*)/i, '');
      if (montos[k] === null && /\$/.test(resto) && !/\d/.test(resto)) add('revisar', 'Recursos', 'Monto sin completar', `Recursos ${k.toLowerCase()}: la celda tiene solo el signo "$", sin monto. Si no hay recursos, debe indicarse $0.`, c);
    }
    if (Object.values(montos).every((v) => !v)) add('error', 'Recursos', 'Presupuesto no declarado', 'El plan no declara ningún monto de recursos (externos, municipales ni valorados).', celdas.join(' | '));
    if (montos.Municipales && montos.Valorados && montos.Municipales === montos.Valorados) add('revisar', 'Recursos', 'Posible doble registro', 'Los recursos municipales y los valorados tienen el mismo monto. Revisar que no se esté declarando el mismo gasto dos veces.', `$${montos.Municipales.toLocaleString('es-CL')}`);
    const ext = rec.Externos;
    if (montos.Externos && /posible|postula|por adjudicar|en evaluaci|eventual/i.test(ext)) add('revisar', 'Recursos', 'Financiamiento no asegurado', 'Los recursos externos se declaran como posibles o postulados. Separar el financiamiento confirmado del que está en trámite.', ext);
    if (/h\s?h|horas/i.test(rec.Valorados) && !montos.Valorados) add('sugerencia', 'Recursos', 'Valorados en horas', 'Los recursos valorados están solo en horas-hombre; conviene expresarlos también en pesos.', rec.Valorados);
  }

  // ---------- IV. Gobernanza ----------
  const iGob = parrafos.findIndex((p) => /validaci[oó]n de la gobernanza/i.test(p));
  if (iGob < 0) add('revisar', 'IV. Gobernanza', 'Gobernanza', 'No se encontró la sección de validación de la gobernanza (CAM, CAC y Concejo).', '');
  else {
    const seg = parrafos.slice(iGob + 1, iGob + 25);
    const faltas = {}; let instancia = '';
    for (const p of seg) {
      if (/^V\.?\s|resumen del flujo/i.test(p)) break;
      if (/comit[eé] ambiental municipal|\bCAM\b/i.test(p) && !/fecha|acta/i.test(p)) instancia = 'CAM';
      else if (/comit[eé] ambiental comunal|\bCAC\b|mesa de gobernanza/i.test(p) && !/fecha|acta/i.test(p)) instancia = 'CAC';
      else if (/concejo municipal/i.test(p) && !/fecha|acuerdo/i.test(p)) instancia = 'Concejo';
      const m = p.match(/^(fecha(?: de reuni[oó]n)?|n[°º] de acta|acuerdo n[°º])\s*:?\s*(.*)$/i);
      if (!m || !instancia) continue;
      const valor = m[2].replace(/\(adjuntar como anexo\)\.?/i, '').trim();
      const campoN = /acta|acuerdo/i.test(m[1]) ? 'número de acta' : 'fecha';
      if (sinContenido(valor)) { (faltas[instancia] = faltas[instancia] || []).push(campoN); }
      else if (campoN === 'fecha' && !/\d{1,2}\s*[\/\-.]\s*\d{1,2}\s*[\/\-.]\s*\d{2,4}|\d{1,2} de \w+/i.test(valor)) add('revisar', 'IV. Gobernanza', 'Fecha incompleta', `${instancia}: la fecha está incompleta (falta el día o el mes).`, p);
    }
    const nombres = { CAM: 'Comité Ambiental Municipal (CAM)', CAC: 'Comité Ambiental Comunal (CAC)', Concejo: 'Concejo Municipal' };
    for (const [inst, campos] of Object.entries(faltas)) {
      const que = campos.length > 1 ? 'la fecha y el número de acta' : (campos[0] === 'fecha' ? 'la fecha' : 'el número de acta');
      if (inst === 'Concejo') add('sugerencia', 'IV. Gobernanza', 'Gobernanza sin registrar', `${nombres[inst]}: falta ${que}. Solo es obligatorio si el plan compromete presupuesto municipal.`, '');
      else add('error', 'IV. Gobernanza', 'Gobernanza sin registrar', `${nombres[inst]}: falta ${que} de la presentación del plan.`, '');
    }
  }

  // ---------- Textos de plantilla o borrador en todo el documento ----------
  const nTodo = norm(todo);
  for (const t of catalogo.textos_borrador) {
    const i = nTodo.indexOf(t);
    if (i >= 0) add('error', 'General', 'Texto de borrador', `El documento conserva un texto de borrador o de la plantilla ("${t}").`, nTodo.slice(Math.max(0, i - 60), i + 90));
  }

  const orden = { error: 0, revisar: 1, sugerencia: 2 };
  H.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  const resumen = { error: 0, revisar: 0, sugerencia: 0 };
  H.forEach((h) => resumen[h.nivel]++);
  return {
    archivo: nombreArchivo,
    plantilla: usaPlantilla,
    identificacion: {
      municipio: ident.municipio || '', sello: sello ? sello.nombre : (ident.sello || ''),
      requisito: rt ? `${rt.num} ${rt.nombre}` : (ident.requisito || ''), nivel: ident.nivel || '',
    },
    matrices: matrices.length,
    resumen,
    hallazgos: H,
  };
}

module.exports = { verificarPlan };
