# Ma Tontine — Amis Solidaires

Application de gestion de tontine. Les données sont stockées dans un volume **Docker** (`/data/tontine.json`).

**Documentation complète du fonctionnement** : [DOCUMENTATION.md](./DOCUMENTATION.md)

## Docker (recommandé)

```bash
docker compose up --build -d
```

Ouvre [http://localhost:3000](http://localhost:3000).  
Volume persistant : `tontine-data`.

## Développement local

```bash
npm install
npm run dev:server   # API + fichier ./data/tontine.json (port 3000)
npm run dev          # Vite (port 5173, proxy /api → 3000)
```
