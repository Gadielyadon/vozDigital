/**
 * Verifica si un módulo está activo en el municipio actual.
 * @param {Database} db - Conexión SQLite del municipio
 * @param {string} clave - Clave del módulo (ej: 'formularios')
 * @returns {boolean}
 */
function moduloActivo(db, clave) {
  if (!db || !clave) return false;
  try {
    const m = db.prepare('SELECT activo FROM modulos WHERE clave = ?').get(clave);
    return !!(m && m.activo === 1);
  } catch (e) {
    return false;
  }
}

/**
 * Obtiene todos los módulos del municipio (para sidebar dinámico).
 */
function listarModulos(db) {
  try {
    return db.prepare('SELECT * FROM modulos ORDER BY clave').all();
  } catch (e) {
    return [];
  }
}

/**
 * Middleware que bloquea rutas si el módulo no está activo.
 * Uso: app.use('/admin/formularios', requiereModulo('formularios'), ...)
 */
function requiereModulo(clave) {
  return (req, res, next) => {
    if (!moduloActivo(req.db, clave)) {
      if (req.accepts('html')) {
        return res.status(404).render('errores/modulo-no-disponible', {
          titulo: 'Módulo no disponible',
          modulo: clave,
          layout: false,
        });
      }
      return res.status(404).json({ error: 'Módulo no disponible' });
    }
    next();
  };
}

module.exports = { moduloActivo, listarModulos, requiereModulo };
