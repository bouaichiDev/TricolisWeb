<?php

use App\Modules\Agencies\Models\Agency;
use App\Modules\Agencies\Models\Depot;
use App\Modules\Orders\Actions\ReplaceOrderContent;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Packages\Models\Package;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Shared\Enums\UserStatus;
use Illuminate\Http\UploadedFile;
use Tests\Support\Receptions;

/**
 * Un constat ne disparaît jamais en silence : ni par une modification de
 * commande, ni par une suppression ; un scan n'écrase pas un constat.
 */
beforeEach(function (): void {
    $this->seed();
    $this->r = Receptions::scenario();
    $this->order = Package::where('barcode', 'B-1')->sole()->order;
    $this->replace = fn () => app(ReplaceOrderContent::class)->execute(
        $this->order, [], [['name' => 'Billy', 'quantity' => 1]], [['key' => 'n1', 'barcode' => 'NEW-1']], [], authUser(),
    );
    $this->as = fn ($user) => $this->actingAs($user)->withHeaders(['X-Organization-Id' => $this->r->organizationId]);
    $this->url = "/api/v1/receptions/{$this->r->reception->id}";
});

it('refuse de remplacer le contenu d’une commande dont un colis est constaté', function (): void {
    ReceptionPackage::whereHas('package', fn ($q) => $q->where('barcode', 'B-1'))->update(['status' => 'checked', 'presence' => 'received', 'condition' => 'intact']);

    // Refusé dès la vérification d'engagement : le constat compte comme un lien aval.
    expect($this->replace)->toThrow(RuntimeException::class);
    expect(ReceptionPackage::where('status', 'checked')->count())->toBe(1);
});

it('rattache à la même réception les colis d’un contenu remplacé', function (): void {
    ($this->replace)();

    expect(ReceptionPackage::where('reception_id', $this->r->reception->id)->with('package')->get()->pluck('package.barcode')->all())->toBe(['NEW-1']);
});

it('refuse de supprimer un colis ou une commande annoncés en réception', function (): void {
    $package = Package::where('barcode', 'B-1')->sole();

    ($this->as)(authUser())->deleteJson("/api/v1/orders/{$this->order->id}/packages/{$package->id}")->assertStatus(409);
    ($this->as)(authUser())->deleteJson("/api/v1/orders/{$this->order->id}")->assertStatus(409);

    expect(ReceptionPackage::count())->toBe(4);
});

it('refuse un scan qui écraserait un constat différent, accepte le même', function (): void {
    ($this->as)($this->r->agent)->postJson("{$this->url}/packages/check", ['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'damaged', 'comment' => 'Coin'])->assertOk();

    ($this->as)($this->r->agent)->postJson("{$this->url}/packages/check", ['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'intact'])
        ->assertStatus(409)->assertJsonPath('current.condition', 'damaged');
    ($this->as)($this->r->agent)->postJson("{$this->url}/packages/check", ['packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'damaged', 'comment' => 'Coin'])
        ->assertOk();
});

it('isole un dépôt d’une autre organisation et les colis d’une autre réception', function (): void {
    $foreignDepot = Depot::factory()->forAgency(Agency::factory()->create(['organization_id' => Organization::factory()->create()->id]))->create();
    $otherLink = ReceptionPackage::where('reception_id', $this->r->otherReception->id)->value('id');

    ($this->as)(authUser())->getJson("/api/v1/depots/{$foreignDepot->id}/users")->assertNotFound();
    ($this->as)(authUser())->post("{$this->url}/packages/{$otherLink}/photos", ['photo' => UploadedFile::fake()->image('p.png')], ['Accept' => 'application/json'])
        ->assertNotFound();
});

it('ne rattache pas un membre inactif à un dépôt', function (): void {
    $member = OrganizationUser::where('organization_id', $this->r->organizationId)->where('user_id', $this->r->agent->id)->sole();
    $member->update(['status' => UserStatus::DISABLED->value]);

    ($this->as)(authUser())->postJson("/api/v1/depots/{$this->r->depot->id}/users", ['organizationUserId' => $member->id])
        ->assertUnprocessable()->assertJsonValidationErrors('organizationUserId');
});
