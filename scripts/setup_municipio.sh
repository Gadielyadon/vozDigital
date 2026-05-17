#!/bin/bash
# ============================================================
# Crear nuevo municipio en el VPS (multi-tenant)
#
# Uso:
#   bash setup_municipio.sh <slug> <nombre> [provincia]
#
# Ejemplo:
#   bash setup_municipio.sh saujil "Saujil" "Catamarca"
#
# Pre-requisitos:
#   - El sistema diario-municipal ya tiene que estar instalado en /var/www/diario-municipal
#   - El DNS del subdominio <slug>.<DOMAIN_BASE> ya tiene que apuntar al VPS
# ============================================================

set -e

SLUG="$1"
NOMBRE="$2"
PROVINCIA="${3:-Catamarca}"

if [ -z "$SLUG" ] || [ -z "$NOMBRE" ]; then
  echo "Uso: bash $0 <slug> <nombre> [provincia]"
  echo "Ejemplo: bash $0 saujil \"Saujil\" \"Catamarca\""
  exit 1
fi

APP_DIR="/var/www/diario-municipal"
DOMAIN_BASE=$(grep '^DOMAIN_BASE=' $APP_DIR/.env 2>/dev/null | cut -d'=' -f2 | tr -d '"' || echo "comercialos.com")
DOMINIO="${SLUG}.${DOMAIN_BASE}"

echo "==========================================="
echo "  Creando municipio: $NOMBRE"
echo "  Subdominio: $DOMINIO"
echo "==========================================="

# 1. Crear la base de datos del municipio
cd $APP_DIR
node scripts/crear-municipio.js "$SLUG" "$NOMBRE" "$PROVINCIA"

# 2. Configurar Nginx
NGINX_CONF="/etc/nginx/sites-available/$DOMINIO"
cat > $NGINX_CONF <<EOF
server {
    listen 80;
    server_name $DOMINIO;

    location / {
        proxy_pass http://localhost:3002;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        client_max_body_size 15M;
    }
}
EOF

ln -sf $NGINX_CONF /etc/nginx/sites-enabled/$DOMINIO
nginx -t && systemctl reload nginx
echo "✓ Nginx configurado para $DOMINIO"

# 3. Instalar SSL con Certbot
echo ""
echo "Instalando certificado SSL..."
certbot --nginx -d $DOMINIO --non-interactive --agree-tos -m admin@$DOMAIN_BASE || {
  echo "⚠️  El SSL falló. Esperá 2 minutos y ejecutá manualmente:"
  echo "    certbot --nginx -d $DOMINIO --non-interactive --agree-tos -m admin@$DOMAIN_BASE"
}

# 4. Reiniciar la app principal (para que abra la nueva base SQLite)
pm2 restart diario-municipal 2>/dev/null || echo "ℹ La app principal aún no está en PM2."

echo ""
echo "==========================================="
echo "  ✅ MUNICIPIO LISTO"
echo "==========================================="
echo ""
echo "  Portal público: https://$DOMINIO"
echo "  Panel admin:    https://$DOMINIO/admin/login"
echo "  Usuario:        admin@$SLUG.com"
echo "  Contraseña:     admin123"
echo ""
echo "  ⚠️ CAMBIAR CONTRASEÑA después del primer login"
echo ""
