<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Orders\Models\Order;
use App\Modules\Organizations\Models\Organization;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyNote;
use App\Modules\Packages\Models\Package;
use Illuminate\Database\UniqueConstraintViolationException;
use Tests\Support\PackageAnomalies;

/**
 * Le responsable ouvre une anomalie sur tout colis de l'organisation, et mène
 * l'enquête : la première note fait passer de « ouverte » à « en enquête ». Une
 * seule anomalie non résolue par colis et par type, garantie par la base.
 */
beforeEach(function (): void {
    $this->seed();
    $this->s = PackageAnomalies::scenario($this);
    $this->package = ($this->s->package)('B-2');
    $this->open = fn (array $payload = []) => PackageAnomalies::admin()->postJson('/api/v1/package-anomalies', [
        'packageId' => $this->package->id, 'type' => 'missing', 'reason' => 'Introuvable à l’inventaire', ...$payload,
    ]);
});

it('ouvre une anomalie à la main, avec type et motif, et l’audite', function (): void {
    ($this->open)()->assertCreated()
        ->assertJsonPath('data.status.code', 'open')->assertJsonPath('data.status.label', 'Ouverte')
        ->assertJsonPath('data.type.code', 'missing')->assertJsonPath('data.source', 'manual')
        ->assertJsonPath('data.reason', 'Introuvable à l’inventaire')->assertJsonPath('data.package.barcode', 'B-2')
        ->assertJsonPath('data.openedBy.id', authUser()->id);

    expect(PackageAnomaly::sole()->source)->toBe('manual')
        ->and(AuditLog::where('action', 'package_anomaly.opened')->sole()->user_id)->toBe(authUser()->id);
});

it('exige un type qu’on peut ouvrir à la main, et un motif', function (): void {
    ($this->open)(['type' => 'inconnu'])->assertUnprocessable()->assertJsonValidationErrors('type');
    // « Réapparu » : seulement sur un colis régularisé encore retenu (`ReappearManualTest`).
    ($this->open)(['type' => 'reappeared'])->assertStatus(409);
    ($this->open)(['reason' => ' '])->assertUnprocessable()->assertJsonValidationErrors('reason');
    ($this->open)(['packageId' => (string) str()->ulid()])->assertNotFound();
});

it('refuse un colis d’une autre organisation : il n’existe pas', function (): void {
    $other = Organization::factory()->create();
    $foreign = Package::factory()->create(['order_id' => Order::factory()->create(['organization_id' => $other->id])->id]);

    ($this->open)(['packageId' => $foreign->id])->assertNotFound();
    expect(PackageAnomaly::count())->toBe(0);
});

it('refuse une seconde anomalie non résolue du même type, en accepte une d’un autre type', function (): void {
    ($this->open)()->assertCreated();

    ($this->open)()->assertStatus(409)->assertJsonPath('message', 'Une anomalie de ce type est déjà ouverte pour ce colis.');
    ($this->open)(['type' => 'damaged'])->assertCreated();

    expect(PackageAnomaly::count())->toBe(2);
});

it('garantit l’unicité en base, même sans passer par l’action, et la libère une fois résolue', function (): void {
    $id = ($this->open)()->assertCreated()->json('data.id');
    $copy = PackageAnomaly::findOrFail($id)->replicate(['id']);

    expect(fn () => $copy->save())->toThrow(UniqueConstraintViolationException::class);

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Retrouvé en rayon'])->assertOk();

    ($this->open)()->assertCreated();
    expect(PackageAnomaly::count())->toBe(2);
});

it('garde les notes d’enquête : la première passe en enquête, les suivantes ne changent rien', function (): void {
    $id = ($this->open)()->assertCreated()->json('data.id');

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/notes", ['note' => 'Appel au chauffeur'])->assertCreated()
        ->assertJsonPath('data.status.code', 'investigating')->assertJsonPath('data.notes.0.note', 'Appel au chauffeur')
        ->assertJsonPath('data.notes.0.author.id', authUser()->id);
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/notes", ['note' => 'Vu sur la vidéo du quai'])->assertCreated()
        ->assertJsonPath('data.status.code', 'investigating');

    $transition = AuditLog::where('action', 'package_anomaly.investigating')->sole();

    expect(PackageAnomalyNote::count())->toBe(2)
        ->and(AuditLog::where('action', 'package_anomaly.note_added')->count())->toBe(2)
        ->and($transition->old_values)->toBe(['status' => 'open'])->and($transition->new_values)->toMatchArray(['status' => 'investigating']);
});

it('refuse une note vide, une note sur une anomalie close, et une version périmée', function (): void {
    $id = ($this->open)()->assertCreated()->json('data.id');
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/notes", ['note' => ' '])->assertUnprocessable()->assertJsonValidationErrors('note');
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/notes", ['note' => 'Vue périmée', 'version' => 99])->assertStatus(409);

    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/found", ['reason' => 'Retrouvé'])->assertOk();
    PackageAnomalies::admin()->postJson("/api/v1/package-anomalies/{$id}/notes", ['note' => 'Trop tard'])->assertStatus(409);
});

it('ne supprime ni le colis ni la commande d’une anomalie : sa décision ne disparaît pas', function (): void {
    $editable = fn (): Package => Package::factory()->create(['order_id' => Order::factory()->create(['organization_id' => $this->s->org->id, 'customer_id' => $this->package->order->customer_id, 'status' => 'draft'])->id]);
    $free = $editable();
    $flagged = $editable();
    ($this->open)(['packageId' => $flagged->id])->assertCreated();

    PackageAnomalies::admin()->deleteJson("/api/v1/orders/{$flagged->order_id}/packages/{$flagged->id}")->assertStatus(409)->assertJsonPath('message', 'Ce colis a une anomalie : il ne se supprime pas.');
    PackageAnomalies::admin()->deleteJson("/api/v1/orders/{$flagged->order_id}")->assertStatus(409);
    PackageAnomalies::admin()->deleteJson("/api/v1/orders/{$free->order_id}")->assertNoContent();

    expect(Package::whereKey($flagged->id)->exists())->toBeTrue()->and(Package::whereKey($free->id)->exists())->toBeFalse();
});
