<?php

use App\Modules\Agencies\Models\Depot;
use App\Modules\Customers\Models\Customer;
use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;
use Tests\Support\Receptions;

/**
 * Le constat envoyé par l'application : mêmes règles que le back-office,
 * revérifiées à l'application de l'opération — périmètre du dépôt, droit de
 * constater, réception ouverte, version vue.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    [, $this->depot] = MobileUsers::depotAgent($this->org);
    $customer = Customer::factory()->create(['organization_id' => $this->org->id, 'code' => 'ikea']);
    $this->reception = Receptions::reception($customer, $this->depot, '45879', ['B-1', 'B-2']);
    $this->foreign = Receptions::reception($customer, Depot::factory()->forAgency($this->depot->agency)->create(), '99999', ['F-1']);
    $this->headers = MobileUsers::headers($this, 'agent@depot.test');
    $this->check = fn (array $payload, ?int $version = null, ?Reception $reception = null): array => [
        'operationId' => (string) Str::uuid(), 'type' => 'reception.package.check', 'dependsOn' => [],
        'target' => ['type' => 'reception', 'id' => ($reception ?? $this->reception)->id], 'entityVersion' => $version,
        'occurredAtDevice' => '2026-10-31T08:00:00+01:00',
        'payload' => ['receptionId' => ($reception ?? $this->reception)->id, 'presence' => 'received', 'condition' => 'intact', ...$payload],
    ];
    $this->push = fn (array $operation, ?array $headers = null): array => $this->withHeaders($headers ?? $this->headers)
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => [$operation]])->assertOk()->json('results.0');
    $this->link = fn (string $barcode): ReceptionPackage => ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', $barcode))->sole();
});

it('accepte le constat et rend la ligne du colis ; le rejeu ne réécrit rien', function (): void {
    $operation = ($this->check)(['packageBarcode' => 'B-1']);

    $first = ($this->push)($operation);
    $again = ($this->push)($operation);

    expect($first['result'])->toBe('accepted')
        ->and($first['data'])->toMatchArray(['barcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact', 'status' => 'checked'])
        ->and($first['version'])->toBe(2)
        // Même réponse ; le journal JSON réordonne les clés imbriquées, sans effet pour un client JSON.
        ->and($again)->toEqual($first)
        ->and(($this->link)('B-1')->version)->toBe(2)
        ->and($this->reception->fresh()->status)->toBe('in_progress');
});

it('met en conflit un constat fait sur une version périmée, avec l’état serveur', function (): void {
    $seen = ($this->link)('B-2')->version;
    ($this->push)(($this->check)(['packageBarcode' => 'B-2', 'presence' => 'missing', 'condition' => 'unknown'], $seen));

    $late = ($this->push)(($this->check)(['receptionPackageId' => ($this->link)('B-2')->id], $seen));

    expect($late['result'])->toBe('conflict')
        ->and($late['current'])->toMatchArray(['barcode' => 'B-2', 'presence' => 'missing'])
        ->and(($this->link)('B-2')->presence->value)->toBe('missing');
});

it('ne dit rien d’une réception hors du dépôt servi', function (): void {
    $result = ($this->push)(($this->check)(['packageBarcode' => 'F-1'], null, $this->foreign));

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'not_found'])
        ->and(json_encode($result))->not->toContain('F-1')
        ->and(($this->link)('F-1')->checked_at)->toBeNull();
});

it('refuse un constat sur une réception clôturée', function (): void {
    $this->reception->update(['status' => 'closed', 'closed_at' => now()]);

    expect(($this->push)(($this->check)(['packageBarcode' => 'B-1'])))->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);
});

it('refuse à qui n’a pas le droit de constater', function (): void {
    MobileUsers::driver($this->org);

    $result = ($this->push)(($this->check)(['packageBarcode' => 'B-1']), MobileUsers::headers($this, 'chauffeur@depot.test'));

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'forbidden']);
});

it('refuse un code inconnu et un colis abîmé sans commentaire', function (array $payload): void {
    expect(($this->push)(($this->check)($payload)))->toMatchArray(['result' => 'rejected', 'code' => 'invalid']);
})->with([
    'code inconnu' => [['packageBarcode' => 'INCONNU']],
    'abîmé sans commentaire' => [['packageBarcode' => 'B-1', 'condition' => 'damaged']],
    'sans colis' => [[]],
]);
