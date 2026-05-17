# Diario Municipal

Sistema multi-tenant de portales de noticias para municipios.
Una sola app sirve a múltiples municipios usando subdominios.

## Stack

- **Backend:** Node.js + Express
- **Plantillas:** EJS (server-side rendering)
- **Base de datos:** SQLite (un archivo por municipio)
- **Autenticación:** Sesiones con cookies
- **Imágenes:** Cloudinary
- **Editor:** TipTap (vía CDN)

## Instalación local (desarrollo)

```bash
git clone https://github.com/<tu-usuario>/diario-municipal.git
cd diario-municipal
npm install
cp .env.example .env
# Editá .env con tus credenciales de Cloudinary
node scripts/crear-municipio.js saujil "Saujil" "Catamarca"
npm start
```

Después abrí http://localhost:3002 (en localhost se carga el municipio definido en `MUNICIPIO_DEFAULT`).

## Crear nuevo municipio

```bash
node scripts/crear-municipio.js <slug> "<Nombre>" "<Provincia>"
```

Ejemplo:
```bash
node scripts/crear-municipio.js tinogasta "Tinogasta" "Catamarca"
```

Esto crea:
- `data/tinogasta.sqlite` (base de datos del municipio)
- 6 categorías por defecto
- 4 páginas institucionales
- Usuario admin: `admin@tinogasta.com` / `admin123`

## Despliegue en VPS

Ver `scripts/setup_municipio.sh` para automatizar Nginx + SSL para cada nuevo municipio.

## Estructura

```
diario-municipal/
├── server.js                # Punto de entrada
├── src/
│   ├── db/                  # SQLite manager + schema
│   ├── middleware/          # Tenant detection + auth
│   ├── routes/              # publico, admin, auth, api
│   └── views/               # Plantillas EJS
├── public/                  # CSS, JS, img estáticos
├── scripts/                 # Crear municipio, deploy
└── data/                    # Bases SQLite (una por municipio)
```

## Multi-tenancy

El servidor lee el subdominio del request:
- `saujil.comercialos.com` → carga `data/saujil.sqlite`
- `tinogasta.comercialos.com` → carga `data/tinogasta.sqlite`

En desarrollo (localhost), usa el municipio definido en `MUNICIPIO_DEFAULT`.

## SEO

- ✅ Open Graph (Facebook, WhatsApp)
- ✅ Twitter Cards
- ✅ Schema.org NewsArticle
- ✅ sitemap.xml dinámico
- ✅ robots.txt
- ✅ Server-side rendering completo
- ✅ Meta tags personalizables por nota

## Roles de usuario

- `admin` — acceso total
- `prensa` — gestión de noticias y redacción
- `intendente` — solo lectura del dashboard

---

© 2026 — Diario Municipal SaaS
