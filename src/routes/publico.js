const express = require('express');
const crypto = require('crypto');
const { requiereModulo, moduloActivo } = require('../middleware/modulos');
const router = express.Router();

function renderPublico(res, vista, datos = {}) {
  res.render(vista, { ...datos, layout: 'layouts/publico' });
}
function hashIp(req) {
  return req.ip ? crypto.createHash('sha256').update(req.ip + 'salt').digest('hex').slice(0, 16) : null;
}
function obtenerEncuestaDestacada(db) {
  const encuesta = db.prepare(`SELECT * FROM encuestas WHERE estado = 'activa' AND destacada = 1 ORDER BY created_at DESC LIMIT 1`).get();
  if (!encuesta) return null;
  encuesta.opciones = db.prepare('SELECT * FROM encuesta_opciones WHERE encuesta_id = ? ORDER BY orden').all(encuesta.id);
  return encuesta;
}

router.use((req, res, next) => {
  if (req.db) {
    try {
      res.locals.modulosActivos = req.db.prepare('SELECT clave FROM modulos WHERE activo = 1').all().map(m => m.clave);
    } catch (e) { res.locals.modulosActivos = []; }
  } else { res.locals.modulosActivos = []; }
  next();
});

// HOME
router.get('/', (req, res) => {
  const db = req.db;

  const destacada = db.prepare(`SELECT n.*, c.nombre AS categoria_nombre, c.color AS categoria_color, c.slug AS categoria_slug FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada' AND n.destacada = 1 ORDER BY n.publicada_at DESC LIMIT 1`).get();

  let querySec = `SELECT n.id, n.titulo, n.slug, n.bajada, n.imagen_portada_url, n.publicada_at, c.nombre AS categoria_nombre, c.color AS categoria_color, c.slug AS categoria_slug FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada'`;
  const paramsSec = [];
  if (destacada) { querySec += ' AND n.id != ?'; paramsSec.push(destacada.id); }
  querySec += ' ORDER BY n.publicada_at DESC LIMIT 2';
  const secundarias = db.prepare(querySec).all(...paramsSec);

  let queryNot = `SELECT n.id, n.titulo, n.slug, n.bajada, n.imagen_portada_url, n.publicada_at, c.nombre AS categoria_nombre, c.color AS categoria_color, c.slug AS categoria_slug FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada'`;
  const params = []; const idsExcluir = [];
  if (destacada) idsExcluir.push(destacada.id);
  secundarias.forEach(s => idsExcluir.push(s.id));
  if (idsExcluir.length > 0) { queryNot += ` AND n.id NOT IN (${idsExcluir.map(() => '?').join(',')})`; params.push(...idsExcluir); }
  queryNot += ' ORDER BY n.publicada_at DESC LIMIT 10';
  const noticias = db.prepare(queryNot).all(...params);

  const categorias = db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  const encuestaDestacada = obtenerEncuestaDestacada(db);

  const masLeidas = db.prepare(`SELECT n.id, n.titulo, n.slug, n.publicada_at, n.views, c.nombre AS categoria_nombre, c.color AS categoria_color FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada' AND n.views > 0 ORDER BY n.views DESC LIMIT 5`).all();

  // Próximos eventos destacados (si módulo agenda activo)
  let proximosEventos = [];
  if (moduloActivo(db, 'agenda')) {
    proximosEventos = db.prepare(`
      SELECT * FROM eventos_agenda
      WHERE visible = 1 AND destacado = 1 AND fecha_inicio >= datetime('now', '-1 day')
      ORDER BY fecha_inicio ASC LIMIT 3
    `).all();
  }

  let yaVoto = false;
  if (encuestaDestacada) {
    const ipHash = hashIp(req);
    if (ipHash) {
      const v = db.prepare(`SELECT 1 FROM encuesta_votos WHERE encuesta_id = ? AND ip_hash = ? LIMIT 1`).get(encuestaDestacada.id, ipHash);
      yaVoto = !!v;
    }
  }

  renderPublico(res, 'publico/home', {
    titulo: `${req.municipio.nombre} - Portal oficial`,
    descripcion: req.municipio.meta_descripcion || `Portal oficial de ${req.municipio.nombre}.`,
    destacada, secundarias, noticias, categorias, encuestaDestacada, yaVoto, masLeidas, proximosEventos,
    canonical: `https://${req.hostname}/`,
    imagen: null, noticia: null,
  });
});

// CATEGORIA
router.get('/categoria/:slug', (req, res) => {
  const categoria = req.db.prepare('SELECT * FROM categorias WHERE slug = ?').get(req.params.slug);
  if (!categoria) return res.status(404).render('errores/404', { titulo: 'Categoria no encontrada', layout: false });

  const noticias = req.db.prepare(`SELECT n.id, n.titulo, n.slug, n.bajada, n.imagen_portada_url, n.publicada_at, c.nombre AS categoria_nombre, c.color AS categoria_color, c.slug AS categoria_slug FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada' AND n.categoria_id = ? ORDER BY n.publicada_at DESC LIMIT 50`).all(categoria.id);
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  const encuestaDestacada = obtenerEncuestaDestacada(req.db);
  const masLeidas = req.db.prepare(`SELECT n.id, n.titulo, n.slug, n.publicada_at, n.views, c.nombre AS categoria_nombre, c.color AS categoria_color FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada' AND n.views > 0 ORDER BY n.views DESC LIMIT 5`).all();

  let yaVoto = false;
  if (encuestaDestacada) {
    const ipHash = hashIp(req);
    if (ipHash) {
      const v = req.db.prepare(`SELECT 1 FROM encuesta_votos WHERE encuesta_id = ? AND ip_hash = ? LIMIT 1`).get(encuestaDestacada.id, ipHash);
      yaVoto = !!v;
    }
  }

  renderPublico(res, 'publico/categoria', {
    titulo: `${categoria.nombre} - ${req.municipio.nombre}`,
    descripcion: `Noticias de ${categoria.nombre}.`,
    categoria, noticias, categorias, encuestaDestacada, yaVoto, masLeidas,
    canonical: `https://${req.hostname}/categoria/${categoria.slug}`,
    imagen: null, noticia: null,
  });
});

// DETALLE NOTICIA
router.get('/noticias/:slug', (req, res) => {
  const noticia = req.db.prepare(`SELECT n.*, c.nombre AS categoria_nombre, c.color AS categoria_color, c.slug AS categoria_slug, u.nombre AS autor_nombre FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id LEFT JOIN usuarios u ON u.id = n.autor_id WHERE n.slug = ? AND n.estado = 'publicada'`).get(req.params.slug);
  if (!noticia) return res.status(404).render('errores/404', { titulo: 'Nota no encontrada', layout: false });

  const relacionadas = req.db.prepare(`SELECT n.id, n.titulo, n.slug, n.imagen_portada_url, n.publicada_at, c.nombre AS categoria_nombre, c.color AS categoria_color FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada' AND n.id != ? AND n.categoria_id = ? ORDER BY n.publicada_at DESC LIMIT 3`).all(noticia.id, noticia.categoria_id);
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  const masLeidas = req.db.prepare(`SELECT n.id, n.titulo, n.slug, n.publicada_at, n.views, c.nombre AS categoria_nombre, c.color AS categoria_color FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id WHERE n.estado = 'publicada' AND n.id != ? AND n.views > 0 ORDER BY n.views DESC LIMIT 5`).all(noticia.id);

  let encuestaEmbebida = null; let yaVotoEmbebida = false;
  if (noticia.encuesta_id) {
    encuestaEmbebida = req.db.prepare(`SELECT * FROM encuestas WHERE id = ? AND estado = 'activa'`).get(noticia.encuesta_id);
    if (encuestaEmbebida) {
      encuestaEmbebida.opciones = req.db.prepare('SELECT * FROM encuesta_opciones WHERE encuesta_id = ? ORDER BY orden').all(encuestaEmbebida.id);
      const ipHash = hashIp(req);
      if (ipHash) {
        const v = req.db.prepare(`SELECT 1 FROM encuesta_votos WHERE encuesta_id = ? AND ip_hash = ? LIMIT 1`).get(encuestaEmbebida.id, ipHash);
        yaVotoEmbebida = !!v;
      }
    }
  }

  let encuestaSidebar = null; let yaVotoSidebar = false;
  if (!encuestaEmbebida) {
    encuestaSidebar = obtenerEncuestaDestacada(req.db);
    if (encuestaSidebar) {
      const ipHash = hashIp(req);
      if (ipHash) {
        const v = req.db.prepare(`SELECT 1 FROM encuesta_votos WHERE encuesta_id = ? AND ip_hash = ? LIMIT 1`).get(encuestaSidebar.id, ipHash);
        yaVotoSidebar = !!v;
      }
    }
  }

  setImmediate(() => {
    try {
      const ipHash = hashIp(req);
      const origen = detectarOrigen(req);
      req.db.prepare(`INSERT INTO eventos (tipo, noticia_id, origen, user_agent, ip_hash, ruta) VALUES ('view', ?, ?, ?, ?, ?)`).run(noticia.id, origen, req.get('user-agent') || null, ipHash, req.originalUrl);
      req.db.prepare('UPDATE noticias SET views = views + 1 WHERE id = ?').run(noticia.id);
    } catch (e) { console.error('Error registrando view:', e.message); }
  });

  const url = `https://${req.hostname}/noticias/${noticia.slug}`;
  const imagen = noticia.imagen_portada_url || `https://${req.hostname}/img/og-default.jpg`;

  renderPublico(res, 'publico/nota', {
    titulo: noticia.meta_title || `${noticia.titulo} - ${req.municipio.nombre}`,
    descripcion: noticia.meta_description || noticia.bajada || '',
    noticia, relacionadas, categorias, imagen,
    encuestaEmbebida, yaVotoEmbebida, encuestaSidebar, yaVotoSidebar, masLeidas,
    canonical: url, url,
  });
});

router.get('/p/:slug', (req, res) => {
  const pagina = req.db.prepare('SELECT * FROM paginas WHERE slug = ? AND visible = 1').get(req.params.slug);
  if (!pagina) return res.status(404).render('errores/404', { titulo: 'Pagina no encontrada', layout: false });
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  renderPublico(res, 'publico/pagina', { titulo: `${pagina.titulo} - ${req.municipio.nombre}`, descripcion: pagina.meta_description || '', pagina, categorias, canonical: `https://${req.hostname}/p/${pagina.slug}`, imagen: null, noticia: null });
});

router.get('/encuestas/:slug', (req, res) => {
  const encuesta = req.db.prepare(`SELECT * FROM encuestas WHERE slug = ?`).get(req.params.slug);
  if (!encuesta || encuesta.estado === 'borrador') return res.status(404).render('errores/404', { titulo: 'Encuesta no disponible', layout: false });
  encuesta.opciones = req.db.prepare('SELECT * FROM encuesta_opciones WHERE encuesta_id = ? ORDER BY orden').all(encuesta.id);
  const ipHash = hashIp(req);
  let yaVoto = false;
  if (ipHash) { const v = req.db.prepare(`SELECT 1 FROM encuesta_votos WHERE encuesta_id = ? AND ip_hash = ? LIMIT 1`).get(encuesta.id, ipHash); yaVoto = !!v; }
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  renderPublico(res, 'publico/encuesta', { titulo: encuesta.pregunta, descripcion: encuesta.descripcion || encuesta.pregunta, encuesta, yaVoto, categorias, canonical: `https://${req.hostname}/encuestas/${encuesta.slug}`, imagen: null, noticia: null });
});

// CONTACTO (módulo formularios)
router.get('/contacto', requiereModulo('formularios'), (req, res) => {
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  renderPublico(res, 'publico/contacto', {
    titulo: `Contacto - ${req.municipio.nombre}`, descripcion: 'Comunicate con nosotros',
    categorias, enviado: false,
    canonical: `https://${req.hostname}/contacto`, imagen: null, noticia: null,
    flash: { error: req.flash('error'), success: req.flash('success') },
  });
});

router.post('/contacto', requiereModulo('formularios'), (req, res) => {
  const { tipo, nombre, email, telefono, asunto, mensaje, barrio, direccion } = req.body;
  if (!tipo || !nombre || !asunto || !mensaje) { req.flash('error', 'Faltan campos obligatorios'); return res.redirect('/contacto'); }
  if (!['reclamo', 'sugerencia', 'consulta', 'contacto'].includes(tipo)) { req.flash('error', 'Tipo inválido'); return res.redirect('/contacto'); }

  try {
    req.db.prepare(`INSERT INTO formularios (tipo, nombre, email, telefono, asunto, mensaje, barrio, direccion, ip_hash, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(tipo, nombre.trim().slice(0, 100), (email || '').trim() || null, (telefono || '').trim() || null, asunto.trim().slice(0, 200), mensaje.trim().slice(0, 2000), (barrio || '').trim() || null, (direccion || '').trim() || null, hashIp(req), req.get('user-agent') || null);
    const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
    renderPublico(res, 'publico/contacto', { titulo: `Mensaje enviado`, descripcion: 'Mensaje recibido', categorias, enviado: true, canonical: `https://${req.hostname}/contacto`, imagen: null, noticia: null, flash: { error: [], success: [] } });
  } catch (err) { req.flash('error', 'Error al enviar.'); res.redirect('/contacto'); }
});

// ============================================================
// AGENDA (módulo)
// ============================================================
router.get('/agenda', requiereModulo('agenda'), (req, res) => {
  const eventos = req.db.prepare(`
    SELECT * FROM eventos_agenda
    WHERE visible = 1 AND fecha_inicio >= datetime('now', '-1 day')
    ORDER BY fecha_inicio ASC LIMIT 50
  `).all();

  const eventosPasados = req.db.prepare(`
    SELECT * FROM eventos_agenda
    WHERE visible = 1 AND fecha_inicio < datetime('now', '-1 day')
    ORDER BY fecha_inicio DESC LIMIT 6
  `).all();

  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();

  renderPublico(res, 'publico/agenda', {
    titulo: `Agenda de eventos - ${req.municipio.nombre}`,
    descripcion: `Próximos eventos y actividades de ${req.municipio.nombre}.`,
    eventos, eventosPasados, categorias,
    canonical: `https://${req.hostname}/agenda`,
    imagen: null, noticia: null,
  });
});

router.get('/agenda/:slug', requiereModulo('agenda'), (req, res) => {
  const evento = req.db.prepare(`SELECT * FROM eventos_agenda WHERE slug = ? AND visible = 1`).get(req.params.slug);
  if (!evento) return res.status(404).render('errores/404', { titulo: 'Evento no encontrado', layout: false });

  const otrosEventos = req.db.prepare(`
    SELECT * FROM eventos_agenda
    WHERE visible = 1 AND id != ? AND fecha_inicio >= datetime('now', '-1 day')
    ORDER BY fecha_inicio ASC LIMIT 4
  `).all(evento.id);

  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  const url = `https://${req.hostname}/agenda/${evento.slug}`;

  renderPublico(res, 'publico/agenda-detalle', {
    titulo: `${evento.titulo} - ${req.municipio.nombre}`,
    descripcion: evento.descripcion || evento.titulo,
    evento, otrosEventos, categorias,
    canonical: url, url,
    imagen: evento.imagen_url || null, noticia: null,
  });
});

// ============================================================
// BOLETÍN OFICIAL (módulo)
// ============================================================
router.get('/boletin', requiereModulo('boletin'), (req, res) => {
  const tipo = req.query.tipo || 'todos';
  const año = req.query.año || 'todos';
  const busqueda = (req.query.q || '').trim();

  let where = '1=1'; const params = [];
  if (tipo !== 'todos') { where += ' AND tipo = ?'; params.push(tipo); }
  if (año !== 'todos') { where += ' AND año = ?'; params.push(parseInt(año)); }
  if (busqueda) { where += ' AND (numero LIKE ? OR asunto LIKE ? OR descripcion LIKE ?)'; params.push(`%${busqueda}%`, `%${busqueda}%`, `%${busqueda}%`); }

  const documentos = req.db.prepare(`SELECT * FROM boletin_documentos WHERE ${where} ORDER BY fecha_publicacion DESC LIMIT 100`).all(...params);
  const años = req.db.prepare(`SELECT DISTINCT año FROM boletin_documentos ORDER BY año DESC`).all().map(r => r.año);
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();

  renderPublico(res, 'publico/boletin', {
    titulo: `Boletín Oficial - ${req.municipio.nombre}`,
    descripcion: `Documentos oficiales, ordenanzas y decretos de ${req.municipio.nombre}.`,
    documentos, años, categorias,
    tipoActual: tipo, añoActual: año, busqueda,
    canonical: `https://${req.hostname}/boletin`,
    imagen: null, noticia: null,
  });
});

// SITEMAP
router.get('/sitemap.xml', (req, res) => {
  const base = `https://${req.hostname}`;
  const categorias = req.db.prepare('SELECT slug FROM categorias').all();
  const paginas = req.db.prepare('SELECT slug, updated_at FROM paginas WHERE visible = 1').all();
  const noticias = req.db.prepare(`SELECT slug, COALESCE(updated_at, publicada_at) AS lastmod FROM noticias WHERE estado = 'publicada' ORDER BY publicada_at DESC LIMIT 1000`).all();
  const encuestas = req.db.prepare(`SELECT slug, updated_at FROM encuestas WHERE estado IN ('activa', 'cerrada')`).all();

  const urls = [
    { loc: `${base}/`, priority: '1.0' },
    ...categorias.map(c => ({ loc: `${base}/categoria/${c.slug}`, priority: '0.8' })),
    ...paginas.map(p => ({ loc: `${base}/p/${p.slug}`, lastmod: p.updated_at, priority: '0.6' })),
    ...noticias.map(n => ({ loc: `${base}/noticias/${n.slug}`, lastmod: n.lastmod, priority: '0.7' })),
    ...encuestas.map(e => ({ loc: `${base}/encuestas/${e.slug}`, lastmod: e.updated_at, priority: '0.6' })),
  ];

  if (moduloActivo(req.db, 'formularios')) urls.push({ loc: `${base}/contacto`, priority: '0.9' });

  if (moduloActivo(req.db, 'agenda')) {
    urls.push({ loc: `${base}/agenda`, priority: '0.8' });
    const eventos = req.db.prepare(`SELECT slug, updated_at FROM eventos_agenda WHERE visible = 1`).all();
    eventos.forEach(e => urls.push({ loc: `${base}/agenda/${e.slug}`, lastmod: e.updated_at, priority: '0.6' }));
  }

  if (moduloActivo(req.db, 'boletin')) urls.push({ loc: `${base}/boletin`, priority: '0.7' });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${new Date(u.lastmod).toISOString().slice(0,10)}</lastmod>` : ''}<priority>${u.priority}</priority></url>`).join('\n')}
</urlset>`;
  res.type('application/xml').send(xml);
});

router.get('/robots.txt', (req, res) => {
  const base = `https://${req.hostname}`;
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /auth\nDisallow: /api\nDisallow: /super\n\nSitemap: ${base}/sitemap.xml\n`);
});

function detectarOrigen(req) {
  const ref = (req.get('referer') || '').toLowerCase();
  if (!ref) return 'directo';
  if (ref.includes('whatsapp') || ref.includes('wa.me')) return 'whatsapp';
  if (ref.includes('facebook') || ref.includes('fb.com')) return 'facebook';
  if (ref.includes('instagram')) return 'instagram';
  if (ref.includes('twitter') || ref.includes('t.co') || ref.includes('x.com')) return 'twitter';
  if (ref.includes('google')) return 'google';
  if (ref.includes(req.hostname)) return 'interno';
  return 'otro';
}

module.exports = router;
