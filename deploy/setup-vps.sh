#!/usr/bin/env bash
# À lancer UNE FOIS sur le VPS Ubuntu (root ou sudo)
set -euo pipefail

apt-get update -y
apt-get install -y ca-certificates curl git ufw

# Docker
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi

ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo "OK — Docker + firewall prêts."
echo "Ensuite :"
echo "  git clone <ton-repo> /opt/ma-tontine && cd /opt/ma-tontine"
echo "  cp .env.production.example .env   # éditer les secrets"
echo "  docker compose -f docker-compose.prod.yml up -d --build"
