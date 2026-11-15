<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Identity\Models\Permission;
use App\Modules\Identity\Models\Role;
use App\Modules\Identity\Models\RolePermission;
use Database\Seeders\RoleSeeder;
use Tests\Support\Receptions;

/**
 * Refus d'un colis présenté, depuis le back-office : droit `receptions.refuse` en plus du constat,
 * motif écrit obligatoire, audité comme tout constat.
 */
beforeEach(function (): void {
    $this->seed();
    $this->r = Receptions::scenario();
    $this->agent = fn () => $this->actingAs($this->r->agent)->withHeaders(['X-Organization-Id' => $this->r->organizationId]);
    $this->refuse = fn (array $body = []) => ($this->agent)()->postJson("/api/v1/receptions/{$this->r->reception->id}/packages/check", [
        'packageBarcode' => 'B-1', 'presence' => 'received', 'condition' => 'refused', 'comment' => 'Mauvais destinataire', ...$body,
    ]);
});

it('refuse le refus à qui ne peut que constater', function (): void {
    ($this->refuse)()->assertForbidden();
});

it('enregistre un refus motivé et l’audite', function (): void {
    $role = Role::where('organization_id', $this->r->organizationId)->where('code', RoleSeeder::DEPOT_AGENT_CODE)->sole();
    RolePermission::firstOrCreate(['role_id' => $role->id, 'permission_id' => Permission::where('code', 'receptions.refuse')->value('id')]);

    ($this->refuse)(['comment' => ''])->assertUnprocessable()->assertJsonValidationErrors('comment');
    ($this->refuse)()->assertOk()->assertJsonPath('data.condition', 'refused');

    expect(AuditLog::where('action', 'reception_package.checked')->latest('created_at')->first()->new_values)
        ->toMatchArray(['condition' => 'refused', 'comment' => 'Mauvais destinataire']);
});
