<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Customers\Models\Customer;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockLocation;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * L'étiquette d'un colis du dépôt : PDF (impression système) ou ZPL
 * (imprimante thermique). Hors du dépôt servi, le colis n'existe pas ;
 * chaque impression est auditée.
 */
beforeEach(function (): void {
    $this->seed();
    $org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($org);
    $customer = Customer::factory()->create(['organization_id' => $org->id, 'code' => 'ikea', 'name' => 'IKEA']);
    Receptions::reception($customer, $this->depot, '45879', ['B-1']);
    $this->other = Depot::factory()->forAgency($this->depot->agency)->create();
    Receptions::reception($customer, $this->other, '99999', ['F-1']);
    ReceptionPackage::query()->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);
    $this->b1 = Package::where('barcode', 'B-1')->sole();
    $this->b1->update(['current_stock_location_id' => StockLocation::factory()->forDepot($this->depot)->create(['location_code' => 'A-01'])->id]);

    $this->label = fn (Package $package, string $format) => $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))
        ->get("/api/v1/mobile/packages/{$package->id}/label?format={$format}&depotId={$this->depot->id}");
});

it('sert l’étiquette PDF du colis', function (): void {
    $response = ($this->label)($this->b1, 'pdf')->assertOk();

    expect($response->headers->get('Content-Type'))->toBe('application/pdf')
        ->and($response->getContent())->toStartWith('%PDF');
});

it('sert l’étiquette ZPL, code-barres Code 128 compris', function (): void {
    $zpl = ($this->label)($this->b1, 'zpl')->assertOk()->getContent();

    expect($zpl)->toStartWith('^XA')->toEndWith("^XZ\n")
        ->toContain('^BC')->toContain('^FDB-1^FS')->toContain('IKEA')->toContain('A-01');
});

it('ne sert pas l’étiquette d’un colis hors du dépôt servi', function (): void {
    ($this->label)(Package::where('barcode', 'F-1')->sole(), 'pdf')->assertNotFound();
});

it('audite chaque impression', function (): void {
    ($this->label)($this->b1, 'pdf');
    ($this->label)($this->b1, 'zpl');

    expect(AuditLog::where('action', 'package.label_printed')->where('entity_id', $this->b1->id)->pluck('new_values')->pluck('format')->all())
        ->toBe(['pdf', 'zpl']);
});

it('refuse un format inconnu', function (): void {
    ($this->label)($this->b1, 'png')->assertUnprocessable();
});

it('ne sert rien pour un dépôt existant que l’agent ne sert pas', function (): void {
    $this->withHeaders(MobileUsers::headers($this, 'agent@depot.test'))
        ->get("/api/v1/mobile/packages/{$this->b1->id}/label?format=pdf&depotId={$this->other->id}")->assertNotFound();
});

it('refuse un code-barres non imprimable sans auditer d’impression', function (?string $barcode): void {
    $this->b1->update(['barcode' => $barcode]);

    ($this->label)($this->b1, 'pdf')->assertUnprocessable();
    expect(AuditLog::where('action', 'package.label_printed')->count())->toBe(0);
})->with(['accent' => 'BÉ-1', 'aucun' => null]);
