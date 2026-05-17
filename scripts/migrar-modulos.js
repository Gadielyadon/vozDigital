#!/usr/bin/env node

/**
 * Migra bases SQLite existentes para agregar:
 * - Tabla `modulos` (con módulos desactivados por defecto)
 * - Tabla `formularios`
 * - Columna email_notificaciones en municipio
 *
 * Uso: node scripts/migrar-modulos.js [slug]
 *      Sin argumento: migra todas las bases.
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
  if (!fs.existsSync(DATA_DIR)) {
    console.error('❌ No existe la carpeta data/');
    process.exit(1);
  }
  bases = fs.readdirSync(DATA_DIR)
    .filter(f => f.endsWith('.sqlite') && !f.startsWith('_'))
    .map(f => f.replace('.sqlite', ''));
}

if (bases.length === 0) {
  console.log('No hay bases para migrar.');
  process.exit(0);
}

console.log('Migrando bases:', bases.join(', '));
console.log('');

bases.forEach(slug => {
  const dbPath = path.join(DATA_DIR, `${slug}.sqlite`);
  if (!fs.existsSync(dbPath)) {
    console.log(`⚠ ${slug}: no existe el archivo`);
    return;
  }

  const db = new Database(dbPath);

  console.log(`📦 ${slug}:`);

  // 1. Tabla modulos
  try {
    const tieneModulos = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='modulos'`).get();
    if (!tieneModulos) {
      db.exec(`
        CREATE TABLE modulos (
          clave TEXT PRIMARY KEY,
          nombre TEXT NOT NULL,
          descripcion TEXT,
          icono TEXT,
          activo INTEGER NOT NULL DEFAULT 0,
          configuracion TEXT,
          activado_at DATETIME,
          desactivado_at DATETIME,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
      `);
      const insert = db.prepare(`INSERT INTO modulos (clave, nombre, descripcion, icono, activo) VALUES (?, ?, ?, ?, 0)`);
      insert.run('formularios', 'Formularios', 'Reclamos, sugerencias y consultas de los vecinos', '📝');
      insert.run('agenda', 'Agenda y Eventos', 'Calendario público de actos y eventos', '📅');
      insert.run('newsletter', 'Newsletter', 'Suscripción y envío de boletines por email', '✉');
      insert.run('galeria', 'Galería multimedia', 'Álbumes de fotos y videos', '🖼');
      insert.run('boletin', 'Boletín oficial', 'Ordenanzas, decretos y documentos oficiales', '📜');
      console.log('  ✓ Tabla modulos creada (5 módulos desactivados)');
    } else {
      console.log('  · Tabla modulos ya existía');
    }
  } catch (e) {
    console.log('  ❌ Error con modulos:', e.message);
  }

  // 2. Tabla formularios
  try {
    const tieneForms = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='formularios'`).get();
    if (!tieneForms) {
      db.exec(`
        CREATE TABLE formularios (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          tipo TEXT NOT NULL CHECK (tipo IN ('reclamo', 'sugerencia', 'consulta', 'contacto')),
          nombre TEXT NOT NULL,
          email TEXT,
          telefono TEXT,
          asunto TEXT NOT NULL,
          mensaje TEXT NOT NULL,
          barrio TEXT,
          direccion TEXT,
          estado TEXT NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo', 'leido', 'respondido', 'archivado')),
          ip_hash TEXT,
          user_agent TEXT,
          notas_internas TEXT,
          respondido_at DATETIME,
          respondido_by INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (respondido_by) REFERENCES usuarios(id) ON DELETE SET NULL
        );
        CREATE INDEX idx_formularios_estado ON formularios(estado);
        CREATE INDEX idx_formularios_tipo ON formularios(tipo);
        CREATE INDEX idx_formularios_fecha ON formularios(created_at DESC);
        CREATE TRIGGER tr_formularios_updated AFTER UPDATE ON formularios
        BEGIN UPDATE formularios SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;
      `);
      console.log('  ✓ Tabla formularios creada');
    } else {
      console.log('  · Tabla formularios ya existía');
    }
  } catch (e) {
    console.log('  ❌ Error con formularios:', e.message);
  }

  // 3. Columna email_notificaciones
  try {
    db.exec(`ALTER TABLE municipio ADD COLUMN email_notificaciones TEXT`);
    console.log('  ✓ Columna email_notificaciones agregada');
  } catch (e) {
    if (e.message.includes('duplicate column')) {
      console.log('  · Columna email_notificaciones ya existía');
    } else {
      console.log('  ❌ Error:', e.message);
    }
  }

  db.close();
});

console.log('');
console.log('✅ Migración completada');
console.log('');
console.log('Próximos pasos:');
console.log('  1. Crear superadmin: node scripts/crear-superadmin.js <email> "<Nombre>" <password>');
console.log('  2. Acceder: http://localhost:3002/super/login');
console.log('');
