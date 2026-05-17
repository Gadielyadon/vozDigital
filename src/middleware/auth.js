/**
 * Verifica que haya un usuario logueado en la sesión.
 * Si no hay, redirige a /admin/login.
 */
function autenticar(req, res, next) {
  if (!req.session.usuario) {
    if (req.accepts('html')) {
      return res.redirect('/admin/login');
    }
    return res.status(401).json({ error: 'No autenticado' });
  }
  next();
}

/**
 * Verifica que el usuario tenga uno de los roles permitidos.
 * Uso: autorizar('admin'), autorizar('admin', 'prensa')
 */
function autorizar(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.session.usuario) {
      return res.redirect('/admin/login');
    }
    if (!rolesPermitidos.includes(req.session.usuario.rol)) {
      req.flash('error', 'No tenés permisos para realizar esa acción');
      return res.redirect('/admin');
    }
    next();
  };
}

module.exports = {
  autenticar,
  autorizar,
};
