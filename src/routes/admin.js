const express = require('express');
const slugify = require('slugify');
const { autenticar } = require('../middleware/auth');
const { requiereModulo, listarModulos } = require('../middleware/modulos');
const router = express.Router();

function renderAdmin(res, vista, datos = {}) {
  res.render(vista, { ...datos, layout: 'layouts/admin' });
}

// LOGIN (sin layout)
router.get('/login', (req, res) => {
  if (req.session.usuario) return res.redirect('/admin');
  res.render('admin/login', { titulo: `Ingresar - ${req.municipio.nombre}`, layout: false });
});

router.use(autenticar);

router.use((req, res, next) => {
  res.locals.modulos = listarModulos(req.db);
  res.locals.modulosActivos = res.locals.modulos.filter(m => m.activo === 1);
  next();
});

// ============================================================
// DASHBOARD
// ============================================================
router.get('/', (req, res) => {
  const db = req.db;
  const dias = parseInt(req.query.dias) || 30;

  const stats = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM eventos WHERE tipo = 'view' AND created_at >= datetime('now', ?)) AS lecturas,
      (SELECT COUNT(*) FROM noticias WHERE estado = 'publicada' AND publicada_at >= datetime('now', ?)) AS notas_publicadas,
      (SELECT COUNT(*) FROM eventos WHERE tipo = 'share' AND created_at >= datetime('now', ?)) AS shares,
      (SELECT COUNT(DISTINCT ip_hash) FROM eventos WHERE tipo = 'view' AND created_at >= datetime('now', ?)) AS lectores_unicos
  `).get(`-${dias} days`, `-${dias} days`, `-${dias} days`, `-${dias} days`);

  const lecturasPorDia = db.prepare(`
    SELECT date(created_at) AS dia, COUNT(*) AS total FROM eventos
    WHERE tipo = 'view' AND created_at >= datetime('now', ?)
    GROUP BY dia ORDER BY dia ASC
  `).all(`-${dias} days`);

  const topNotas = db.prepare(`
    SELECT n.id, n.titulo, n.slug, n.publicada_at, COUNT(e.id) AS lecturas
    FROM noticias n
    LEFT JOIN eventos e ON e.noticia_id = n.id AND e.tipo = 'view' AND e.created_at >= datetime('now', ?)
    WHERE n.estado = 'publicada'
    GROUP BY n.id ORDER BY lecturas DESC LIMIT 5
  `).all(`-${dias} days`);

  const porCategoria = db.prepare(`
    SELECT c.nombre, c.color, COUNT(e.id) AS lecturas
    FROM categorias c
    LEFT JOIN noticias n ON n.categoria_id = c.id
    LEFT JOIN eventos e ON e.noticia_id = n.id AND e.tipo = 'view' AND e.created_at >= datetime('now', ?)
    GROUP BY c.id ORDER BY lecturas DESC
  `).all(`-${dias} days`);

  const porOrigen = db.prepare(`
    SELECT COALESCE(origen, 'directo') AS origen, COUNT(*) AS total FROM eventos
    WHERE tipo = 'view' AND created_at >= datetime('now', ?)
    GROUP BY origen ORDER BY total DESC
  `).all(`-${dias} days`);

  renderAdmin(res, 'admin/dashboard', {
    titulo: `Dashboard - ${req.municipio.nombre}`,
    stats, lecturasPorDia, topNotas, porCategoria, porOrigen, dias,
  });
});

// ============================================================
// CONFIGURACIÓN
// ============================================================
router.get('/configuracion', (req, res) => {
  renderAdmin(res, 'admin/configuracion', { titulo: `Configuración - ${req.municipio.nombre}` });
});

router.post('/configuracion', (req, res) => {
  const {
    nombre, tipo_portal, slogan, provincia, meta_descripcion,
    logo_url, color_principal, direccion, telefono, email,
    responsable_nombre, responsable_cargo, responsable_foto_url,
    facebook_url, instagram_url, twitter_url, youtube_url, tiktok_url, whatsapp_numero,
    footer_texto, google_analytics_id, sitio_anterior_url, email_notificaciones,
  } = req.body;

  if (!nombre || !nombre.trim()) {
    req.flash('error', 'El nombre es obligatorio');
    return res.redirect('/admin/configuracion');
  }

  try {
    req.db.prepare(`
      UPDATE municipio SET
        nombre = ?, tipo_portal = ?, slogan = ?, provincia = ?, meta_descripcion = ?,
        logo_url = ?, color_principal = ?, direccion = ?, telefono = ?, email = ?,
        responsable_nombre = ?, responsable_cargo = ?, responsable_foto_url = ?,
        facebook_url = ?, instagram_url = ?, twitter_url = ?, youtube_url = ?,
        tiktok_url = ?, whatsapp_numero = ?, footer_texto = ?, google_analytics_id = ?,
        sitio_anterior_url = ?, email_notificaciones = ?
      WHERE id = 1
    `).run(
      nombre.trim(), tipo_portal || 'municipio',
      (slogan || '').trim() || null, (provincia || '').trim() || null,
      (meta_descripcion || '').trim() || null,
      (logo_url || '').trim() || null, (color_principal || '#0F6E56').trim(),
      (direccion || '').trim() || null, (telefono || '').trim() || null, (email || '').trim() || null,
      (responsable_nombre || '').trim() || null, (responsable_cargo || '').trim() || null,
      (responsable_foto_url || '').trim() || null,
      (facebook_url || '').trim() || null, (instagram_url || '').trim() || null,
      (twitter_url || '').trim() || null, (youtube_url || '').trim() || null,
      (tiktok_url || '').trim() || null, (whatsapp_numero || '').trim() || null,
      (footer_texto || '').trim() || null, (google_analytics_id || '').trim() || null,
      (sitio_anterior_url || '').trim() || null, (email_notificaciones || '').trim() || null,
    );
    req.flash('success', 'Configuración guardada correctamente');
    res.redirect('/admin/configuracion');
  } catch (err) {
    req.flash('error', 'Error: ' + err.message);
    res.redirect('/admin/configuracion');
  }
});

// ============================================================
// NOTICIAS (igual que antes)
// ============================================================
router.get('/noticias', (req, res) => {
  const estado = req.query.estado || 'todas';
  const busqueda = (req.query.q || '').trim();
  let where = '1=1'; const params = [];
  if (estado !== 'todas') { where += ' AND n.estado = ?'; params.push(estado); }
  if (busqueda) { where += ' AND (n.titulo LIKE ? OR n.bajada LIKE ?)'; params.push(`%${busqueda}%`, `%${busqueda}%`); }

  const noticias = req.db.prepare(`
    SELECT n.*, c.nombre AS categoria_nombre, c.color AS categoria_color, u.nombre AS autor_nombre
    FROM noticias n LEFT JOIN categorias c ON c.id = n.categoria_id LEFT JOIN usuarios u ON u.id = n.autor_id
    WHERE ${where} ORDER BY COALESCE(n.publicada_at, n.created_at) DESC LIMIT 100
  `).all(...params);

  const contadores = req.db.prepare(`SELECT estado, COUNT(*) AS total FROM noticias GROUP BY estado`).all().reduce((acc, row) => { acc[row.estado] = row.total; return acc; }, { borrador: 0, publicada: 0, programada: 0, archivada: 0 });
  contadores.todas = Object.values(contadores).reduce((a, b) => a + b, 0);

  renderAdmin(res, 'admin/noticias-listado', { titulo: `Noticias`, noticias, contadores, estadoActual: estado, busqueda });
});

router.get('/noticias/nueva', (req, res) => {
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  const encuestas = req.db.prepare(`SELECT id, pregunta FROM encuestas WHERE estado IN ('activa', 'cerrada') ORDER BY created_at DESC`).all();
  renderAdmin(res, 'admin/noticia-form', { titulo: `Nueva nota`, noticia: null, categorias, encuestas, accion: '/admin/noticias' });
});

router.post('/noticias', (req, res) => {
  const { titulo, bajada, contenido, categoria_id, imagen_portada_url, imagen_portada_alt, estado, destacada, encuesta_id, meta_title, meta_description } = req.body;
  if (!titulo || !contenido) { req.flash('error', 'Título y contenido obligatorios'); return res.redirect('/admin/noticias/nueva'); }

  let slug = slugify(titulo, { lower: true, strict: true }).slice(0, 80);
  let slugFinal = slug; let intento = 1;
  while (req.db.prepare('SELECT id FROM noticias WHERE slug = ?').get(slugFinal)) slugFinal = `${slug}-${intento++}`;

  const publicadaAt = estado === 'publicada' ? new Date().toISOString() : null;
  const result = req.db.prepare(`INSERT INTO noticias (titulo, slug, bajada, contenido, categoria_id, imagen_portada_url, imagen_portada_alt, estado, destacada, encuesta_id, meta_title, meta_description, autor_id, publicada_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(titulo.trim(), slugFinal, (bajada || '').trim(), contenido, categoria_id || null, imagen_portada_url || null, imagen_portada_alt || null, estado || 'borrador', destacada === 'on' ? 1 : 0, encuesta_id || null, (meta_title || '').trim(), (meta_description || '').trim(), req.session.usuario.id, publicadaAt);

  req.flash('success', estado === 'publicada' ? 'Nota publicada' : 'Borrador guardado');
  res.redirect(`/admin/noticias/${result.lastInsertRowid}/editar`);
});

router.get('/noticias/:id/editar', (req, res) => {
  const noticia = req.db.prepare('SELECT * FROM noticias WHERE id = ?').get(req.params.id);
  if (!noticia) { req.flash('error', 'No existe'); return res.redirect('/admin/noticias'); }
  const categorias = req.db.prepare('SELECT * FROM categorias ORDER BY orden').all();
  const encuestas = req.db.prepare(`SELECT id, pregunta FROM encuestas WHERE estado IN ('activa', 'cerrada') ORDER BY created_at DESC`).all();
  renderAdmin(res, 'admin/noticia-form', { titulo: `Editar`, noticia, categorias, encuestas, accion: `/admin/noticias/${noticia.id}?_method=PUT` });
});

router.put('/noticias/:id', (req, res) => {
  const { titulo, bajada, contenido, categoria_id, imagen_portada_url, imagen_portada_alt, estado, destacada, encuesta_id, meta_title, meta_description } = req.body;
  const noticia = req.db.prepare('SELECT * FROM noticias WHERE id = ?').get(req.params.id);
  if (!noticia) { req.flash('error', 'No existe'); return res.redirect('/admin/noticias'); }
  let publicadaAt = noticia.publicada_at;
  if (estado === 'publicada' && !publicadaAt) publicadaAt = new Date().toISOString();

  req.db.prepare(`UPDATE noticias SET titulo = ?, bajada = ?, contenido = ?, categoria_id = ?, imagen_portada_url = ?, imagen_portada_alt = ?, estado = ?, destacada = ?, encuesta_id = ?, meta_title = ?, meta_description = ?, publicada_at = ? WHERE id = ?`).run(titulo.trim(), (bajada || '').trim(), contenido, categoria_id || null, imagen_portada_url || null, imagen_portada_alt || null, estado || 'borrador', destacada === 'on' ? 1 : 0, encuesta_id || null, (meta_title || '').trim(), (meta_description || '').trim(), publicadaAt, req.params.id);

  req.flash('success', 'Nota actualizada');
  res.redirect(`/admin/noticias/${req.params.id}/editar`);
});

router.delete('/noticias/:id', (req, res) => {
  req.db.prepare('DELETE FROM noticias WHERE id = ?').run(req.params.id);
  req.flash('success', 'Nota eliminada');
  res.redirect('/admin/noticias');
});

// ============================================================
// ENCUESTAS (igual que antes)
// ============================================================
router.get('/encuestas', (req, res) => {
  const estado = req.query.estado || 'todas';
  let where = '1=1'; const params = [];
  if (estado !== 'todas') { where += ' AND estado = ?'; params.push(estado); }
  const encuestas = req.db.prepare(`SELECT e.*, (SELECT COUNT(*) FROM encuesta_opciones WHERE encuesta_id = e.id) AS num_opciones FROM encuestas e WHERE ${where} ORDER BY e.created_at DESC LIMIT 100`).all(...params);
  const contadores = req.db.prepare(`SELECT estado, COUNT(*) AS total FROM encuestas GROUP BY estado`).all().reduce((acc, row) => { acc[row.estado] = row.total; return acc; }, { borrador: 0, activa: 0, cerrada: 0 });
  contadores.todas = Object.values(contadores).reduce((a, b) => a + b, 0);
  renderAdmin(res, 'admin/encuestas-listado', { titulo: 'Encuestas', encuestas, contadores, estadoActual: estado });
});

router.get('/encuestas/nueva', (req, res) => {
  renderAdmin(res, 'admin/encuesta-form', { titulo: 'Nueva encuesta', encuesta: null, opciones: [], accion: '/admin/encuestas' });
});

router.post('/encuestas', (req, res) => {
  const { pregunta, descripcion, tipo, mostrar_resultados, estado, destacada, fecha_inicio, fecha_fin, opciones } = req.body;
  if (!pregunta || !pregunta.trim()) { req.flash('error', 'La pregunta es obligatoria'); return res.redirect('/admin/encuestas/nueva'); }
  const opcionesLimpias = (Array.isArray(opciones) ? opciones : [opciones]).map(o => (o || '').trim()).filter(o => o.length > 0);
  if (opcionesLimpias.length < 2) { req.flash('error', 'Se requieren al menos 2 opciones'); return res.redirect('/admin/encuestas/nueva'); }

  let slug = slugify(pregunta, { lower: true, strict: true }).slice(0, 80);
  let slugFinal = slug; let intento = 1;
  while (req.db.prepare('SELECT id FROM encuestas WHERE slug = ?').get(slugFinal)) slugFinal = `${slug}-${intento++}`;

  try {
    const result = req.db.prepare(`INSERT INTO encuestas (pregunta, descripcion, slug, estado, tipo, mostrar_resultados, destacada, fecha_inicio, fecha_fin, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(pregunta.trim(), (descripcion || '').trim() || null, slugFinal, estado || 'borrador', tipo || 'unica', mostrar_resultados || 'despues_votar', destacada === 'on' ? 1 : 0, fecha_inicio || null, fecha_fin || null, req.session.usuario.id);
    const insertOpcion = req.db.prepare(`INSERT INTO encuesta_opciones (encuesta_id, texto, orden) VALUES (?, ?, ?)`);
    opcionesLimpias.forEach((texto, i) => insertOpcion.run(result.lastInsertRowid, texto, i));
    req.flash('success', 'Encuesta creada');
    res.redirect(`/admin/encuestas/${result.lastInsertRowid}/editar`);
  } catch (err) { req.flash('error', 'Error: ' + err.message); res.redirect('/admin/encuestas/nueva'); }
});

router.get('/encuestas/:id/editar', (req, res) => {
  const encuesta = req.db.prepare('SELECT * FROM encuestas WHERE id = ?').get(req.params.id);
  if (!encuesta) { req.flash('error', 'No existe'); return res.redirect('/admin/encuestas'); }
  const opciones = req.db.prepare('SELECT * FROM encuesta_opciones WHERE encuesta_id = ? ORDER BY orden').all(encuesta.id);
  renderAdmin(res, 'admin/encuesta-form', { titulo: `Editar encuesta`, encuesta, opciones, accion: `/admin/encuestas/${encuesta.id}?_method=PUT` });
});

router.put('/encuestas/:id', (req, res) => {
  const { pregunta, descripcion, tipo, mostrar_resultados, estado, destacada, fecha_inicio, fecha_fin, opciones, opciones_ids } = req.body;
  const encuesta = req.db.prepare('SELECT * FROM encuestas WHERE id = ?').get(req.params.id);
  if (!encuesta) { req.flash('error', 'No existe'); return res.redirect('/admin/encuestas'); }
  try {
    req.db.prepare(`UPDATE encuestas SET pregunta = ?, descripcion = ?, estado = ?, tipo = ?, mostrar_resultados = ?, destacada = ?, fecha_inicio = ?, fecha_fin = ? WHERE id = ?`).run(pregunta.trim(), (descripcion || '').trim() || null, estado || 'borrador', tipo || 'unica', mostrar_resultados || 'despues_votar', destacada === 'on' ? 1 : 0, fecha_inicio || null, fecha_fin || null, encuesta.id);
    const opcArr = Array.isArray(opciones) ? opciones : [opciones];
    const idsArr = Array.isArray(opciones_ids) ? opciones_ids : [opciones_ids];
    const idsRecibidos = idsArr.filter(id => id && id !== '').map(id => parseInt(id));
    if (idsRecibidos.length > 0) {
      const placeholders = idsRecibidos.map(() => '?').join(',');
      req.db.prepare(`DELETE FROM encuesta_opciones WHERE encuesta_id = ? AND id NOT IN (${placeholders}) AND votos = 0`).run(encuesta.id, ...idsRecibidos);
    } else {
      req.db.prepare(`DELETE FROM encuesta_opciones WHERE encuesta_id = ? AND votos = 0`).run(encuesta.id);
    }
    const updateOpc = req.db.prepare('UPDATE encuesta_opciones SET texto = ?, orden = ? WHERE id = ?');
    const insertOpc = req.db.prepare('INSERT INTO encuesta_opciones (encuesta_id, texto, orden) VALUES (?, ?, ?)');
    for (let i = 0; i < opcArr.length; i++) {
      const texto = (opcArr[i] || '').trim();
      if (!texto) continue;
      const id = idsArr[i];
      if (id && id !== '') updateOpc.run(texto, i, parseInt(id));
      else insertOpc.run(encuesta.id, texto, i);
    }
    req.flash('success', 'Encuesta actualizada');
    res.redirect(`/admin/encuestas/${encuesta.id}/editar`);
  } catch (err) { req.flash('error', 'Error: ' + err.message); res.redirect(`/admin/encuestas/${encuesta.id}/editar`); }
});

router.get('/encuestas/:id/resultados', (req, res) => {
  const encuesta = req.db.prepare('SELECT * FROM encuestas WHERE id = ?').get(req.params.id);
  if (!encuesta) { req.flash('error', 'No existe'); return res.redirect('/admin/encuestas'); }
  const opciones = req.db.prepare(`SELECT * FROM encuesta_opciones WHERE encuesta_id = ? ORDER BY votos DESC, orden ASC`).all(encuesta.id);
  const total = opciones.reduce((s, o) => s + o.votos, 0);
  const votosPorDia = req.db.prepare(`SELECT date(created_at) AS dia, COUNT(*) AS total FROM encuesta_votos WHERE encuesta_id = ? GROUP BY dia ORDER BY dia ASC`).all(encuesta.id);
  renderAdmin(res, 'admin/encuesta-resultados', { titulo: 'Resultados', encuesta, opciones, total, votosPorDia });
});

router.post('/encuestas/:id/estado', (req, res) => {
  const { estado } = req.body;
  if (!['borrador', 'activa', 'cerrada'].includes(estado)) { req.flash('error', 'Estado inválido'); return res.redirect('/admin/encuestas'); }
  req.db.prepare('UPDATE encuestas SET estado = ? WHERE id = ?').run(estado, req.params.id);
  req.flash('success', 'Estado actualizado');
  res.redirect('/admin/encuestas');
});

router.delete('/encuestas/:id', (req, res) => {
  req.db.prepare('DELETE FROM encuestas WHERE id = ?').run(req.params.id);
  req.flash('success', 'Encuesta eliminada');
  res.redirect('/admin/encuestas');
});

// ============================================================
// FORMULARIOS (módulo)
// ============================================================
router.use('/formularios', requiereModulo('formularios'));

router.get('/formularios', (req, res) => {
  const estado = req.query.estado || 'todas';
  let where = '1=1'; const params = [];
  if (estado !== 'todas') { where += ' AND estado = ?'; params.push(estado); }
  const formularios = req.db.prepare(`SELECT * FROM formularios WHERE ${where} ORDER BY created_at DESC LIMIT 100`).all(...params);
  const contadores = req.db.prepare(`SELECT estado, COUNT(*) AS total FROM formularios GROUP BY estado`).all().reduce((acc, row) => { acc[row.estado] = row.total; return acc; }, { nuevo: 0, leido: 0, respondido: 0, archivado: 0 });
  contadores.todas = Object.values(contadores).reduce((a, b) => a + b, 0);
  renderAdmin(res, 'admin/formularios-listado', { titulo: 'Mensajes', formularios, contadores, estadoActual: estado });
});

router.get('/formularios/:id', (req, res) => {
  const formulario = req.db.prepare('SELECT * FROM formularios WHERE id = ?').get(req.params.id);
  if (!formulario) { req.flash('error', 'No existe'); return res.redirect('/admin/formularios'); }
  if (formulario.estado === 'nuevo') {
    req.db.prepare(`UPDATE formularios SET estado = 'leido' WHERE id = ?`).run(formulario.id);
    formulario.estado = 'leido';
  }
  renderAdmin(res, 'admin/formulario-detalle', { titulo: formulario.asunto, formulario });
});

router.put('/formularios/:id/estado', (req, res) => {
  const { estado } = req.body;
  if (!['nuevo', 'leido', 'respondido', 'archivado'].includes(estado)) { req.flash('error', 'Estado inválido'); return res.redirect(`/admin/formularios/${req.params.id}`); }
  let sql = 'UPDATE formularios SET estado = ?'; const params = [estado];
  if (estado === 'respondido') { sql += ', respondido_at = CURRENT_TIMESTAMP, respondido_by = ?'; params.push(req.session.usuario.id); }
  sql += ' WHERE id = ?'; params.push(req.params.id);
  req.db.prepare(sql).run(...params);
  req.flash('success', 'Estado actualizado');
  res.redirect(`/admin/formularios/${req.params.id}`);
});

router.put('/formularios/:id/notas', (req, res) => {
  req.db.prepare('UPDATE formularios SET notas_internas = ? WHERE id = ?').run((req.body.notas_internas || '').trim() || null, req.params.id);
  req.flash('success', 'Nota guardada');
  res.redirect(`/admin/formularios/${req.params.id}`);
});

router.delete('/formularios/:id', (req, res) => {
  req.db.prepare('DELETE FROM formularios WHERE id = ?').run(req.params.id);
  req.flash('success', 'Mensaje eliminado');
  res.redirect('/admin/formularios');
});

// ============================================================
// AGENDA (módulo)
// ============================================================
router.use('/agenda', requiereModulo('agenda'));

router.get('/agenda', (req, res) => {
  const filtro = req.query.filtro || 'proximos';
  let where = '1=1';
  if (filtro === 'proximos') where += ` AND fecha_inicio >= datetime('now', '-1 day')`;
  if (filtro === 'pasados') where += ` AND fecha_inicio < datetime('now', '-1 day')`;
  const orden = filtro === 'pasados' ? 'DESC' : 'ASC';

  const eventos = req.db.prepare(`SELECT * FROM eventos_agenda WHERE ${where} ORDER BY fecha_inicio ${orden} LIMIT 100`).all();

  const contadores = {
    proximos: req.db.prepare(`SELECT COUNT(*) AS c FROM eventos_agenda WHERE fecha_inicio >= datetime('now', '-1 day')`).get().c,
    pasados: req.db.prepare(`SELECT COUNT(*) AS c FROM eventos_agenda WHERE fecha_inicio < datetime('now', '-1 day')`).get().c,
  };
  contadores.todos = contadores.proximos + contadores.pasados;

  renderAdmin(res, 'admin/agenda-listado', { titulo: 'Agenda', eventos, contadores, filtroActual: filtro });
});

router.get('/agenda/nuevo', (req, res) => {
  renderAdmin(res, 'admin/agenda-form', { titulo: 'Nuevo evento', evento: null, accion: '/admin/agenda' });
});

router.post('/agenda', (req, res) => {
  const { titulo, descripcion, fecha_inicio, fecha_fin, ubicacion, tipo, imagen_url, imagen_alt, destacado, visible } = req.body;
  if (!titulo || !fecha_inicio) { req.flash('error', 'Título y fecha son obligatorios'); return res.redirect('/admin/agenda/nuevo'); }

  let slug = slugify(titulo, { lower: true, strict: true }).slice(0, 80);
  let slugFinal = slug; let intento = 1;
  while (req.db.prepare('SELECT id FROM eventos_agenda WHERE slug = ?').get(slugFinal)) slugFinal = `${slug}-${intento++}`;

  try {
    const result = req.db.prepare(`
      INSERT INTO eventos_agenda (titulo, slug, descripcion, fecha_inicio, fecha_fin, ubicacion, tipo, imagen_url, imagen_alt, destacado, visible, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      titulo.trim(), slugFinal, (descripcion || '').trim() || null,
      fecha_inicio, fecha_fin || null, (ubicacion || '').trim() || null,
      tipo || 'evento', imagen_url || null, (imagen_alt || '').trim() || null,
      destacado === 'on' ? 1 : 0, visible === 'on' ? 1 : 0,
      req.session.usuario.id
    );
    req.flash('success', 'Evento creado');
    res.redirect(`/admin/agenda/${result.lastInsertRowid}/editar`);
  } catch (err) { req.flash('error', 'Error: ' + err.message); res.redirect('/admin/agenda/nuevo'); }
});

router.get('/agenda/:id/editar', (req, res) => {
  const evento = req.db.prepare('SELECT * FROM eventos_agenda WHERE id = ?').get(req.params.id);
  if (!evento) { req.flash('error', 'No existe'); return res.redirect('/admin/agenda'); }
  renderAdmin(res, 'admin/agenda-form', { titulo: 'Editar evento', evento, accion: `/admin/agenda/${evento.id}?_method=PUT` });
});

router.put('/agenda/:id', (req, res) => {
  const { titulo, descripcion, fecha_inicio, fecha_fin, ubicacion, tipo, imagen_url, imagen_alt, destacado, visible } = req.body;
  const evento = req.db.prepare('SELECT * FROM eventos_agenda WHERE id = ?').get(req.params.id);
  if (!evento) { req.flash('error', 'No existe'); return res.redirect('/admin/agenda'); }

  req.db.prepare(`
    UPDATE eventos_agenda SET titulo = ?, descripcion = ?, fecha_inicio = ?, fecha_fin = ?, ubicacion = ?, tipo = ?, imagen_url = ?, imagen_alt = ?, destacado = ?, visible = ?
    WHERE id = ?
  `).run(
    titulo.trim(), (descripcion || '').trim() || null,
    fecha_inicio, fecha_fin || null, (ubicacion || '').trim() || null,
    tipo || 'evento', imagen_url || null, (imagen_alt || '').trim() || null,
    destacado === 'on' ? 1 : 0, visible === 'on' ? 1 : 0,
    req.params.id
  );

  req.flash('success', 'Evento actualizado');
  res.redirect(`/admin/agenda/${req.params.id}/editar`);
});

router.delete('/agenda/:id', (req, res) => {
  req.db.prepare('DELETE FROM eventos_agenda WHERE id = ?').run(req.params.id);
  req.flash('success', 'Evento eliminado');
  res.redirect('/admin/agenda');
});

// ============================================================
// BOLETÍN OFICIAL (módulo)
// ============================================================
router.use('/boletin', requiereModulo('boletin'));

router.get('/boletin', (req, res) => {
  const tipo = req.query.tipo || 'todos';
  const año = req.query.año || 'todos';
  const busqueda = (req.query.q || '').trim();

  let where = '1=1'; const params = [];
  if (tipo !== 'todos') { where += ' AND tipo = ?'; params.push(tipo); }
  if (año !== 'todos') { where += ' AND año = ?'; params.push(parseInt(año)); }
  if (busqueda) { where += ' AND (numero LIKE ? OR asunto LIKE ? OR descripcion LIKE ?)'; params.push(`%${busqueda}%`, `%${busqueda}%`, `%${busqueda}%`); }

  const documentos = req.db.prepare(`SELECT * FROM boletin_documentos WHERE ${where} ORDER BY fecha_publicacion DESC LIMIT 200`).all(...params);

  const años = req.db.prepare(`SELECT DISTINCT año FROM boletin_documentos ORDER BY año DESC`).all().map(r => r.año);

  const contadores = req.db.prepare(`SELECT tipo, COUNT(*) AS c FROM boletin_documentos GROUP BY tipo`).all().reduce((acc, row) => { acc[row.tipo] = row.c; return acc; }, { ordenanza: 0, decreto: 0, resolucion: 0, convocatoria: 0, licitacion: 0 });
  contadores.todos = Object.values(contadores).reduce((a, b) => a + b, 0);

  renderAdmin(res, 'admin/boletin-listado', { titulo: 'Boletín oficial', documentos, contadores, tipoActual: tipo, añoActual: año, busqueda, años });
});

router.get('/boletin/nuevo', (req, res) => {
  renderAdmin(res, 'admin/boletin-form', { titulo: 'Nuevo documento', documento: null, accion: '/admin/boletin' });
});

router.post('/boletin', (req, res) => {
  const { tipo, numero, año, asunto, descripcion, fecha_publicacion, archivo_url, archivo_nombre, archivo_tamaño, estado, categoria } = req.body;

  if (!tipo || !numero || !año || !asunto || !fecha_publicacion || !archivo_url) {
    req.flash('error', 'Tipo, número, año, asunto, fecha y archivo son obligatorios');
    return res.redirect('/admin/boletin/nuevo');
  }

  try {
    const result = req.db.prepare(`
      INSERT INTO boletin_documentos (tipo, numero, año, asunto, descripcion, fecha_publicacion, archivo_url, archivo_nombre, archivo_tamaño, estado, categoria, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      tipo, numero.trim(), parseInt(año), asunto.trim(),
      (descripcion || '').trim() || null, fecha_publicacion,
      archivo_url, (archivo_nombre || '').trim() || null,
      archivo_tamaño ? parseInt(archivo_tamaño) : null,
      estado || 'vigente', (categoria || '').trim() || null,
      req.session.usuario.id
    );
    req.flash('success', 'Documento publicado');
    res.redirect(`/admin/boletin/${result.lastInsertRowid}/editar`);
  } catch (err) { req.flash('error', 'Error: ' + err.message); res.redirect('/admin/boletin/nuevo'); }
});

router.get('/boletin/:id/editar', (req, res) => {
  const documento = req.db.prepare('SELECT * FROM boletin_documentos WHERE id = ?').get(req.params.id);
  if (!documento) { req.flash('error', 'No existe'); return res.redirect('/admin/boletin'); }
  renderAdmin(res, 'admin/boletin-form', { titulo: 'Editar documento', documento, accion: `/admin/boletin/${documento.id}?_method=PUT` });
});

router.put('/boletin/:id', (req, res) => {
  const { tipo, numero, año, asunto, descripcion, fecha_publicacion, archivo_url, archivo_nombre, archivo_tamaño, estado, categoria } = req.body;
  const documento = req.db.prepare('SELECT * FROM boletin_documentos WHERE id = ?').get(req.params.id);
  if (!documento) { req.flash('error', 'No existe'); return res.redirect('/admin/boletin'); }

  req.db.prepare(`
    UPDATE boletin_documentos SET tipo = ?, numero = ?, año = ?, asunto = ?, descripcion = ?, fecha_publicacion = ?, archivo_url = ?, archivo_nombre = ?, archivo_tamaño = ?, estado = ?, categoria = ?
    WHERE id = ?
  `).run(
    tipo, numero.trim(), parseInt(año), asunto.trim(),
    (descripcion || '').trim() || null, fecha_publicacion,
    archivo_url, (archivo_nombre || '').trim() || null,
    archivo_tamaño ? parseInt(archivo_tamaño) : documento.archivo_tamaño,
    estado || 'vigente', (categoria || '').trim() || null,
    req.params.id
  );

  req.flash('success', 'Documento actualizado');
  res.redirect(`/admin/boletin/${req.params.id}/editar`);
});

router.delete('/boletin/:id', (req, res) => {
  req.db.prepare('DELETE FROM boletin_documentos WHERE id = ?').run(req.params.id);
  req.flash('success', 'Documento eliminado');
  res.redirect('/admin/boletin');
});

module.exports = router;
