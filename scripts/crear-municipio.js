#!/usr/bin/env node

const bcrypt = require('bcryptjs');
const { crearDB } = require('../src/db');

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('');
  console.error('  Uso: node scripts/crear-municipio.js <slug> <nombre> [provincia] [tipo_portal]');
  console.error('  Tipos: municipio, legislador, candidato, periodista, institucion');
  console.error('');
  process.exit(1);
}

const [slug, nombre, provincia = 'Catamarca', tipoPortal = 'municipio'] = args;

if (!/^[a-z0-9-]+$/.test(slug)) {
  console.error('❌ Slug inválido (solo minúsculas, números y guiones)');
  process.exit(1);
}
if (slug === '_super') {
  console.error('❌ "_super" es un slug reservado');
  process.exit(1);
}

const tiposValidos = ['municipio', 'legislador', 'candidato', 'periodista', 'institucion'];
if (!tiposValidos.includes(tipoPortal)) {
  console.error(`❌ Tipo inválido: ${tiposValidos.join(', ')}`);
  process.exit(1);
}

console.log('');
console.log('==============================================');
console.log(`  Creando: ${nombre}`);
console.log(`  Slug: ${slug}`);
console.log(`  Tipo: ${tipoPortal}`);
console.log('==============================================');
console.log('');

try {
  const db = crearDB(slug);
  console.log('✓ Base de datos creada');

  db.prepare(`INSERT INTO municipio (id, nombre, slug, tipo_portal, provincia, color_principal, meta_descripcion, footer_texto) VALUES (1, ?, ?, ?, ?, ?, ?, ?)`)
    .run(nombre, slug, tipoPortal, provincia, '#0F6E56', `Portal oficial de ${nombre}.`, `© ${new Date().getFullYear()} ${nombre} · Todos los derechos reservados`);
  console.log('✓ Municipio configurado');

  // Categorías por tipo
  const categoriasPorTipo = {
    municipio: [['Obras', 'obras', '#27500A', 1], ['Cultura', 'cultura', '#72243E', 2], ['Salud', 'salud', '#0C447C', 3], ['Deportes', 'deportes', '#854F0B', 4], ['Comunicados', 'comunicados', '#444441', 5], ['Eventos', 'eventos', '#3C3489', 6]],
    legislador: [['Proyectos', 'proyectos', '#0C447C', 1], ['Sesiones', 'sesiones', '#27500A', 2], ['Comunicados', 'comunicados', '#444441', 3], ['Agenda', 'agenda', '#3C3489', 4], ['Prensa', 'prensa', '#72243E', 5]],
    candidato: [['Propuestas', 'propuestas', '#27500A', 1], ['Agenda', 'agenda', '#0C447C', 2], ['Recorridas', 'recorridas', '#854F0B', 3], ['Prensa', 'prensa', '#72243E', 4], ['Equipo', 'equipo', '#3C3489', 5]],
    periodista: [['Política', 'politica', '#444441', 1], ['Sociedad', 'sociedad', '#0C447C', 2], ['Economía', 'economia', '#27500A', 3], ['Cultura', 'cultura', '#72243E', 4], ['Deportes', 'deportes', '#854F0B', 5], ['Opinión', 'opinion', '#3C3489', 6]],
    institucion: [['Novedades', 'novedades', '#0C447C', 1], ['Eventos', 'eventos', '#3C3489', 2], ['Comunicados', 'comunicados', '#444441', 3], ['Galería', 'galeria', '#72243E', 4]],
  };

  const categorias = categoriasPorTipo[tipoPortal] || categoriasPorTipo.municipio;
  const insertCat = db.prepare(`INSERT INTO categorias (nombre, slug, color, orden) VALUES (?, ?, ?, ?)`);
  categorias.forEach(c => insertCat.run(...c));
  console.log(`✓ ${categorias.length} categorías creadas`);

  const paginasPorTipo = {
    municipio: [['autoridades', 'Autoridades', '<p>Conocé al equipo del Municipio.</p>', 1], ['tramites', 'Trámites', '<p>Información sobre trámites disponibles.</p>', 2], ['transparencia', 'Transparencia', '<p>Información pública.</p>', 3]],
    legislador: [['biografia', 'Biografía', '<p>Conocé mi trayectoria.</p>', 1], ['proyectos', 'Mis proyectos', '<p>Listado de proyectos presentados.</p>', 2]],
    candidato: [['biografia', 'Quién soy', '<p>Mi historia y trayectoria.</p>', 1], ['plataforma', 'Plataforma', '<p>Mis propuestas.</p>', 2], ['equipo', 'Equipo', '<p>Conocé al equipo.</p>', 3]],
    periodista: [['sobre-mi', 'Sobre mí', '<p>Quién soy.</p>', 1]],
    institucion: [['nosotros', 'Nosotros', '<p>Conocenos.</p>', 1]],
  };

  const paginas = paginasPorTipo[tipoPortal] || paginasPorTipo.municipio;
  const insertPag = db.prepare(`INSERT INTO paginas (slug, titulo, contenido, orden) VALUES (?, ?, ?, ?)`);
  paginas.forEach(p => insertPag.run(...p));
  console.log(`✓ ${paginas.length} páginas creadas`);

  const passwordPlano = 'admin123';
  const hash = bcrypt.hashSync(passwordPlano, 10);
  db.prepare(`INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES (?, ?, ?, 'admin')`)
    .run('Administrador', `admin@${slug}.com`, hash);
  console.log('✓ Usuario admin creado');

  console.log('');
  console.log('==============================================');
  console.log('  ✅ MUNICIPIO CREADO');
  console.log('==============================================');
  console.log('');
  console.log(`  Panel:      /admin/login`);
  console.log(`  Email:      admin@${slug}.com`);
  console.log(`  Contraseña: ${passwordPlano}`);
  console.log('');
  console.log('  📦 MÓDULOS CREADOS DESACTIVADOS:');
  console.log('     Activá los necesarios desde /super');
  console.log('');

} catch (err) {
  console.error('❌ Error:', err.message);
  process.exit(1);
}
