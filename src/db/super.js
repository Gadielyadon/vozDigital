const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const SUPER_DB_PATH = path.join(DATA_DIR, '_super.sqlite');

let conexion = null;

const SCHEMA_SUPER = `
CREATE TABLE IF NOT EXISTS superadmins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  ultimo_acceso DATETIME,
  activo INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  superadmin_id INTEGER,
  accion TEXT NOT NULL,
  municipio_slug TEXT,
  detalle TEXT,
  ip TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (superadmin_id) REFERENCES superadmins(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_auditoria_fecha ON auditoria(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_municipio ON auditoria(municipio_slug);
`;

function obtenerDB() {
  if (conexion) return conexion;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const existe = fs.existsSync(SUPER_DB_PATH);
  conexion = new Database(SUPER_DB_PATH);
  conexion.pragma('journal_mode = WAL');
  conexion.pragma('foreign_keys = ON');

  if (!existe) {
    conexion.exec(SCHEMA_SUPER);
  }

  return conexion;
}

function registrarAuditoria({ superadmin_id, accion, municipio_slug, detalle, ip }) {
  try {
    const db = obtenerDB();
    db.prepare(`
      INSERT INTO auditoria (superadmin_id, accion, municipio_slug, detalle, ip)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      superadmin_id || null,
      accion,
      municipio_slug || null,
      detalle ? JSON.stringify(detalle) : null,
      ip || null
    );
  } catch (e) {
    console.error('Error en auditoría:', e.message);
  }
}

module.exports = { obtenerDB, registrarAuditoria };
