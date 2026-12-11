<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Drivers\Models\Driver;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Services\LastLoads;
use App\Modules\Tours\Services\TruckLines;
use App\Shared\Database\MorphMap;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Les colis restés dans le camion d'un chauffeur alors que leur tournée a changé de chauffeur (`truckRestitutions`,
 * instantané) : le **dernier chargement audité vient de son compte**, sur une tournée de cette organisation dont il
 * n'est plus le chauffeur, et la ligne est encore dans un état `returnable`. Ce sont des faits du serveur : rien de ce
 * que dit l'appareil n'y entre. Une ligne n'expose que son identité : ni arrêt, ni adresse, ni client, ni commande, ni
 * autre colis de la tournée, et aucune ligne `tours`, `tourStops` ou `tourPackages` n'est servie pour cette tournée.
 *
 * Aucune borne de temps : un colis physiquement présent ne disparaît pas de la liste parce qu'il est ancien. Il en sort
 * quand il est restitué, livré, repris par le dépôt, rechargé par un autre, ou quand la tournée lui revient.
 */
final class TruckRestitutions
{
    private const string NOT_FOUND = 'Ce colis n’est pas à restituer.';

    /**
     * @return list<array<string, mixed>>
     */
    public function snapshot(string $organizationId, string $driverId): array
    {
        $userId = Driver::whereKey($driverId)->value('user_id');
        if ($userId === null) {
            return [];
        }

        // D'abord les lignes encore dans un camion : tout l'historique de chargement du chauffeur est livré ou revenu.
        $candidates = AuditLog::join('order_service_packages as line', 'line.id', '=', 'audit_logs.entity_id')
            ->where('audit_logs.organization_id', $organizationId)->where('audit_logs.user_id', $userId)
            ->where('audit_logs.action', TruckLines::LOADED_ACTION)->where('audit_logs.entity_type', MorphMap::ORDER_SERVICE_PACKAGE)
            ->whereIn('line.status', ReturnCodes::all()['returnable'])->distinct()->pluck('audit_logs.entity_id')->all();
        $mine = array_filter(LastLoads::of($candidates), static fn (AuditLog $load): bool => $load->user_id === $userId);
        if ($mine === []) {
            return [];
        }

        $tours = Tour::where('organization_id', $organizationId)->whereKey(array_values(array_unique(array_map(self::tourOf(...), $mine))))
            ->where(static fn (Builder $tour) => $tour->whereNull('driver_id')->orWhere('driver_id', '!=', $driverId))->get(['id', 'tour_number'])->keyBy('id');
        $mine = array_filter($mine, static fn (AuditLog $load): bool => $tours->has(self::tourOf($load)));

        return OrderServicePackage::with(['package:id,barcode', 'package.activeBarcodes:id,package_id,code'])->whereKey(array_keys($mine))->orderBy('id')->get()
            ->map(static fn (OrderServicePackage $line): array => self::row($line, $tours->get(self::tourOf($mine[$line->id])), $mine[$line->id]))->all();
    }

    /**
     * Le colis qu'une opération veut restituer, par sa ligne ou son code-barres, dans la tournée dite par l'appareil :
     * parmi les lignes de l'organisation, seule compte celle dont le dernier chargement vient de ce compte et de cette
     * tournée. Hors de là, rien « n'existe » : l'appareil n'apprend rien d'un colis ou d'une tournée qui ne sont pas les siens.
     *
     * @return array{tour: Tour, line: OrderServicePackage, load: AuditLog}
     */
    public function target(CurrentMobileContext $context, string $tourId, ?string $lineId, ?string $barcode): array
    {
        $organizationId = $context->organizationId();
        $tour = Tour::where('organization_id', $organizationId)->whereKey($tourId)->first() ?? throw new NotFoundHttpException(self::NOT_FOUND);

        $lines = OrderServicePackage::whereHas('orderService.order', static fn (Builder $order) => $order->where('organization_id', $organizationId))
            ->when($lineId !== null, static fn ($query) => $query->whereKey($lineId),
                static fn ($query) => $query->whereHas('package', static fn (Builder $package) => $package->withCode((string) $barcode)))
            ->get();
        $loads = LastLoads::of($lines->modelKeys());
        $found = $lines->filter(static function (OrderServicePackage $line) use ($loads, $organizationId, $context, $tour): bool {
            $load = $loads[$line->id] ?? null;

            return $load !== null && $load->organization_id === $organizationId && $load->user_id === $context->user()->id && self::tourOf($load) === $tour->id;
        });

        if ($found->count() > 1) {
            throw ValidationException::withMessages(['packageBarcode' => ['Plusieurs colis portent ce code : choisissez-le dans la liste.']]);
        }
        $line = $found->first() ?? throw new NotFoundHttpException(self::NOT_FOUND);

        return ['tour' => $tour, 'line' => $line, 'load' => $loads[$line->id]];
    }

    /**
     * La ligne de restitution : ses seuls champs, sans rien de la tournée que son numéro.
     *
     * @return array<string, mixed>
     */
    public static function row(OrderServicePackage $line, ?Tour $tour, AuditLog $load): array
    {
        return [
            'id' => $line->id, 'servicePackageId' => $line->id, 'packageId' => $line->package_id, 'barcode' => $line->package?->barcode, 'aliases' => $line->package?->aliasCodes() ?? [],
            'tourId' => $tour?->id, 'tourNumber' => $tour?->tour_number, 'loadedAt' => $load->created_at?->toIso8601String(), 'status' => $line->status,
        ];
    }

    private static function tourOf(AuditLog $load): string
    {
        return (string) ($load->new_values['tourId'] ?? '');
    }
}
