<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Mobile;

use App\Http\Controllers\Controller;
use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\Handlers\StorePackageHandler;
use App\Modules\Packages\Labels\Code128;
use App\Modules\Packages\Labels\PackageLabel;
use App\Modules\Packages\Labels\ZplLabel;
use App\Modules\Packages\Models\Package;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * L'étiquette d'un colis du dépôt, à réimprimer depuis l'application : PDF
 * (service d'impression du téléphone) ou ZPL (imprimante thermique). Même
 * droit que le rangement ; hors du dépôt servi, le colis n'existe pas.
 * Chaque impression est auditée.
 */
class PackageLabelController extends Controller
{
    public function show(Request $request, string $package, CurrentMobileContext $context, DepotStock $stock, WriteAuditLog $audit): Response
    {
        abort_unless($context->can(StorePackageHandler::PERMISSION), 403, 'Vous n’avez pas le droit d’imprimer une étiquette.');
        $data = $request->validate(['format' => ['required', 'string', 'in:pdf,zpl'], 'depotId' => ['required', 'string', 'max:26']]);
        abort_unless(in_array($data['depotId'], $context->depotIds(), true), 404, 'Dépôt introuvable.');

        $row = $stock->row($context->organizationId(), $data['depotId'], $package);
        abort_if($row === null, 404, 'Colis introuvable dans ce dépôt.');

        abort_unless(Code128::printable($row['barcode'] ?? null), 422, 'Ce colis n’a pas de code-barres imprimable : corrigez-le au back-office.');

        // L'étiquette est produite d'abord : une impression qui échoue n'est pas auditée comme faite.
        $body = $data['format'] === 'pdf' ? app(PackageLabel::class)->pdf($row) : app(ZplLabel::class)->render($row);
        $audit->execute($context->organizationId(), $context->user(), 'package.label_printed', Package::findOrFail($package), null,
            ['format' => $data['format'], 'depotId' => $data['depotId']], $request);

        return $data['format'] === 'pdf'
            ? response($body, 200, ['Content-Type' => 'application/pdf', 'Content-Disposition' => 'inline; filename="etiquette.pdf"'])
            : response($body, 200, ['Content-Type' => 'text/plain; charset=UTF-8']);
    }
}
