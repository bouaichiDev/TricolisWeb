<?php

declare(strict_types=1);

namespace App\Modules\Exports\Services;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Exports\Jobs\ProcessExportJob;
use App\Modules\Exports\Models\CustomerExportConfiguration;
use App\Modules\Exports\Models\ExportJob;
use App\Modules\Exports\Services\Content\OrderStatusExportContent;
use App\Modules\Orders\Events\OrderStatusChanged;
use App\Modules\Orders\Models\Order;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Packages\Models\Package;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;

/**
 * Pousse le statut d'une commande vers les systèmes clients qui l'ont
 * demandé — REST Push générique, quel que soit le client.
 *
 * Écoute `OrderStatusChanged` et, sur option, les changements de statut des
 * services et colis. Retient les configurations actives du client
 * de la commande dont `exportType = order_status` et
 * `frequency = on_order_status_changed` ; crée un `ExportJob` par
 * configuration et le met en file **après commit**. Jamais d'appel réseau
 * dans la transaction du changement de statut.
 *
 * **Pas de doublon en attente** : si un envoi de cette commande vers cette
 * destination n'est pas encore parti, il n'en est pas créé un second — celui
 * qui attend transmettra le statut courant.
 */
final readonly class OrderStatusExportTrigger
{
    public function __construct(private WriteAuditLog $audit) {}

    public function handle(OrderStatusChanged $event): void
    {
        $this->enqueue($event->order, $event->context, false);
    }

    public function detailChanged(OrderService|OrderServicePackage|Package $detail): void
    {
        if (! $detail->wasChanged('status')) {
            return;
        }

        $order = $detail instanceof OrderServicePackage
            ? $detail->orderService?->order
            : $detail->order;
        if ($order !== null) {
            $this->enqueue($order, new AuditContext($order->organization_id), true);
        }
    }

    private function enqueue(Order $order, AuditContext $context, bool $detailChange): void
    {
        $configurations = CustomerExportConfiguration::where('customer_id', $order->customer_id)
            ->where('is_active', true)
            ->where('export_type', OrderStatusExportContent::EXPORT_TYPE)
            ->where('frequency', OrderStatusExportContent::ON_STATUS_CHANGED)
            ->orderBy('name')
            ->get();

        foreach ($configurations as $configuration) {
            if ($detailChange && ($configuration->settings['includePackages'] ?? false) !== true) {
                continue;
            }

            $pendingId = ExportJob::where('configuration_id', $configuration->id)
                ->where('entity_type', MorphMap::ORDER)
                ->where('entity_id', $order->id)
                ->whereNull('sent_at')
                ->where('status', 'pending')
                ->value('id');

            // Le worker passe l'envoi à « processing » avant de lire la
            // commande. S'il attend encore, retenir sa ligne jusqu'au commit.
            if ($pendingId !== null && ExportJob::lockForUpdate()->find($pendingId)?->status === 'pending') {
                continue;
            }

            $job = ExportJob::create([
                'customer_id' => $configuration->customer_id,
                'configuration_id' => $configuration->id,
                'entity_type' => MorphMap::ORDER,
                'entity_id' => $order->id,
                'status' => 'pending',
                'attempt_count' => 0,
            ]);

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'export_job.created',
                $job,
                null,
                ['configurationId' => $configuration->id, 'entityType' => MorphMap::ORDER,
                    'trigger' => $detailChange ? 'on_order_detail_status_changed' : OrderStatusExportContent::ON_STATUS_CHANGED],
                null,
                $context->ipAddress,
            );

            ProcessExportJob::dispatch($job->id)->afterCommit();
        }
    }
}
