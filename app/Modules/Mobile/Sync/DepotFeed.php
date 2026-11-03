<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use App\Modules\Receptions\Models\Reception;
use App\Modules\Receptions\Models\ReceptionPackage;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Config;

/**
 * Ce qu'un dépôt télécharge : ses réceptions ouvertes (et celles clôturées
 * depuis moins de sept jours), avec leurs colis. En différé : ce qui a changé
 * depuis le curseur, **dans ce dépôt seulement**.
 *
 * Une réception renvoyée porte toujours la liste complète de ses colis :
 * l'application retire ceux qu'elle ne reçoit plus (liens remplacés par un
 * ré-import). Aucune réception ne change de dépôt (son dépôt est fixé à la
 * création), et la sortie de fenêtre se fait sur l'appareil
 * (`settings.receptionWindowDays`) : pas de tombstone, et rien n'est dit des
 * autres dépôts.
 *
 * Le téléchargement enchaîne les pages de réceptions puis celles des colis du
 * dépôt (curseur `packages:…`) ; la première page porte les emplacements,
 * les tournées à préparer et les retours de tournée (instantanés).
 */
final class DepotFeed
{
    public const int RECENT_DAYS = 7;

    private const string PACKAGES = 'packages:';

    /** Sans droit de préparer : des listes vides, qui vident l'appareil (instantanés). */
    private const array NO_TOURS = ['tours' => [], 'tourPackages' => []];

    /** Sans droit de réceptionner les retours (`tours.receive_returns`) : une liste vide, de même. */
    private const array NO_RETURNS = ['tourReturns' => []];

    public function __construct(private readonly DepotStock $stock, private readonly DepotTours $tours, private readonly DepotReturns $returns) {}

    /**
     * @return array{entities: array<string, list<array<string, mixed>>>, complete: bool, next: string|null}
     */
    public function page(string $organizationId, string $depotId, ?string $after, int $size, bool $withTours = true, bool $withReturns = true): array
    {
        if ($after !== null && str_starts_with($after, self::PACKAGES)) {
            $stock = $this->stock->page($organizationId, $depotId, substr($after, strlen(self::PACKAGES)) ?: null, $size);

            return ['entities' => ['packages' => $stock['packages']], 'complete' => $stock['complete'], 'next' => $stock['complete'] ? null : self::PACKAGES.$stock['next']];
        }

        $receptions = ReceptionWindow::within(Reception::with('customer:id,code,name')->where('organization_id', $organizationId)->where('depot_id', $depotId))
            ->when($after !== null, static fn ($query) => $query->where('id', '>', $after))
            ->orderBy('id')->limit($size + 1)->get();
        $more = $receptions->count() > $size;
        $receptions = $receptions->take($size);
        $entities = $this->serialize($receptions, $this->packagesOf($receptions->pluck('id')->all()));

        return [
            'entities' => $after === null
                ? [...$entities, 'stockLocations' => $this->stock->locations($depotId), ...($withTours ? $this->tours->snapshot($organizationId, $depotId) : self::NO_TOURS),
                    ...($withReturns ? $this->returns->snapshot($organizationId, $depotId) : self::NO_RETURNS)]
                : $entities,
            'complete' => false,
            'next' => $more ? $receptions->last()?->id : self::PACKAGES,
        ];
    }

    /**
     * @return array{upserts: array<string, list<array<string, mixed>>>, tombstones: list<array{type: string, id: string}>}
     */
    public function changes(string $organizationId, string $depotId, CarbonImmutable $since, bool $withTours = true, bool $withReturns = true): array
    {
        $inScope = Reception::with('customer:id,code,name')->where('organization_id', $organizationId)->where('depot_id', $depotId)
            ->where('updated_at', '>=', $since)->orderBy('id')->get();
        $packages = $this->packagesOf($inScope->pluck('id')->all())->merge(
            self::withPackages(ReceptionPackage::where('updated_at', '>=', $since)
                ->whereHas('reception', static fn ($q) => $q->where('organization_id', $organizationId)->where('depot_id', $depotId))->get()),
        )->unique('id')->values();

        $stock = $this->stock->changes($organizationId, $depotId, $since);

        return [
            'upserts' => [
                ...$this->serialize($inScope, $packages), 'packages' => $stock['packages'], 'stockLocations' => $this->stock->locations($depotId),
                ...($withTours ? $this->tours->snapshot($organizationId, $depotId) : self::NO_TOURS),
                ...($withReturns ? $this->returns->snapshot($organizationId, $depotId) : self::NO_RETURNS),
            ],
            'tombstones' => $stock['tombstones'],
        ];
    }

    /**
     * @param  list<string>  $receptionIds
     * @return Collection<int, ReceptionPackage>
     */
    private function packagesOf(array $receptionIds): Collection
    {
        return self::withPackages(ReceptionPackage::whereIn('reception_id', $receptionIds)->orderBy('id')->get());
    }

    /**
     * Les colis de ces liens, par paquets (`mobile.sync.id_chunk`) : une réception en porte des centaines.
     *
     * @param  EloquentCollection<int, ReceptionPackage>  $links
     * @return EloquentCollection<int, ReceptionPackage>
     */
    private static function withPackages(EloquentCollection $links): EloquentCollection
    {
        $links->chunk(Config::integer('mobile.sync.id_chunk'))->each(static fn (EloquentCollection $chunk) => $chunk->load('package:id,barcode,reference,description'));

        return $links;
    }

    /**
     * @param  Collection<int, Reception>  $receptions
     * @param  Collection<int, ReceptionPackage>  $packages
     * @return array{receptions: list<array<string, mixed>>, receptionPackages: list<array<string, mixed>>}
     */
    private function serialize(Collection $receptions, Collection $packages): array
    {
        return [
            'receptions' => $receptions->map(static fn (Reception $reception): array => ReceptionRows::reception($reception))->values()->all(),
            'receptionPackages' => $packages->map(static fn (ReceptionPackage $link): array => ReceptionRows::package($link))->values()->all(),
        ];
    }
}
