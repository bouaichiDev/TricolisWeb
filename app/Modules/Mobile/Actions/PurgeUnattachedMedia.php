<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Actions;

use App\Modules\Documents\Models\Document;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

/**
 * Efface les médias mobiles qu'aucune opération n'a cités, ligne et fichier. Jamais une preuve : un média rattaché change de
 * type (`LinkMobileMedia`), et trois gardes s'ajoutent : aucun lien, aucune preuve de livraison ni pièce jointe qui le cite.
 * Chaque ligne est relue sous verrou : un rattachement en cours gagne. Le fichier part après la validation, jamais avant.
 */
final class PurgeUnattachedMedia
{
    private const int CHUNK = 500;

    /**
     * @return array<string, array{purged: int, bytes: int}> par organisation
     */
    public function execute(CarbonInterface $before, bool $dryRun): array
    {
        $totals = [];
        $after = '';

        do {
            $documents = self::eligible($before)->where('id', '>', $after)->orderBy('id')->limit(self::CHUNK)->get(['id', 'organization_id', 'storage_path', 'size']);
            foreach ($documents as $document) {
                $after = $document->id;
                if (! $dryRun && ! $this->purge($document->id, $before)) {
                    continue;
                }
                $totals[$document->organization_id]['purged'] = ($totals[$document->organization_id]['purged'] ?? 0) + 1;
                $totals[$document->organization_id]['bytes'] = ($totals[$document->organization_id]['bytes'] ?? 0) + (int) $document->size;
            }
        } while ($documents->count() === self::CHUNK);

        return $totals;
    }

    private function purge(string $id, CarbonInterface $before): bool
    {
        $path = DB::transaction(static function () use ($id, $before): ?string {
            $document = self::eligible($before)->whereKey($id)->lockForUpdate()->first();
            $document?->forceDelete();

            return $document?->storage_path;
        });
        if ($path === null) {
            return false;
        }
        if (! Storage::disk('local')->delete($path)) {
            Log::warning('Média mobile purgé, fichier non effacé.', ['document_id' => $id]);
        }

        return true;
    }

    /**
     * @return Builder<Document>
     */
    private static function eligible(CarbonInterface $before): Builder
    {
        return Document::withTrashed()->where('document_type', StoreMobileMedia::DOCUMENT_TYPE)->where('created_at', '<', $before)
            ->whereDoesntHave('links')
            ->whereNotExists(static fn ($cited) => $cited->selectRaw('1')->from('proofs_of_delivery')
                ->where(static fn ($proof) => $proof->whereColumn('proofs_of_delivery.signature_document_id', 'documents.id')->orWhereColumn('proofs_of_delivery.photo_document_id', 'documents.id')))
            ->whereNotExists(static fn ($cited) => $cited->selectRaw('1')->from('communication_attachments')->whereColumn('communication_attachments.document_id', 'documents.id'));
    }
}
