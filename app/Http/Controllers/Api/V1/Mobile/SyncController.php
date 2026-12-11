<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Mobile;

use App\Http\Controllers\Controller;
use App\Http\Requests\Api\V1\Mobile\MobileMediaRequest;
use App\Http\Requests\Api\V1\Mobile\PushOperationsRequest;
use App\Modules\Mobile\Actions\StoreMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\ApplyOperations;
use App\Modules\Mobile\Sync\DepotFeed;
use App\Modules\Mobile\Sync\DepotWorkflows;
use App\Modules\Mobile\Sync\DriverTours;
use App\Modules\Mobile\Sync\Handlers\ConfirmReturnHandler;
use App\Modules\Mobile\Sync\Handlers\PrepareHandler;
use App\Modules\Mobile\Sync\Referentials;
use App\Modules\Mobile\Sync\ScopeResolver;
use App\Modules\Mobile\Sync\SnapshotEtag;
use App\Modules\Mobile\Sync\SyncCursor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Protocole de synchronisation mobile (`docs/mobile/sync-protocol.md`) : envoi
 * d'opérations, téléchargement initial, changements, médias.
 */
class SyncController extends Controller
{
    /**
     * Téléchargement initial d'un périmètre, par pages (`after`). Le curseur
     * de la **première** page sert ensuite à `changes`.
     */
    public function bootstrap(Request $request, CurrentMobileContext $context, ScopeResolver $scopes, Referentials $referentials, DepotFeed $depots, DriverTours $drivers): JsonResponse
    {
        $scope = $scopes->resolve((string) $request->query('scope', ''), $context);
        $cursor = SyncCursor::now();
        $after = SyncCursor::pageToken($request->query('after'), $scope['kind'] === 'depot');
        $page = $scope['kind'] === 'depot'
            ? $depots->page($context->organizationId(), $scope['depotId'], $after, (int) config('mobile.sync.page_size', 500), ...$this->feedRights($context))
            : ['entities' => $drivers->snapshot($context->organizationId(), $scope['driverId']), 'complete' => true, 'next' => null];

        return response()->json([
            'protocol' => (int) config('mobile.protocol', 1), 'schemaVersion' => 1, 'serverTime' => now()->toIso8601String(),
            'referentials' => $after === null ? $referentials->all() : null,
            'entities' => $page['entities'],
            'complete' => $page['complete'], 'next' => $page['next'], 'cursor' => $cursor,
        ]);
    }

    /**
     * Ce qui a changé dans le périmètre depuis `since`, avec les référentiels
     * du moment (quelques dizaines de lignes) : un statut ajouté côté serveur
     * arrive sans nouveau téléchargement initial. Curseur trop ancien : 410.
     * Les instantanés inchangés depuis `etag` ne repartent pas (`SnapshotEtag`).
     */
    public function changes(Request $request, CurrentMobileContext $context, ScopeResolver $scopes, Referentials $referentials, DepotFeed $depots, DriverTours $drivers): JsonResponse
    {
        $scope = $scopes->resolve((string) $request->query('scope', ''), $context);
        $since = SyncCursor::decode((string) $request->query('since', ''));
        if (SyncCursor::isTooOld($since)) {
            return response()->json(['message' => 'Ce curseur est trop ancien : refaites un téléchargement initial.', 'code' => 'resync_required'], JsonResponse::HTTP_GONE);
        }
        $cursor = SyncCursor::now();
        $changes = $scope['kind'] === 'depot'
            ? $depots->changes($context->organizationId(), $scope['depotId'], $since, ...$this->feedRights($context))
            : ['upserts' => $drivers->snapshot($context->organizationId(), $scope['driverId']), 'tombstones' => []];
        $etag = $request->query('etag');

        return response()->json([
            'protocol' => (int) config('mobile.protocol', 1),
            ...SnapshotEtag::apply($changes['upserts'], $referentials->all(), is_string($etag) ? $etag : null),
            'tombstones' => $changes['tombstones'], 'cursor' => $cursor,
        ]);
    }

    /**
     * Ce que ce compte peut lire du flux d'un dépôt : ouvrir l'espace ne donne pas tout.
     *
     * @return array{withTours: bool, withReturns: bool, withReceptions: bool, workflows: list<string>}
     */
    private function feedRights(CurrentMobileContext $context): array
    {
        return ['withTours' => $context->can(PrepareHandler::PERMISSION), 'withReturns' => $context->can(ConfirmReturnHandler::PERMISSION), 'withReceptions' => $context->can(DepotFeed::VIEW_RECEPTIONS),
            'workflows' => DepotWorkflows::allowed($context)];
    }

    /** Un média hors ligne, dédoublonné par empreinte : 201 à la création, 200 au renvoi. */
    public function media(MobileMediaRequest $request, StoreMobileMedia $store, CurrentMobileContext $context): JsonResponse
    {
        $stored = $store->execute($request->file('file'), (string) $request->validated('sha256'), $context);

        return response()->json(['data' => ['documentId' => $stored['document']->id]], $stored['created'] ? 201 : 200);
    }

    public function operations(PushOperationsRequest $request, ApplyOperations $apply, CurrentMobileContext $context): JsonResponse
    {
        /** @var list<array<string, mixed>> $operations */
        $operations = $request->validated('operations');

        return response()->json(['protocol' => (int) config('mobile.protocol', 1), 'results' => $apply->execute($operations, $context, $request->validated('sentAtDevice'))]);
    }
}
