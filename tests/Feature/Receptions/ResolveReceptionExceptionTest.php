<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Receptions\Actions\ReportReceptionException;
use App\Modules\Receptions\Models\ReceptionException;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\Storage;
use Tests\Support\Receptions;

/**
 * Traitement au back-office des colis inconnus signalés (écart 2) : liste dans le
 * périmètre, droit `receptions.resolve_exceptions`, trois issues, une seule fois,
 * auditées. « Création exceptionnelle à faire » ne crée rien : la décision seule.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->r = Receptions::scenario();
    $this->as = fn ($user) => $this->actingAs($user)->withHeaders(['X-Organization-Id' => $this->r->organizationId]);
    $this->agent = fn () => ($this->as)($this->r->agent);
    $this->admin = fn () => ($this->as)(authUser());
    $report = fn ($reception, string $code) => app(ReportReceptionException::class)
        ->execute($reception, $code, 'Sans étiquette', new AuditContext($this->r->organizationId, $this->r->agent))['exception'];
    $this->exception = $report($this->r->reception, 'X-404');
    $this->foreign = $report($this->r->foreignReception, 'X-999');
    $this->url = "/api/v1/receptions/{$this->r->reception->id}/exceptions";
});

it('liste les exceptions d’une réception du périmètre, et cache les autres dépôts', function (): void {
    ($this->agent)()->getJson($this->url)->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.code', 'X-404')->assertJsonPath('data.0.status', 'open')->assertJsonPath('data.0.statusLabel', 'Ouverte');

    ($this->agent)()->getJson("/api/v1/receptions/{$this->r->foreignReception->id}/exceptions")->assertNotFound();
});

it('réserve le traitement au droit dédié', function (): void {
    ($this->agent)()->postJson("{$this->url}/{$this->exception->id}/resolve", ['outcome' => 'returned_to_supplier'])->assertForbidden();

    expect($this->exception->fresh()->status)->toBe('open');
});

it('traite selon l’issue choisie, une seule fois, et l’audite', function (string $outcome, string $status): void {
    ($this->admin)()->postJson("{$this->url}/{$this->exception->id}/resolve", ['outcome' => $outcome, 'note' => 'Vu avec le fournisseur'])
        ->assertOk()->assertJsonPath('data.status', $status)->assertJsonPath('data.resolution', $outcome)
        ->assertJsonPath('data.resolutionNote', 'Vu avec le fournisseur');

    ($this->admin)()->postJson("{$this->url}/{$this->exception->id}/resolve", ['outcome' => $outcome])->assertUnprocessable();

    $fresh = $this->exception->fresh();
    expect($fresh->resolved_by)->toBe(authUser()->id)->and($fresh->resolved_at)->not->toBeNull()->and($fresh->open_guard)->toBeNull()
        ->and(AuditLog::where('action', 'reception_exception.resolved')->sole()->new_values)->toMatchArray(['status' => $status, 'resolution' => $outcome]);
})->with([
    'autre réception' => ['other_reception', 'resolved'],
    'renvoyé au fournisseur' => ['returned_to_supplier', 'rejected'],
    'création exceptionnelle à faire' => ['exceptional_creation', 'resolved'],
]);

it('refuse une issue inconnue et une exception d’une autre réception', function (): void {
    ($this->admin)()->postJson("{$this->url}/{$this->exception->id}/resolve", ['outcome' => 'create_package'])->assertUnprocessable()->assertJsonValidationErrors('outcome');
    ($this->admin)()->postJson("{$this->url}/{$this->foreign->id}/resolve", ['outcome' => 'other_reception'])->assertNotFound();

    expect(ReceptionException::where('status', 'open')->count())->toBe(2);
});
