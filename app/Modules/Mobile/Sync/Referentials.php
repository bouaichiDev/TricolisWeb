<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Statuses\Models\Status;
use App\Modules\Statuses\Models\StatusTransition;
use App\Shared\Database\MorphMap;

/**
 * Les référentiels que l'application met en cache pour travailler hors
 * ligne : statuts et transitions des entités qu'elle manipule, règles
 * paramétrées. Rien de ceci n'est écrit en dur dans l'application.
 */
final class Referentials
{
    /** @var list<string> */
    public const array SOURCES = [
        MorphMap::RECEPTION, MorphMap::RECEPTION_PACKAGE, MorphMap::PACKAGE, MorphMap::TOUR, MorphMap::TOUR_STOP,
        MorphMap::TOUR_STOP_SERVICE, MorphMap::ORDER_SERVICE, MorphMap::ORDER_SERVICE_PACKAGE, MorphMap::CLAIM,
    ];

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
                // Les codes de préparation que l'application pose sans choix : « à préparer » et « prêt » d'un geste.
                'preparation' => [
                    'pending' => (string) config('mobile.depot.preparation.pending', 'pending'),
                    'ready' => (string) config('mobile.depot.preparation.ready', 'prepared'),
                ],
                'loading' => [
                    'ready' => (string) config('mobile.driver.loading.ready', 'prepared'),
                    'loaded' => (string) config('mobile.driver.loading.loaded', 'loaded'),
                ],
                'departure' => ['target' => (string) config('mobile.driver.depart_status', 'in_progress')],
                'claims' => ['types' => collect((array) config('mobile.driver.claim_types'))
                    ->map(static fn (string $label, string $code): array => ['code' => $code, 'label' => $label])->values()->all()],
                'delivery' => [
                    'delivered' => (string) config('mobile.driver.delivery.delivered', 'delivered'),
                    'outcomes' => array_values((array) config('mobile.driver.delivery.outcomes')),
                    'serviceOutcomes' => array_values((array) config('mobile.driver.service_outcomes')),
                    'serviceStarted' => (string) config('mobile.driver.service_started'),
                    'serviceFinal' => array_values((array) config('mobile.driver.service_final')),
                ],
                'breaks' => [
                    'afterMinutes' => (int) config('mobile.breaks.after_minutes', 240),
                    'durationMinutes' => (int) config('mobile.breaks.duration_minutes', 45),
                ],
            ],
        ];
    }
}
