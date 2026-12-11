<?php

use App\Modules\Organizations\Models\Organization;
use App\Modules\Resources\Actions\SeedUnavailabilityReasons;
use App\Modules\Types\Models\Type;
use App\Modules\Types\Models\TypeItem;

it('creates the four reasons for an organization and can be replayed', function (): void {
    $organization = Organization::factory()->create();
    $seed = app(SeedUnavailabilityReasons::class);

    $seed->execute($organization->id);
    $seed->execute($organization->id);

    $type = Type::where('organization_id', $organization->id)->where('code', 'unavailability_reason')->firstOrFail();
    expect($type->name)->toBe('Motif d’indisponibilité')
        ->and(Type::where('organization_id', $organization->id)->where('code', 'unavailability_reason')->count())->toBe(1)
        ->and(TypeItem::where('type_id', $type->id)->orderBy('position')->pluck('name', 'code')->all())
        ->toBe(['leave' => 'Congé', 'sick' => 'Maladie', 'maintenance' => 'Entretien', 'breakdown' => 'Panne']);
});

it('does not rename a value an organization has edited', function (): void {
    $organization = Organization::factory()->create();
    app(SeedUnavailabilityReasons::class)->execute($organization->id);
    TypeItem::where('organization_id', $organization->id)->where('code', 'sick')->update(['name' => 'Arrêt maladie']);

    app(SeedUnavailabilityReasons::class)->execute($organization->id);

    expect(TypeItem::where('organization_id', $organization->id)->where('code', 'sick')->value('name'))->toBe('Arrêt maladie');
});
