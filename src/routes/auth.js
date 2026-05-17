const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();

// GET /admin/login (lo redirige el panel)
// El form va a /auth/login
router.post('/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    req.flash('error', 'Email y contraseña son obligatorios');
    return res.redirect('/admin/login');
  }

  const usuario = req.db
    .prepare('SELECT * FROM usuarios WHERE email = ? AND activo = 1')
    .get(email.toLowerCase().trim());

  if (!usuario) {
    req.flash('error', 'Email o contraseña incorrectos');
    return res.redirect('/admin/login');
  }

  const ok = bcrypt.compareSync(password, usuario.password_hash);
  if (!ok) {
    req.flash('error', 'Email o contraseña incorrectos');
    return res.redirect('/admin/login');
  }

  // Actualizar último acceso
  req.db.prepare('UPDATE usuarios SET ultimo_acceso = CURRENT_TIMESTAMP WHERE id = ?')
    .run(usuario.id);

  // Guardar en sesión (sin el password_hash)
  req.session.usuario = {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    rol: usuario.rol,
    avatar_url: usuario.avatar_url,
    municipio_slug: req.municipioSlug,
  };

  req.flash('success', `¡Bienvenida, ${usuario.nombre.split(' ')[0]}!`);
  res.redirect('/admin');
});

// POST /auth/logout
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
});

// GET también funciona (link directo)
router.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
});

module.exports = router;
