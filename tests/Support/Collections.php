<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Collections\Actions\DeclareCollection;
use App\Modules\Collections\Actions\SaveCollection;
use App\Modules\Collections\DTOs\DeclareCollectionData;
use App\Modules\Collections\Models\CollectionDeclaration;
use App\Modules\Identity\Models\User;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Organizations\Models\OrganizationUser;
use App\Modules\Tours\Enums\TourStatus;
use App\Modules\Tours\Enums\TourStopStatus;
use App\Modules\Tours\Models\TourStop;
use App\Shared\Enums\UserStatus;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Str;

/**
 * Le chauffeur de `DriverLoading`, tournée partie et arrêts atteints, avec un encaissement attendu en CHF sur le service
 * de B-1 ; et l'opération `tour.collection.declare` telle que l'appareil l'envoie.
 */
final class Collections
{
    public static function scenario(string $expected = '100.00'): object
    {
        $s = DriverLoading::scenario();
        $s->tour->update(['status' => TourStatus::IN_PROGRESS]);
        TourStop::where('tour_id', $s->tour->id)->update(['status' => TourStopStatus::ARRIVED->value]);
        $s->service = OrderService::with('order')->findOrFail(($s->line)('B-1')->order_service_id);
        $s->service->order->update(['currency_code' => 'CHF']);
        $s->stop = TourStop::where('tour_id', $s->tour->id)->whereHas('services', static fn ($planned) => $planned->where('order_service_id', $s->service->id))->sole();
        $s->collection = app(SaveCollection::class)->execute($s->service, ['expectedAmount' => $expected, 'beneficiary' => 'IKEA Suisse SA', 'reference' => 'FACT-1'], new AuditContext($s->org->id, authUser()));

        return $s;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public static function declare(object $s, array $payload = []): array
    {
        return DriverLoading::operation('tour.collection.declare', $s->tour, [
            'stopId' => $s->stop->id, 'orderServiceId' => $s->service->id, 'amount' => 40, 'method' => 'cash', 'reference' => null, ...$payload,
        ]);
    }

    /** Une déclaration posée par l'Action, comme l'appareil la ferait : `declared_at` est l'heure courante (voyager pour la déplacer). */
    public static function declared(object $s, string $amount, string $method = 'cash', ?string $reference = null, ?string $serviceId = null): CollectionDeclaration
    {
        return app(DeclareCollection::class)->execute(new DeclareCollectionData(
            $serviceId ?? $s->service->id, $amount, $method, $reference, null, (string) Str::uuid(), $s->driver->id, null,
        ), new AuditContext($s->org->id));
    }

    /**
     * Un membre de l'organisation avec ces seules permissions, par un rôle créé pour lui.
     *
     * @param  list<string>  $permissions
     */
    public static function member(object $s, array $permissions): User
    {
        $user = User::factory()->create(['status' => UserStatus::ACTIVE]);
        OrganizationUser::create(['organization_id' => $s->org->id, 'user_id' => $user->id, 'is_owner' => false, 'is_primary' => true, 'status' => UserStatus::ACTIVE, 'joined_at' => now()]);
        $role = organizationRole($s->org, 'encaissement_'.Str::lower(Str::random(6)));
        givePermissions($role, $permissions);
        giveRoles($s->org->id, $user->id, [$role]);

        return $user;
    }
}
