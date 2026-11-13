# Interface Tricolis (`src/ui`)

Le socle des écrans : jetons, icônes, composants. Tout s'importe de `@/ui`. Présentation seule : **aucun appel de données, aucun statut en dur, aucune règle métier** ici. Les écrans lisent les données et passent des props ; ce qui manque ne se passe pas et ne s'affiche pas.

Invariants de la refonte : `docs/superpowers/plans/2026-11-04-application-mobile-refonte-ui.md`.

## Règles d'usage

- **Une action principale par écran.** Une seule `Button` `primary`, de préférence dans le `footer` de `Screen`/`ListScreen` (il remonte avec le clavier). Le reste en `secondary`, `tertiary`, ou dans une `ConfirmBottomSheet`.
- **Trois états qui ne se confondent jamais** : enregistré sur l'appareil, reçu par le serveur, confirmé au dépôt. Utiliser `StageBadge` (`device`, `server`, `depot`) ; seul `depot` est en vert. Une opération en attente n'est jamais verte, jamais dite « faite » ni « à jour ». `ScanFeedback tone="success"` et `ProgressIndicator tone="success"` sont réservés à ce qui est acquis.
- **Libellés et codes viennent des référentiels** ou de `src/i18n`. `StatusBadge` reçoit `label` et `tone`, pas un code. Le ton choisit une couleur, jamais le sens : il y a toujours du texte.
- **Hiérarchie** : `AppHeader` (où je suis) > ce qui demande une attention (`Banner`, `OfflineBanner`) > le contenu en `Section` et `Card` > le détail en `muted`. Pas de texte en dur dans un écran : `src/i18n`.
- **Densité** : marge de page `spacing.lg`, écart courant `spacing.md`, `Card flush` + `ListRow` pour une liste de réglages. Pas de bouton étiré sans raison : `inline`, ou plusieurs dans une rangée.
- **Doigt** : 48 pt partout (`touchTarget`). `size="sm"` : 40 pt à l'œil, 48 au doigt par `hitSlop` ; à garder pour les listes denses. Une main : l'action en bas d'écran.
- **Listes longues** : `ListScreen` (virtualisée), jamais `.map` dans un `Screen` pour une liste sans plafond. Son `empty` reçoit un `EmptyState`.
- **États d'écran** : `LoadingSkeleton` (lecture), `EmptyState` (rien, et pourquoi), `ErrorState` (panne, et le geste pour en sortir). Jamais d'indicateur sans fin.
- **`testID`** : ceux qui existent restent sur l'élément qui fait le même geste (les parcours `e2e/*.yaml` en dépendent, `src/sync/__tests__/maestroFlows.test.ts` le vérifie). Un texte attendu par un parcours qui change : mettre à jour le YAML.
- **Fichiers ≤ 200 lignes**, un composant par fichier, exporté par `index.ts`, testé dans `__tests__/*.test.tsx` (les `.test.ts` ne tournent que sous `src/{offline,auth,sync,depot,driver}`).

## Jetons (`theme.ts`)

| Jeton | Contenu |
| --- | --- |
| `usePalette()` | `background`, `surface`, `surfaceAlt`, `text`, `muted`, `border`, `borderStrong`, `primary`/`onPrimary`/`primarySurface`, `anthracite`/`onAnthracite`, `danger`/`onDanger`/`dangerSurface`, `warning`/`warningSurface`, `success`/`successSurface`, `info`/`infoSurface` |
| `toneColors(palette, tone)` | `{ foreground, surface }` de `neutral`, `info`, `success`, `warning`, `danger` |
| `spacing` | `xxs` 2, `xs` 4, `sm` 8, `md` 12, `lg` 16, `page` 20 (marge des plaques et des manifestes), `xl` 24, `xxl` 32 |
| `radius` | `xs` 4, `sm` 8, `md` 10, `lg` 14, `pill` |
| `type` | `caption`, `small`, `label`, `body`, `heading`, `title`, `display` : taille, interligne, graisse, à étaler dans un style (`font` : les tailles seules). Ne jamais couper `allowFontScaling` |
| `control` / `touchTarget` | hauteurs `sm` 40, `md` 48 ; zone tactile 48 |
| `shadow` | `card`, `bar`, `raised` |

Une couleur nouvelle ou une paire nouvelle : l'ajouter à `theme.ts` (les deux thèmes) et à `TEXT_PAIRS` dans `contrast.ts` ; `__tests__/theme.test.tsx` vérifie AA.

## Composants

### Cadre

| Composant | Props clés |
| --- | --- |
| `Screen` | `title`, `subtitle`, `footer`, `onBack`, `brand`, `headerActions`, `headerRight`, `hero` |
| `ListScreen` | comme `Screen`, plus `data`, `renderItem`, `keyExtractor`, `header` (défile, garde le focus du scan), `empty`, `children` (les `Modal`) |
| `FormSheet`, `ActionRow`, `KeyboardSafe` | feuilles de saisie ; **portent le correctif clavier d'Android 15, à ne pas contourner** |
| `AppHeader` | `title`, `subtitle`, `onBack` (`testID="header-back"`), `brand`, `actions` (`{ icon, label, onPress, badge, testID }`), `right` |
| `BottomNavigation` | `items` (`{ key, label, icon, emphasized, badge }`), `activeKey`, `onSelect` ; `testID="tab-<key>"`. Posée par `src/navigation/SpaceLayout.tsx` : un écran ne la monte pas lui-même |
| `Plate`, `PlateStat`, `RouteBar`, `FacetEdge` | la plaque anthracite des accueils et ses chiffres ; la route à segments ; la coupe en biais du logo |
| `ConnectivityIndicator`, `ConnectivityPanel`, `HeaderStatus` | le réseau, le serveur et la synchronisation, en haut à droite des en-têtes d'un espace (branchés par `navigation/ConnectivityStatus`) |
| `Section` | `title`, `count`, `action`, `children` |
| `Card` | `onPress`, `tone`, `flush`, `style` |
| `ListRow` | `title`, `subtitle`, `meta`, `icon`, `iconTone`, `trailing`, `onPress`, `busy`, `disabled` |
| `BrandLogo`, `BrandHero` | `kind` (`full`, `symbol`), `width`, `on` ; la hauteur suit le rapport du fichier |

### Actions et saisie

| Composant | Props clés |
| --- | --- |
| `Button` | `label`, `onPress`, `variant` (`primary`, `secondary`, `tertiary`, `danger`), `size` (`md`, `sm`), `icon`, `inline`, `busy`, `disabled`, `accessibilityLabel` |
| `Segmented` | `options` (`{ value, label, icon, testID }`), `value`, `onChange`, `variant` (`fill` : un choix qui engage le geste ; `tabs` : un filtre de liste) |
| `IconButton` | `icon`, `accessibilityLabel` (obligatoire), `onPress`, `color`, `badge`, `disabled` |
| `TextField` | `label`, `icon`, `trailing`, `hint`, `error`, et les props de `TextInput` |
| `QuantityStepper` | `label`, `value`, `onChange`, `min`, `max`, `disabled`, `testID` (préfixe `-minus`, `-plus`, `-value`) |
| `PhotoPicker` | `label`, `photos` (`{ key, uri? }`), `onAdd`, `onRemove`, `max`, `required`, `error`, `testID` (préfixe `-add`, `-remove-<key>`). N'écrit rien : `onAdd` ouvre `screens/depot/PhotoCapture` |
| `SignaturePad` | `onSigned` (`{ path, sha256 }`, PNG rangé sur l'appareil au doigt levé), `onCleared`, `kept` ; `testID="signature-pad"`, `signature-clear`. Preuve de livraison et clôture partielle de réception |
| `ConfirmBottomSheet` | `visible`, `title`, `message`, `confirmLabel`, `cancelLabel`, `tone`, `busy`, `onConfirm`, `onCancel`, `children`, `testID` (préfixe `-confirm`, `-cancel`) |

### Métier (données par props uniquement)

| Composant | Props clés |
| --- | --- |
| `TourCard` | `title`, `subtitle`, `status` (`{ label, tone }`), `progress` (`{ value, total, label }`), `details`, `stage`, `stageLabel`, `tone`, `onPress`, `children` |
| `PackageCard` | `barcode`, `subtitle`, `status`, `details`, `stage`, `stageLabel`, `tone`, `onPress`, `children` |
| `ServiceCard` | `name`, `icon`, `status`, `instructions`, `details`, `stage`, `stageLabel`, `tone`, `children`. À ne pas confondre avec `screens/driver/ServiceCard`, qui porte les règles et qui peut s'appuyer sur lui |
| `DetailLines` | `lines` (`{ text, icon, tone, testID }`) |
| `StatusBadge` | `label`, `tone`, `icon` |
| `StageBadge` | `stage` (`device`, `server`, `depot`), `label` (précise sans changer le ton : « En attente d'envoi ») |
| `ProgressIndicator` | `value`, `total`, `label`, `tone` |

### Retours

| Composant | Props clés |
| --- | --- |
| `Banner` | `tone`, `message` |
| `ScanFeedback` | `tone`, `title`, `code`, `detail` ; annoncé tout de suite. Aucun son, aucune vibration (permission bloquée) |
| `SyncStatus` | `running`, `pending`, `toHandle`, `lastSync` (déjà composé), `error`, `onPress` |
| `OfflineBanner` | `offline` (voir `runtime/useOffline`, un indice d'affichage seulement), `pending` ; déjà posé sous les écrans racines par `SpaceLayout` |
| `EmptyState` | `icon`, `title`, `message`, `action` |
| `ErrorState` | `title`, `message`, `onRetry`, `retryLabel`, `retryTestID` |
| `LoadingSkeleton` | `rows`, `variant` (`row`, `card`), `label` |

## Icônes

`<Icon name="truck" size={20} color={palette.primary} />`, sur `react-native-svg`, tracés repris de Lucide (ISC). Décoratives : le texte à côté porte le sens. Les noms sont dans `iconPaths.ts` (`iconNames`) : `truck`, `package`, `packageCheck`, `packageX`, `boxes`, `scan`, `barcode`, `map`, `mapPin`, `route`, `navigation`, `clock`, `timer`, `calendar`, `alert`, `alertCircle`, `info`, `check`, `checkCircle`, `close`, `closeCircle`, `plus`, `minus`, `chevronRight`, `chevronDown`, `arrowLeft`, `home`, `user`, `building`, `warehouse`, `clipboard`, `activity`, `history`, `refresh`, `offline`, `wifiOff`, `smartphone`, `server`, `camera`, `image`, `search`, `logout`, `swap`, `phone`, `signature`, `undo`, `inbox`, `trash`, `more`, `lock`, `mail`, `file`. Pour en ajouter une, voir l'en-tête de `iconPaths.ts`.

## Navigation

`src/navigation/tabs.ts` dit quels onglets (selon `profile.permissions`) et comment passer de l'un à l'autre ; `SpaceLayout.tsx` pose la pile et la barre, sur les seuls chemins racines. Un écran enfant n'a pas de barre : il passe `onBack={() => router.back()}`. Les chemins existants ne changent pas. Les écrans à terminer : `DriverScanScreen`, `DriverActivityScreen`, `DepotScanScreen`. `HomeScreen` reste à remplacer par les tableaux de bord : `open-*`, `logout` et `open-sync` y restent atteignables pour les parcours.
