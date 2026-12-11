<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Packages\Actions\ManagePackageBarcodes;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageBarcode;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `package.alias.add` : associer le code externe scanné à un colis connu du dépôt (présent, ou attendu dans une de
 * ses réceptions), ou `active: false` pour désactiver ce code. Droit `package_barcodes.manage`. Jamais de nouveau
 * colis ; un code déjà porté par un autre colis est refusé. Rejoué à l'identique, ne réécrit rien.
 */
final readonly class PackageAliasHandler implements OperationHandler
{
    public const string PERMISSION = 'package_barcodes.manage';

    public function __construct(private DepotStock $stock, private ManagePackageBarcodes $barcodes) {}

    public function type(): string
    {
        return 'package.alias.add';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        if (! $context->can(self::PERMISSION)) {
            throw new AccessDeniedHttpException('Vous n’avez pas le droit d’associer un code-barres.');
        }
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'depotId' => ['required', 'string', 'ulid'], 'packageId' => ['required', 'string', 'ulid'],
            'code' => ['required', 'string', 'max:128'], 'active' => ['sometimes', 'boolean'], 'reason' => ['nullable', 'string', 'max:255'],
        ])->validate();
        if (! in_array($data['depotId'], $context->depotIds(), true)) {
            throw new NotFoundHttpException('Dépôt introuvable.');
        }
        $package = $this->package($context->organizationId(), $data['depotId'], $data['packageId']);
        $audit = $context->auditContext();

        if (($data['active'] ?? true) === false) {
            $alias = PackageBarcode::where('package_id', $package->id)->where('code', trim($data['code']))->first()
                ?? throw new NotFoundHttpException('Ce code n’est pas associé à ce colis.');
            $alias = $this->barcodes->deactivate($alias, (string) ($data['reason'] ?? 'Désactivé depuis le dépôt'), $audit);
        } else {
            $alias = $this->barcodes->add($package, $context->organizationId(), $data['code'], $data['reason'] ?? null, $audit);
        }

        return OperationResult::accepted(['packageId' => $package->id, 'code' => $alias->code, 'status' => $alias->status,
            'aliases' => PackageBarcode::where('package_id', $package->id)->where('status', PackageBarcode::ACTIVE)->orderBy('code')->pluck('code')->all()]);
    }

    /** Le colis connu du dépôt : présent, ou lié à une de ses réceptions (attendu compris). */
    private function package(string $organizationId, string $depotId, string $packageId): Package
    {
        $known = $this->stock->atDepot($organizationId, $depotId)->whereKey($packageId)->exists()
            || ReceptionPackage::where('package_id', $packageId)->whereHas('reception', static fn ($reception) => $reception->where('organization_id', $organizationId)->where('depot_id', $depotId))->exists();

        return $known ? Package::findOrFail($packageId) : throw new NotFoundHttpException('Colis introuvable dans ce dépôt.');
    }
}
