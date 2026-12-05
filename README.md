# Verificador de planes de trabajo SCAMS (prototipo)

Herramienta web de uso interno para revisar los planes de trabajo del Programa Piloto SCAMS antes de su aprobación. Se carga el plan en Word (.docx) y la página entrega un listado de observaciones, ordenadas por sección y por gravedad.

Está hecha completamente en JavaScript:

- **Backend:** Node.js, solo con módulos que vienen incluidos (`http`, `zlib`, `fs`). No hay que instalar nada.
- **Frontend:** HTML, CSS y JavaScript, sin librerías.

## Cómo usarlo

1. Instala Node.js (versión 18 o superior) desde https://nodejs.org
2. Abre una terminal en esta carpeta y ejecuta:

   ```
   node backend/server.js
   ```

3. Abre en el navegador: http://localhost:3000
4. Arrastra uno o varios planes (.docx). Puedes filtrar por tipo de observación y descargar todo en CSV.

Los archivos se procesan en memoria y no se guardan en el servidor.

## Publicarlo en Netlify (con GitHub)

El proyecto ya trae la configuración (`netlify.toml`). En Netlify, la página se publica desde `frontend/` y el backend corre como la función `netlify/functions/verificar.js`, que usa las mismas reglas.

1. Crea un repositorio en GitHub y sube esta carpeta completa. El `.gitignore` evita subir planes reales (.docx, .doc, .pdf).
2. En Netlify: **Add new site → Import an existing project → GitHub** y elige el repositorio.
3. Deja vacíos "Build command" y "Publish directory": Netlify los toma de `netlify.toml`. Presiona **Deploy**.
4. Netlify entrega un enlace del tipo `https://nombre.netlify.app`. En **Site configuration → Change site name** puedes cambiar el nombre.

Cada vez que subas cambios a GitHub, Netlify publica la nueva versión sola.

En la versión en línea, cada archivo puede pesar hasta 4 MB (límite de las funciones de Netlify). Los archivos no se guardan, pero sí pasan por los servidores de Netlify. Para planes reales, lo adecuado a futuro es alojarlo en la infraestructura del Ministerio.

## Estructura

```
netlify.toml       Configuración de Netlify
netlify/functions/
  verificar.js     Backend en Netlify (misma lógica que server.js)
backend/
  server.js        Servidor local: recibe el archivo (POST /api/verificar) y sirve la página
  catalogo.json    Sellos, 19 RT (Tabla N°1, p. 10), niveles válidos y listas de palabras
  lib/docx.js      Lee el .docx (ZIP + XML) y lo convierte en párrafos y tablas
  lib/reglas.js    Reglas de verificación
frontend/
  index.html, app.js, styles.css
```

## Qué revisa

Tipos de observación:

- **Error:** debe corregirse antes de aprobar.
- **Revisar:** el revisor debe evaluarlo.
- **Sugerencia:** mejora recomendada.

| Sección | Reglas |
|---|---|
| I. Identificación | Municipio declarado distinto al seleccionado por el revisor o al que menciona el propio plan ("la comuna de…"); campos vacíos o con el ejemplo de la plantilla; sello y RT según la Tabla N°1 y coherencia entre ambos; nivel solo Inicial, Avanzado o Consolidado (detecta niveles del SCAM tradicional); ODS; año del plan |
| II. Diagnóstico | Línea base vacía o sin datos numéricos |
| III. Matriz | Campos vacíos por acción; "No aplica" sin justificación o sin alternativa; metas sin valor numérico; fórmulas de porcentaje sin división o con denominador fijo; fiscalizaciones que son medios de verificación; indicador o meta repetidos |
| Recursos | "$ X.XXX.XXX" de la plantilla; celdas solo con "$"; plan sin montos; mismo monto en municipales y valorados; financiamiento "posible" o postulado |
| IV. Gobernanza | Fecha y acta de CAM y CAC vacías o incompletas; Concejo cuando compromete presupuesto |
| General | Textos de borrador ("algo como", "si es pertinente", "consultar si…") |

Las reglas salen de los problemas encontrados al sistematizar la base del piloto. Para agregar palabras o nombres, basta con editar `catalogo.json`.

## Limitaciones

- Solo lee **.docx** con la plantilla "Modelo de plan de trabajo SCAMS". Los .doc antiguos y los PDF deben convertirse primero.
- Las reglas son alertas automáticas: ayudan al revisor, pero no reemplazan la revisión técnica.
- Es un prototipo local: no tiene usuarios, historial ni base de datos.

## Próximos pasos posibles

1. Guardar los resultados en una base de datos y generar la base del programa directamente desde los planes.
2. Formulario web para que los municipios ingresen el plan, sin pasar por Word.
3. Inicio de sesión por perfil (SEREMI, nivel central) y alojamiento en la infraestructura del Ministerio, en coordinación con su área de tecnologías.
