<?php

use App\Modules\Identity\Models\User;
use App\Modules\Mobile\Models\MobileDevice;
use App\Modules\Mobile\Models\MobileOperation;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Str;

/**
 * Appareils et journal des opérations : un appareil par identifiant et par
 * utilisateur, une opération par `operation_id` — la base de l'idempotence.
 */
beforeEach(function (): void {
    $this->seed();
    $this->org = authOrganization();
    $this->device = fn (User $user, string $uid = 'device-1') => MobileDevice::create([
        'user_id' => $user->id, 'organization_id' => $this->org->id, 'device_uid' => $uid, 'name' => 'Pixel', 'platform' => 'android', 'app_version' => '1.0.0',
    ]);
});

it('identifie un appareil par utilisateur, pas globalement', function (): void {
    ($this->device)(authUser());
    ($this->device)(User::factory()->create());

    expect(MobileDevice::count())->toBe(2)
        ->and(fn () => ($this->device)(authUser()))->toThrow(UniqueConstraintViolationException::class);
});

it('n’enregistre qu’une fois une opération, et garde sa réponse', function (): void {
    $device = ($this->device)(authUser());
    $operation = [
        'operation_id' => (string) Str::uuid(), 'device_id' => $device->id, 'user_id' => authUser()->id, 'organization_id' => $this->org->id,
        'type' => 'device.heartbeat', 'occurred_at_device' => now(), 'received_at' => now(), 'result' => 'accepted', 'response' => ['ok' => true],
    ];

    MobileOperation::create($operation);

    expect(MobileOperation::sole()->response)->toBe(['ok' => true])
        ->and(fn () => MobileOperation::create($operation))->toThrow(UniqueConstraintViolationException::class);
});

it('marque un appareil révoqué', function (): void {
    $device = ($this->device)(authUser());

    expect($device->isRevoked())->toBeFalse();
    $device->update(['revoked_at' => now()]);
    expect($device->fresh()->isRevoked())->toBeTrue();
});
