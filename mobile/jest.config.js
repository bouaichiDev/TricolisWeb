/**
 * Deux projets de test :
 * - `logic` : moteur hors ligne, session, synchronisation — pur TypeScript,
 *   exécuté sous Node contre une vraie SQLite (better-sqlite3), sans émulateur ;
 * - `app` : écrans et composants, sous le préréglage `jest-expo`.
 */
module.exports = {
  projects: [
    {
      displayName: 'logic',
      testEnvironment: 'node',
      testMatch: ['offline', 'auth', 'sync', 'depot', 'driver'].map((dir) => `<rootDir>/src/${dir}/**/*.test.ts`),
      transform: { '^.+\\.[jt]sx?$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
    },
    {
      displayName: 'app',
      preset: 'jest-expo',
      testMatch: ['<rootDir>/src/**/*.test.tsx'],
      setupFiles: ['<rootDir>/jest.setup.js'],
      moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
    },
  ],
}
