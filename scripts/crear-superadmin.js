#!/usr/bin/env node

/**
 * Crea un usuario superadmin.
 * Uso:
 *   node scripts/crear-superadmin.js <email> <"Nombre Apellido"> <password>
 *
 * Ejemplo:
 *   node scripts/crear-superadmin.js gadiel@axsoft.com "Gadiel" miPassword123
 */

const bcrypt = require('bcryptjs');
const { obtenerDB } = require('../src/db/super');

const args = process.argv.slice(2);
if (args.length < 3) {
  console.error('');
  console.error('  Uso: node scripts/crear-superadmin.js <email> <"Nombre"> <password>');
  console.error('  Ejemplo: node scripts/crear-superadmin.js gadiel@axsoft.com "Gadiel" miPassword123');
  console.error('');
  process.exit(1);
}

const [email, nombre, password] = args;

if (password.length < 6) {
  console.error('❌ La contraseña debe tener al menos 6 caracteres');
  process.exit(1);
}

try {
  const db = obtenerDB();
  const hash = bcrypt.hashSync(password, 10);

  db.prepare(`INSERT INTO superadmins (nombre, email, password_hash) VALUES (?, ?, ?)`)
    .run(nombre, email.toLowerCase(), hash);

  console.log('');
  console.log('==============================================');
  console.log('  ✅ SUPERADMIN CREADO');
  console.log('==============================================');
  console.log('');
  console.log(`  Email:      ${email}`);
  console.log(`  Nombre:     ${nombre}`);
  console.log(`  Contraseña: ${password}`);
  console.log('');
  console.log('  Acceso: http://localhost:3002/super/login');
  console.log('');

} catch (err) {
  if (err.message.includes('UNIQUE')) {
    console.error('❌ Ya existe un superadmin con ese email');
  } else {
    console.error('❌ Error:', err.message);
  }
  process.exit(1);
}
