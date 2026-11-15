import { activities } from './fr.activities'
import { completion } from './fr.completion'
import { connectivity } from './fr.connectivity'
import { delivery } from './fr.delivery'
import { depot } from './fr.depot'
import { depotReception } from './fr.depotReception'
import { depotAliases } from './fr.depotAliases'
import { depotLabels } from './fr.depotLabels'
import { depotInventory, depotPickups, depotTransfers } from './fr.depotFlows'
import { depotLocations } from './fr.depotLocations'
import { depotProvisional } from './fr.depotProvisional'
import { depotDashboard } from './fr.depotDashboard'
import { depotPallets } from './fr.depotPallets'
import { depotPreparation } from './fr.depotPreparation'
import { depotRefusal } from './fr.depotRefusal'
import { depotReturns } from './fr.depotReturns'
import { driver } from './fr.driver'
import { diagnostics, issues } from './fr.issues'
import { restitution } from './fr.restitution'
import { returns } from './fr.returns'
import { service } from './fr.service'
import { stopUi } from './fr.stop'
import { accountChange, boot, reload, storage } from './fr.storage'
import { sync } from './fr.sync'
import { activityScreen, nav, profileScreen, scanScreen, ui } from './fr.ui'

/** Textes de l'application. Une seule langue pour l'instant : le français. */
export const fr = {
  stopUi,
  connectivity,
  common: {
    appName: 'Tricolis',
    retry: 'Réessayer',
    logout: 'Se déconnecter',
  },
  login: {
    title: 'Connexion',
    subtitle: 'Votre espace dépôt ou chauffeur',
    showPassword: 'Afficher le mot de passe',
    hidePassword: 'Masquer le mot de passe',
    forgotten: 'Mot de passe oublié ? Votre responsable vous le renvoie depuis votre fiche.',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    submit: 'Se connecter',
    required: 'Saisissez votre adresse e-mail et votre mot de passe.',
    notices: {
      revoked: 'L’accès de cet appareil a été fermé. Contactez votre responsable.',
      expired: 'Votre session a expiré. Reconnectez-vous.',
      'other-account': 'Des opérations d’un autre compte attendent encore l’envoi. Reconnectez-vous avec ce compte pour les envoyer.',
      unassigned: 'Aucun dépôt ni aucune tournée ne vous est affecté : contactez votre responsable.',
    },
    pendingKept: (count: number) =>
      count === 1 ? '1 opération en attente est conservée sur l’appareil.' : `${count} opérations en attente sont conservées sur l’appareil.`,
  },
  organization: {
    title: 'Organisation',
    subtitle: 'Votre compte travaille pour plusieurs organisations. Choisissez celle de cette journée.',
  },
  home: {
    depotTitle: 'Dépôt',
    driverTitle: 'Tournée',
    hello: (name: string) => `Bonjour ${name}`,
    depots: 'Vos dépôts',
    noDepot: 'Aucun dépôt ne vous est affecté.',
    driver: (name: string) => `Chauffeur : ${name}`,
    switchToDriver: 'Passer à la tournée',
    switchToDepot: 'Passer au dépôt',
    openSync: 'Synchronisation',
  },
  sync,
  issues,
  diagnostics,
  storage,
  boot,
  reload,
  accountChange,
  receptions: {
    title: 'Réceptions',
    open: 'Réceptions',
    search: 'Rechercher (numéro, client)',
    empty: 'Aucune réception pour ce dépôt.',
    notFound: 'Réception introuvable sur l’appareil : synchronisez.',
    progress: (done: number, total: number) => `${done}/${total} constatés`,
    waiting: (count: number) => (count === 1 ? '1 constat en attente d’envoi' : `${count} constats en attente d’envoi`),
    conflicts: (count: number) => (count === 1 ? '1 conflit à trancher' : `${count} conflits à trancher`),
    scan: 'Scanner ou saisir un code',
    scanCamera: 'Scanner avec la caméra',
    notInReception: (code: string) => `Le colis ${code} ne fait pas partie de cette réception.`,
    presence: { expected: 'Attendu', received: 'Reçu', missing: 'Manquant' },
    condition: { unknown: 'État inconnu', intact: 'Bon état', damaged: 'Endommagé', refused: 'Refusé' },
    pendingBadge: 'En attente d’envoi',
    check: {
      title: (code: string) => `Constat du colis ${code}`,
      comment: 'Commentaire',
      requiredCommentLabel: 'Commentaire obligatoire',
      commentRequired: 'Décrivez le dommage : le commentaire est obligatoire pour un colis abîmé.',
      photo: 'Prendre une photo',
      photoTaken: 'Photo prise',
      save: 'Enregistrer le constat',
      cancel: 'Annuler',
    },
    conflict: {
      title: 'Conflit : un autre constat a été enregistré',
      server: (value: string) => `Sur le serveur : ${value}`,
      mine: (value: string) => `Votre constat : ${value}`,
      keep: 'Garder la valeur du serveur',
      redo: 'Constater à nouveau',
    },
    close: {
      action: 'Clôturer la réception',
      title: 'Clôturer la réception',
      remaining: (count: number) => (count === 1 ? '1 colis n’a pas été constaté.' : `${count} colis n’ont pas été constatés.`),
      partial: 'Clôturer partiellement',
      full: 'Clôturer',
      queued: 'Clôture enregistrée : elle partira à la prochaine synchronisation.',
      pending: 'Clôture en attente d’envoi : la réception ne prend plus de constat.',
      server: (status: string) => `Sur le serveur : ${status}`,
      keep: 'Garder l’état du serveur',
    },
    camera: { denied: 'L’accès à la caméra est refusé : saisissez le code.', allow: 'Autoriser la caméra', close: 'Fermer' },
  },
  stock: {
    title: 'Colis du dépôt',
    open: 'Colis et rangement',
    search: 'Rechercher (code, référence, commande, client)',
    empty: 'Aucun colis trouvé dans ce dépôt.',
    notFound: 'Colis introuvable sur l’appareil : synchronisez.',
    notInDepot: (code: string) => `Le colis ${code} n’est pas dans ce dépôt.`,
    ambiguous: (code: string) => `Plusieurs colis portent le code ${code} : choisissez-le dans la liste.`,
    order: (number: string | null, customer: string | null) => `Commande ${number ?? '—'}, ${customer ?? ''}`,
    reception: (number: string) => `Réception ${number}`,
    location: (code: string | null) => (code ? `Emplacement ${code}` : 'Non rangé'),
    pending: (code: string) => `Rangement en ${code} en attente d’envoi`,
    content: 'Contenu',
    nature: (parts: (string | null)[]) => parts.filter((part) => part !== null && part !== '').join(' · '),
    weight: (kg: number) => `${kg} kg`,
    contentEmpty: 'Aucune ligne de commande affectée à ce colis.',
    contentLine: (name: string | null, quantity: number | null) => `${quantity ?? '?'} × ${name ?? 'Article'}`,
    conflict: {
      title: 'Conflit : le colis a été rangé ailleurs',
      server: (code: string | null) => `Sur le serveur : ${code ?? 'non rangé'}`,
      mine: (code: string) => `Votre rangement : ${code}`,
      keep: 'Garder l’emplacement du serveur',
    },
    print: 'Réimprimer l’étiquette',
    printFailed: 'Impression impossible : l’étiquette se télécharge en ligne. Vérifiez le réseau.',
    store: {
      title: 'Ranger des colis',
      open: 'Ranger des colis',
      scanLocation: 'Scannez d’abord l’emplacement',
      unknownLocation: (code: string) => `L’emplacement ${code} n’existe pas dans ce dépôt, ou il est fermé.`,
      location: (code: string) => `Emplacement ${code} : scannez les colis à y ranger`,
      change: 'Changer d’emplacement',
      already: (code: string) => `Le colis ${code} est déjà à cet emplacement.`,
      ambiguous: (code: string) => `Plusieurs colis portent le code ${code} : impossible de savoir lequel ranger, signalez-le au responsable.`,
      queued: (count: number) => (count === 1 ? '1 rangement en attente d’envoi' : `${count} rangements en attente d’envoi`),
    },
  },
  tours: {
    title: 'Préparation des tournées',
    open: 'Préparer les tournées',
    empty: 'Aucune tournée à préparer pour ce dépôt.',
    notFound: 'Tournée introuvable sur l’appareil : synchronisez.',
    resources: (driver: string | null, vehicle: string | null) => `${driver ?? 'Sans chauffeur'}, ${vehicle ?? 'Sans véhicule'}`,
    progress: (ready: number, total: number) => `${ready}/${total} prêts`,
    anomalies: (count: number) => (count === 1 ? '1 colis signalé' : `${count} colis signalés`),
    waiting: (count: number) => (count === 1 ? '1 préparation en attente d’envoi' : `${count} préparations en attente d’envoi`),
    stop: (sequence: number | null, name: string | null, city: string | null) => `Arrêt ${sequence ?? '—'} : ${[name, city].filter(Boolean).join(', ')}`,
    alsoOn: (numbers: string[]) => `Aussi sur ${numbers.join(', ')}`,
    notConfigured: 'La préparation n’est pas à jour sur cet appareil : synchronisez.',
    frozen: (code: string, label: string) => `Le colis ${code} est « ${label} » : il ne se prépare plus.`,
    otherTour: (code: string, numbers: string[]) => `Le colis ${code} est sur la tournée ${numbers.join(', ')}, pas sur celle-ci.`,
    unknown: (code: string) => `Le colis ${code} n’est dans aucune tournée du dépôt.`,
    ambiguous: (code: string) => `Plusieurs colis portent le code ${code} dans cette tournée : choisissez-le dans la liste.`,
    filter: (code: string) => `Emplacement ${code} : seuls ses colis sont affichés`,
    showAll: 'Tout afficher',
    rejected: (label: string, message: string | null) => `« ${label} » refusé par le serveur${message ? ` : ${message}` : ''}`,
    sheet: {
      title: (code: string) => `Colis ${code}`,
      comment: 'Commentaire',
      commentRequired: (label: string) => `Précisez la raison : le commentaire est obligatoire pour « ${label} ».`,
      save: 'Enregistrer',
      cancel: 'Annuler',
    },
    conflict: {
      title: 'Conflit : le serveur a gardé un autre état',
      server: (label: string) => `Sur le serveur : ${label}`,
      mine: (label: string) => `Votre choix : ${label}`,
      keep: 'Garder la valeur du serveur',
    },
  },
  driver,
  completion,
  delivery,
  service,
  returns,
  restitution,
  depotReturns,
  depotRefusal,
  depotPreparation,
  depotPallets,
  depotDashboard,
  depotAliases,
  depotLocations,
  depotPickups,
  depotTransfers,
  depotInventory,
  depotLabels,
  depotProvisional,
  depot,
  depotReception,
  activities,
  nav,
  profile: profileScreen,
  scanScreen,
  activityScreen,
  ui,
} as const
