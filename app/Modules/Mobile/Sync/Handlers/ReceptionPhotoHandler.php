<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotReceptions;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Receptions\Actions\LinkReceptionPhoto;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * `reception.package.photo` : rattache au colis une photo envoyée avant par
 * `sync/media`. L'application la fait dépendre du constat qu'elle illustre :
 * constat rejeté, photo non rattachée.
 */
final readonly class ReceptionPhotoHandler implements OperationHandler
{
    public function __construct(private DepotReceptions $receptions, private LinkReceptionPhoto $photos) {}

    public function type(): string
    {
        return 'reception.package.photo';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $reception = $this->receptions->locked($context, $payload['receptionId'] ?? null, 'receptions.check');
        $data = Validator::make($payload, [
            'receptionPackageId' => ['required', 'string', 'ulid'],
            'mediaSha256' => ['required', 'string', 'size:64'],
        ])->validate();

        $link = ReceptionPackage::where('reception_id', $reception->id)->whereKey($data['receptionPackageId'])->first()
            ?? throw new NotFoundHttpException('Colis introuvable dans cette réception.');
        $document = $this->photos->execute($link, $data['mediaSha256'], $context->auditContext());

        return OperationResult::accepted(['documentId' => $document->id, 'receptionPackageId' => $link->id]);
    }
}
