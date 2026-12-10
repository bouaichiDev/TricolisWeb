<?php

use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Actions\SeedSystemResourceReferentials;
use App\Modules\Resources\Support\SystemQualifications;
use Tests\Support\EligibilityFixtures as F;

/**
 * Exigences d'une prestation : `PUT services/{id}/requirements` remplace
 * l'ensemble, exposé ensuite par la fiche du service.
 */
beforeEach(function (): void {
    $this->seed();
    $this->user = authUser();
    $this->organization = authOrganization();
    $this->api = fn (string $method, string $uri, array $data = []) => $this->actingAs($this->user, 'sanctum')
        ->withHeaders(['X-Organization-Id' => $this->organization->id])->json($method, "/api/v1/{$uri}", $data);
    $this->service = F::service($this->organization, 'Livraison lourde');
    $this->tailLift = F::qualification($this->organization, SystemQualifications::TAIL_LIFT);
    $this->assembly = F::skill($this->organization);
    $this->sync = fn (array $requirements, ?string $id = null) => ($this->api)('PUT', 'services/'.($id ?? $this->service->id).'/requirements', ['requirements' => $requirements]);
});

it('replaces the requirements of a service and shows them', function (): void {
    ($this->sync)([['qualificationId' => $this->assembly->id, 'minLevel' => 1]])->assertOk();

    ($this->sync)([
        ['qualificationId' => $this->tailLift->id, 'minValue' => 500],
        ['qualificationId' => $this->assembly->id, 'minLevel' => 2],
    ])->assertOk()->assertJsonCount(2, 'data.requirements');

    ($this->api)('GET', "services/{$this->service->id}")->assertOk()
        ->assertJsonPath('data.requirements.0', [
            'qualificationId' => $this->tailLift->id, 'code' => 'tail_lift', 'name' => 'Hayon élévateur', 'minLevel' => null, 'minValue' => '500.000',
        ])
        ->assertJsonPath('data.requirements.1.minLevel', 2);

    $this->assertDatabaseCount('service_requirements', 2);
    $this->assertDatabaseHas('audit_logs', ['action' => 'service.requirements_synced', 'entity_id' => $this->service->id]);
});

it('clears the requirements with an empty list', function (): void {
    F::require($this->service, $this->tailLift, minValue: 500);

    ($this->sync)([])->assertOk()->assertJsonPath('data.requirements', []);
    $this->assertDatabaseCount('service_requirements', 0);
});

it('refuses a qualification of another organization', function (): void {
    $other = Organization::factory()->create();
    app(SeedSystemResourceReferentials::class)->execute($other->id);
    $foreign = F::qualification($other, SystemQualifications::TAIL_LIFT);

    ($this->sync)([['qualificationId' => $foreign->id]])->assertStatus(422)
        ->assertJsonValidationErrors('requirements.0.qualificationId');
    $this->assertDatabaseCount('service_requirements', 0);
});

it('refuses a service of another organization', function (): void {
    $foreign = F::service(Organization::factory()->create());

    ($this->sync)([['qualificationId' => $this->tailLift->id]], $foreign->id)->assertNotFound();
});

it('refuses a level on a qualification without levels and out of range', function (): void {
    ($this->sync)([['qualificationId' => $this->tailLift->id, 'minLevel' => 1]])->assertStatus(422)
        ->assertJsonValidationErrors(['requirements.0.minLevel' => 'Cette aptitude n’a pas de niveau.']);

    ($this->sync)([['qualificationId' => $this->assembly->id, 'minLevel' => 4]])->assertStatus(422)
        ->assertJsonValidationErrors(['requirements.0.minLevel' => 'Le niveau doit être compris entre 1 et 3.']);
});

it('refuses a value on a qualification without unit', function (): void {
    ($this->sync)([['qualificationId' => $this->assembly->id, 'minValue' => 10]])->assertStatus(422)
        ->assertJsonValidationErrors(['requirements.0.minValue' => 'Cette aptitude n’a pas de valeur.']);
});

it('refuses the same qualification twice', function (): void {
    ($this->sync)([['qualificationId' => $this->assembly->id], ['qualificationId' => $this->assembly->id]])
        ->assertStatus(422)->assertJsonValidationErrors('requirements.1.qualificationId');
});

it('refuses to delete a qualification still required by a service', function (): void {
    F::require($this->service, $this->assembly, minLevel: 1);

    ($this->api)('DELETE', "qualifications/{$this->assembly->id}")->assertStatus(409)
        ->assertJsonPath('message', 'Cette aptitude est encore attribuée ou exigée.');
    $this->assertDatabaseHas('qualifications', ['id' => $this->assembly->id]);
});

it('deletes the requirements together with their service', function (): void {
    F::require($this->service, $this->assembly);

    ($this->api)('DELETE', "services/{$this->service->id}")->assertNoContent();
    $this->assertDatabaseCount('service_requirements', 0);
});
