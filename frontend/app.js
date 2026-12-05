// Frontend del verificador: envía cada .docx al backend y muestra las observaciones.

const zona = document.getElementById('zona');
const input = document.getElementById('archivo');
const panel = document.getElementById('panel');
const resultados = document.getElementById('resultados');
const totales = document.getElementById('totales');
const filtro = document.getElementById('filtro');

const ETIQUETA = { error: 'Error', revisar: 'Revisar', sugerencia: 'Sugerencia' };
const ORDEN_SECCIONES = ['General', 'I. Identificación', 'II. Diagnóstico', 'III. Matriz', 'Recursos', 'IV. Gobernanza'];
let informes = [];
const MUNICIPIOS = ['Coihueco', 'Coquimbo', 'Curicó', 'Huasco', 'La Unión', 'Lautaro', 'Los Sauces', 'Los Vilos', 'Máfil', 'Melipeuco', 'Mulchén', 'Paihuano', 'Paillaco', 'Panguipulli', 'Río Bueno', 'San Carlos', 'San Javier', 'San Nicolás', 'San Pedro', 'San Pedro de la Paz', 'San Rosendo', 'Teodoro Schmidt', 'Valdivia', 'Vicuña', 'Victoria'];
const selMuni = document.getElementById('municipio');
MUNICIPIOS.forEach((m) => selMuni.add(new Option(m === 'San Pedro' ? 'San Pedro (Melipilla)' : m, m)));
const plural = (n, k) => `${n} ${k === 'error' ? (n === 1 ? 'error' : 'errores') : k === 'revisar' ? 'por revisar' : (n === 1 ? 'sugerencia' : 'sugerencias')}`;

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

document.getElementById('elegir').addEventListener('click', (e) => { e.stopPropagation(); input.click(); });
zona.addEventListener('click', () => input.click());
zona.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });
input.addEventListener('change', () => { procesar([...input.files]); input.value = ''; });
['dragenter', 'dragover'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add('activa'); }));
['dragleave', 'drop'].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.remove('activa'); }));
zona.addEventListener('drop', (e) => procesar([...e.dataTransfer.files]));
filtro.addEventListener('change', dibujar);
document.getElementById('limpiar').addEventListener('click', () => { informes = []; dibujar(); });
document.getElementById('csv').addEventListener('click', descargarCsv);

async function procesar(archivos) {
  if (!archivos.length) return;
  panel.hidden = false;
  for (const archivo of archivos) {
    const informe = { archivo: archivo.name, estado: 'cargando' };
    informes.unshift(informe);
    dibujar();
    try {
      if (!/\.docx$/i.test(archivo.name)) throw new Error('Solo se aceptan archivos .docx. Si el plan está en .doc o PDF, guárdalo como .docx en Word.');
      if (archivo.size > 4 * 1024 * 1024) throw new Error('El archivo supera los 4 MB que admite la versión en línea. Prueba guardándolo sin imágenes o usa la versión local.');
      const resp = await fetch('/api/verificar?nombre=' + encodeURIComponent(archivo.name) + '&municipio=' + encodeURIComponent(selMuni.value), {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Nombre-Archivo': encodeURIComponent(archivo.name) }, body: archivo,
      });
      const tipo = resp.headers.get('content-type') || '';
      if (!tipo.includes('application/json')) {
        throw new Error(resp.status === 404
          ? 'No se encontró el servicio de verificación. Revisa que la función de Netlify esté publicada.'
          : 'El servidor respondió con un error (' + resp.status + '). Intenta de nuevo.');
      }
      const datos = await resp.json();
      if (!resp.ok) throw new Error(datos.error || 'No se pudo procesar el archivo.');
      Object.assign(informe, datos, { estado: 'listo', cerrada: false });
    } catch (e) {
      Object.assign(informe, { estado: 'fallo', mensaje: e.message });
    }
    dibujar();
  }
}

function dibujar() {
  panel.hidden = informes.length === 0;
  const listos = informes.filter((i) => i.estado === 'listo');
  const suma = { error: 0, revisar: 0, sugerencia: 0 };
  listos.forEach((i) => { for (const k in suma) suma[k] += i.resumen[k]; });
  totales.innerHTML = `
    <span class="pildora neutra">${listos.length} plan${listos.length === 1 ? '' : 'es'} revisado${listos.length === 1 ? '' : 's'}</span>
    <span class="pildora error">${plural(suma.error, 'error')}</span>
    <span class="pildora revisar">${plural(suma.revisar, 'revisar')}</span>
    <span class="pildora sugerencia">${plural(suma.sugerencia, 'sugerencia')}</span>`;

  const f = filtro.value;
  resultados.innerHTML = informes.map((inf, idx) => {
    if (inf.estado === 'cargando') return `<article class="tarjeta"><div class="cargando">Revisando ${esc(inf.archivo)}…</div></article>`;
    if (inf.estado === 'fallo') return `<article class="tarjeta"><div class="tarjeta-cab"><h2>${esc(inf.archivo)}</h2></div><div class="fallo">${esc(inf.mensaje)}</div></article>`;
    const id = inf.identificacion;
    const visibles = inf.hallazgos.filter((h) => f === 'todos' || h.nivel === f);
    const secciones = ORDEN_SECCIONES.concat([...new Set(visibles.map((h) => h.seccion))].filter((s) => !ORDEN_SECCIONES.includes(s)))
      .filter((s) => visibles.some((h) => h.seccion === s || h.seccion.startsWith(s + ' ')));
    const cuerpo = visibles.length === 0
      ? `<p class="sin-obs">${inf.hallazgos.length ? 'No hay observaciones de este tipo.' : 'Sin observaciones: el plan no presenta los problemas que revisa la herramienta.'}</p>`
      : secciones.map((s) => `
        <div class="seccion"><h3>${esc(s)}</h3>
          ${visibles.filter((h) => h.seccion === s || h.seccion.startsWith(s + ' ')).map((h) => `
            <div class="obs">
              <div><span class="pildora ${h.nivel}">${ETIQUETA[h.nivel]}</span></div>
              <div>
                <div class="regla">${esc(h.regla)}${h.seccion !== s ? ` <span class="nota">· ${esc(h.seccion.replace(s, '').trim())}</span>` : ''}</div>
                <div class="mensaje">${esc(h.mensaje)}</div>
                ${h.evidencia ? `<div class="evidencia">En el plan: “${esc(h.evidencia)}”</div>` : ''}
              </div>
            </div>`).join('')}
        </div>`).join('');
    const conteos = inf.resumen.error + inf.resumen.revisar + inf.resumen.sugerencia === 0
      ? '<span class="pildora ok">Sin observaciones</span>'
      : ['error', 'revisar', 'sugerencia'].filter((k) => inf.resumen[k]).map((k) => `<span class="pildora ${k}">${plural(inf.resumen[k], k)}</span>`).join('');
    return `
      <article class="tarjeta ${inf.cerrada ? 'cerrada' : ''}">
        <div class="tarjeta-cab" data-idx="${idx}" role="button" tabindex="0" aria-expanded="${!inf.cerrada}">
          <div>
            <h2>${esc(inf.archivo)}</h2>
            <div class="ident">
              <span>Municipio: <b>${esc(id.municipio || '—')}</b></span>
              <span>Sello: <b>${esc(id.sello || '—')}</b></span>
              <span>Requisito: <b>${esc(id.requisito || '—')}</b></span>
              <span>Nivel: <b>${esc(id.nivel || '—')}</b></span>
            </div>
          </div>
          <div class="conteos">${conteos}</div>
        </div>
        <div class="tarjeta-cuerpo">${cuerpo}</div>
      </article>`;
  }).join('');

  resultados.querySelectorAll('.tarjeta-cab[data-idx]').forEach((cab) => {
    const alternar = () => { const inf = informes[+cab.dataset.idx]; inf.cerrada = !inf.cerrada; dibujar(); };
    cab.addEventListener('click', alternar);
    cab.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(); } });
  });
}

function descargarCsv() {
  const filas = [['Archivo', 'Municipio', 'Sello', 'Requisito', 'Nivel', 'Tipo', 'Sección', 'Regla', 'Observación', 'Texto en el plan']];
  for (const inf of informes.filter((i) => i.estado === 'listo')) {
    const id = inf.identificacion;
    for (const h of inf.hallazgos) filas.push([inf.archivo, id.municipio, id.sello, id.requisito, id.nivel, ETIQUETA[h.nivel], h.seccion, h.regla, h.mensaje, h.evidencia]);
  }
  const csv = '﻿' + filas.map((f) => f.map((v) => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'observaciones_planes_SCAMS.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}
