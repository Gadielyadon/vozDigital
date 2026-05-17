function autenticarSuper(req, res, next) {
  if (!req.session || !req.session.superadmin) {
    if (req.accepts('html')) {
      return res.redirect('/super/login');
    }
    return res.status(401).json({ error: 'No autorizado' });
  }
  next();
}

module.exports = { autenticarSuper };
