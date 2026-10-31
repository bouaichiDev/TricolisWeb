<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Packages\Actions\StorePackageAtLocation;
use App\Modules\Packages\Exceptions\PackageLocationConflict;
use App\Modules\Packages\Models\Package;
use App\Modules\Stock\Models\StockLocation;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `package.store` : ranger un colis scanné à un emplacement scanné, peut-être
 * hors ligne. Droit d'abord (`packages.store`), puis dépôt servi (relu au
 * moment de l'application), colis présent dans ce dépôt, emplacement de ce
 * dépôt où l'on peut ranger. Hors périmètre, le colis « n'existe pas ».
 */
final readonly class StorePackageHandler implements OperationHandler
{
    public const string PERMISSION = 'packages.store';

    public function __construct(private DepotStock $stock, private StorePackageAtLocation $store) {}

    public function type(): string
    {
        return 'package.store';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit de ranger un colis.');
        }

        $payload = (array) ($operation['payload'] ?? []);
        $depotId = $payload['depotId'] ?? null;
        if (! is_string($depotId) || ! in_array($depotId, $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }

        $data = Validator::make($payload, [
            'packageId' => ['required_without:packageBarcode', 'nullable', 'string', 'ulid'],
            'packageBarcode' => ['required_without:packageId', 'nullable', 'string', 'max:128'],
            'locationId' => ['required_without:locationBarcode', 'nullable', 'string', 'ulid'],
            'locationBarcode' => ['required_without:locationId', 'nullable', 'string', 'max:128'],
            'expectedLocationId' => ['present', 'nullable', 'string', 'ulid'],
        ])->validate();

        $organizationId = $context->organizationId();
        $package = $this->package($organizationId, $depotId, $data);
        $location = $this->location($depotId, $data);

        try {
            $stored = $this->store->execute($package, $location, $data['expectedLocationId'] ?? null, $context->auditContext());
        } catch (PackageLocationConflict $conflict) {
            $current = $this->stock->row($organizationId, $depotId, $conflict->current->id) ?? throw new NotFoundHttpException('Ce colis a quitté le dépôt.');

            return OperationResult::conflict($current, $conflict->getMessage());
        }

        return OperationResult::accepted((array) $this->stock->row($organizationId, $depotId, $stored->id));
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function package(string $organizationId, string $depotId, array $data): Package
    {
        $found = $this->stock->atDepot($organizationId, $depotId)
            ->when(isset($data['packageId']), static fn ($query) => $query->whereKey($data['packageId']), static fn ($query) => $query->where('barcode', trim((string) $data['packageBarcode'])))
            ->limit(2)->get();

        if ($found->count() > 1) {
            throw ValidationException::withMessages(['packageBarcode' => ['Plusieurs colis portent ce code dans le dépôt : choisissez-le dans la liste.']]);
        }

        return $found->first() ?? throw new NotFoundHttpException('Colis introuvable dans ce dépôt.');
    }

    /**
     * Un emplacement de ce dépôt où l'on peut ranger, par identifiant, sinon
     * par code-barres, sinon par code — un code-barres scanné l'emporte sur le
     * code d'un autre emplacement.
     *
     * @param  array<string, mixed>  $data
     */
    private function location(string $depotId, array $data): StockLocation
    {
        $code = trim((string) ($data['locationBarcode'] ?? ''));
        $open = static fn () => StockLocation::where('depot_id', $depotId)->whereIn('status', (array) config('mobile.depot.storable_location_statuses'));

        $found = isset($data['locationId'])
            ? $open()->whereKey($data['locationId'])->first()
            : ($open()->where('barcode', $code)->first() ?? $open()->where('location_code', $code)->first());

        return $found ?? throw ValidationException::withMessages(['location' => ['Emplacement inconnu ou fermé dans ce dépôt.']]);
    }
}
