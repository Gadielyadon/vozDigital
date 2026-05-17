const express = require('express');
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const router = express.Router();

// Configurar Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Multer en memoria (no guarda en disco)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

// ============================================================
// UPLOAD IMAGEN (existente)
// ============================================================
router.post('/upload', upload.single('imagen'), async (req, res) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME) {
    return res.status(500).json({ error: 'Cloudinary no configurado' });
  }
  if (!req.file) return res.status(400).json({ error: 'No se recibió ninguna imagen' });

  try {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `diario-municipal/${req.municipio.slug}`,
          resource_type: 'image',
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      stream.end(req.file.buffer);
    });
    res.json({ url: result.secure_url, public_id: result.public_id });
  } catch (err) {
    console.error('Error subiendo imagen:', err);
    res.status(500).json({ error: 'Error al subir imagen: ' + err.message });
  }
});

// ============================================================
// UPLOAD PDF (boletín oficial)
// ============================================================
router.post('/upload-pdf', upload.single('pdf'), async (req, res) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME) {
    return res.status(500).json({ error: 'Cloudinary no configurado' });
  }
  if (!req.file) return res.status(400).json({ error: 'No se recibió ningún archivo' });

  // Validar que sea PDF
  if (req.file.mimetype !== 'application/pdf') {
    return res.status(400).json({ error: 'El archivo debe ser un PDF' });
  }

  try {
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `diario-municipal/${req.municipio.slug}/boletin`,
          resource_type: 'raw', // Para PDFs y otros archivos
          format: 'pdf',
          public_id: `${Date.now()}-${req.file.originalname.replace(/\.pdf$/i, '').replace(/[^a-z0-9-]/gi, '_').slice(0, 50)}`,
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      );
      stream.end(req.file.buffer);
    });
    res.json({
      url: result.secure_url,
      public_id: result.public_id,
      nombre: req.file.originalname,
      tamaño: req.file.size,
    });
  } catch (err) {
    console.error('Error subiendo PDF:', err);
    res.status(500).json({ error: 'Error al subir PDF: ' + err.message });
  }
});

// ============================================================
// VOTAR ENCUESTA (existente)
// ============================================================
const crypto = require('crypto');
function hashIp(req) {
  return req.ip ? crypto.createHash('sha256').update(req.ip + 'salt').digest('hex').slice(0, 16) : null;
}

router.post('/encuestas/:id/votar', (req, res) => {
  const encuestaId = parseInt(req.params.id);
  const { opciones } = req.body;
  if (!Array.isArray(opciones) || opciones.length === 0) return res.status(400).json({ error: 'Tenés que elegir al menos una opción' });

  const encuesta = req.db.prepare('SELECT * FROM encuestas WHERE id = ?').get(encuestaId);
  if (!encuesta) return res.status(404).json({ error: 'Encuesta no encontrada' });
  if (encuesta.estado !== 'activa') return res.status(400).json({ error: 'La encuesta no está activa' });
  if (encuesta.tipo === 'unica' && opciones.length > 1) return res.status(400).json({ error: 'Solo se puede elegir una opción' });

  const ipHash = hashIp(req);
  if (ipHash) {
    const yaVoto = req.db.prepare(`SELECT 1 FROM encuesta_votos WHERE encuesta_id = ? AND ip_hash = ? LIMIT 1`).get(encuestaId, ipHash);
    if (yaVoto) return res.status(400).json({ error: 'Ya votaste en esta encuesta' });
  }

  const opcionesValidas = req.db.prepare(`SELECT id FROM encuesta_opciones WHERE encuesta_id = ?`).all(encuestaId).map(o => o.id);
  const opcionesElegidas = opciones.filter(o => opcionesValidas.includes(parseInt(o))).map(o => parseInt(o));
  if (opcionesElegidas.length === 0) return res.status(400).json({ error: 'Opciones inválidas' });

  const insertVoto = req.db.prepare(`INSERT INTO encuesta_votos (encuesta_id, opcion_id, ip_hash, user_agent) VALUES (?, ?, ?, ?)`);
  const updateVotantes = req.db.prepare(`UPDATE encuestas SET total_votantes = total_votantes + 1 WHERE id = ?`);

  const transaction = req.db.transaction(() => {
    opcionesElegidas.forEach(opId => insertVoto.run(encuestaId, opId, ipHash, req.get('user-agent') || null));
    updateVotantes.run(encuestaId);
  });
  transaction();

  const opcionesActualizadas = req.db.prepare(`SELECT id, texto, votos FROM encuesta_opciones WHERE encuesta_id = ? ORDER BY orden`).all(encuestaId);
  const total = opcionesActualizadas.reduce((s, o) => s + o.votos, 0);

  res.json({
    ok: true,
    opciones: opcionesActualizadas.map(o => ({
      id: o.id, texto: o.texto, votos: o.votos,
      porcentaje: total > 0 ? Math.round(o.votos * 100 / total) : 0,
    })),
  });
});

// ============================================================
// SHARE TRACKING
// ============================================================
router.post('/share', (req, res) => {
  const { noticia_id, plataforma } = req.body;
  if (!noticia_id) return res.status(400).json({ error: 'Falta noticia_id' });
  try {
    req.db.prepare(`INSERT INTO eventos (tipo, noticia_id, origen) VALUES ('share', ?, ?)`).run(noticia_id, plataforma || 'desconocido');
    req.db.prepare(`UPDATE noticias SET shares = shares + 1 WHERE id = ?`).run(noticia_id);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
