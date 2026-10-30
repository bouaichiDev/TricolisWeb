/**
 * Adresse de l'API. `EXPO_PUBLIC_API_URL` est fixée au build (fichier `.env`
 * local ou profil EAS) ; elle n'est pas secrète. Par défaut, le Laravel local
 * vu depuis l'émulateur Android. Toute adresse de production est en HTTPS.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8000').replace(/\/$/, '')
