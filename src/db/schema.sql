-- ============================================================
-- DIARIO MUNICIPAL - Schema SQLite
-- ============================================================

-- Información del municipio
CREATE TABLE municipio (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nombre TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  tipo_portal TEXT DEFAULT 'municipio' CHECK (tipo_portal IN ('municipio', 'legislador', 'candidato', 'periodista', 'institucion')),
  slogan TEXT,
  provincia TEXT,
  meta_descripcion TEXT,
  logo_url TEXT,
  color_principal TEXT DEFAULT '#0F6E56',
  direccion TEXT,
  telefono TEXT,
  email TEXT,
  responsable_nombre TEXT,
  responsable_cargo TEXT,
  responsable_foto_url TEXT,
  facebook_url TEXT,
  instagram_url TEXT,
  twitter_url TEXT,
  youtube_url TEXT,
  tiktok_url TEXT,
  whatsapp_numero TEXT,
  footer_texto TEXT,
  google_analytics_id TEXT,
  sitio_anterior_url TEXT,
  email_notificaciones TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Usuarios (admin del municipio + prensa + intendente)
-- NOTA: superadmin va en otra DB central
CREATE TABLE usuarios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('admin', 'prensa', 'intendente')),
  avatar_url TEXT,
  activo INTEGER DEFAULT 1,
  ultimo_acceso DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Módulos disponibles (cada municipio tiene su tabla con qué módulos están activos)
CREATE TABLE modulos (
  clave TEXT PRIMARY KEY,        -- 'formularios', 'agenda', 'newsletter', etc.
  nombre TEXT NOT NULL,
  descripcion TEXT,
  icono TEXT,
  activo INTEGER NOT NULL DEFAULT 0,
  configuracion TEXT,            -- JSON con config específica del módulo
  activado_at DATETIME,
  desactivado_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Categorías
CREATE TABLE categorias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  color TEXT DEFAULT '#0F6E56',
  orden INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Noticias
CREATE TABLE noticias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  bajada TEXT,
  contenido TEXT NOT NULL,
  imagen_portada_url TEXT,
  imagen_portada_alt TEXT,
  categoria_id INTEGER,
  autor_id INTEGER,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'publicada', 'programada', 'archivada')),
  destacada INTEGER DEFAULT 0,
  encuesta_id INTEGER,
  meta_title TEXT,
  meta_description TEXT,
  publicada_at DATETIME,
  programada_at DATETIME,
  views INTEGER DEFAULT 0,
  shares INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (categoria_id) REFERENCES categorias(id) ON DELETE SET NULL,
  FOREIGN KEY (autor_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

CREATE INDEX idx_noticias_estado ON noticias(estado);
CREATE INDEX idx_noticias_publicada ON noticias(publicada_at DESC);
CREATE INDEX idx_noticias_categoria ON noticias(categoria_id);
CREATE INDEX idx_noticias_destacada ON noticias(destacada);
CREATE INDEX idx_noticias_slug ON noticias(slug);

-- Páginas
CREATE TABLE paginas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  titulo TEXT NOT NULL,
  contenido TEXT,
  meta_description TEXT,
  orden INTEGER DEFAULT 0,
  visible INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Eventos del calendario
CREATE TABLE eventos_calendario (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo TEXT NOT NULL,
  descripcion TEXT,
  fecha_inicio DATETIME NOT NULL,
  fecha_fin DATETIME,
  ubicacion TEXT,
  imagen_url TEXT,
  visible INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Tracking de eventos
CREATE TABLE eventos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('view', 'share', 'click')),
  noticia_id INTEGER,
  origen TEXT,
  user_agent TEXT,
  ip_hash TEXT,
  ruta TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (noticia_id) REFERENCES noticias(id) ON DELETE CASCADE
);

CREATE INDEX idx_eventos_tipo ON eventos(tipo);
CREATE INDEX idx_eventos_noticia ON eventos(noticia_id);
CREATE INDEX idx_eventos_fecha ON eventos(created_at);
CREATE INDEX idx_eventos_origen ON eventos(origen);

-- ENCUESTAS
CREATE TABLE encuestas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pregunta TEXT NOT NULL,
  descripcion TEXT,
  slug TEXT NOT NULL UNIQUE,
  estado TEXT NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador', 'activa', 'cerrada')),
  tipo TEXT NOT NULL DEFAULT 'unica' CHECK (tipo IN ('unica', 'multiple')),
  mostrar_resultados TEXT NOT NULL DEFAULT 'despues_votar' CHECK (mostrar_resultados IN ('despues_votar', 'siempre', 'al_cerrar')),
  destacada INTEGER DEFAULT 0,
  fecha_inicio DATETIME,
  fecha_fin DATETIME,
  total_votos INTEGER DEFAULT 0,
  total_votantes INTEGER DEFAULT 0,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES usuarios(id) ON DELETE SET NULL
);

CREATE INDEX idx_encuestas_estado ON encuestas(estado);
CREATE INDEX idx_encuestas_destacada ON encuestas(destacada);
CREATE INDEX idx_encuestas_slug ON encuestas(slug);

CREATE TABLE encuesta_opciones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  encuesta_id INTEGER NOT NULL,
  texto TEXT NOT NULL,
  orden INTEGER DEFAULT 0,
  votos INTEGER DEFAULT 0,
  FOREIGN KEY (encuesta_id) REFERENCES encuestas(id) ON DELETE CASCADE
);

CREATE INDEX idx_opciones_encuesta ON encuesta_opciones(encuesta_id);

CREATE TABLE encuesta_votos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  encuesta_id INTEGER NOT NULL,
  opcion_id INTEGER NOT NULL,
  ip_hash TEXT,
  user_agent TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (encuesta_id) REFERENCES encuestas(id) ON DELETE CASCADE,
  FOREIGN KEY (opcion_id) REFERENCES encuesta_opciones(id) ON DELETE CASCADE
);

CREATE INDEX idx_votos_encuesta ON encuesta_votos(encuesta_id);
CREATE INDEX idx_votos_ip ON encuesta_votos(encuesta_id, ip_hash);

-- ============================================================
-- FORMULARIOS (módulo)
-- ============================================================
CREATE TABLE formularios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('reclamo', 'sugerencia', 'consulta', 'contacto')),
  nombre TEXT NOT NULL,
  email TEXT,
  telefono TEXT,
  asunto TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  barrio TEXT,
  direccion TEXT,
  estado TEXT NOT NULL DEFAULT 'nuevo' CHECK (estado IN ('nuevo', 'leido', 'respondido', 'archivado')),
  ip_hash TEXT,
  user_agent TEXT,
  notas_internas TEXT,
  respondido_at DATETIME,
  respondido_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (respondido_by) REFERENCES usuarios(id) ON DELETE SET NULL
);

CREATE INDEX idx_formularios_estado ON formularios(estado);
CREATE INDEX idx_formularios_tipo ON formularios(tipo);
CREATE INDEX idx_formularios_fecha ON formularios(created_at DESC);

-- TRIGGERS
CREATE TRIGGER tr_municipio_updated AFTER UPDATE ON municipio
BEGIN UPDATE municipio SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;

CREATE TRIGGER tr_noticias_updated AFTER UPDATE ON noticias
BEGIN UPDATE noticias SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;

CREATE TRIGGER tr_paginas_updated AFTER UPDATE ON paginas
BEGIN UPDATE paginas SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;

CREATE TRIGGER tr_encuestas_updated AFTER UPDATE ON encuestas
BEGIN UPDATE encuestas SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;

CREATE TRIGGER tr_formularios_updated AFTER UPDATE ON formularios
BEGIN UPDATE formularios SET updated_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END;

CREATE TRIGGER tr_voto_inserted AFTER INSERT ON encuesta_votos
BEGIN
  UPDATE encuesta_opciones SET votos = votos + 1 WHERE id = NEW.opcion_id;
  UPDATE encuestas SET total_votos = total_votos + 1 WHERE id = NEW.encuesta_id;
END;

-- Insertar módulos disponibles (todos desactivados por defecto)
INSERT INTO modulos (clave, nombre, descripcion, icono, activo) VALUES
  ('formularios', 'Formularios', 'Reclamos, sugerencias y consultas de los vecinos', '📝', 0),
  ('agenda', 'Agenda y Eventos', 'Calendario público de actos y eventos del municipio', '📅', 0),
  ('newsletter', 'Newsletter', 'Suscripción y envío de boletines por email', '✉', 0),
  ('galeria', 'Galería multimedia', 'Álbumes de fotos y videos', '🖼', 0),
  ('boletin', 'Boletín oficial', 'Ordenanzas, decretos y documentos oficiales', '📜', 0);
