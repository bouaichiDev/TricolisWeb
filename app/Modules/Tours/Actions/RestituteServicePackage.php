<?php

declare(strict_types=1);

namespace App\Modules\Tours\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Exceptions\ServicePackageConflict;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturnLine;
use App\Modules\Tours\Services\LastLoads;
use App\Shared\Support\AuditContext;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/**
 * Un chauffeur rend au dépôt un colis resté dans son camion alors que la tournée a changé de chauffeur : c'est un
 * déchargement (`UnloadServicePackage` : ligne « déchargé », scan au retour de la tournée, à confirmer par le dépôt),
 * plus l'audit `order_service_package.restituted` (ancien chauffeur, chauffeur courant, état constaté).
 *
 * Tout se revérifie sous verrou : le dernier chargement de la ligne vient de ce compte et de cette tournée, la tournée
 * a bien un autre chauffeur, la ligne est encore dans le camion. Sinon conflit, rien d'écrit : livré, déjà déchargé ou
 * retourné, rechargé par un autre entre-temps, ou tournée qui lui est revenue (le déchargement ordinaire fait foi).
 */
final readonly class RestituteServicePackage
{
    public function __construct(private UnloadServicePackage $unload, private WriteAuditLog $audit) {}

    /**
     * @param  array{returnable: list<string>, unloaded: string, returned: string, delivered: string}  $codes  codes `order_service_package` (configuration)
     */
    public function execute(OrderServicePackage $line, Tour $tour, string $driverId, string $condition, ?string $reason, ?CarbonInterface $at, array $codes, AuditContext $context): TourReturnLine
    {
        return DB::transaction(function () use ($line, $tour, $driverId, $condition, $reason, $at, $codes, $context): TourReturnLine {
            $locked = OrderServicePackage::whereKey($line->getKey())->lockForUpdate()->firstOrFail();
            $old = $locked->status;
            self::guard($locked, $tour, $driverId, $codes, $context);

            $unloaded = $this->unload->execute($locked, $tour, $condition, $reason, $at, $codes, $context);
            $this->audit->execute($context->organizationId, $context->user, 'order_service_package.restituted', $locked, ['status' => $old], [
                'status' => $codes['unloaded'], 'tourId' => $tour->id, 'previousDriverId' => $driverId, 'currentDriverId' => $tour->driver_id, 'condition' => $condition,
            ], null, $context->ipAddress);

            return $unloaded;
        });
    }

    /**
     * @param  array{returnable: list<string>, unloaded: string, returned: string, delivered: string}  $codes
     */
    private static function guard(OrderServicePackage $locked, Tour $tour, string $driverId, array $codes, AuditContext $context): void
    {
        $last = LastLoads::of([$locked->id], true)[$locked->id] ?? null;
        if ($last === null || $last->user_id !== $context->user?->id || ($last->new_values['tourId'] ?? null) !== $tour->id) {
            throw new ServicePackageConflict($locked, 'Ce colis a été rechargé depuis : il n’est plus sous votre responsabilité.');
        }
        if ($tour->driver_id === $driverId) {
            throw new ServicePackageConflict($locked, 'Cette tournée vous est de nouveau affectée : déchargez le colis normalement.');
        }
        if (! in_array($locked->status, $codes['returnable'], true)) {
            throw new ServicePackageConflict($locked, $locked->status === $codes['delivered']
                ? 'Ce colis a été livré : il ne revient pas au dépôt.'
                : 'Ce colis n’est plus dans votre camion : il a déjà été déchargé ou repris par le dépôt.');
        }
    }
}
