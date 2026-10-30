<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Ce qu'un dépôt télécharge : ses réceptions ouvertes (et celles clôturées
 * depuis moins de sept jours), avec leurs colis. En différé : ce qui a changé
 * depuis le curseur, et en tombstone toute réception passée dans un dépôt
 * que l'application ne doit plus voir.
 */
final class DepotFeed
{
    private const int RECENT_DAYS = 7;

    /**
     * @return array{receptions: list<array<string, mixed>>, receptionPackages: list<array<string, mixed>>, complete: bool, next: string|null}
     */
    public function page(string $organizationId, string $depotId, ?string $after, int $size): array
    {
        $receptions = Reception::with('customer:id,code,name')
            ->where('organization_id', $organizationId)->where('depot_id', $depotId)
            ->where(static fn ($open) => $open->whereNotIn('status', ['closed', 'partial'])->orWhere('closed_at', '>=', now()->subDays(self::RECENT_DAYS)))
            ->when($after !== null, static fn ($query) => $query->where('id', '>', $after))
            ->orderBy('id')->limit($size + 1)->get();
        $complete = $receptions->count() <= $size;
        $receptions = $receptions->take($size);

        return [
            ...$this->serialize($receptions, $this->packagesOf($receptions->pluck('id')->all())),
            'complete' => $complete,
            'next' => $complete ? null : $receptions->last()?->id,
        ];
    }

    /**
     * @return array{upserts: array{receptions: list<array<string, mixed>>, receptionPackages: list<array<string, mixed>>}, tombstones: list<array{type: string, id: string}>}
     */
    public function changes(string $organizationId, string $depotId, CarbonImmutable $since): array
    {
        $changed = Reception::with('customer:id,code,name')->where('organization_id', $organizationId)->where('updated_at', '>=', $since)->get();
        $inScope = $changed->where('depot_id', $depotId)->values();
        $packages = $this->packagesOf($inScope->pluck('id')->all())->merge(
            ReceptionPackage::with('package:id,barcode,reference,description')->where('updated_at', '>=', $since)
                ->whereHas('reception', static fn ($q) => $q->where('organization_id', $organizationId)->where('depot_id', $depotId))->get(),
        )->unique('id')->values();

        return [
            'upserts' => $this->serialize($inScope, $packages),
            'tombstones' => $changed->where('depot_id', '!=', $depotId)
                ->map(static fn (Reception $reception): array => ['type' => 'reception', 'id' => $reception->id])->values()->all(),
        ];
    }

    /**
     * @param  list<string>  $receptionIds
     * @return Collection<int, ReceptionPackage>
     */
    private function packagesOf(array $receptionIds): Collection
    {
        return ReceptionPackage::with('package:id,barcode,reference,description')->whereIn('reception_id', $receptionIds)->orderBy('id')->get();
    }

    /**
     * @param  Collection<int, Reception>  $receptions
     * @param  Collection<int, ReceptionPackage>  $packages
     * @return array{receptions: list<array<string, mixed>>, receptionPackages: list<array<string, mixed>>}
     */
    private function serialize(Collection $receptions, Collection $packages): array
    {
        return [
            'receptions' => $receptions->map(static fn (Reception $r): array => [
                'id' => $r->id, 'externalNumber' => $r->external_number, 'displayNumber' => $r->displayNumber(), 'status' => $r->status,
                'customer' => ['code' => $r->customer?->code, 'name' => $r->customer?->name], 'depotId' => $r->depot_id,
                'expectedAt' => $r->expected_at?->toIso8601String(), 'closedAt' => $r->closed_at?->toIso8601String(),
                'version' => $r->version, 'updatedAt' => $r->updated_at?->toIso8601String(),
            ])->values()->all(),
            'receptionPackages' => $packages->map(static fn (ReceptionPackage $p): array => [
                'id' => $p->id, 'receptionId' => $p->reception_id, 'packageId' => $p->package_id, 'barcode' => $p->package?->barcode,
                'reference' => $p->package?->reference, 'description' => $p->package?->description, 'presence' => $p->presence->value,
                'condition' => $p->condition->value, 'status' => $p->status, 'comment' => $p->comment,
                'checkedAt' => $p->checked_at?->toIso8601String(), 'version' => $p->version, 'updatedAt' => $p->updated_at?->toIso8601String(),
            ])->values()->all(),
        ];
    }
}
