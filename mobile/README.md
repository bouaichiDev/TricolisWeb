# Tricolis — application mobile

Application Expo (SDK 58) des agents de dépôt et des chauffeurs : réceptions, scan, tournées, preuves de livraison,
fonctionnement hors ligne avec synchronisation idempotente.

```bash
npm install
npx expo run:android          # build de développement sur l'émulateur
npm run lint && npm run typecheck && npm test
```

`EXPO_PUBLIC_API_URL` fixe l'adresse de l'API (défaut : `http://10.0.2.2:8000`, le Laravel local vu par l'émulateur).

Documentation : `../docs/mobile/README.md` ; conception : `../docs/superpowers/specs/2026-10-30-application-mobile-design.md`.
