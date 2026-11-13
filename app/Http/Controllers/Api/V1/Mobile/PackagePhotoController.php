<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Mobile;

use App\Http\Controllers\Controller;
use App\Modules\Documents\Models\Document;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\DepotFeed;
use App\Modules\Mobile\Sync\DepotStock;
use App\Modules\Mobile\Sync\PackagePhotos;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Les photos d'un colis du dépôt, en ligne : la liste, puis chaque image par
 * une adresse autorisée (le jeton de l'appareil, jamais une URL publique).
 * Droit `receptions.view` ; hors du dépôt servi, le colis n'existe pas.
 */
class PackagePhotoController extends Controller
{
    public function index(Request $request, string $package, CurrentMobileContext $context, DepotStock $stock): JsonResponse
    {
        $depotId = $this->guard($request, $package, $context, $stock);

        return ApiResponse::ok(PackagePhotos::of($context->organizationId(), $package)->map(static fn (Document $photo): array => [
            'id' => $photo->id, 'type' => $photo->document_type, 'takenAt' => $photo->created_at?->toIso8601String(),
            'url' => route('mobile.packages.photos.show', ['package' => $package, 'document' => $photo->id, 'depotId' => $depotId], false),
        ])->values()->all());
    }

    public function show(Request $request, string $package, string $document, CurrentMobileContext $context, DepotStock $stock): StreamedResponse
    {
        $this->guard($request, $package, $context, $stock);
        $photo = PackagePhotos::find($context->organizationId(), $package, $document);
        abort_if($photo === null || ! Storage::disk('local')->exists($photo->storage_path), 404, 'Photo introuvable.');

        return Storage::disk('local')->response($photo->storage_path, $photo->file_name, ['Content-Type' => $photo->mime_type, 'Cache-Control' => 'private, max-age=300']);
    }

    private function guard(Request $request, string $package, CurrentMobileContext $context, DepotStock $stock): string
    {
        abort_unless($context->can(DepotFeed::VIEW_RECEPTIONS), 403, 'Vous n’avez pas le droit de voir les colis du dépôt.');
        $depotId = $request->validate(['depotId' => ['required', 'string', 'max:26']])['depotId'];
        abort_unless(in_array($depotId, $context->depotIds(), true), 404, 'Dépôt introuvable.');
        abort_if($stock->row($context->organizationId(), $depotId, $package) === null, 404, 'Colis introuvable dans ce dépôt.');

        return $depotId;
    }
}
