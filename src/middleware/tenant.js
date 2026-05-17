const { obtenerDB } = require('../db');

/**
 * Middleware multi-tenant.
 * Lee el host de la request, extrae el subdominio (slug del municipio),
 * y carga req.municipio + req.db para que las rutas tengan acceso.
 *
 * Ejemplos:
 *   saujil.comercialos.com         → slug = "saujil"
 *   tinogasta.comercialos.com      → slug = "tinogasta"
 *   localhost:3002 (dev)           → slug = process.env.MUNICIPIO_DEFAULT o "saujil"
 */
function detectarMunicipio(req, res, next) {
  let host = req.hostname || '';
  host = host.toLowerCase().replace(/^www\./, '');

  let slug = null;

  // En desarrollo (localhost / 127.0.0.1) usar municipio por defecto
  if (host === 'localhost' || host === '127.0.0.1' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    slug = process.env.MUNICIPIO_DEFAULT || 'saujil';
  } else {
    // En producción: extraer subdominio
    const partes = host.split('.');
    if (partes.length >= 3) {
      slug = partes[0];
    } else {
      // Sin subdominio (ej: comercialos.com directo) → no es un municipio
      return mostrarError(res, 'Este dominio no corresponde a ningún municipio.');
    }
  }

  // Cargar la base de datos del municipio
  const db = obtenerDB(slug);

  if (!db) {
    return mostrarError(res, `El municipio "${slug}" no existe o aún no fue configurado.`);
  }

  // Cargar la info del municipio
  const municipio = db.prepare('SELECT * FROM municipio WHERE id = 1').get();

  if (!municipio) {
    return mostrarError(res, `La base de "${slug}" existe pero no tiene datos del municipio.`);
  }

  // Adjuntar al request para uso en rutas
  req.municipio = municipio;
  req.db = db;
  req.municipioSlug = slug;

  next();
}

function mostrarError(res, mensaje) {
  return res.status(404).render('errores/municipio-no-encontrado', {
    titulo: 'Municipio no encontrado',
    mensaje,
    municipio: null,
    usuario: null,
    flash: { success: [], error: [], info: [] },
  });
}

module.exports = detectarMunicipio;
