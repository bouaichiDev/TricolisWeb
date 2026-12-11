<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotReceptions;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\ReceptionExceptionRows;
use App\Modules\Receptions\Actions\ReportReceptionException;
use Illuminate\Support\Facades\Validator;

/**
 * `reception.exception.report` : un code scanné hors de la réception, signalé
 * par l'agent (`receptions.check`), avec commentaire et photo facultatifs (média
 * envoyé avant par `sync/media`). Idempotent par réception et code ouvert : un
 * second signalement rend l'exception ouverte (sa photo s'y ajoute s'il en
 * apporte une). Rien d'autre n'est créé : ni colis, ni lien, ni réception.
 */
final readonly class ReportReceptionExceptionHandler implements OperationHandler
{
    public const string PHOTO_TYPE = 'reception_exception_photo';

    public function __construct(private DepotReceptions $receptions, private ReportReceptionException $report, private LinkMobileMedia $media) {}

    public function type(): string
    {
        return 'reception.exception.report';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $payload = (array) ($operation['payload'] ?? []);
        $reception = $this->receptions->locked($context, $payload['receptionId'] ?? null, 'receptions.check');
        $data = Validator::make($payload, [
            'code' => ['required', 'string', 'max:128'],
            'comment' => ['nullable', 'string', 'max:500'],
            'photoSha256' => ['nullable', 'string', 'size:64'],
        ])->validate();

        $audit = $context->auditContext();
        $exception = $this->report->execute($reception, $data['code'], $data['comment'] ?? null, $audit)['exception'];

        if (isset($data['photoSha256'])) {
            $photo = $this->media->execute($exception, $data['photoSha256'], self::PHOTO_TYPE, 'reception_exception.photo_linked', $audit);
            if ($exception->photo_document_id === null) {
                $exception->forceFill(['photo_document_id' => $photo->id])->save();
            }
        }

        return OperationResult::accepted(ReceptionExceptionRows::row($exception));
    }
}
