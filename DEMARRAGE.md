# Démarrer Tricolis en local

Depuis la racine de **TricolisWeb**, ouvre un terminal PowerShell par ligne. Le fichier `.env` du backend doit pointer vers ta base locale.

```powershell
php artisan serve --host=127.0.0.1 --port=8000  # API
php artisan queue:work                        # tâches de fond
npm --prefix frontend run dev                  # Back-office : localhost:5173
npm --prefix customer-portal run dev           # Client : localhost:5180
npm --prefix provider-portal run dev           # Fournisseur : localhost:5190
npm --prefix mobile run android                # Mobile : ouvrir l’émulateur Android d’abord
```

L’émulateur accède à l’API via `http://10.0.2.2:8000` par défaut.
