<?php

use App\Modules\Audit\Models\AuditLog;
use App\Modules\Mobile\Models\MobileOperation;
use App\Modules\ProofOfDelivery\Models\ProofOfDelivery;
use Tests\Support\Mobile\SyncChain;

/**
 * Une preuve ou une livraison refusée par le serveur reste la trace d'un fait du terrain : une copie minimisée va à
 * l'audit (`mobile_operation.rejected`) — champs métier de cette preuve, nom du destinataire compris, jamais de photo
 * ni de signature ni de jeton. Les autres types d'opérations ne laissent pas leur contenu à l'audit.
 */
beforeEach(function (): void {
    $this->seed();
    $this->c = SyncChain::start($this);
    $this->evidence = static fn (): AuditLog => AuditLog::where('action', 'mobile_operation.rejected')->sole();
});

it('garde la preuve refusée, minimisée, reliée à l’opération', function (): void {
    $c = $this->c;
    $proof = $c->proof();
    $proof['payload'] += ['signatureSha256' => str_repeat('a', 64), 'photoSha256s' => [str_repeat('b', 64)], 'token' => 'jeton-secret', 'remark' => 'Déposé au garage', 'autre' => 'hors liste'];
    unset($proof['payload']['noSignatureReason']);

    [$result] = $c->push('driver', [$proof]);
    $audit = ($this->evidence)();

    expect($result)->toMatchArray(['result' => 'rejected', 'code' => 'invalid'])
        ->and($audit->organization_id)->toBe($c->org->id)
        ->and($audit->entity_type)->toBe('mobile_operation')->and($audit->entity_id)->toBe(MobileOperation::where('operation_id', $proof['operationId'])->value('id'))
        ->and($audit->new_values)->toMatchArray([
            'operationId' => $proof['operationId'], 'type' => 'tour.stop.proof', 'tourId' => $c->tour->id,
            'target' => ['type' => 'tour', 'id' => $c->tour->id], 'occurredAtDevice' => $proof['occurredAtDevice'],
            'result' => 'rejected', 'code' => 'invalid',
        ])
        ->and($audit->new_values['fields'])->toEqual([
            'orderServiceId' => $c->service->id, 'recipientName' => 'Anne Dupont', 'signerInformed' => false, 'remark' => 'Déposé au garage',
        ])
        ->and($audit->new_values['media'])->toEqual(['signature' => 1, 'photos' => 1])
        ->and(json_encode($audit->new_values))->not->toContain('aaaa')->not->toContain('bbbb')->not->toContain('jeton-secret')->not->toContain('hors liste');
});

it('garde une livraison en conflit, avec son code', function (): void {
    $c = $this->c;
    $c->push('driver', [$c->depart(true, 'Partie sans tout'), $c->arrive()]);

    [$result] = $c->push('driver', [$c->deliver('C-1', 'refused', 'Carton abîmé')]);

    expect($result['result'])->toBe('conflict')
        ->and(($this->evidence)()->new_values)->toMatchArray(['type' => 'tour.package.deliver', 'result' => 'conflict', 'code' => 'conflict'])
        ->and(($this->evidence)()->new_values['fields'])->toEqual(['packageBarcode' => 'C-1', 'status' => 'refused', 'reason' => 'Carton abîmé']);
});

it('garde une preuve invalide ou tombée avec sa dépendance : le fait du terrain n’en est pas moins perdu', function (string $case): void {
    $c = $this->c;
    $c->push('driver', [$c->depart(true, 'Partie sans tout')]);
    $proof = $c->proof();

    if ($case === 'invalid') {
        $proof['payload']['recipientName'] = str_repeat('é', 2000);
        $c->push('driver', [$c->arrive()]);
    } else {
        $failed = $c->operation('inconnu', []);
        $c->push('driver', [$failed]);
        $proof['dependsOn'] = [$failed['operationId']];
    }

    [$result] = $c->push('driver', [$proof]);

    expect($result['code'])->toBe($case === 'invalid' ? 'invalid' : 'dependency_failed')
        ->and(($this->evidence)()->new_values['code'])->toBe($result['code']);
    // Un champ démesuré envoyé par l'appareil n'envahit pas l'audit.
    if ($case === 'invalid') {
        expect(mb_strlen(($this->evidence)()->new_values['fields']['recipientName']))->toBe(500);
    }
})->with(['invalid', 'dependency_failed']);

it('n’écrit rien pour une preuve acceptée, ni deux fois au rejeu', function (): void {
    $c = $this->c;
    $c->push('driver', [$c->depart(true, 'Partie sans tout'), $c->arrive()]);
    $proof = $c->proof();

    [$accepted] = $c->push('driver', [$proof]);
    $refused = $c->proof();
    $c->push('driver', [$refused]);
    $c->push('driver', [$refused]);

    expect($accepted['result'])->toBe('accepted')->and(ProofOfDelivery::count())->toBe(1)
        ->and(AuditLog::where('action', 'mobile_operation.rejected')->count())->toBe(1);
});

it('ne garde pas le contenu des autres types d’opérations', function (): void {
    $c = $this->c;

    [$load, $unknown, $prepare] = $c->push('driver', [$c->load('C-1'), $c->operation('inconnu', ['recipientName' => 'Personne']), $c->prepare('C-1')]);

    expect($load['result'])->toBe('conflict')->and($unknown['result'])->toBe('rejected')->and($prepare['result'])->toBe('rejected')
        ->and(AuditLog::where('action', 'mobile_operation.rejected')->count())->toBe(0);
});

it('ne garde rien d’un retry : l’opération n’est pas perdue, l’appareil renverra', function (): void {
    $c = $this->c;
    $proof = $c->proof();
    $proof['dependsOn'] = [(string) str()->uuid()];

    [$result] = $c->push('driver', [$proof]);

    expect($result['result'])->toBe('retry')->and(AuditLog::where('action', 'mobile_operation.rejected')->count())->toBe(0);
});

it('valide l’écrit au journal et la copie ensemble : une panne de l’audit laisse l’opération en retry', function (): void {
    $c = $this->c;
    $proof = $c->proof();
    AuditLog::creating(static fn (AuditLog $log) => $log->action === 'mobile_operation.rejected' ? throw new RuntimeException('Audit indisponible') : null);

    [$result] = $c->push('driver', [$proof]);

    expect($result)->toMatchArray(['result' => 'retry', 'code' => 'server_error'])->and(MobileOperation::where('operation_id', $proof['operationId'])->exists())->toBeFalse();
});
