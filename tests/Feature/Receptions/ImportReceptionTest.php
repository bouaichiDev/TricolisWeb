<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Services\CustomerDefaultAgency;
use App\Modules\Integrations\DTOs\ImportOutcome;
use App\Modules\Integrations\DTOs\ImportRun;
use App\Modules\Integrations\Services\Import\ImportPipeline;
use App\Modules\Integrations\Services\ImportSourceReader;
use App\Modules\Orders\Enums\OrderSource;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockMovement;
use Database\Seeders\CustomerPortalDemoSeeder;
use Database\Seeders\Support\CustomerIntegrationPresets;
use Tests\Support\CustomerIntegrations;

/**
 * L'import crée la réception et lie ses colis : le dépôt n'aura qu'à constater.
 */
beforeEach(function (): void {
    $this->seed();
    $this->seed(CustomerPortalDemoSeeder::class);
    $this->depot = null;
    $this->import = function (string $customer, string $xml, string $onDuplicate = 'skip', bool $withDepot = true) {
        $configuration = CustomerIntegrations::import($customer, 'xml', ['mapping' => [
            ...CustomerIntegrationPresets::nestedXmlOrders(CustomerIntegrations::SERVICE),
            'receptionNumber' => 'ReceptionNo',
            'packages' => [['@each' => 'Packages.Package', 'key' => 'Barcode', 'barcode' => 'Barcode']],
        ]])->fresh('customer');
        $configuration->update(['validation_rules' => ['externalReference' => ['required'], '@onDuplicate' => $onDuplicate]]);
        $organizationId = $configuration->customer->organization_id;
        $this->depot ??= Depot::factory()->forAgency(Agency::factory()->create(['organization_id' => $organizationId]))->create();
        $run = ImportRun::make($configuration->fresh('customer'), $organizationId, authUser(), app(CustomerDefaultAgency::class)->for($configuration->customer), $withDepot ? $this->depot->id : null, OrderSource::XML_IMPORT, true);

        return app(ImportPipeline::class)->run($run, app(ImportSourceReader::class)->read($xml, 'xml', 'Order'));
    };
    $this->order = static fn (string $reference, ?string $reception, array $barcodes, string $quantity = '1'): string => str_replace(
        '</Order>',
        ($reception === null ? '' : "<ReceptionNo>{$reception}</ReceptionNo>")
            .'<Packages>'.implode('', array_map(static fn (string $code): string => "<Package><Barcode>{$code}</Barcode></Package>", $barcodes)).'</Packages></Order>',
        CustomerIntegrations::xmlOrder($reference, [['BILLY', 'Billy', $quantity]]),
    );
});

it('crée la réception et lie chaque colis importé, sans mouvement de stock', function (): void {
    ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', '45879', ['B-1', 'B-2'])));

    $reception = Reception::with('customer')->sole();
    expect($reception->displayNumber())->toBe('IKEA-45879')
        ->and($reception->depot_id)->toBe($this->depot->id)
        ->and($reception->status)->toBe('expected')
        ->and(ReceptionPackage::where('reception_id', $reception->id)->count())->toBe(2)
        ->and(StockMovement::count())->toBe(0);
});

it('regroupe deux commandes sous un même numéro, et distingue un autre client', function (): void {
    ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', '45879', ['B-1']), ($this->order)('IK-2', '45879', ['B-2', 'B-3'])));
    ($this->import)('qoqa', CustomerIntegrations::xmlFile(($this->order)('QO-1', '45879', ['Q-1'])));

    expect(Reception::count())->toBe(2)
        ->and(ReceptionPackage::count())->toBe(4);
});

it('ne crée rien sans numéro de réception ni sans dépôt, et rien en double au ré-import', function (): void {
    ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', null, ['B-1'])));
    ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-2', '1', ['B-2'])), 'skip', false);
    expect(Reception::count())->toBe(0);

    $xml = CustomerIntegrations::xmlFile(($this->order)('IK-3', '777', ['B-3']));
    ($this->import)('ikea', $xml);
    ($this->import)('ikea', $xml, 'update');

    expect(Reception::count())->toBe(1)->and(ReceptionPackage::count())->toBe(1)
        ->and(Package::where('barcode', 'B-3')->count())->toBe(1);
});

it('refuse de réimporter une commande dont un colis a déjà été constaté', function (): void {
    ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', '45879', ['B-1'])));
    ReceptionPackage::query()->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);

    $summary = ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', '45879', ['B-1'], '3')), 'update');

    expect($summary->outcomes[0]->status)->toBe(ImportOutcome::INVALID)
        ->and(implode(' ', $summary->outcomes[0]->errors['orders.0.externalReference']))->toContain('constat')
        ->and(ReceptionPackage::sole()->presence->value)->toBe('received');
});

it('refuse un numéro de réception trop long', function (): void {
    $summary = ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', str_repeat('9', 65), ['B-1'])));

    expect($summary->outcomes[0]->status)->toBe(ImportOutcome::INVALID)
        ->and($summary->outcomes[0]->errors)->toHaveKey('orders.0.receptionNumber')
        ->and(Reception::count())->toBe(0);
});

it('refuse qu’un ré-import déplace une commande vers une autre réception', function (): void {
    ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', '45879', ['B-1'])));

    $summary = ($this->import)('ikea', CustomerIntegrations::xmlFile(($this->order)('IK-1', '99999', ['B-1'])), 'update');

    expect($summary->outcomes[0]->status)->toBe(ImportOutcome::INVALID)
        ->and($summary->outcomes[0]->errors)->toHaveKey('orders.0.receptionNumber')
        ->and(Reception::pluck('external_number')->all())->toBe(['45879']);
});
