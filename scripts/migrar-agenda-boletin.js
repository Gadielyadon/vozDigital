#!/usr/bin/env node

/**
 * Migra bases existentes para agregar:
 * - Tabla eventos_agenda (módulo agenda)
 * - Tabla boletin (módulo boletín oficial)
 * - Mejoras en tabla eventos_calendario si existe
 */

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, '..', 'data');

const slugs = process.argv.slice(2);
let bases;
if (slugs.length > 0) {
  bases = slugs;
} else {
  if (!fs.existsSync(DATA_DIR)) { console.error('❌ No existe data/'); process.exit(1); }
  bases = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.sqlite') && !f.startsWith('_')).map(f => f.replace('.sqlite', ''));
}

if (bases.length === 0) { console.log('No hay bases para migrar.'); process.exit(0); }

console.log('Migrando bases:', bases.join(', '));
console.log('');

bases.forEach(slug => {
  const dbPath = path.join(DATA_DIR, `${slug}.sqlite`);
  if (!fs.existsSync(dbPath)) { console.log(`⚠ ${slug}: no existe`); return; }

  const db = new Database(dbPath);
  console.log(`📦 ${slug}:`);

  // Tabla eventos_agenda
  try {
    const tieneAgenda = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='eventos_agenda'`).get();
    if (!tieneAgenda) {
      db.exec(`
        CREATE TABLE eventos_agenda (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          titulo TEXT NOT NULL,
          slug TEXT NOT NULL UNIQUE,
          descripcion TEXT,
          fecha_inicio DATETIME NOT NULL,
          fecha_fin DATETIME,
          ubicacion TEXT,
          tipo TEXT DEFAULT 'evento' CHECK (tipo IN ('evento', 'acto', 'cultural', 'inauguracion', 'reunion', 'deportivo', 'social')),
          imagen_url TEXT,
          imagen_alt TEXT,
          destacado INTEGER DEFAULT 0,
          visible INTEGER DEFAULT 1,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (created_by) REFERENCES usuarios(id) ON DELETE SET NULL
        );
        CREATE INDEX idx_eventos_agenda_fecha ON eventos_agenda(fecha_inicio);
        CREATE INDEX idx_eventos_agenda_destacado ON eventos_agenda(destacado);
        CREATE INDEX idx_eventos_agenda_visible ON eventos_agenda(visible);
        CREATE TRIGGER tr_eventos_agenda_updated AFTER UPDATE ON eventos_agenda
        BEGIN UPDATE eventos_agenda SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;
      `);
      console.log('  ✓ Tabla eventos_agenda creada');
    } else {
      console.log('  · Tabla eventos_agenda ya existía');
    }
  } catch (e) { console.log('  ❌ Error agenda:', e.message); }

  // Tabla boletin
  try {
    const tieneBoletin = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='boletin_documentos'`).get();
    if (!tieneBoletin) {
      db.exec(`
        CREATE TABLE boletin_documentos (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tipo TEXT NOT NULL CHECK (tipo IN ('ordenanza', 'decreto', 'resolucion', 'convocatoria', 'licitacion')),
          numero TEXT NOT NULL,
          año INTEGER NOT NULL,
          asunto TEXT NOT NULL,
          descripcion TEXT,
          fecha_publicacion DATE NOT NULL,
          archivo_url TEXT NOT NULL,
          archivo_nombre TEXT,
          archivo_tamaño INTEGER,
          estado TEXT NOT NULL DEFAULT 'vigente' CHECK (estado IN ('vigente', 'derogado', 'modificado')),
          categoria TEXT,
          created_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (created_by) REFERENCES usuarios(id) ON DELETE SET NULL
        );
        CREATE INDEX idx_boletin_tipo ON boletin_documentos(tipo);
        CREATE INDEX idx_boletin_year ON boletin_documentos(año);
        CREATE INDEX idx_boletin_fecha ON boletin_documentos(fecha_publicacion DESC);
        CREATE INDEX idx_boletin_estado ON boletin_documentos(estado);
        CREATE TRIGGER tr_boletin_updated AFTER UPDATE ON boletin_documentos
        BEGIN UPDATE boletin_documentos SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;
      `);
      console.log('  ✓ Tabla boletin_documentos creada');
    } else {
      console.log('  · Tabla boletin_documentos ya existía');
    }
  } catch (e) { console.log('  ❌ Error boletin:', e.message); }

  db.close();
});

console.log('');
console.log('✅ Migración completada');
console.log('');
console.log('Próximos pasos:');
console.log('  1. Reemplazar archivos del ZIP');
console.log('  2. Reiniciar: npm run dev');
console.log('  3. Activar módulos en /super');
console.log('');
