<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Actions;

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Services\AnomalyTransitions;
use App\Modules\PackageAnomalies\Services\RegularizationLedger;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Modules\Stock\Actions\RejectStockAdjustmentRequestAction;
use App\Modules\Stock\Enums\StockAdjustmentRequestStatus;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Shared\Support\AuditContext;

/**
 * La résolution « retrouvé », quel qu'en soit le chemin (back-office, dépôt). Une
 * demande de correction encore en attente est refusée au passage : un colis retrouvé
 * ne doit pas sortir du stock parce qu'un valideur approuverait plus tard. Refuser
 * n'écrit rien au stock. L'appelant tient l'anomalie sous verrou ; les demandes se lisent
 * sous verrou aussi : une approbation en cours se termine d'abord, et son mouvement est su.
 *
 * Ce qui a déjà été approuvé n'est pas recrédité : une correction du stock reste un geste
 * explicite et approuvé. L'audit retient ce qui reste à rectifier (`approvedNotRecredited`), l'écran
 * le dit avant la décision. L'état constaté reste à l'audit, même sans ligne à confirmer.
 */
final readonly class ResolveAnomalyAsFound
{
    public const string VIA_BACK_OFFICE = 'back_office';

    public const string VIA_DEPOT_CONFIRM = 'depot_confirm';

    /** Le texte que le client lit au portail : ni colis, ni anomalie. */
    private const string PORTAL_CANCELLATION = 'Demande annulée : le stock n’a pas à être corrigé.';

    public function __construct(private AnomalyTransitions $transitions, private RejectStockAdjustmentRequestAction $reject, private RegularizationLedger $ledger) {}

    public function execute(PackageAnomaly $locked, string $reason, string $via, ?string $locationId, ?string $condition, AuditContext $context): PackageAnomaly
    {
        $pending = StockAdjustmentRequest::whereIn('id', $locked->adjustments()->select('stock_adjustment_request_id'))
            ->where('status', StockAdjustmentRequestStatus::PENDING->value)->orderBy('id')->lockForUpdate()->get();
        $moved = collect($this->ledger->movedByArticle($locked->package_id))->map(static fn (array $article): string => ($article['articleCode'] ?? $article['stockItemId'])." : {$article['quantity']}")->implode(', ');

        $found = $this->transitions->apply($locked, AnomalyCodes::found(), 'found', [
            'resolved_by' => $context->user?->id, 'resolved_at' => now(), 'resolution' => $reason, 'stock_location_id' => $locationId,
        ], [
            'via' => $via, 'reason' => $reason, 'stockLocationId' => $locationId,
            ...($condition === null ? [] : ['condition' => $condition]),
            ...($moved === '' ? [] : ['approvedNotRecredited' => $moved]),
        ], $context);

        $pending->each(fn (StockAdjustmentRequest $request) => $this->reject->execute($request, self::PORTAL_CANCELLATION, $context, now()->toDateTimeString(), self::PORTAL_CANCELLATION));

        return $found;
    }
}
