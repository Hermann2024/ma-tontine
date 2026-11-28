# Ma Tontine — Amis Solidaires

Application de gestion de tontine. Les données sont stockées dans un volume **Docker** (`./data/tontine.json`).

**Documentation complète du fonctionnement** : [DOCUMENTATION.md](./DOCUMENTATION.md)

## Docker (recommandé)

```bash
cp .env.example .env   # optionnel : e-mail / chemin Drive
docker compose up --build -d
```

Ouvre [http://localhost:3000](http://localhost:3000).  
Données persistantes : `./data`.

### Sauvegarde cloud (hebdomadaire)

En plus des copies locales Docker (`./data/backups/`), une sauvegarde **hebdo** du JSON peut aller vers :

1. **Dossier synchronisé** (Google Drive Desktop, OneDrive, iCloud) — monté via `CLOUD_BACKUP_HOST_DIR`
2. **E-mail** (SMTP / mot de passe d’application Gmail) — pièce jointe JSON

Par défaut, les fichiers partent dans `./cloud-backups/` (active dès le démarrage).  
Pour Drive : installe Google Drive pour ordinateur, crée un dossier « Ma-Tontine-backups », puis dans `.env` :

```bash
CLOUD_BACKUP_ENABLED=true
CLOUD_BACKUP_HOST_DIR=/Users/toi/Library/CloudStorage/GoogleDrive-…/Mon Drive/Ma-Tontine-backups
```

Pour l’e-mail hebdo, dans `.env` :

```bash
CLOUD_BACKUP_MAIL_ENABLED=true
CLOUD_BACKUP_MAIL_TO=ton.email@gmail.com
SMTP_HOST=smtp.gmail.com
SMTP_USER=ton.email@gmail.com
SMTP_PASS=xxxx xxxx xxxx xxxx   # mot de passe d’application Google
```

Bouton **Sauvegarde cloud** dans l’app = envoi immédiat (sans attendre 7 jours).

## Développement local

```bash
npm install
npm run dev:server   # API + fichier ./data/tontine.json (port 3000)
npm run dev          # Vite (port 5173, proxy /api → 3000)
```
