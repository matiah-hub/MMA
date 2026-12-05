// Versión del backend para Netlify (función serverless).
// Usa las mismas reglas que el servidor local (backend/lib).

const { leerDocx } = require('../../backend/lib/docx');
const { verificarPlan } = require('../../backend/lib/reglas');

const json = (statusCode, obj) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(obj),
});

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Método no permitido.' });
  const nombre = (event.queryStringParameters && event.queryStringParameters.nombre)
    || decodeURIComponent(event.headers['x-nombre-archivo'] || '') || 'plan.docx';
  if (!/\.docx$/i.test(nombre)) return json(400, { error: 'Solo se aceptan archivos .docx. Los .doc antiguos y los PDF deben convertirse a .docx.' });
  if (!event.body) return json(400, { error: 'No se recibió ningún archivo.' });
  try {
    const buf = Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'binary');
    const municipio = (event.queryStringParameters && event.queryStringParameters.municipio) || '';
    return json(200, verificarPlan(leerDocx(buf), nombre, { municipio }));
  } catch (e) {
    return json(422, { error: e.message });
  }
};
