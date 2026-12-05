// Servidor del verificador de planes SCAMS.
// Solo usa módulos que vienen con Node.js: no hay que instalar nada.
// Uso:  node backend/server.js    y luego abrir http://localhost:3000

const http = require('http');
const fs = require('fs');
const path = require('path');
const { leerDocx } = require('./lib/docx');
const { verificarPlan } = require('./lib/reglas');
const catalogo = require('./catalogo.json');

const PUERTO = process.env.PORT || 3000;
const PUBLICO = path.join(__dirname, '..', 'frontend');
const MAX_BYTES = 20 * 1024 * 1024; // 20 MB por archivo
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };

function responderJson(res, codigo, obj) {
  res.writeHead(codigo, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

const servidor = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  // API: verificar un plan. El archivo llega como cuerpo binario (application/octet-stream).
  if (req.method === 'POST' && url.pathname === '/api/verificar') {
    const nombre = url.searchParams.get('nombre') || 'plan.docx';
    if (!/\.docx$/i.test(nombre)) return responderJson(res, 400, { error: 'Solo se aceptan archivos .docx. Los .doc antiguos y los PDF deben convertirse a .docx.' });
    const partes = []; let total = 0; let cancelado = false;
    req.on('data', (c) => {
      total += c.length;
      if (total > MAX_BYTES) { cancelado = true; responderJson(res, 413, { error: 'El archivo supera los 20 MB.' }); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => {
      if (cancelado) return;
      try {
        const bloques = leerDocx(Buffer.concat(partes));
        const municipio = url.searchParams.get('municipio') || '';
        const resultado = verificarPlan(bloques, nombre, { municipio });
        console.log(`[${new Date().toLocaleTimeString('es-CL')}] ${nombre}: ${resultado.resumen.error} errores, ${resultado.resumen.revisar} por revisar`);
        responderJson(res, 200, resultado);
      } catch (e) {
        responderJson(res, 422, { error: e.message });
      }
    });
    return;
  }

  // API: catálogo usado por las reglas (para mostrarlo en la página)
  if (req.method === 'GET' && url.pathname === '/api/catalogo') return responderJson(res, 200, catalogo);

  // Archivos del frontend
  if (req.method === 'GET') {
    const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    const ruta = path.normalize(path.join(PUBLICO, rel));
    if (!ruta.startsWith(PUBLICO)) { res.writeHead(403); return res.end(); }
    return fs.readFile(ruta, (err, datos) => {
      if (err) { res.writeHead(404); return res.end('No encontrado'); }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream' });
      res.end(datos);
    });
  }

  res.writeHead(405); res.end();
});

servidor.listen(PUERTO, () => {
  console.log(`Verificador de planes SCAMS en http://localhost:${PUERTO}`);
  console.log('Los archivos se procesan en memoria y no se guardan en el servidor.');
});
