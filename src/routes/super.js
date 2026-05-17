const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { obtenerDB: obtenerSuperDB, registrarAuditoria } = require('../db/super');
const { obtenerDB: obtenerMunicipioDB, listarMunicipios } = require('../db');
const { autenticarSuper } = require('../middleware/super');
const router = express.Router();

function renderSuper(res, vista, datos = {}) {
  res.render(vista, { ...datos, layout: 'layouts/super' });
}

/**
 * Genera una contraseña random fácil de leer pero segura.
 * Formato: <Slug><Año>-<3 letras>-<3 números>
 * Ej: "Saujil2026-Abc-489"
 */
function generarPasswordRandom(slug = '') {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // sin I/O para evitar confusión
  const numeros = '23456789'; // sin 0/1
  const año = new Date().getFullYear();

  const slugParte = slug ? slug.charAt(0).toUpperCase() + slug.slice(1, 6) : 'User';
  const trozoLetras = Array.from({ length: 3 }, () => letras[Math.floor(Math.random() * letras.length)]).join('');
  const trozoNumeros = Array.from({ length: 3 }, () => numeros[Math.floor(Math.random() * numeros.length)]).join('');

  return `${slugParte}${año}-${trozoLetras}-${trozoNumeros}`;
}

// ============================================================
// LOGIN
// ============================================================
router.get('/login', (req, res) => {
  if (req.session.superadmin) return res.redirect('/super');
  res.render('super/login', {
    titulo: 'Superadmin · Acceso',
    flash: { error: req.flash('error'), success: req.flash('success') },
    layout: false,
  });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    req.flash('error', 'Email y contraseña son obligatorios');
    return res.redirect('/super/login');
  }

  const superDB = obtenerSuperDB();
  const user = superDB.prepare('SELECT * FROM superadmins WHERE email = ? AND activo = 1').get(email.toLowerCase().trim());

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    req.flash('error', 'Credenciales incorrectas');
    return res.redirect('/super/login');
  }

  superDB.prepare('UPDATE superadmins SET ultimo_acceso = CURRENT_TIMESTAMP WHERE id = ?').run(user.id);

  req.session.superadmin = { id: user.id, nombre: user.nombre, email: user.email };

  registrarAuditoria({ superadmin_id: user.id, accion: 'login', ip: req.ip });
  res.redirect('/super');
});

router.get('/logout', (req, res) => {
  if (req.session.superadmin) {
    registrarAuditoria({ superadmin_id: req.session.superadmin.id, accion: 'logout', ip: req.ip });
    delete req.session.superadmin;
  }
  res.redirect('/super/login');
});

// A partir de acá, requiere autenticación
router.use(autenticarSuper);

router.use((req, res, next) => {
  res.locals.superadmin = req.session.superadmin;
  res.locals.flash = { error: req.flash('error'), success: req.flash('success') };
  res.locals.url = req.originalUrl;
  next();
});

// ============================================================
// DASHBOARD - Lista de municipios
// ============================================================
router.get('/', (req, res) => {
  const slugs = listarMunicipios().filter(s => s !== '_super');

  const municipios = slugs.map(slug => {
    try {
      const db = obtenerMunicipioDB(slug);
      if (!db) return null;
      const info = db.prepare('SELECT nombre, tipo_portal, color_principal, logo_url, created_at FROM municipio WHERE id = 1').get();
      const modulos = db.prepare('SELECT clave, nombre, activo FROM modulos').all();
      const stats = {
        notas: db.prepare("SELECT COUNT(*) AS c FROM noticias WHERE estado = 'publicada'").get().c,
        encuestas: db.prepare("SELECT COUNT(*) AS c FROM encuestas WHERE estado = 'activa'").get().c,
        usuarios: db.prepare('SELECT COUNT(*) AS c FROM usuarios WHERE activo = 1').get().c,
      };
      return {
        slug, ...info, modulos,
        modulosActivos: modulos.filter(m => m.activo === 1).length,
        modulosTotal: modulos.length,
        stats,
      };
    } catch (e) {
      return { slug, error: e.message };
    }
  }).filter(Boolean);

  renderSuper(res, 'super/dashboard', {
    titulo: 'Superadmin · Dashboard',
    municipios,
  });
});

// ============================================================
// GESTIONAR UN MUNICIPIO
// ============================================================
router.get('/municipios/:slug', (req, res) => {
  const slug = req.params.slug;
  const db = obtenerMunicipioDB(slug);
  if (!db) {
    req.flash('error', 'Municipio no encontrado');
    return res.redirect('/super');
  }

  const info = db.prepare('SELECT * FROM municipio WHERE id = 1').get();
  const modulos = db.prepare('SELECT * FROM modulos ORDER BY clave').all();
  const usuarios = db.prepare('SELECT id, nombre, email, rol, activo, ultimo_acceso, created_at FROM usuarios ORDER BY id').all();

  const superDB = obtenerSuperDB();
  const auditoria = superDB.prepare(`
    SELECT a.*, s.nombre AS admin_nombre
    FROM auditoria a
    LEFT JOIN superadmins s ON s.id = a.superadmin_id
    WHERE a.municipio_slug = ?
    ORDER BY a.created_at DESC LIMIT 20
  `).all(slug);

  // Si hay un password recién generado en sesión, lo mostramos UNA vez
  const passwordTemporal = req.session.passwordTemporal;
  if (passwordTemporal && passwordTemporal.slug === slug) {
    delete req.session.passwordTemporal;
  }

  renderSuper(res, 'super/municipio', {
    titulo: `${info.nombre} · Gestión`,
    info, modulos, usuarios, auditoria, slug,
    passwordTemporal: passwordTemporal && passwordTemporal.slug === slug ? passwordTemporal : null,
  });
});

// ============================================================
// ACTIVAR / DESACTIVAR MÓDULO
// ============================================================
router.post('/municipios/:slug/modulos/:clave', (req, res) => {
  const { slug, clave } = req.params;
  const { activo } = req.body;

  const db = obtenerMunicipioDB(slug);
  if (!db) { req.flash('error', 'Municipio no encontrado'); return res.redirect('/super'); }

  const nuevoEstado = activo === '1' || activo === 'on' ? 1 : 0;
  const fecha = new Date().toISOString();

  db.prepare(`
    UPDATE modulos SET
      activo = ?,
      activado_at = CASE WHEN ? = 1 THEN ? ELSE activado_at END,
      desactivado_at = CASE WHEN ? = 0 THEN ? ELSE desactivado_at END
    WHERE clave = ?
  `).run(nuevoEstado, nuevoEstado, fecha, nuevoEstado, fecha, clave);

  registrarAuditoria({
    superadmin_id: req.session.superadmin.id,
    accion: nuevoEstado === 1 ? 'modulo_activado' : 'modulo_desactivado',
    municipio_slug: slug,
    detalle: { modulo: clave },
    ip: req.ip,
  });

  req.flash('success', `Módulo "${clave}" ${nuevoEstado === 1 ? 'activado' : 'desactivado'}`);
  res.redirect(`/super/municipios/${slug}`);
});

// ============================================================
// GESTIÓN DE USUARIOS - CREAR
// ============================================================
router.post('/municipios/:slug/usuarios', (req, res) => {
  const { slug } = req.params;
  const { nombre, email, rol } = req.body;

  if (!nombre || !email || !rol) {
    req.flash('error', 'Nombre, email y rol son obligatorios');
    return res.redirect(`/super/municipios/${slug}`);
  }
  if (!['admin', 'prensa', 'intendente'].includes(rol)) {
    req.flash('error', 'Rol inválido');
    return res.redirect(`/super/municipios/${slug}`);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    req.flash('error', 'Email inválido');
    return res.redirect(`/super/municipios/${slug}`);
  }

  const db = obtenerMunicipioDB(slug);
  if (!db) { req.flash('error', 'Municipio no encontrado'); return res.redirect('/super'); }

  // Verificar que el email no exista ya
  const existe = db.prepare('SELECT id FROM usuarios WHERE email = ?').get(email.toLowerCase().trim());
  if (existe) {
    req.flash('error', 'Ya existe un usuario con ese email');
    return res.redirect(`/super/municipios/${slug}`);
  }

  // Generar password random
  const passwordPlano = generarPasswordRandom(slug);
  const hash = bcrypt.hashSync(passwordPlano, 10);

  try {
    db.prepare(`INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES (?, ?, ?, ?)`)
      .run(nombre.trim(), email.toLowerCase().trim(), hash, rol);

    registrarAuditoria({
      superadmin_id: req.session.superadmin.id,
      accion: 'usuario_creado',
      municipio_slug: slug,
      detalle: { email: email.toLowerCase().trim(), rol },
      ip: req.ip,
    });

    // Guardar password en sesión para mostrarlo UNA vez
    req.session.passwordTemporal = {
      slug,
      tipo: 'creacion',
      email: email.toLowerCase().trim(),
      nombre: nombre.trim(),
      password: passwordPlano,
    };

    res.redirect(`/super/municipios/${slug}`);
  } catch (err) {
    req.flash('error', 'Error al crear usuario: ' + err.message);
    res.redirect(`/super/municipios/${slug}`);
  }
});

// ============================================================
// RESETEAR CONTRASEÑA
// ============================================================
router.post('/municipios/:slug/usuarios/:id/reset-password', (req, res) => {
  const { slug, id } = req.params;

  const db = obtenerMunicipioDB(slug);
  if (!db) { req.flash('error', 'Municipio no encontrado'); return res.redirect('/super'); }

  const usuario = db.prepare('SELECT id, nombre, email FROM usuarios WHERE id = ?').get(id);
  if (!usuario) {
    req.flash('error', 'Usuario no encontrado');
    return res.redirect(`/super/municipios/${slug}`);
  }

  const passwordPlano = generarPasswordRandom(slug);
  const hash = bcrypt.hashSync(passwordPlano, 10);

  db.prepare('UPDATE usuarios SET password_hash = ? WHERE id = ?').run(hash, id);

  registrarAuditoria({
    superadmin_id: req.session.superadmin.id,
    accion: 'password_reseteado',
    municipio_slug: slug,
    detalle: { usuario_id: id, email: usuario.email },
    ip: req.ip,
  });

  req.session.passwordTemporal = {
    slug,
    tipo: 'reset',
    email: usuario.email,
    nombre: usuario.nombre,
    password: passwordPlano,
  };

  res.redirect(`/super/municipios/${slug}`);
});

// ============================================================
// ACTIVAR / SUSPENDER USUARIO
// ============================================================
router.post('/municipios/:slug/usuarios/:id/toggle', (req, res) => {
  const { slug, id } = req.params;

  const db = obtenerMunicipioDB(slug);
  if (!db) { req.flash('error', 'Municipio no encontrado'); return res.redirect('/super'); }

  const usuario = db.prepare('SELECT activo, email FROM usuarios WHERE id = ?').get(id);
  if (!usuario) {
    req.flash('error', 'Usuario no encontrado');
    return res.redirect(`/super/municipios/${slug}`);
  }

  const nuevoEstado = usuario.activo === 1 ? 0 : 1;
  db.prepare('UPDATE usuarios SET activo = ? WHERE id = ?').run(nuevoEstado, id);

  registrarAuditoria({
    superadmin_id: req.session.superadmin.id,
    accion: nuevoEstado === 1 ? 'usuario_activado' : 'usuario_suspendido',
    municipio_slug: slug,
    detalle: { usuario_id: id, email: usuario.email },
    ip: req.ip,
  });

  req.flash('success', nuevoEstado === 1 ? 'Usuario activado' : 'Usuario suspendido');
  res.redirect(`/super/municipios/${slug}`);
});

// ============================================================
// ELIMINAR USUARIO
// ============================================================
router.post('/municipios/:slug/usuarios/:id/delete', (req, res) => {
  const { slug, id } = req.params;

  const db = obtenerMunicipioDB(slug);
  if (!db) { req.flash('error', 'Municipio no encontrado'); return res.redirect('/super'); }

  // Evitar borrar el último usuario admin
  const usuario = db.prepare('SELECT email, rol FROM usuarios WHERE id = ?').get(id);
  if (!usuario) {
    req.flash('error', 'Usuario no encontrado');
    return res.redirect(`/super/municipios/${slug}`);
  }

  if (usuario.rol === 'admin') {
    const adminsRestantes = db.prepare("SELECT COUNT(*) AS c FROM usuarios WHERE rol = 'admin' AND id != ?").get(id).c;
    if (adminsRestantes === 0) {
      req.flash('error', 'No podés eliminar al último administrador. Creá otro admin primero.');
      return res.redirect(`/super/municipios/${slug}`);
    }
  }

  db.prepare('DELETE FROM usuarios WHERE id = ?').run(id);

  registrarAuditoria({
    superadmin_id: req.session.superadmin.id,
    accion: 'usuario_eliminado',
    municipio_slug: slug,
    detalle: { email: usuario.email },
    ip: req.ip,
  });

  req.flash('success', 'Usuario eliminado');
  res.redirect(`/super/municipios/${slug}`);
});

// ============================================================
// AUDITORÍA GLOBAL
// ============================================================
router.get('/auditoria', (req, res) => {
  const superDB = obtenerSuperDB();
  const eventos = superDB.prepare(`
    SELECT a.*, s.nombre AS admin_nombre
    FROM auditoria a
    LEFT JOIN superadmins s ON s.id = a.superadmin_id
    ORDER BY a.created_at DESC LIMIT 100
  `).all();

  renderSuper(res, 'super/auditoria', {
    titulo: 'Superadmin · Auditoría',
    eventos,
  });
});

module.exports = router;
