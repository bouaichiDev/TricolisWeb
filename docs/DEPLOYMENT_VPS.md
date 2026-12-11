# Déploiement VPS de Tricolis

Le workflow `.github/workflows/deploy-production.yml` construit le back-office
et les deux portails React, synchronise Laravel et exécute les migrations qui
n'ont pas encore été appliquées. Le fichier `.env` et le dossier `storage` du
backend restent sur le VPS et ne sont jamais écrasés par GitHub Actions.

| Application | Racine sur le VPS | Domaine |
| --- | --- | --- |
| Back-office | `/var/www/tricolis` | `tricolis.bouaichibadr.com` |
| API Laravel | `/var/www/tricolisba/public` | `tricolisba.bouaichibadr.com` |
| Portail client | `/var/www/tricolis-client` | `tricolis-client.bouaichibadr.com` (proposé) |
| Portail fournisseur | `/var/www/tricolis-fournisseur` | `tricolis-fournisseur.bouaichibadr.com` (proposé) |

Pour publier les portails, créer les deux entrées DNS vers le VPS. Pour chaque
portail, reprendre la configuration Nginx du back-office avec le `server_name`
et la `root` du tableau, en gardant le repli SPA `try_files $uri $uri/ /index.html;`.
Donner au compte SSH de déploiement les droits d'écriture sur les deux racines,
vérifier Nginx avec `sudo nginx -t`, recharger Nginx et émettre les certificats
HTTPS avec Certbot pour les deux domaines.

Dans `/var/www/tricolisba/.env`, définir les URL publiques utilisées pour les
invitations et les réinitialisations. Ajouter les deux origines à la liste
CORS existante en conservant les autres origines autorisées.

```dotenv
CUSTOMER_PORTAL_URL=https://tricolis-client.bouaichibadr.com
PROVIDER_PORTAL_URL=https://tricolis-fournisseur.bouaichibadr.com
CORS_ALLOWED_ORIGINS=https://tricolis.bouaichibadr.com,https://tricolis-client.bouaichibadr.com,https://tricolis-fournisseur.bouaichibadr.com
```

Après le déploiement, vérifier les pages de connexion en HTTPS, puis la
connexion avec un compte de chaque portail et les liens d'invitation.

### Versions Android

Le menu « Application mobile » du back-office et du portail fournisseur lit
`GET /api/v1/mobile-app/releases`. Le workflow
`.github/workflows/publish-mobile-apk.yml` tourne uniquement lors d'un push sur
`main` qui modifie `mobile/**`. Sur le runner GitHub, Expo génère le projet
Android à partir de la configuration versionnée et Gradle compile l'APK.
Le workflow signe et vérifie l'APK avant de le publier sur le VPS.

Configurer les secrets GitHub Actions `ANDROID_KEYSTORE_BASE64` (keystore
encodé en Base64), `ANDROID_KEYSTORE_PASSWORD` et `ANDROID_KEY_ALIAS`. Si la
clé a son propre mot de passe, ajouter `ANDROID_KEY_PASSWORD`. Le workflow
réutilise les secrets SSH du déploiement VPS. Conserver la même clé de
signature pour permettre les mises à jour sur Android. Si une version est
déjà distribuée, régler `ANDROID_VERSION_CODE_BASE` sur son `versionCode`
pour que les numéros générés par GitHub soient supérieurs.

Le manifeste `/var/www/tricolisba/storage/app/private/mobile-app/releases.json`
est conservé entre les déploiements. Il peut aussi référencer des APK signés
déjà publiés. Exemple de structure :

```json
[
  {
    "version": "1.0.0",
    "releasedAt": "2026-12-11",
    "url": "https://telechargements.example/tricolis-1.0.0.apk"
  }
]
```

Les APK signés peuvent être hébergés dans
`/var/www/tricolisba/storage/app/public/mobile-app/` et servis via
`https://tricolisba.bouaichibadr.com/storage/mobile-app/`. Les deux interfaces
affichent les quatre versions les plus récentes du manifeste.

## 1. Préparer MySQL

Générer un mot de passe fort :

```bash
openssl rand -hex 24
```

Ouvrir MySQL ou MariaDB :

```bash
sudo mysql
```

Remplacer `MOT_DE_PASSE_FORT` puis exécuter :

```sql
CREATE DATABASE `tricolis`
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

CREATE USER 'tricolis_user'@'127.0.0.1'
    IDENTIFIED BY 'MOT_DE_PASSE_FORT';

GRANT ALL PRIVILEGES ON `tricolis`.*
    TO 'tricolis_user'@'127.0.0.1';

FLUSH PRIVILEGES;
EXIT;
```

## 2. Préparer les dossiers et l'environnement Laravel

```bash
sudo mkdir -p /var/www/tricolis /var/www/tricolisba
sudo chown -R badradmin:www-data /var/www/tricolis /var/www/tricolisba
sudo chmod 2755 /var/www/tricolis /var/www/tricolisba

mkdir -p /var/www/tricolisba/storage/framework/{cache,sessions,views}
mkdir -p /var/www/tricolisba/storage/logs
mkdir -p /var/www/tricolisba/bootstrap/cache
chmod -R ug+rwX /var/www/tricolisba/storage /var/www/tricolisba/bootstrap/cache
```

Créer `/var/www/tricolisba/.env` avec au minimum :

```dotenv
APP_NAME="Tricolis Web"
APP_ENV=production
APP_KEY=base64:REMPLACER_PAR_UNE_CLE
APP_DEBUG=false
APP_URL=https://tricolisba.bouaichibadr.com

APP_LOCALE=fr
APP_FALLBACK_LOCALE=fr
APP_FAKER_LOCALE=fr_FR

LOG_CHANNEL=stack
LOG_STACK=single
LOG_LEVEL=warning

DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=tricolis
DB_USERNAME=tricolis_user
DB_PASSWORD=MOT_DE_PASSE_FORT

SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_ENCRYPT=true
SESSION_PATH=/
SESSION_DOMAIN=null

BROADCAST_CONNECTION=log
FILESYSTEM_DISK=local
QUEUE_CONNECTION=database
CACHE_STORE=database

MAIL_MAILER=log
MAIL_FROM_ADDRESS="no-reply@bouaichibadr.com"
MAIL_FROM_NAME="${APP_NAME}"

LOG_VIEWER_ENABLED=false
LOG_VIEWER_ALLOWED_EMAILS=
```

Pour générer `APP_KEY` sans le projet déjà installé :

```bash
php -r "echo 'base64:'.base64_encode(random_bytes(32)).PHP_EOL;"
```

## 3. Configurer Nginx

Frontend, fichier `/etc/nginx/sites-available/tricolis.bouaichibadr.com` :

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name tricolis.bouaichibadr.com;

    root /var/www/tricolis;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location ~* \.(?:css|js|jpg|jpeg|png|gif|svg|webp|ico|woff2?)$ {
        expires 7d;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }
}
```

Backend, fichier `/etc/nginx/sites-available/tricolisba.bouaichibadr.com` :

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name tricolisba.bouaichibadr.com;

    root /var/www/tricolisba/public;
    index index.php;
    charset utf-8;

    add_header X-Frame-Options "SAMEORIGIN";
    add_header X-Content-Type-Options "nosniff";

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location = /favicon.ico { access_log off; log_not_found off; }
    location = /robots.txt  { access_log off; log_not_found off; }

    location ~ ^/index\.php(/|$) {
        include fastcgi_params;
        fastcgi_pass unix:/run/php/php8.3-fpm.sock;
        fastcgi_param SCRIPT_FILENAME $realpath_root$fastcgi_script_name;
        fastcgi_hide_header X-Powered-By;
    }

    location ~ \.php$ {
        return 404;
    }

    location ~ /\.(?!well-known).* {
        deny all;
    }
}
```

Activer les deux sites :

```bash
sudo ln -s /etc/nginx/sites-available/tricolis.bouaichibadr.com /etc/nginx/sites-enabled/tricolis.bouaichibadr.com
sudo ln -s /etc/nginx/sites-available/tricolisba.bouaichibadr.com /etc/nginx/sites-enabled/tricolisba.bouaichibadr.com
sudo nginx -t
sudo systemctl reload nginx
```

Si un lien existe déjà, ne pas le recréer. Vérifier avec :

```bash
ls -l /etc/nginx/sites-enabled/
```

### Application mobile : compression, téléversements et délais

**Non vérifié sur un serveur réel.** Ces réglages sont écrits d'après les limites du code et de l'application ; aucun
serveur n'existait pour les essayer. Lancer les vérifications ci-dessous à la première installation. `public/.htaccess`
ne compresse rien, et Nginx ne le lit pas : sur Apache, il faudrait l'équivalent `mod_deflate`.

| Réglage | Valeur | Pourquoi |
|---|---|---|
| `client_max_body_size` | `12m` | Une photo fait 10 Mo au plus (`mobile.sync.max_media_kilobytes`), plus l'enveloppe du formulaire |
| `upload_max_filesize` | `10M` | Au-delà, Laravel répond une erreur de validation (422) |
| `post_max_size` | `12M` | Le fichier et les champs du formulaire |
| `max_execution_time` | `30` | Le serveur arrête un lot à 20 s (`MOBILE_SYNC_TIME_BUDGET`) : garder ce budget en dessous |
| `fastcgi_read_timeout` | `60s` | Au-dessus de `max_execution_time` : PHP s'arrête avant que Nginx ne réponde 504 |
| `client_body_timeout` | `120s` | L'application abandonne un envoi de média à 120 s, un appel JSON à 30 s |

Dans le bloc `server` du backend (`tricolisba.bouaichibadr.com`) :

```nginx
client_max_body_size 12m;
client_body_timeout 120s;

# `application/json` n'est pas compressé par défaut : 3,9 Mo → 165 Ko mesurés sur `sync/changes`.
gzip on;
gzip_vary on;
gzip_proxied any;
gzip_comp_level 5;
gzip_min_length 1024;
gzip_types application/json text/plain text/css application/javascript image/svg+xml;
```

Et dans son `location ~ ^/index\.php(/|$)` :

```nginx
fastcgi_read_timeout 60s;
```

Pour PHP-FPM, `/etc/php/8.3/fpm/conf.d/90-tricolis.ini`, puis `sudo systemctl reload php8.3-fpm` :

```ini
upload_max_filesize = 10M
post_max_size = 12M
max_execution_time = 30
```

**Brotli**, facultatif : `ngx_brotli` n'est pas dans les paquets Nginx courants, et le client HTTP Android n'annonce
pas `br` par défaut. Gzip reste donc indispensable ; Brotli ne ferait gagner que les clients qui l'annoncent. Derrière
Cloudflare, vérifier ce que reçoit réellement le client, pas seulement ce qu'envoie Nginx.

Vérifications, avec le jeton d'un compte de test (saisi sans écho, jamais écrit dans un fichier ni dans l'historique) :

```bash
sudo nginx -t && sudo nginx -T | grep -E 'client_max_body_size|client_body_timeout|fastcgi_read_timeout|gzip_types'
php-fpm8.3 -i | grep -E '^(upload_max_filesize|post_max_size|max_execution_time)'

read -rs JETON
API=https://tricolisba.bouaichibadr.com/api/v1/mobile/sync

# Attendu : `content-encoding: gzip`, et un poids bien plus faible avec compression.
curl -sS -o /dev/null -D - -H 'Accept-Encoding: gzip' -H "Authorization: Bearer $JETON" "$API/bootstrap?scope=driver" | grep -iE '^(HTTP|content-encoding|vary)'
curl -sS -o /dev/null -w 'sans : %{size_download} octets\n' -H "Authorization: Bearer $JETON" "$API/bootstrap?scope=driver"
curl -sS -o /dev/null -w 'avec : %{size_download} octets\n' -H 'Accept-Encoding: gzip' -H "Authorization: Bearer $JETON" "$API/bootstrap?scope=driver"

# Attendu : 422 (trop lourd pour Laravel), ni 413 (Nginx) ni 500.
head -c 11000000 /dev/urandom > /tmp/trop-lourd.jpg
curl -sS -o /dev/null -w '%{http_code}\n' -H 'Accept: application/json' -H "Authorization: Bearer $JETON" -F 'file=@/tmp/trop-lourd.jpg' "$API/media"
rm /tmp/trop-lourd.jpg
unset JETON
```

## 4. Configurer GitHub Actions

Dans `Settings > Secrets and variables > Actions`, ajouter :

| Secret | Valeur |
|---|---|
| `VPS_HOST` | IP publique du VPS |
| `VPS_USER` | `badradmin` |
| `VPS_PORT` | `22`, sauf port SSH personnalisé |
| `VPS_SSH_KEY` | clé SSH privée dédiée au déploiement |
| `VPS_KNOWN_HOSTS` | empreinte SSH vérifiée du VPS |

La clé publique associée à `VPS_SSH_KEY` doit être présente dans
`/home/badradmin/.ssh/authorized_keys`.

Pour préparer `VPS_KNOWN_HOSTS`, exécuter depuis une machine fiable :

```bash
ssh-keyscan -p 22 -H IP_DU_VPS
```

Comparer l'empreinte obtenue avec `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`
sur le VPS avant de l'ajouter au secret.

Une fusion dans `main` déclenche ensuite le déploiement. Il est aussi possible
de le lancer manuellement dans l'onglet `Actions`.

### Seeders en production

Les seeders ne sont pas exécutés automatiquement pendant un déploiement. Laravel
mémorise les migrations appliquées dans sa table `migrations`, mais ne possède
pas de mécanisme équivalent pour mémoriser les seeders déjà exécutés.

Lors de la création initiale d'une base vide, exécuter une seule fois :

```bash
cd /var/www/tricolisba
php artisan db:seed --class=ProductionSeeder --force
```

Pour de nouvelles données obligatoires en production, préférer une migration de
données : elle ne sera exécutée qu'une fois. Si un nouveau seeder indépendant
est créé, l'exécuter explicitement une seule fois :

```bash
php artisan db:seed --class=NomDuNouveauSeeder --force
```

`ProductionSeeder` sème aussi ce dont l'application mobile a besoin : statuts des
réceptions et de la préparation, cycle de vie des services, statut par défaut des
réclamations (seulement si ce référentiel est vide). Il se rejoue sans doublon ni
réécriture d'un réglage : vérifié le 2026-11-03 sur une base vide (deux passages,
mêmes comptes), à revérifier pour tout seeder qu'on y ajoute.

**Après la création d'une organisation, le rejouer** : `ProvisionOrganization` ne crée
ni le rôle `driver` ni le rôle `DEPOT_AGENT`, que seul `RoleSeeder` pose sur les
organisations existantes. Sans eux, aucun compte mobile ne peut être rattaché :

```bash
php artisan db:seed --class=RoleSeeder --force
```

`ProviderPortalSeeder` reste à lancer à part : `ProductionSeeder` ne sème pas les
permissions `provider.*`.

## 5. Installer le worker et le scheduler

La file utilise la base de données. Installer Supervisor :

```bash
sudo apt update
sudo apt install -y supervisor
sudo nano /etc/supervisor/conf.d/tricolis-worker.conf
```

Configuration :

```ini
[program:tricolis-worker]
process_name=%(program_name)s_%(process_num)02d
command=/usr/bin/php /var/www/tricolisba/artisan queue:work --sleep=3 --tries=3 --timeout=1800 --max-time=3600
directory=/var/www/tricolisba
autostart=true
autorestart=true
stopasgroup=true
killasgroup=true
user=badradmin
numprocs=2
redirect_stderr=true
stdout_logfile=/var/www/tricolisba/storage/logs/worker.log
stopwaitsecs=3600
```

Deux processus : un import de fichier du portail (jusqu'à 30 min) ne bloque
plus l'envoi des mails. `--timeout=1800` couvre l'import le plus long ;
`retry_after` (1900 s par défaut dans `config/queue.php`) le dépasse, sinon un
second worker reprendrait un job encore en cours ; `stopwaitsecs=3600` laisse
finir un job à l'arrêt. Détail : `docs/deployment/customer-portal-queue.md`.

Activer le worker :

```bash
sudo supervisorctl reread
sudo supervisorctl update
sudo supervisorctl status tricolis-worker:*
```

Ajouter au `crontab -e` de `badradmin` :

```cron
* * * * * cd /var/www/tricolisba && /usr/bin/php artisan schedule:run >> /dev/null 2>&1
```

## 6. DNS et HTTPS

Dans Cloudflare, les deux enregistrements `A` pointent vers la même IP du VPS :

- `tricolis` ;
- `tricolisba`.

Les laisser temporairement en `DNS only`, puis installer les certificats :

```bash
sudo certbot --nginx \
  -d tricolis.bouaichibadr.com \
  -d tricolisba.bouaichibadr.com
```

Après vérification HTTPS, remettre les deux enregistrements en `Proxied` et
utiliser le mode Cloudflare `Full (strict)`.

## 6 bis. Ordre d'un déploiement

`deploy-production.yml` arrête le backend **avant de copier le nouveau code** : celui-ci ouvre une session MySQL en UTC, et une écriture faite avant la conversion des dates serait décalée (`docs/mobile/retention.md`).

1. `php artisan down`, `queue:restart`, `schedule:interrupt`. En maintenance, `queue:work` (sans `--force`) n'exécute rien et `schedule:run` ne lance aucune tâche.
2. Copie du code et du frontend, `composer install`.
3. `php artisan migrate --force --isolated=1`, puis `php artisan tricolis:db-timezone-check`.
4. Caches, `php artisan reload`, `php artisan up`, contrôle de santé.

**Après un échec.** Tant que l'étape 3 n'a pas abouti, l'application **reste en maintenance** : code et schéma ne s'accordent pas, et une conversion interrompue laisse des dates décalées. Corriger, puis relancer le déploiement : la conversion reprend là où elle s'est arrêtée. `php artisan up` à la main seulement après `php artisan tricolis:db-timezone-check` réussi. Un échec à l'étape 4 rouvre l'application : la base est à jour, seuls les caches manquent.

**Limite.** `queue:restart` laisse finir le job commencé (jusqu'à 1800 s), et une tâche planifiée déjà lancée va à son terme. Pour le déploiement qui convertit les dates, vérifier d'abord qu'aucun ne tourne : `SELECT COUNT(*) FROM jobs WHERE reserved_at IS NOT NULL`.

## 7. Vérifications

```bash
curl -I https://tricolis.bouaichibadr.com
curl -I https://tricolisba.bouaichibadr.com/up
curl -I https://tricolisba.bouaichibadr.com/docs/api

cd /var/www/tricolisba
php artisan migrate:status
php artisan schedule:list
php artisan about --only=environment
```

Ne pas exécuter `php artisan migrate:fresh --seed` en production : le seeder
général contient volontairement des comptes et données de démonstration.
