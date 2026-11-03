// La tâche de fond se définit avant le routeur : le système peut démarrer l'application sans écran, sans charger `app/_layout`.
import './src/runtime/backgroundTask'
import 'expo-router/entry'
