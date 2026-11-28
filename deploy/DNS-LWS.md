# DNS chez LWS → VPS OVH (`djangui.fr`)

Quand le VPS OVH est livré, note son **IP publique** (ex. `51.x.x.x`).

## Dans le panneau LWS

1. Connexion → **Domaines** → `djangui.fr` → **Zone DNS**
2. Modifie (ou crée) :
   - **Type A** · hôte `@` · valeur = **IP du VPS**
   - **Type A** · hôte `www` · valeur = **IP du VPS** (ou CNAME `www` → `djangui.fr`)
3. Laisse les NS LWS (`ns21–24.lwsdns.com`) tels quels — pas besoin de les changer.
4. Propagation : souvent 5–60 min (parfois jusqu’à 24 h).

## Vérification

```bash
dig +short djangui.fr A
# doit afficher l’IP du VPS
```

Puis sur le VPS :

```bash
cd /opt/ma-tontine
docker compose -f docker-compose.prod.yml up -d --build
```

Caddy obtient automatiquement le certificat HTTPS pour `djangui.fr`.
