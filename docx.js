// Lectura de archivos .docx sin dependencias externas.
// Un .docx es un ZIP: se busca word/document.xml, se descomprime con zlib
// y se convierte en una lista ordenada de párrafos y tablas.

const zlib = require('zlib');

function leerZip(buf) {
  // Fin del directorio central (firma 0x06054b50), buscado desde el final
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('El archivo no es un .docx válido (no se encontró la estructura ZIP).');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const archivos = {};
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const metodo = buf.readUInt16LE(p + 10);
    const tamComp = buf.readUInt32LE(p + 20);
    const largoNombre = buf.readUInt16LE(p + 28);
    const largoExtra = buf.readUInt16LE(p + 30);
    const largoComent = buf.readUInt16LE(p + 32);
    const offLocal = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + largoNombre);
    archivos[nombre] = { metodo, tamComp, offLocal };
    p += 46 + largoNombre + largoExtra + largoComent;
  }
  return {
    leer(nombre) {
      const a = archivos[nombre];
      if (!a) return null;
      const q = a.offLocal;
      const inicio = q + 30 + buf.readUInt16LE(q + 26) + buf.readUInt16LE(q + 28);
      const datos = buf.subarray(inicio, inicio + a.tamComp);
      if (a.metodo === 0) return datos.toString('utf8');
      if (a.metodo === 8) return zlib.inflateRawSync(datos).toString('utf8');
      throw new Error('Método de compresión no soportado: ' + a.metodo);
    },
  };
}

// Parser XML mínimo: suficiente para document.xml de Word.
function parsearXml(xml) {
  const raiz = { n: '#raiz', c: [] };
  const pila = [raiz];
  const re = /<(\/?)([\w:.-]+)([^>]*?)(\/?)>|([^<]+)|<\?[^>]*\?>|<!--[\s\S]*?-->/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[5] !== undefined) { pila[pila.length - 1].c.push(decodificar(m[5])); continue; }
    if (!m[2]) continue;
    if (m[1]) { if (pila.length > 1) pila.pop(); continue; }
    const nodo = { n: m[2], c: [] };
    pila[pila.length - 1].c.push(nodo);
    if (!m[4]) pila.push(nodo);
  }
  return raiz;
}

function decodificar(t) {
  return t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
    .replace(/&amp;/g, '&');
}

function textoDe(nodo) {
  let s = '';
  for (const h of nodo.c) {
    if (typeof h === 'string') continue;
    if (h.n === 'w:t') s += h.c.filter((x) => typeof x === 'string').join('');
    else if (h.n === 'w:tab') s += ' ';
    else if (h.n === 'w:br' || h.n === 'w:cr') s += '\n';
    else if (h.n === 'w:delText' || h.n === 'w:instrText') continue;
    else s += textoDe(h);
  }
  return s;
}

function textoParrafos(nodo) {
  // Une los párrafos de una celda con salto de línea
  const partes = [];
  for (const h of nodo.c) {
    if (typeof h === 'string') continue;
    if (h.n === 'w:p') partes.push(textoDe(h));
    else if (h.n === 'w:tbl') partes.push(tablaComoFilas(h).map((f) => f.join(' | ')).join('\n'));
    else if (h.n === 'w:sdt' || h.n === 'w:sdtContent' || h.n === 'w:customXml') partes.push(textoParrafos(h));
  }
  return partes.join('\n').trim();
}

function tablaComoFilas(tbl) {
  const filas = [];
  for (const tr of tbl.c) {
    if (typeof tr === 'string' || tr.n !== 'w:tr') continue;
    const celdas = [];
    for (const tc of tr.c) {
      if (typeof tc === 'string') continue;
      if (tc.n === 'w:tc') celdas.push(limpiar(textoParrafos(tc)));
      else if (tc.n === 'w:sdt') {
        for (const x of tc.c) if (x.n === 'w:sdtContent') for (const y of x.c) if (y.n === 'w:tc') celdas.push(limpiar(textoParrafos(y)));
      }
    }
    filas.push(celdas);
  }
  return filas;
}

function limpiar(t) {
  return t.replace(/ /g, ' ').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

// Devuelve los bloques del documento en orden: { tipo: 'p', texto } o { tipo: 't', filas }
function leerDocx(buf) {
  const zip = leerZip(buf);
  const xml = zip.leer('word/document.xml');
  if (!xml) throw new Error('No se encontró word/document.xml. ¿Es un archivo de Word (.docx)?');
  const arbol = parsearXml(xml);
  const buscar = (n, nombre) => {
    if (n.n === nombre) return n;
    for (const h of n.c) if (typeof h !== 'string') { const r = buscar(h, nombre); if (r) return r; }
    return null;
  };
  const body = buscar(arbol, 'w:body');
  const bloques = [];
  const recorrer = (nodo) => {
    for (const h of nodo.c) {
      if (typeof h === 'string') continue;
      if (h.n === 'w:p') { const t = limpiar(textoDe(h)); if (t) bloques.push({ tipo: 'p', texto: t }); }
      else if (h.n === 'w:tbl') bloques.push({ tipo: 't', filas: tablaComoFilas(h) });
      else if (h.n === 'w:sdt' || h.n === 'w:sdtContent' || h.n === 'w:customXml') recorrer(h);
    }
  };
  recorrer(body);
  return bloques;
}

module.exports = { leerDocx };
