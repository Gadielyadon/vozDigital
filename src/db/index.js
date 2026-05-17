const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');

// Cache de conexiones - evita abrir/cerrar SQLite en cada request
const conexiones = {};

/**
 * Obtiene la conexión a la base de datos de un municipio.
 * Si no está en cache, la abre. Si la base no existe, devuelve null.
 *
 * @param {string} slug - Slug del municipio (ej: "saujil")
 * @returns {Database|null}
 */
function obtenerDB(slug) {
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return null;
  }

  // Si ya está abierta, devolverla
  if (conexiones[slug]) {
    return conexiones[slug];
  }

  const dbPath = path.join(DATA_DIR, `${slug}.sqlite`);

  // Si no existe el archivo, devolver null (el municipio no existe)
  if (!fs.existsSync(dbPath)) {
    return null;
  }

  try {
    const db = new Database(dbPath);
    db.pragma('journal_mode = WAL'); // Mejor concurrencia
    db.pragma('foreign_keys = ON');
    conexiones[slug] = db;
    return db;
  } catch (err) {
    console.error(`Error abriendo DB de ${slug}:`, err);
    return null;
  }
}

/**
 * Crea una nueva base de datos para un municipio.
 * Aplica el schema y devuelve la conexión.
 *
 * @param {string} slug
 * @returns {Database}
 */
function crearDB(slug) {
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    throw new Error('Slug inválido');
  }

  // Asegurar que existe la carpeta data/
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const dbPath = path.join(DATA_DIR, `${slug}.sqlite`);

  if (fs.existsSync(dbPath)) {
    throw new Error(`La base de datos del municipio "${slug}" ya existe`);
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Aplicar schema
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schema);

  conexiones[slug] = db;
  return db;
}

/**
 * Lista los municipios existentes basándose en los archivos .sqlite
 */
function listarMunicipios() {
  if (!fs.existsSync(DATA_DIR)) return [];
  return fs.readdirSync(DATA_DIR)
    .filter(f => f.endsWith('.sqlite'))
    .map(f => f.replace('.sqlite', ''));
}

/**
 * Cierra todas las conexiones (útil para tests/shutdown)
 */
function cerrarTodas() {
  Object.values(conexiones).forEach(db => db.close());
  Object.keys(conexiones).forEach(k => delete conexiones[k]);
}

module.exports = {
  obtenerDB,
  crearDB,
  listarMunicipios,
  cerrarTodas,
};
