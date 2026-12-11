<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Documents\Models\Document;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Services\MobileMediaQuota;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Reçoit un média pris hors ligne (photo, signature) avant l'opération qui le
 * cite. Dédoublonné par empreinte SHA-256 pour le compte qui l'envoie : un
 * envoi repris après une coupure rend le même document, et un même fichier
 * envoyé par un autre compte en fait un autre — chacun ne rattache que les
 * siens. L'empreinte annoncée est
 * recalculée — un fichier tronqué en route est refusé. Le document reste sans
 * rattachement jusqu'à l'opération métier qui le lie. Un média neuf passe par le quota
 * journalier du compte (`MobileMediaQuota`) ; un renvoi n'y passe pas.
 */
final readonly class StoreMobileMedia
{
    public const string DOCUMENT_TYPE = 'mobile_upload';

    public function __construct(private WriteAuditLog $audit, private MobileMediaQuota $quota) {}

    /**
     * @return array{document: Document, created: bool}
     */
    public function execute(UploadedFile $file, string $sha256, CurrentMobileContext $context): array
    {
        $actual = hash_file('sha256', (string) $file->getRealPath());

        if (! hash_equals(strtolower($sha256), (string) $actual)) {
            throw ValidationException::withMessages(['sha256' => ['Le fichier reçu ne correspond pas à son empreinte : renvoyez-le.']]);
        }

        $organizationId = $context->organizationId();
        $existing = Document::where('organization_id', $organizationId)->where('document_type', self::DOCUMENT_TYPE)->where('reference_number', $actual)
            ->where('created_by', $context->user()->id)->first();

        if ($existing !== null) {
            return ['document' => $existing, 'created' => false];
        }

        $this->quota->assertAllows($context->user()->id, (int) $file->getSize());
        $path = $file->store("documents/{$organizationId}", 'local');

        try {
            $document = DB::transaction(function () use ($file, $actual, $organizationId, $path, $context): Document {
                $document = Document::create([
                    'organization_id' => $organizationId, 'reference_number' => $actual, 'document_type' => self::DOCUMENT_TYPE, 'status' => 'active',
                    'file_name' => mb_substr($file->getClientOriginalName(), 0, 180), 'storage_path' => $path,
                    'mime_type' => $file->getMimeType() ?? 'application/octet-stream', 'size' => $file->getSize(), 'created_by' => $context->user()->id,
                ]);
                $this->audit->execute($organizationId, $context->user(), 'created', $document, null, $document->only(['document_type', 'size']));

                return $document;
            });
        } catch (Throwable $exception) {
            Storage::disk('local')->delete($path);

            throw $exception;
        }

        $this->quota->record($context->user()->id, (int) $file->getSize());

        return ['document' => $document, 'created' => true];
    }
}
