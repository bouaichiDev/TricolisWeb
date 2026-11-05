<?php

declare(strict_types=1);

namespace App\Modules\Collections\Services;

use App\Modules\Collections\Models\OrderServiceCollection;
use App\Modules\Statuses\Services\StatusMachine;
use App\Shared\Database\MorphMap;

/**
 * Aligne le statut d'un encaissement sur ses montants, si le référentiel déclare la transition : réglé quand le validé couvre
 * l'attendu, à encaisser sinon (un attendu relevé y revient). Sans transition, le statut reste ; les montants font foi.
 */
final readonly class CollectionStatus
{
    public function __construct(private StatusMachine $machine) {}

    public function sync(OrderServiceCollection $collection): void
    {
        $collection->unsetRelation('declarations');
        $target = (string) config('collections.statuses.'.(CollectionTotals::of($collection)->settled ? 'settled' : 'pending'));

        if ($collection->status !== $target && $this->machine->allows(MorphMap::ORDER_SERVICE_COLLECTION, $collection->status, $target)) {
            $collection->update(['status' => $target]);
        }
    }
}
