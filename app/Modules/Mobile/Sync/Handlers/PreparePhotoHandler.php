<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use Illuminate\Support\Facades\Validator;

/**
 * `tour.package.photo` : la photo d'un colis prise pendant la préparation
 * (anomalie, conditionnement), envoyée avant par `sync/media` et rattachée à
 * la ligne préparée par son empreinte. Même périmètre que la préparation.
 */
final readonly class PreparePhotoHandler implements OperationHandler
{
    public const string DOCUMENT_TYPE = 'preparation_photo';

    public function __construct(private TourLines $lines, private LinkMobileMedia $media) {}

    public function type(): string
    {
        return 'tour.package.photo';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'],
            'servicePackageId' => ['required', 'string', 'ulid'],
            'mediaSha256' => ['required', 'string', 'size:64'],
        ])->validate();

        $tour = $this->lines->tour($context, $data['tourId'], PrepareHandler::PERMISSION);
        $line = $this->lines->line($tour, $data['servicePackageId'], null);
        $document = $this->media->execute($line, $data['mediaSha256'], self::DOCUMENT_TYPE, 'order_service_package.photo_linked', $context->auditContext());

        return OperationResult::accepted(['documentId' => $document->id, 'servicePackageId' => $line->id]);
    }
}
