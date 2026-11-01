<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Drivers\Models\Driver;
use App\Modules\Drivers\Models\DriverActivity;
use Carbon\CarbonInterface;
use Illuminate\Support\Str;

/**
 * Activités du chauffeur (service, pause, attente) : l'opération telle que
 * l'application l'envoie, et une activité déjà enregistrée (heures de
 * l'appareil égales aux heures serveur).
 */
final class DriverActivities
{
    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public static function operation(string $type, string $at, array $payload): array
    {
        return [
            'operationId' => (string) Str::uuid(), 'type' => $type, 'dependsOn' => [], 'entityVersion' => null,
            'target' => ['type' => 'driver_activity'], 'occurredAtDevice' => $at, 'payload' => $payload,
        ];
    }

    /**
     * @param  array<string, mixed>  $extra
     */
    public static function make(Driver $driver, string $type, CarbonInterface $start, ?CarbonInterface $end = null, array $extra = []): DriverActivity
    {
        return DriverActivity::create([
            'organization_id' => $driver->organization_id, 'driver_id' => $driver->id, 'activity_type' => $type,
            'client_reference' => (string) Str::uuid(), 'started_at_device' => $start, 'started_at' => $start,
            'ended_at_device' => $end, 'ended_at' => $end, ...$extra,
        ]);
    }
}
