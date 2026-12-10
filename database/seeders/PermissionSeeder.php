<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Identity\Models\Permission;
use Illuminate\Database\Seeder;

class PermissionSeeder extends Seeder
{
    /**
     * Référentiel des permissions.
     *
     * La section de menu n'y figure pas : elle est déduite du module par
     * `PermissionMenuMap`, avec les rares exceptions déclarées par code. La
     * répéter sur 188 lignes inviterait à l'incohérence.
     *
     * @var array<int, array{code: string, name: string, module: string, action: string}>
     */
    private array $permissions = [
        ['code' => 'dashboard.view', 'name' => 'Voir le tableau de bord', 'module' => 'dashboard', 'action' => 'view'],

        // Régler ce qu'un rôle voit sur son tableau de bord. Distincte de
        // `roles.update`, qui gouverne le jeu de permissions : composer un
        // tableau de bord ne donne aucun droit — chaque widget reste soumis à
        // sa propre permission — et devoir accorder `roles.update` pour ranger
        // des cartes aurait obligé à confier bien plus que ce qu'on voulait.
        ['code' => 'dashboard.configure', 'name' => 'Configurer le tableau de bord d\'un rôle', 'module' => 'dashboard', 'action' => 'configure'],

        // La configuration de l'installation elle-meme : le logo par defaut,
        // et ce qui s'y ajoutera. Reservee a la plateforme — un organisme n'a
        // pas a decider de l'apparence de l'outil qu'il partage avec d'autres.
        //
        // Il n'y a pas de `platform_settings.view` : lire est ouvert a tout
        // compte authentifie, la barre laterale de chacun en dependant.
        ['code' => 'platform_settings.update', 'name' => 'Configurer la plateforme', 'module' => 'platform_settings', 'action' => 'update'],

        ['code' => 'organizations.view', 'name' => 'Voir les organisations', 'module' => 'organizations', 'action' => 'view'],
        ['code' => 'organizations.create', 'name' => 'Créer une organisation', 'module' => 'organizations', 'action' => 'create'],
        ['code' => 'organizations.update', 'name' => 'Modifier une organisation', 'module' => 'organizations', 'action' => 'update'],
        ['code' => 'organizations.delete', 'name' => 'Supprimer une organisation', 'module' => 'organizations', 'action' => 'delete'],

        ['code' => 'statuses.view', 'name' => 'Voir les statuts', 'module' => 'statuses', 'action' => 'view'],
        ['code' => 'statuses.create', 'name' => 'Créer un statut', 'module' => 'statuses', 'action' => 'create'],
        ['code' => 'statuses.update', 'name' => 'Modifier un statut', 'module' => 'statuses', 'action' => 'update'],
        ['code' => 'statuses.delete', 'name' => 'Supprimer un statut', 'module' => 'statuses', 'action' => 'delete'],

        ['code' => 'subscriptions.view', 'name' => 'Voir l\'abonnement', 'module' => 'subscriptions', 'action' => 'view'],
        ['code' => 'subscriptions.create', 'name' => 'Souscrire un abonnement', 'module' => 'subscriptions', 'action' => 'create'],
        ['code' => 'subscriptions.update', 'name' => 'Modifier l\'abonnement', 'module' => 'subscriptions', 'action' => 'update'],
        ['code' => 'subscriptions.delete', 'name' => 'Résilier l\'abonnement', 'module' => 'subscriptions', 'action' => 'delete'],

        ['code' => 'users.view', 'name' => 'Voir les utilisateurs', 'module' => 'users', 'action' => 'view'],
        ['code' => 'users.create', 'name' => 'Créer un utilisateur', 'module' => 'users', 'action' => 'create'],
        ['code' => 'users.update', 'name' => 'Modifier un utilisateur', 'module' => 'users', 'action' => 'update'],
        ['code' => 'users.disable', 'name' => 'Désactiver un utilisateur', 'module' => 'users', 'action' => 'disable'],
        ['code' => 'users.assign_roles', 'name' => 'Affecter des rôles', 'module' => 'users', 'action' => 'assign_roles'],
        // Distincte de `users.update` : renommer un compte et pouvoir entrer
        // dedans ne sont pas le meme pouvoir. Un role qui corrige une faute de
        // frappe n'a pas a pouvoir prendre la place de quelqu'un.
        ['code' => 'users.reset_password', 'name' => 'Réinitialiser un mot de passe', 'module' => 'users', 'action' => 'reset_password'],

        ['code' => 'roles.view', 'name' => 'Voir les rôles', 'module' => 'roles', 'action' => 'view'],
        ['code' => 'roles.create', 'name' => 'Créer un rôle', 'module' => 'roles', 'action' => 'create'],
        ['code' => 'roles.update', 'name' => 'Modifier un rôle', 'module' => 'roles', 'action' => 'update'],
        ['code' => 'roles.delete', 'name' => 'Supprimer un rôle', 'module' => 'roles', 'action' => 'delete'],
        ['code' => 'roles.assign_permissions', 'name' => 'Affecter des permissions', 'module' => 'roles', 'action' => 'assign_permissions'],

        ['code' => 'agencies.view', 'name' => 'Voir les agences', 'module' => 'agencies', 'action' => 'view'],
        ['code' => 'agencies.create', 'name' => 'Créer une agence', 'module' => 'agencies', 'action' => 'create'],
        ['code' => 'agencies.update', 'name' => 'Modifier une agence', 'module' => 'agencies', 'action' => 'update'],
        ['code' => 'agencies.delete', 'name' => 'Supprimer une agence', 'module' => 'agencies', 'action' => 'delete'],

        ['code' => 'depots.view', 'name' => 'Voir les dépôts', 'module' => 'depots', 'action' => 'view'],
        ['code' => 'depots.create', 'name' => 'Créer un dépôt', 'module' => 'depots', 'action' => 'create'],
        ['code' => 'depots.update', 'name' => 'Modifier un dépôt', 'module' => 'depots', 'action' => 'update'],
        ['code' => 'depots.delete', 'name' => 'Supprimer un dépôt', 'module' => 'depots', 'action' => 'delete'],

        ['code' => 'customers.view', 'name' => 'Voir les clients', 'module' => 'customers', 'action' => 'view'],
        ['code' => 'customers.create', 'name' => 'Créer un client', 'module' => 'customers', 'action' => 'create'],
        ['code' => 'customers.update', 'name' => 'Modifier un client', 'module' => 'customers', 'action' => 'update'],
        ['code' => 'customers.delete', 'name' => 'Supprimer un client', 'module' => 'customers', 'action' => 'delete'],
        ['code' => 'customers.block', 'name' => 'Bloquer un client', 'module' => 'customers', 'action' => 'block'],

        ['code' => 'addresses.view', 'name' => 'Voir les adresses', 'module' => 'addresses', 'action' => 'view'],
        ['code' => 'addresses.create', 'name' => 'Créer une adresse', 'module' => 'addresses', 'action' => 'create'],
        ['code' => 'addresses.update', 'name' => 'Modifier une adresse', 'module' => 'addresses', 'action' => 'update'],
        ['code' => 'addresses.delete', 'name' => 'Supprimer une adresse', 'module' => 'addresses', 'action' => 'delete'],

        ['code' => 'contacts.view', 'name' => 'Voir les contacts', 'module' => 'contacts', 'action' => 'view'],
        ['code' => 'contacts.create', 'name' => 'Créer un contact', 'module' => 'contacts', 'action' => 'create'],
        ['code' => 'contacts.update', 'name' => 'Modifier un contact', 'module' => 'contacts', 'action' => 'update'],
        ['code' => 'contacts.delete', 'name' => 'Supprimer un contact', 'module' => 'contacts', 'action' => 'delete'],

        ['code' => 'customer_sites.view', 'name' => 'Voir les sites client', 'module' => 'customer_sites', 'action' => 'view'],
        ['code' => 'customer_sites.create', 'name' => 'Créer un site client', 'module' => 'customer_sites', 'action' => 'create'],
        ['code' => 'customer_sites.update', 'name' => 'Modifier un site client', 'module' => 'customer_sites', 'action' => 'update'],
        ['code' => 'customer_sites.delete', 'name' => 'Supprimer un site client', 'module' => 'customer_sites', 'action' => 'delete'],

        ['code' => 'documents.view', 'name' => 'Voir les documents', 'module' => 'documents', 'action' => 'view'],
        ['code' => 'documents.upload', 'name' => 'Téléverser un document', 'module' => 'documents', 'action' => 'upload'],
        ['code' => 'documents.delete', 'name' => 'Supprimer un document', 'module' => 'documents', 'action' => 'delete'],

        ['code' => 'audit.view', 'name' => 'Voir le journal d\'audit', 'module' => 'audit', 'action' => 'view'],

        ['code' => 'catalogs.view', 'name' => 'Voir les catalogues', 'module' => 'catalogs', 'action' => 'view'],
        ['code' => 'catalogs.create', 'name' => 'Créer un catalogue', 'module' => 'catalogs', 'action' => 'create'],
        ['code' => 'catalogs.update', 'name' => 'Modifier un catalogue', 'module' => 'catalogs', 'action' => 'update'],
        ['code' => 'catalogs.delete', 'name' => 'Supprimer un catalogue', 'module' => 'catalogs', 'action' => 'delete'],

        ['code' => 'orders.view', 'name' => 'Voir les commandes', 'module' => 'orders', 'action' => 'view'],
        ['code' => 'orders.create', 'name' => 'Créer une commande', 'module' => 'orders', 'action' => 'create'],
        ['code' => 'orders.update', 'name' => 'Modifier une commande', 'module' => 'orders', 'action' => 'update'],
        ['code' => 'orders.delete', 'name' => 'Supprimer une commande', 'module' => 'orders', 'action' => 'delete'],
        ['code' => 'orders.cancel', 'name' => 'Annuler une commande', 'module' => 'orders', 'action' => 'cancel'],
        ['code' => 'orders.duplicate', 'name' => 'Dupliquer une commande', 'module' => 'orders', 'action' => 'duplicate'],
        ['code' => 'orders.change_status', 'name' => 'Changer le statut d’une commande', 'module' => 'orders', 'action' => 'change_status'],

        ['code' => 'order_lines.view', 'name' => 'Voir les lignes de commande', 'module' => 'order_lines', 'action' => 'view'],
        ['code' => 'order_lines.create', 'name' => 'Ajouter une ligne de commande', 'module' => 'order_lines', 'action' => 'create'],
        ['code' => 'order_lines.update', 'name' => 'Modifier une ligne de commande', 'module' => 'order_lines', 'action' => 'update'],
        ['code' => 'order_lines.delete', 'name' => 'Supprimer une ligne de commande', 'module' => 'order_lines', 'action' => 'delete'],

        // Les référentiels « types de colis » et « types de regroupement » sont
        // gouvernés par les permissions du module Colis : le cahier des charges
        // ne prévoit pas de permission propre, et en inventer une créerait un
        // code que rien ne vérifie ailleurs.
        ['code' => 'packages.view', 'name' => 'Voir les colis', 'module' => 'packages', 'action' => 'view'],
        ['code' => 'packages.create', 'name' => 'Créer un colis', 'module' => 'packages', 'action' => 'create'],
        ['code' => 'packages.update', 'name' => 'Modifier un colis', 'module' => 'packages', 'action' => 'update'],
        ['code' => 'packages.delete', 'name' => 'Supprimer un colis', 'module' => 'packages', 'action' => 'delete'],
        ['code' => 'packages.store', 'name' => 'Ranger un colis à un emplacement du dépôt', 'module' => 'packages', 'action' => 'store'],
        // Colis introuvables et anomalies. Régulariser est à part : c'est une décision qui peut
        // corriger le stock, distincte de l'enquête ; l'approbation reste à `stock_adjustment_requests.review`.
        ['code' => 'packages.view_anomalies', 'name' => 'Voir les anomalies de colis et leur historique', 'module' => 'packages', 'action' => 'view_anomalies'],
        ['code' => 'packages.manage_anomalies', 'name' => 'Ouvrir et instruire une anomalie, confirmer un colis retrouvé', 'module' => 'packages', 'action' => 'manage_anomalies'],
        ['code' => 'packages.regularize_anomalies', 'name' => 'Régulariser une anomalie de colis', 'module' => 'packages', 'action' => 'regularize_anomalies'],
        ['code' => 'packages.reintegrate_anomalies', 'name' => 'Réintégrer au stock un colis retrouvé après régularisation', 'module' => 'packages', 'action' => 'reintegrate_anomalies'],

        ['code' => 'services.view', 'name' => 'Voir les services', 'module' => 'services', 'action' => 'view'],
        ['code' => 'services.create', 'name' => 'Créer un service', 'module' => 'services', 'action' => 'create'],
        ['code' => 'services.update', 'name' => 'Modifier un service', 'module' => 'services', 'action' => 'update'],
        ['code' => 'services.delete', 'name' => 'Supprimer un service', 'module' => 'services', 'action' => 'delete'],

        ['code' => 'order_services.view', 'name' => 'Voir les services d’une commande', 'module' => 'order_services', 'action' => 'view'],
        ['code' => 'order_services.create', 'name' => 'Ajouter un service à une commande', 'module' => 'order_services', 'action' => 'create'],
        ['code' => 'order_services.update', 'name' => 'Modifier un service de commande', 'module' => 'order_services', 'action' => 'update'],
        ['code' => 'order_services.delete', 'name' => 'Supprimer un service de commande', 'module' => 'order_services', 'action' => 'delete'],
        ['code' => 'order_services.change_status', 'name' => 'Changer le statut d’un service', 'module' => 'order_services', 'action' => 'change_status'],

        ['code' => 'providers.view', 'name' => 'Voir les fournisseurs', 'module' => 'providers', 'action' => 'view'],
        ['code' => 'providers.create', 'name' => 'Créer un fournisseur', 'module' => 'providers', 'action' => 'create'],
        ['code' => 'providers.update', 'name' => 'Modifier un fournisseur', 'module' => 'providers', 'action' => 'update'],
        ['code' => 'providers.delete', 'name' => 'Supprimer un fournisseur', 'module' => 'providers', 'action' => 'delete'],

        ['code' => 'drivers.view', 'name' => 'Voir les chauffeurs', 'module' => 'drivers', 'action' => 'view'],
        ['code' => 'drivers.create', 'name' => 'Créer un chauffeur', 'module' => 'drivers', 'action' => 'create'],
        ['code' => 'drivers.update', 'name' => 'Modifier un chauffeur', 'module' => 'drivers', 'action' => 'update'],
        ['code' => 'drivers.delete', 'name' => 'Supprimer un chauffeur', 'module' => 'drivers', 'action' => 'delete'],

        ['code' => 'measurement_units.manage', 'name' => 'Gérer les unités de mesure', 'module' => 'measurement_units', 'action' => 'manage'],
        ['code' => 'resources.capacities.manage', 'name' => 'Gérer les capacités des ressources', 'module' => 'resources', 'action' => 'capacities.manage'],
        ['code' => 'resources.availability.view', 'name' => 'Voir les disponibilités des ressources', 'module' => 'resources', 'action' => 'availability.view'],
        ['code' => 'resources.availability.manage', 'name' => 'Gérer les disponibilités des ressources', 'module' => 'resources', 'action' => 'availability.manage'],
        ['code' => 'resources.costs.view', 'name' => 'Voir les coûts des ressources', 'module' => 'resources', 'action' => 'costs.view'],
        ['code' => 'resources.costs.manage', 'name' => 'Gérer les coûts des ressources', 'module' => 'resources', 'action' => 'costs.manage'],
        ['code' => 'qualifications.manage', 'name' => 'Gérer les aptitudes', 'module' => 'qualifications', 'action' => 'manage'],
        ['code' => 'resources.qualifications.grant', 'name' => 'Attribuer les aptitudes aux ressources', 'module' => 'resources', 'action' => 'qualifications.grant'],
        ['code' => 'teams.view', 'name' => 'Voir les équipes', 'module' => 'teams', 'action' => 'view'],
        ['code' => 'teams.create', 'name' => 'Créer une équipe', 'module' => 'teams', 'action' => 'create'],
        ['code' => 'teams.update', 'name' => 'Modifier une équipe', 'module' => 'teams', 'action' => 'update'],
        ['code' => 'teams.delete', 'name' => 'Supprimer une équipe', 'module' => 'teams', 'action' => 'delete'],
        ['code' => 'drivers.correct_activities', 'name' => 'Corriger les temps des chauffeurs', 'module' => 'drivers', 'action' => 'correct_activities'],

        // Un seul module pour tous les référentiels de type : un référentiel
        // ajouté par l'organisme serait sinon inaccessible jusqu'à ce qu'on lui
        // écrive sa permission.
        ['code' => 'types.view', 'name' => 'Voir les types', 'module' => 'types', 'action' => 'view'],
        ['code' => 'types.create', 'name' => 'Créer un type', 'module' => 'types', 'action' => 'create'],
        ['code' => 'types.update', 'name' => 'Modifier un type', 'module' => 'types', 'action' => 'update'],
        ['code' => 'types.delete', 'name' => 'Supprimer un type', 'module' => 'types', 'action' => 'delete'],

        ['code' => 'vehicles.view', 'name' => 'Voir les véhicules', 'module' => 'vehicles', 'action' => 'view'],
        ['code' => 'vehicles.create', 'name' => 'Créer un véhicule', 'module' => 'vehicles', 'action' => 'create'],
        ['code' => 'vehicles.update', 'name' => 'Modifier un véhicule', 'module' => 'vehicles', 'action' => 'update'],
        ['code' => 'vehicles.delete', 'name' => 'Supprimer un véhicule', 'module' => 'vehicles', 'action' => 'delete'],
        ['code' => 'trailers.view', 'name' => 'Voir les remorques', 'module' => 'trailers', 'action' => 'view'],
        ['code' => 'trailers.create', 'name' => 'Créer une remorque', 'module' => 'trailers', 'action' => 'create'],
        ['code' => 'trailers.update', 'name' => 'Modifier une remorque', 'module' => 'trailers', 'action' => 'update'],
        ['code' => 'trailers.delete', 'name' => 'Supprimer une remorque', 'module' => 'trailers', 'action' => 'delete'],
        ['code' => 'handling_equipment.view', 'name' => 'Voir les engins de manutention', 'module' => 'handling_equipment', 'action' => 'view'],
        ['code' => 'handling_equipment.create', 'name' => 'Créer un engin de manutention', 'module' => 'handling_equipment', 'action' => 'create'],
        ['code' => 'handling_equipment.update', 'name' => 'Modifier un engin de manutention', 'module' => 'handling_equipment', 'action' => 'update'],
        ['code' => 'handling_equipment.delete', 'name' => 'Supprimer un engin de manutention', 'module' => 'handling_equipment', 'action' => 'delete'],

        ['code' => 'tours.view', 'name' => 'Voir les tournées', 'module' => 'tours', 'action' => 'view'],
        ['code' => 'tours.create', 'name' => 'Créer une tournée', 'module' => 'tours', 'action' => 'create'],
        ['code' => 'tours.update', 'name' => 'Modifier une tournée', 'module' => 'tours', 'action' => 'update'],
        ['code' => 'tours.delete', 'name' => 'Supprimer une tournée', 'module' => 'tours', 'action' => 'delete'],
        ['code' => 'tours.prepare', 'name' => 'Préparer les colis d’une tournée au dépôt', 'module' => 'tours', 'action' => 'prepare'],
        ['code' => 'tours.receive_returns', 'name' => 'Réceptionner les retours de tournée au dépôt', 'module' => 'tours', 'action' => 'receive_returns'],

        ['code' => 'tour_stops.view', 'name' => 'Voir les arrêts', 'module' => 'tour_stops', 'action' => 'view'],
        ['code' => 'tour_stops.create', 'name' => 'Créer un arrêt', 'module' => 'tour_stops', 'action' => 'create'],
        ['code' => 'tour_stops.update', 'name' => 'Modifier un arrêt', 'module' => 'tour_stops', 'action' => 'update'],
        ['code' => 'tour_stops.delete', 'name' => 'Supprimer un arrêt', 'module' => 'tour_stops', 'action' => 'delete'],
        ['code' => 'tour_stops.reorder', 'name' => 'Réordonner les arrêts', 'module' => 'tour_stops', 'action' => 'reorder'],

        ['code' => 'tour_stop_services.view', 'name' => 'Voir les services planifiés', 'module' => 'tour_stop_services', 'action' => 'view'],
        ['code' => 'tour_stop_services.create', 'name' => 'Planifier un service', 'module' => 'tour_stop_services', 'action' => 'create'],
        ['code' => 'tour_stop_services.update', 'name' => 'Modifier un service planifié', 'module' => 'tour_stop_services', 'action' => 'update'],
        ['code' => 'tour_stop_services.delete', 'name' => 'Retirer un service planifié', 'module' => 'tour_stop_services', 'action' => 'delete'],
        ['code' => 'tour_stop_services.reorder', 'name' => 'Réordonner les services d\'un arrêt', 'module' => 'tour_stop_services', 'action' => 'reorder'],

        ['code' => 'tour_periods.view', 'name' => 'Voir les périodes', 'module' => 'tour_periods', 'action' => 'view'],
        ['code' => 'tour_periods.create', 'name' => 'Créer une période', 'module' => 'tour_periods', 'action' => 'create'],
        ['code' => 'tour_periods.update', 'name' => 'Modifier une période', 'module' => 'tour_periods', 'action' => 'update'],
        ['code' => 'tour_periods.delete', 'name' => 'Supprimer une période', 'module' => 'tour_periods', 'action' => 'delete'],
        ['code' => 'tour_periods.reorder', 'name' => 'Réordonner les périodes', 'module' => 'tour_periods', 'action' => 'reorder'],

        ['code' => 'tour_period_assignments.view', 'name' => 'Voir les affectations', 'module' => 'tour_period_assignments', 'action' => 'view'],
        ['code' => 'tour_period_assignments.create', 'name' => 'Créer une affectation', 'module' => 'tour_period_assignments', 'action' => 'create'],
        ['code' => 'tour_period_assignments.update', 'name' => 'Modifier une affectation', 'module' => 'tour_period_assignments', 'action' => 'update'],
        ['code' => 'tour_period_assignments.delete', 'name' => 'Supprimer une affectation', 'module' => 'tour_period_assignments', 'action' => 'delete'],

        ['code' => 'tracking_events.view', 'name' => 'Voir les événements de suivi', 'module' => 'tracking_events', 'action' => 'view'],
        ['code' => 'tracking_events.create', 'name' => 'Créer un événement de suivi', 'module' => 'tracking_events', 'action' => 'create'],

        // Le parcours client : quels statuts deviennent des etapes visibles.
        ['code' => 'tracking_event_definitions.view', 'name' => 'Voir le parcours client', 'module' => 'tracking_event_definitions', 'action' => 'view'],
        ['code' => 'tracking_event_definitions.create', 'name' => 'Ajouter une etape au parcours', 'module' => 'tracking_event_definitions', 'action' => 'create'],
        ['code' => 'tracking_event_definitions.update', 'name' => 'Modifier une etape du parcours', 'module' => 'tracking_event_definitions', 'action' => 'update'],
        ['code' => 'tracking_event_definitions.delete', 'name' => 'Supprimer une etape du parcours', 'module' => 'tracking_event_definitions', 'action' => 'delete'],

        // Les API externes appelees par l'organisme.
        ['code' => 'api_configurations.view', 'name' => 'Voir les API externes', 'module' => 'api_configurations', 'action' => 'view'],
        ['code' => 'api_configurations.create', 'name' => 'Ajouter une API externe', 'module' => 'api_configurations', 'action' => 'create'],
        ['code' => 'api_configurations.update', 'name' => 'Modifier une API externe', 'module' => 'api_configurations', 'action' => 'update'],
        ['code' => 'api_configurations.delete', 'name' => 'Supprimer une API externe', 'module' => 'api_configurations', 'action' => 'delete'],

        // La boite d'envoi de l'organisation : d'ou partent ses courriers.
        // Pas de `create` — la configuration est unique, l'ecrire et la
        // modifier sont le meme geste.
        ['code' => 'mail_configuration.view', 'name' => 'Voir la messagerie d’envoi', 'module' => 'mail_configuration', 'action' => 'view'],
        ['code' => 'mail_configuration.update', 'name' => 'Régler la messagerie d’envoi', 'module' => 'mail_configuration', 'action' => 'update'],
        ['code' => 'mail_configuration.delete', 'name' => 'Supprimer la messagerie d’envoi', 'module' => 'mail_configuration', 'action' => 'delete'],

        ['code' => 'proofs_of_delivery.view', 'name' => 'Voir les preuves de livraison', 'module' => 'proofs_of_delivery', 'action' => 'view'],
        ['code' => 'proofs_of_delivery.create', 'name' => 'Créer une preuve de livraison', 'module' => 'proofs_of_delivery', 'action' => 'create'],

        ['code' => 'claims.view', 'name' => 'Voir les réclamations', 'module' => 'claims', 'action' => 'view'],
        ['code' => 'claims.create', 'name' => 'Créer une réclamation', 'module' => 'claims', 'action' => 'create'],
        ['code' => 'claims.update', 'name' => 'Modifier une réclamation', 'module' => 'claims', 'action' => 'update'],
        ['code' => 'claims.delete', 'name' => 'Supprimer une réclamation', 'module' => 'claims', 'action' => 'delete'],

        // Encaissements sur un service : le chauffeur déclare depuis l’application, le back-office pose l’attendu et tranche.
        ['code' => 'collections.view', 'name' => 'Voir les encaissements', 'module' => 'collections', 'action' => 'view'],
        ['code' => 'collections.manage', 'name' => 'Fixer le montant à encaisser sur un service', 'module' => 'collections', 'action' => 'manage'],
        ['code' => 'collections.validate', 'name' => 'Valider ou refuser une déclaration d’encaissement', 'module' => 'collections', 'action' => 'validate'],
        ['code' => 'collections.declare', 'name' => 'Déclarer un encaissement (chauffeur)', 'module' => 'collections', 'action' => 'declare'],

        ['code' => 'invoices.view', 'name' => 'Voir les factures', 'module' => 'invoices', 'action' => 'view'],
        ['code' => 'invoices.create', 'name' => 'Créer une facture', 'module' => 'invoices', 'action' => 'create'],
        ['code' => 'invoices.update', 'name' => 'Modifier une facture', 'module' => 'invoices', 'action' => 'update'],
        ['code' => 'invoices.delete', 'name' => 'Supprimer une facture', 'module' => 'invoices', 'action' => 'delete'],
        // La clôture est à part, comme le §111 le demande : elle fige la facture
        // et déclenche son envoi chez le client. Qui corrige une ligne ne devrait
        // pas, du même droit, transmettre un document irréversible.
        ['code' => 'invoices.close', 'name' => 'Clôturer une facture', 'module' => 'invoices', 'action' => 'close'],

        ['code' => 'invoice_lines.view', 'name' => 'Voir les lignes de facture', 'module' => 'invoice_lines', 'action' => 'view'],
        ['code' => 'invoice_lines.create', 'name' => 'Ajouter une ligne de facture', 'module' => 'invoice_lines', 'action' => 'create'],
        ['code' => 'invoice_lines.update', 'name' => 'Modifier une ligne de facture', 'module' => 'invoice_lines', 'action' => 'update'],
        ['code' => 'invoice_lines.delete', 'name' => 'Supprimer une ligne de facture', 'module' => 'invoice_lines', 'action' => 'delete'],

        ['code' => 'provider_settlements.view', 'name' => 'Voir les décomptes fournisseurs', 'module' => 'provider_settlements', 'action' => 'view'],
        ['code' => 'provider_settlements.create', 'name' => 'Créer un décompte fournisseur', 'module' => 'provider_settlements', 'action' => 'create'],
        ['code' => 'provider_settlements.update', 'name' => 'Modifier un décompte fournisseur', 'module' => 'provider_settlements', 'action' => 'update'],
        ['code' => 'provider_settlements.delete', 'name' => 'Supprimer un décompte fournisseur', 'module' => 'provider_settlements', 'action' => 'delete'],

        ['code' => 'provider_settlement_lines.view', 'name' => 'Voir les lignes de décompte', 'module' => 'provider_settlement_lines', 'action' => 'view'],
        ['code' => 'provider_settlement_lines.create', 'name' => 'Ajouter une ligne de décompte', 'module' => 'provider_settlement_lines', 'action' => 'create'],
        ['code' => 'provider_settlement_lines.update', 'name' => 'Modifier une ligne de décompte', 'module' => 'provider_settlement_lines', 'action' => 'update'],
        ['code' => 'provider_settlement_lines.delete', 'name' => 'Supprimer une ligne de décompte', 'module' => 'provider_settlement_lines', 'action' => 'delete'],

        // Réceptions (conception mobile) : le constat est séparé de la clôture,
        // qui fige la réception ; le rattachement des agents se gère à part.
        ['code' => 'receptions.view', 'name' => 'Voir les réceptions', 'module' => 'receptions', 'action' => 'view'],
        ['code' => 'receptions.check', 'name' => 'Constater les colis d’une réception', 'module' => 'receptions', 'action' => 'check'],
        // Refuser un colis présenté (non accepté, il repart) : motif obligatoire, droit distinct du constat.
        ['code' => 'receptions.refuse', 'name' => 'Refuser un colis présenté en réception', 'module' => 'receptions', 'action' => 'refuse'],
        ['code' => 'receptions.close', 'name' => 'Clôturer ou rouvrir une réception', 'module' => 'receptions', 'action' => 'close'],
        // Clôture exceptionnelle (colis non constatés) : motivée et signée, droit distinct de la clôture normale.
        ['code' => 'receptions.close_partial', 'name' => 'Clôturer partiellement une réception', 'module' => 'receptions', 'action' => 'close_partial'],
        ['code' => 'receptions.resolve_exceptions', 'name' => 'Traiter les colis inconnus signalés en réception', 'module' => 'receptions', 'action' => 'resolve_exceptions'],
        // Créations exceptionnelles (écart 4) : hors import, motivées et auditées, chacune son droit.
        ['code' => 'receptions.create_exceptional', 'name' => 'Créer une réception exceptionnelle (transport non annoncé)', 'module' => 'receptions', 'action' => 'create_exceptional'],
        ['code' => 'packages.create_exceptional', 'name' => 'Créer un colis exceptionnel (colis physique sans fiche)', 'module' => 'packages', 'action' => 'create_exceptional'],
        // Rapprocher un colis sans fiche d'un colis déclaré, ou le créer (objectif 3).
        ['code' => 'packages.reconcile_provisional', 'name' => 'Rapprocher un colis sans fiche', 'module' => 'packages', 'action' => 'reconcile_provisional'],
        ['code' => 'packages.link_order_exceptional', 'name' => 'Associer exceptionnellement un colis à une réception', 'module' => 'packages', 'action' => 'link_order_exceptional'],
        ['code' => 'depot_users.manage', 'name' => 'Rattacher des agents aux dépôts', 'module' => 'depot_users', 'action' => 'manage'],
        // Quais de dépôt (écart 9) : où une tournée préparée attend son chargement.
        // Palettes physiques du dépôt : créer, charger, placer, démonter.
        // Codes-barres alternatifs (code externe d'un colis) : associer, désactiver.
        ['code' => 'package_barcodes.manage', 'name' => 'Associer ou désactiver un code-barres alternatif de colis', 'module' => 'package_barcodes', 'action' => 'manage'],
        ['code' => 'pallets.manage', 'name' => 'Gérer les palettes du dépôt', 'module' => 'pallets', 'action' => 'manage'],
        // Retrait client au dépôt (objectif 4) : remettre au bénéficiaire, consulter l'historique.
        ['code' => 'depot_pickups.handover', 'name' => 'Remettre un retrait client au dépôt', 'module' => 'depot_pickups', 'action' => 'handover'],
        ['code' => 'depot_pickups.view', 'name' => 'Voir les retraits client', 'module' => 'depot_pickups', 'action' => 'view'],
        // Transferts entre dépôts (objectif 5) : préparer et expédier au départ, consulter.
        ['code' => 'depot_transfers.manage', 'name' => 'Préparer et expédier un transfert entre dépôts', 'module' => 'depot_transfers', 'action' => 'manage'],
        ['code' => 'depot_transfers.view', 'name' => 'Voir les transferts entre dépôts', 'module' => 'depot_transfers', 'action' => 'view'],
        // Inventaire des colis (objectif 6) : compter, consulter, valider ou rejeter les écarts (sans effet sur le stock).
        ['code' => 'inventory.count', 'name' => 'Inventorier les colis d’un dépôt', 'module' => 'inventory', 'action' => 'count'],
        ['code' => 'inventory.view', 'name' => 'Voir les inventaires de colis', 'module' => 'inventory', 'action' => 'view'],
        ['code' => 'inventory.validate', 'name' => 'Valider ou rejeter les écarts d’inventaire', 'module' => 'inventory', 'action' => 'validate'],
        ['code' => 'depot_docks.manage', 'name' => 'Gérer les quais des dépôts', 'module' => 'depot_docks', 'action' => 'manage'],
        // Application mobile : chaque permission ouvre un espace.
        ['code' => 'mobile.depot.access', 'name' => 'Utiliser l’application mobile (dépôt)', 'module' => 'mobile', 'action' => 'depot_access'],
        ['code' => 'mobile.driver.access', 'name' => 'Utiliser l’application mobile (chauffeur)', 'module' => 'mobile', 'action' => 'driver_access'],
        ['code' => 'mobile_devices.manage', 'name' => 'Voir et révoquer les appareils mobiles', 'module' => 'mobile_devices', 'action' => 'manage'],

        ['code' => 'stock_items.view', 'name' => 'Voir les articles de stock', 'module' => 'stock_items', 'action' => 'view'],
        ['code' => 'stock_items.create', 'name' => 'Créer un article de stock', 'module' => 'stock_items', 'action' => 'create'],
        ['code' => 'stock_items.update', 'name' => 'Modifier un article de stock', 'module' => 'stock_items', 'action' => 'update'],
        ['code' => 'stock_items.delete', 'name' => 'Supprimer un article de stock', 'module' => 'stock_items', 'action' => 'delete'],

        ['code' => 'stock_locations.view', 'name' => 'Voir les emplacements', 'module' => 'stock_locations', 'action' => 'view'],
        ['code' => 'stock_locations.create', 'name' => 'Créer un emplacement', 'module' => 'stock_locations', 'action' => 'create'],
        ['code' => 'stock_locations.update', 'name' => 'Modifier un emplacement', 'module' => 'stock_locations', 'action' => 'update'],
        ['code' => 'stock_locations.delete', 'name' => 'Supprimer un emplacement', 'module' => 'stock_locations', 'action' => 'delete'],

        ['code' => 'stock_balances.view', 'name' => 'Voir les soldes de stock', 'module' => 'stock_balances', 'action' => 'view'],

        ['code' => 'stock_movements.view', 'name' => 'Voir les mouvements de stock', 'module' => 'stock_movements', 'action' => 'view'],
        ['code' => 'stock_movements.create', 'name' => 'Créer un mouvement de stock', 'module' => 'stock_movements', 'action' => 'create'],

        ['code' => 'stock_reservations.view', 'name' => 'Voir les réservations de stock', 'module' => 'stock_reservations', 'action' => 'view'],
        ['code' => 'stock_reservations.create', 'name' => 'Créer une réservation de stock', 'module' => 'stock_reservations', 'action' => 'create'],
        ['code' => 'stock_reservations.update', 'name' => 'Modifier une réservation de stock', 'module' => 'stock_reservations', 'action' => 'update'],
        ['code' => 'stock_reservations.release', 'name' => 'Libérer une réservation de stock', 'module' => 'stock_reservations', 'action' => 'release'],

        // Demandes de correction déposées au portail client (Phase 5b). Pas de
        // `create` interne : une demande naît chez le client. `review` accepte
        // ou refuse — accepter écrit un mouvement de stock.
        ['code' => 'stock_adjustment_requests.view', 'name' => 'Voir les demandes de correction', 'module' => 'stock_adjustment_requests', 'action' => 'view'],
        ['code' => 'stock_adjustment_requests.review', 'name' => 'Accepter ou refuser une demande', 'module' => 'stock_adjustment_requests', 'action' => 'review'],

        ['code' => 'customer_import_configurations.view', 'name' => 'Voir les configurations d\'import', 'module' => 'customer_import_configurations', 'action' => 'view'],
        ['code' => 'customer_import_configurations.create', 'name' => 'Créer une configuration d\'import', 'module' => 'customer_import_configurations', 'action' => 'create'],
        ['code' => 'customer_import_configurations.update', 'name' => 'Modifier une configuration d\'import', 'module' => 'customer_import_configurations', 'action' => 'update'],
        ['code' => 'customer_import_configurations.delete', 'name' => 'Supprimer une configuration d\'import', 'module' => 'customer_import_configurations', 'action' => 'delete'],

        ['code' => 'customer_api_configurations.view', 'name' => 'Voir les accès API clients', 'module' => 'customer_api_configurations', 'action' => 'view'],
        ['code' => 'customer_api_configurations.create', 'name' => 'Créer un accès API client', 'module' => 'customer_api_configurations', 'action' => 'create'],
        ['code' => 'customer_api_configurations.update', 'name' => 'Modifier un accès API client', 'module' => 'customer_api_configurations', 'action' => 'update'],
        ['code' => 'customer_api_configurations.delete', 'name' => 'Supprimer un accès API client', 'module' => 'customer_api_configurations', 'action' => 'delete'],
        ['code' => 'customer_api_configurations.rotate_key', 'name' => 'Renouveler une clé API client', 'module' => 'customer_api_configurations', 'action' => 'rotate_key'],

        ['code' => 'customer_export_configurations.view', 'name' => 'Voir les configurations d\'export', 'module' => 'customer_export_configurations', 'action' => 'view'],
        ['code' => 'customer_export_configurations.create', 'name' => 'Créer une configuration d\'export', 'module' => 'customer_export_configurations', 'action' => 'create'],
        ['code' => 'customer_export_configurations.update', 'name' => 'Modifier une configuration d\'export', 'module' => 'customer_export_configurations', 'action' => 'update'],
        ['code' => 'customer_export_configurations.delete', 'name' => 'Supprimer une configuration d\'export', 'module' => 'customer_export_configurations', 'action' => 'delete'],

        ['code' => 'export_jobs.view', 'name' => 'Voir les exports', 'module' => 'export_jobs', 'action' => 'view'],
        ['code' => 'export_jobs.create', 'name' => 'Déclencher un export', 'module' => 'export_jobs', 'action' => 'create'],
        ['code' => 'export_jobs.retry', 'name' => 'Relancer un export', 'module' => 'export_jobs', 'action' => 'retry'],

        // Tarification — phase 6 V2. Les listes, regles et matrices se
        // gouvernent ensemble : separer leurs droits obligerait a en accorder
        // trois pour composer un seul bareme.
        ['code' => 'price_lists.view', 'name' => 'Voir les tarifs', 'module' => 'price_lists', 'action' => 'view'],
        ['code' => 'price_lists.create', 'name' => 'Créer un tarif', 'module' => 'price_lists', 'action' => 'create'],
        ['code' => 'price_lists.update', 'name' => 'Modifier un tarif', 'module' => 'price_lists', 'action' => 'update'],
        ['code' => 'price_lists.delete', 'name' => 'Supprimer un tarif', 'module' => 'price_lists', 'action' => 'delete'],

        // Le catalogue des variables est un referentiel de plateforme, comme
        // les statuts : un organisme le lit pour ecrire ses baremes, il ne
        // l'ecrit pas. Sans cela, une formule ne voudrait plus dire la meme
        // chose d'un organisme a l'autre.
        ['code' => 'pricing_variables.view', 'name' => 'Voir les variables tarifaires', 'module' => 'pricing_variables', 'action' => 'view'],
        ['code' => 'pricing_variables.manage', 'name' => 'Gerer les variables tarifaires', 'module' => 'pricing_variables', 'action' => 'manage'],

        ['code' => 'pricing_calculations.view', 'name' => 'Historique des calculs tarifaires', 'module' => 'pricing_calculations', 'action' => 'view'],
        ['code' => 'pricing_calculations.calculate', 'name' => 'Calculer un tarif', 'module' => 'pricing_calculations', 'action' => 'calculate'],

        ['code' => 'templates.view', 'name' => 'Voir les modèles', 'module' => 'templates', 'action' => 'view'],
        ['code' => 'templates.create', 'name' => 'Créer un modèle', 'module' => 'templates', 'action' => 'create'],
        ['code' => 'templates.update', 'name' => 'Modifier un modèle', 'module' => 'templates', 'action' => 'update'],
        ['code' => 'templates.delete', 'name' => 'Supprimer un modèle', 'module' => 'templates', 'action' => 'delete'],

        // Le bon de livraison n'herite pas de `order_services.view` : consulter
        // la fiche d'un service et editer le document qui accompagne la
        // marchandise ne sont pas le meme pouvoir. La configuration de sa mise
        // en page reste, elle, sous `templates.*`.
        ['code' => 'delivery_notes.view', 'name' => 'Prévisualiser un bon de livraison', 'module' => 'delivery_notes', 'action' => 'view'],
        ['code' => 'delivery_notes.generate', 'name' => 'Générer un bon de livraison', 'module' => 'delivery_notes', 'action' => 'generate'],

        ['code' => 'communication_rules.view', 'name' => 'Voir les règles de communication', 'module' => 'communication_rules', 'action' => 'view'],
        ['code' => 'communication_rules.create', 'name' => 'Créer une règle de communication', 'module' => 'communication_rules', 'action' => 'create'],
        ['code' => 'communication_rules.update', 'name' => 'Modifier une règle de communication', 'module' => 'communication_rules', 'action' => 'update'],
        ['code' => 'communication_rules.delete', 'name' => 'Supprimer une règle de communication', 'module' => 'communication_rules', 'action' => 'delete'],

        ['code' => 'order_communications.view', 'name' => 'Voir les communications', 'module' => 'order_communications', 'action' => 'view'],
        ['code' => 'order_communications.create', 'name' => 'Créer une communication', 'module' => 'order_communications', 'action' => 'create'],
        ['code' => 'order_communications.update', 'name' => 'Modifier une communication', 'module' => 'order_communications', 'action' => 'update'],
        ['code' => 'order_communications.delete', 'name' => 'Supprimer une communication', 'module' => 'order_communications', 'action' => 'delete'],
        ['code' => 'order_communications.queue', 'name' => 'Mettre une communication en file', 'module' => 'order_communications', 'action' => 'queue'],
        ['code' => 'order_communications.cancel', 'name' => 'Annuler une communication', 'module' => 'order_communications', 'action' => 'cancel'],
        ['code' => 'order_communications.retry', 'name' => 'Relancer une communication', 'module' => 'order_communications', 'action' => 'retry'],

        ['code' => 'communication_attachments.view', 'name' => 'Voir les pièces jointes', 'module' => 'communication_attachments', 'action' => 'view'],
        ['code' => 'communication_attachments.create', 'name' => 'Ajouter une pièce jointe', 'module' => 'communication_attachments', 'action' => 'create'],
        ['code' => 'communication_attachments.delete', 'name' => 'Supprimer une pièce jointe', 'module' => 'communication_attachments', 'action' => 'delete'],
    ];

    /**
     * La section de menu est **réappliquée** à chaque exécution, alors que le
     * reste ne l'est qu'à la création.
     *
     * `firstOrCreate` ne touche pas une ligne existante : sur une base déjà
     * semée, la colonne resterait vide et le formulaire de rôle n'aurait rien
     * pour grouper. Le reclassement d'une permission d'une section à l'autre
     * doit d'ailleurs pouvoir se rejouer.
     */
    public function run(): void
    {
        foreach ($this->permissions as $permission) {
            $section = PermissionMenuMap::sectionFor($permission['code'], $permission['module']);

            Permission::updateOrCreate(
                ['code' => $permission['code']],
                [
                    'name' => $permission['name'],
                    'module' => $permission['module'],
                    'action' => $permission['action'],
                    'menu_section' => $section->value,
                ]
            );
        }
    }
}
