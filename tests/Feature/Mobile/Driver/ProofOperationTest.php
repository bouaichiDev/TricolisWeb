<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Documents\Models\DocumentLink;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\DriverLoading;
use Tests\Support\MobileUsers;

/**
 * `tour.stop.proof` : la preuve de livraison d'un service à son arrêt — nom du
 * destinataire, signature tactile ou motif d'absence, photos, date et heure de
 * l'appareil, signataire informé. Médias envoyés avant, du seul chauffeur.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->s = DriverLoading::scenario();
    $this->s->tour->update(['status' => TourStatus::IN_PROGRESS]);
    $this->stop = TourStop::where('tour_id', $this->s->tour->id)->sole();
    $this->stop->update(['status' => TourStopStatus::ARRIVED]);
    $this->sizes = 30;
    $this->media = function (string $email = 'chauffeur@depot.test'): string {
        // Une image différente à chaque appel : même empreinte = même document.
        $file = UploadedFile::fake()->image('preuve.png', ++$this->sizes, 32);
        $sha = hash_file('sha256', $file->getRealPath());
        $this->withHeaders(MobileUsers::headers($this, $email) + ['Accept' => 'application/json'])
            ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => $sha, 'operationId' => (string) Str::uuid()])->assertCreated();
        app('auth')->forgetGuards();

        return $sha;
    };
    $this->proof = fn (array $payload): array => [...DriverLoading::operation('tour.stop.proof', $this->s->tour, [
        'orderServiceId' => ($this->s->line)('B-1')->order_service_id, 'recipientName' => 'Anne Dupont', 'signerInformed' => true, ...$payload,
    ]), 'occurredAtDevice' => '2026-10-31T09:15:00+01:00'];
    $this->push = fn (array $operations): array => $this->withHeaders(MobileUsers::headers($this, 'chauffeur@depot.test'))
        ->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
});

it('enregistre la preuve : nom, signature, photos, heure de l’appareil, signataire informé', function (): void {
    [$signature, $first, $second] = [($this->media)(), ($this->media)(), ($this->media)()];
    $operation = ($this->proof)(['signatureSha256' => $signature, 'photoSha256s' => [$first, $second], 'remark' => 'Déposé au garage']);

    [$result] = ($this->push)([$operation]);
    [$again] = ($this->push)([$operation]);
    $proof = ProofOfDelivery::sole();

    expect($result['result'])->toBe('accepted')->and($again)->toEqual($result)
        ->and($proof->recipient_name)->toBe('Anne Dupont')->and($proof->signature_document_id)->not->toBeNull()->and($proof->photo_document_id)->not->toBeNull()
        ->and($proof->delivered_at->toIso8601String())->toBe('2026-10-31T08:15:00+00:00')
        ->and(DocumentLink::where('entity_type', 'tour_stop')->where('entity_id', $this->stop->id)->count())->toBe(3)
        ->and(AuditLog::where('action', 'proof_of_delivery.recorded')->sole()->new_values)->toMatchArray(['signerInformed' => true, 'noSignatureReason' => null, 'photos' => 2]);
});

it('exige un motif sans signature, et l’information du signataire avec signature', function (): void {
    [$noReason] = ($this->push)([($this->proof)([])]);
    [$uninformed] = ($this->push)([($this->proof)(['signatureSha256' => ($this->media)(), 'signerInformed' => false])]);
    [$withReason] = ($this->push)([($this->proof)(['noSignatureReason' => 'Destinataire ne peut pas signer'])]);

    expect($noReason['code'])->toBe('invalid')->and($uninformed['code'])->toBe('invalid')
        ->and($withReason['result'])->toBe('accepted')->and(ProofOfDelivery::sole()->signature_document_id)->toBeNull();
});

it('refuse la signature d’un autre compte, une seconde preuve, un arrêt non atteint, la tournée d’un autre chauffeur', function (): void {
    MobileUsers::depotAgent(authOrganization(), 'autre@depot.test');
    [$foreign] = ($this->push)([($this->proof)(['signatureSha256' => ($this->media)('autre@depot.test')])]);
    expect($foreign['code'])->toBe('invalid')->and($foreign['message'])->toContain('Photo introuvable')->and(ProofOfDelivery::count())->toBe(0);

    ($this->push)([($this->proof)(['noSignatureReason' => 'x'])]);
    [$second] = ($this->push)([($this->proof)(['noSignatureReason' => 'y'])]);
    [$theirs] = ($this->push)([[...($this->proof)(['noSignatureReason' => 'z']), 'payload' => [...($this->proof)(['noSignatureReason' => 'z'])['payload'], 'tourId' => $this->s->other->id]]]);
    $this->stop->update(['status' => TourStopStatus::PENDING]);
    [$notReached] = ($this->push)([($this->proof)(['noSignatureReason' => 'z'])]);

    expect($second['message'])->toContain('existe déjà')->and($theirs['code'])->toBe('not_found')
        ->and($notReached['message'])->toContain('arrivée')->and(ProofOfDelivery::count())->toBe(1);
});
