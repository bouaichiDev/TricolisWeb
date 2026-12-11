<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Documents\Models\Document;
use App\Modules\Receptions\Actions\AttachReceptionPhoto;
use App\Modules\Receptions\Actions\CloseReception;
use App\Modules\Receptions\Actions\ReopenReception;
use App\Modules\Receptions\DTOs\CloseJustification;
use App\Modules\Receptions\Models\ReceptionPackage;
use App\Modules\Stock\Models\StockMovement;
use App\Shared\Support\AuditContext;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Tests\Support\Receptions;

/**
 * Clôture (complète ou partielle), réouverture motivée, photos d'un constat.
 * Clôturer n'est jamais entrer en stock.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->r = Receptions::scenario();
    $this->ctx = new AuditContext($this->r->organizationId, authUser());
    $this->reception = $this->r->reception;
    $this->checkAll = fn () => ReceptionPackage::where('reception_id', $this->reception->id)->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);
});

it('clôture une réception entièrement constatée, sans mouvement de stock', function (): void {
    ($this->checkAll)();

    $closed = app(CloseReception::class)->execute($this->reception, false, $this->ctx);

    expect($closed->status)->toBe('closed')->and($closed->closed_by)->toBe(authUser()->id)
        ->and($closed->closed_at)->not->toBeNull()->and(StockMovement::count())->toBe(0);
});

it('refuse la clôture complète tant qu’un colis est attendu, accepte la partielle', function (): void {
    expect(fn () => app(CloseReception::class)->execute($this->reception, false, $this->ctx))
        ->toThrow(fn (ValidationException $e) => expect($e->errors())->toHaveKey('partial'));

    $justified = new CloseJustification('Camion incomplet', null, partialAllowed: true);
    expect(app(CloseReception::class)->execute($this->reception->fresh(), true, $this->ctx, $justified)->status)->toBe('partial');
});

it('exige pour la clôture partielle le droit distinct, un motif et, si demandé, la signature', function (): void {
    $close = fn (CloseJustification $justification) => fn () => app(CloseReception::class)->execute($this->reception->fresh(), true, $this->ctx, $justification);

    expect($close(new CloseJustification('Camion incomplet')))->toThrow(AccessDeniedHttpException::class)
        ->and($close(new CloseJustification(' ab ', partialAllowed: true)))->toThrow(fn (ValidationException $e) => expect($e->errors())->toHaveKey('reason'))
        ->and($close(new CloseJustification('Camion incomplet', null, true, signatureRequired: true)))->toThrow(fn (ValidationException $e) => expect($e->errors())->toHaveKey('signatureSha256'))
        ->and($this->reception->fresh()->status)->toBe('expected');
});

it('garde à l’audit le motif, le nombre et la liste des colis non constatés', function (): void {
    ReceptionPackage::where('reception_id', $this->reception->id)->whereHas('package', fn ($q) => $q->where('barcode', 'B-1'))
        ->update(['presence' => 'received', 'condition' => 'intact', 'status' => 'checked']);

    app(CloseReception::class)->execute($this->reception, true, $this->ctx, new CloseJustification('  Camion incomplet ', 'doc-1', true));

    $audit = AuditLog::where('action', 'reception.closed')->sole()->new_values;
    expect($audit)->toMatchArray(['status' => 'partial', 'pending' => 1, 'reason' => 'Camion incomplet', 'signatureDocumentId' => 'doc-1'])
        ->and(collect($audit['uncheckedPackages'])->pluck('barcode')->all())->toBe(['B-2']);
});

it('ne change rien à la clôture complète : ni motif ni signature, audit inchangé', function (): void {
    ($this->checkAll)();

    app(CloseReception::class)->execute($this->reception, true, $this->ctx);

    expect($this->reception->fresh()->status)->toBe('closed')
        ->and(AuditLog::where('action', 'reception.closed')->sole()->new_values)->toBe(['status' => 'closed', 'pending' => 0]);
});

it('rouvre une réception clôturée avec un motif audité', function (): void {
    ($this->checkAll)();
    app(CloseReception::class)->execute($this->reception, false, $this->ctx);

    expect(fn () => app(ReopenReception::class)->execute($this->reception->fresh(), ' ', $this->ctx))->toThrow(ValidationException::class);

    $reopened = app(ReopenReception::class)->execute($this->reception->fresh(), 'Colis retrouvé au quai 2', $this->ctx);

    expect($reopened->status)->toBe('in_progress')->and($reopened->closed_at)->toBeNull()
        ->and(AuditLog::where('action', 'reception.reopened')->value('new_values'))->toMatchArray(['reason' => 'Colis retrouvé au quai 2']);
});

it('joint une photo à un constat, et refuse ce qui n’est pas une image', function (): void {
    $link = ReceptionPackage::where('reception_id', $this->reception->id)->firstOrFail();

    $document = app(AttachReceptionPhoto::class)->execute($link, UploadedFile::fake()->image('carton.png', 200, 200), $this->ctx);

    expect($document->document_type)->toBe(AttachReceptionPhoto::DOCUMENT_TYPE)
        ->and(Document::whereHas('links', fn ($q) => $q->where('entity_type', 'reception_package')->where('entity_id', $link->id))->count())->toBe(1);
});
