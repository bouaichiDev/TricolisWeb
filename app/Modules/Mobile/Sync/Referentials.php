<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Collections\Services\CollectionMethods;
use App\Modules\Drivers\Support\ActivityTypes;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\Handlers\CollectionDeclareHandler;
use App\Modules\Receptions\Support\DamageCauses;
use App\Modules\Receptions\Support\RefusalCauses;
use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Modules\Tours\Actions\AdvanceTourStop;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Shared\Database\MorphMap;

/**
 * Les référentiels que l'application met en cache pour travailler hors
 * ligne : statuts et transitions des entités qu'elle manipule, règles
 * paramétrées. Rien de ceci n'est écrit en dur dans l'application. Seul
 * `settings.collection.canDeclare` dépend du compte (son droit) : il entre dans `SnapshotEtag`.
 */
final class Referentials
{
    /** @var list<string> */
    public const array SOURCES = [
        MorphMap::RECEPTION, MorphMap::RECEPTION_PACKAGE, MorphMap::PACKAGE, MorphMap::TOUR, MorphMap::TOUR_STOP,
        MorphMap::TOUR_STOP_SERVICE, MorphMap::ORDER_SERVICE, MorphMap::ORDER_SERVICE_PACKAGE, MorphMap::CLAIM,
        MorphMap::ORDER_SERVICE_COLLECTION, MorphMap::COLLECTION_DECLARATION, MorphMap::STOCK_LOCATION,
    ];

    public function __construct(private CurrentMobileContext $context) {}

    /**
     * @return array<string, mixed>
     */
    public function all(): array
    {
        $statuses = Status::whereIn('source', self::SOURCES)->where('active', true)->orderBy('source')->orderBy('position')
            ->get(['id', 'source', 'code', 'label', 'position', 'requires_reason']);
        $codes = $statuses->pluck('code', 'id');

        return [
            'statuses' => $statuses->map(static fn (Status $status): array => [
                'source' => $status->source, 'code' => $status->code, 'label' => $status->label,
                'position' => $status->position, 'requiresReason' => (bool) $status->requires_reason,
            ])->values()->all(),
            'transitions' => StatusTransition::whereIn('from_status_id', $codes->keys())->get(['from_status_id', 'to_status_id'])
                ->filter(static fn (StatusTransition $transition): bool => $codes->has($transition->to_status_id))
                ->map(static fn (StatusTransition $transition): array => [
                    'source' => $statuses->firstWhere('id', $transition->from_status_id)?->source,
                    'from' => $codes[$transition->from_status_id], 'to' => $codes[$transition->to_status_id],
                ])->values()->all(),
            'settings' => [
                'receptionWindowDays' => DepotFeed::RECENT_DAYS,
                // Constat « endommagé » : causes codées proposées (une cause est obligatoire, « Autre » exige un commentaire).
                // Refus : motifs codés (vides tant que le métier ne les a pas fournis), motif écrit toujours exigé.
                'receptions' => ['damageCauses' => DamageCauses::settings(), 'refusalCauses' => RefusalCauses::settings()],
                // Rangement : statuts d'emplacement servis (où l'on range), et ceux signalés « temporaire » à l'agent.
                'storage' => [
                    'locationStatuses' => array_values((array) config('mobile.depot.storable_location_statuses')),
                    'temporaryLocationStatuses' => array_values((array) config('mobile.depot.temporary_location_statuses')),
                ],
                // Les codes de préparation que l'application pose sans choix : « à préparer » et « prêt » d'un geste.
                'preparation' => [
                    'pending' => (string) config('mobile.depot.preparation.pending', 'pending'),
                    'ready' => (string) config('mobile.depot.preparation.ready', 'prepared'),
                ],
                // Ce que la préparation peut poser (les codes actifs moins ceux d'après le chargement), et les états qu'elle ne touche plus.
                'prepare' => [
                    'targets' => $statuses->where('source', MorphMap::ORDER_SERVICE_PACKAGE)->pluck('code')->diff((array) config('mobile.depot.prepare_refused_targets'))->values()->all(),
                    'frozenSources' => array_values((array) config('mobile.depot.prepare_refused_sources')),
                ],
                'loading' => [
                    'ready' => (string) config('mobile.driver.loading.ready', 'prepared'),
                    'loaded' => (string) config('mobile.driver.loading.loaded', 'loaded'),
                ],
                'departure' => ['target' => (string) config('mobile.driver.depart_status', 'in_progress')],
                // Les règles de la clôture par le chauffeur : l'appareil montre le même récapitulatif hors ligne.
                'completion' => [
                    'target' => (string) config('mobile.driver.complete_status', 'completed'),
                    'allowWithAnomalies' => (bool) config('mobile.driver.completion.allow_with_anomalies', true),
                    'requireReason' => (bool) config('mobile.driver.completion.require_reason', true),
                    'closedStops' => array_map(static fn (TourStopStatus $status): string => $status->value, AdvanceTourStop::CLOSED),
                    'settledServices' => array_values((array) config('mobile.driver.completion.settled_services')),
                ],
                'claims' => ['types' => collect((array) config('mobile.driver.claim_types'))
                    ->map(static fn (string $label, string $code): array => ['code' => $code, 'label' => $label])->values()->all()],
                // Encaissement : moyens proposés (ceux que garde l'organisation), codes des déclarations (une déclarée n'est jamais validée), et le droit du compte.
                'collection' => [
                    'methods' => collect(CollectionMethods::for($this->context->resolvedOrganizationId()))
                        ->map(static fn (string $label, string $code): array => ['code' => $code, 'label' => $label])->values()->all(),
                    'statuses' => (array) config('collections.declaration_statuses'),
                    'canDeclare' => $this->context->can(CollectionDeclareHandler::PERMISSION),
                ],
                'delivery' => [
                    'delivered' => (string) config('mobile.driver.delivery.delivered', 'delivered'),
                    'outcomes' => array_values((array) config('mobile.driver.delivery.outcomes')),
                    'serviceOutcomes' => array_values((array) config('mobile.driver.service_outcomes')),
                    'serviceStarted' => (string) config('mobile.driver.service_started'),
                    'serviceFinal' => array_values((array) config('mobile.driver.service_final')),
                ],
                // Retour au dépôt : codes « à décharger », « déchargé », « retourné », et états constatés au déchargement.
                'returns' => [
                    'returnable' => array_values((array) config('mobile.returns.returnable')),
                    'unloaded' => (string) config('mobile.returns.unloaded'), 'returned' => (string) config('mobile.returns.returned'),
                    'terminalTourStatuses' => array_values((array) config('mobile.returns.terminal_tour_statuses')),
                    'departedTourStatuses' => array_values((array) config('mobile.returns.departed_tour_statuses')),
                    'conditions' => collect((array) config('mobile.returns.conditions'))->map(static fn (string $label, string $code): array => [
                        'code' => $code, 'label' => $label, 'requiresReason' => in_array($code, (array) config('mobile.returns.reason_conditions'), true),
                    ])->values()->all(),
                ],
                'breaks' => [
                    'afterMinutes' => (int) config('mobile.breaks.after_minutes', 240),
                    'durationMinutes' => (int) config('mobile.breaks.duration_minutes', 45),
                ],
                // Le seuil de l'alerte de pause longue : l'appareil calcule l'anomalie hors ligne, comme le serveur.
                'anomalies' => ['longBreakMinutes' => (int) config('mobile.driver.long_break_minutes', 120)],
                // Activités que le chauffeur déclare ; les exclusives (pause, attente) ne s'ouvrent pas ensemble.
                'activities' => ActivityTypes::settings(),
                // Ce que l'appareil garde chez lui : jamais ce qui attend, en conflit ou refusé (`docs/mobile/retention.md`).
                'retention' => [
                    'acceptedDays' => (int) config('retention.device.accepted_days', 7),
                    'resolvedFilesDays' => (int) config('retention.device.resolved_files_days', 30),
                ],
            ],
        ];
    }
}
