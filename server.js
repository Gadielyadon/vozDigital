require('dotenv').config();

const express = require('express');
const expressLayouts = require('express-ejs-layouts');
const session = require('express-session');
const flash = require('connect-flash');
const methodOverride = require('method-override');
const path = require('path');

const app = express();

app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'src/views'));
app.use(expressLayouts);
app.set('layout', false);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(methodOverride('_method'));

// Archivos estáticos ANTES del tenant
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
  secret: process.env.SESSION_SECRET || 'cambiar_en_produccion',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 7,
  },
}));

app.use(flash());

// ============================================================
// RUTAS SUPERADMIN (no requieren tenant)
// ============================================================
const rutasSuper = require('./src/routes/super');
app.use('/super', rutasSuper);

// ============================================================
// MIDDLEWARE TENANT (a partir de acá, todas las rutas son por municipio)
// ============================================================
const detectarMunicipio = require('./src/middleware/tenant');
app.use(detectarMunicipio);

// Variables globales para vistas
app.use((req, res, next) => {
  res.locals.municipio = req.municipio;
  res.locals.usuario = req.session.usuario || null;
  res.locals.flash = {
    success: req.flash('success'),
    error: req.flash('error'),
    info: req.flash('info'),
  };
  res.locals.url = req.originalUrl;
  next();
});

// Rutas
const rutasAuth = require('./src/routes/auth');
const rutasAdmin = require('./src/routes/admin');
const rutasApi = require('./src/routes/api');
const rutasPublico = require('./src/routes/publico');

app.use('/auth', rutasAuth);
app.use('/admin', rutasAdmin);
app.use('/api', rutasApi);
app.use('/', rutasPublico);

// 404
app.use((req, res) => {
  if (req.accepts('html')) return res.status(404).render('errores/404', { titulo: 'Pagina no encontrada', layout: false });
  res.status(404).json({ error: 'No encontrado' });
});

// 500
app.use((err, req, res, next) => {
  console.error('[ERROR]', err);
  if (req.accepts('html')) return res.status(500).render('errores/500', { titulo: 'Error del servidor', error: process.env.NODE_ENV === 'production' ? null : err, layout: false });
  res.status(500).json({ error: 'Error del servidor' });
});

const PORT = process.env.PORT || 3002;
app.listen(PORT, () => {
  console.log('=========================================');
  console.log(`  Diario Municipal - Multi-tenant`);
  console.log(`  Puerto: ${PORT}`);
  console.log(`  Entorno: ${process.env.NODE_ENV || 'development'}`);
  console.log(`  Dominio base: ${process.env.DOMAIN_BASE || 'localhost'}`);
  console.log(`  Superadmin en: /super`);
  console.log('=========================================');
});