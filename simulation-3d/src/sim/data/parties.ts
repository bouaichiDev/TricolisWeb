/**
 * Données de démonstration — ENTIÈREMENT FICTIVES.
 *
 * Aucune de ces valeurs ne provient de la base Tricolis et aucune n'y est
 * écrite. Noms, adresses, immatriculations et références sont inventés.
 */
import type { VehicleKind } from '../layout/vehiclePath'

export interface Customer { code: string; name: string; address: string; contact: string }

/** Donneurs d'ordre (clients de Tricolis), à ne pas confondre avec les destinataires. */
export const CUSTOMERS: Record<string, Customer> = {
  MLU: { code: 'MLU', name: 'Maison Lumière', address: 'ZI Les Gaulnes, 69150 Décines', contact: 'Paul Girard — 04 78 00 11 22' },
  ABC: { code: 'ABC', name: 'Atelier Bois & Co', address: '8 allée des Artisans, 69800 Saint-Priest', contact: 'Léa Fontaine — 04 72 00 33 44' },
  TNV: { code: 'TNV', name: 'TechNova Distribution', address: '21 rue de l’Innovation, 69100 Villeurbanne', contact: 'Hugo Blanc — 04 37 00 55 66' },
}

export interface Recipient { name: string; address: string; phone: string }

/** Destinataires finaux : adresse et contacts portés par le service de livraison. */
export const RECIPIENTS: Record<string, Recipient> = {
  martin: { name: 'Claire Martin', address: '12 rue des Tilleuls, 69500 Bron', phone: '06 10 20 30 40' },
  roche: { name: 'Julien Roche', address: '12 rue des Tilleuls, 69500 Bron (bât. B)', phone: '06 50 60 70 80' },
  durand: { name: 'Société Durand Optique', address: '12 rue des Tilleuls, 69500 Bron', phone: '04 78 90 12 34' },
}

export interface DepotDef { code: string; name: string }

export const DEPOTS: Record<string, DepotDef> = {
  'DEP-LYS': { code: 'DEP-LYS', name: 'Dépôt Lyon-Est' },
  'DEP-GRE': { code: 'DEP-GRE', name: 'Dépôt Grenoble' },
}

export interface VehicleDef { id: string; kind: VehicleKind; label: string; plate: string; capacity: string }

export const VEHICLES: Record<string, VehicleDef> = {
  'VH-01': { id: 'VH-01', kind: 'truck', label: 'Porteur 12 t', plate: 'GB-412-TR', capacity: '12 t · 40 m³' },
  'VH-02': { id: 'VH-02', kind: 'van', label: 'Fourgon 20 m³', plate: 'FK-208-LV', capacity: '1,2 t · 20 m³' },
}

export interface ActorDef { id: string; name: string; role: string; color: string }

export const ACTORS: Record<string, ActorDef> = {
  'drv-karim': { id: 'drv-karim', name: 'Karim Benali', role: 'Chauffeur (VH-01)', color: '#2563eb' },
  'drv-sophie': { id: 'drv-sophie', name: 'Sophie Laurent', role: 'Chauffeuse-monteuse (VH-02)', color: '#0891b2' },
  'clk-lucas': { id: 'clk-lucas', name: 'Lucas Moreau', role: 'Magasinier — Lyon-Est', color: '#ea580c' },
  'clk-nadia': { id: 'clk-nadia', name: 'Nadia Haddad', role: 'Magasinière — Grenoble', color: '#c2410c' },
  'pln-ines': { id: 'pln-ines', name: 'Inès Garnier', role: 'Planificatrice', color: '#7c3aed' },
  'shp-paul': { id: 'shp-paul', name: 'Paul Girard', role: 'Expédition Maison Lumière', color: '#65a30d' },
  'rcp-client': { id: 'rcp-client', name: 'Destinataire', role: 'Client final', color: '#db2777' },
}

/** Rôles affichés sur chaque étape (qui agit). */
export const ROLES = {
  shipper: 'Donneur d’ordre',
  planner: 'Planificateur',
  driver: 'Chauffeur',
  clerk: 'Magasinier',
  recipient: 'Destinataire',
  backoffice: 'Back-office',
  system: 'Tricolis',
} as const
