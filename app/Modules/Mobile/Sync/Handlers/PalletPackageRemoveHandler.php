<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;

/** `pallet.package.remove` : retirer un colis d'une palette ; il reste où il est. Rejoué, ne fait rien. */
final class PalletPackageRemoveHandler extends PalletPackageHandler
{
    public function type(): string
    {
        return 'pallet.package.remove';
    }

    protected function change(mixed $pallet, mixed $package, CurrentMobileContext $context, ?string $entryMode): mixed
    {
        return $this->content->remove($pallet, $package, $context->auditContext());
    }
}
