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
 * les tournées à préparer, les retours de tournée et les colis inconnus signalés
 * encore ouverts (instantanés). Une page de
 * réceptions est bornée aussi par le nombre de leurs colis, sans couper une réception.
 */
final class DepotFeed
{
    public const int RECENT_DAYS = 7;

    public const string VIEW_RECEPTIONS = 'receptions.view';

    private const string PACKAGES = 'packages:';

    /** Colis de réception par page, en multiple de `mobile.sync.page_size` : une telle ligne est plus légère qu'un colis du stock. Sans borne : 28 000 lignes, 24 s, 180 Mo. */
    private const int LINKS_PER_PAGE_FACTOR = 4;

    /** Sans droit de préparer : des listes vides, qui vident l'appareil (instantanés). */
    private const array NO_TOURS = ['tours' => [], 'tourPackages' => [], 'depotDocks' => []];

    /** Sans droit de réceptionner les retours (`tours.receive_returns`) : une liste vide, de même. */
    private const array NO_RETURNS = ['tourReturns' => []];

    /** Sans droit de voir les réceptions (`receptions.view`) : ni réception, ni colis du stock. Les emplacements restent : ils ne disent rien d'un colis. */
    private const array NO_RECEPTIONS = ['receptions' => [], 'receptionPackages' => [], 'packages' => [], 'receptionExceptions' => []];

    public function __construct(private readonly DepotStock $stock, private readonly DepotTours $tours, private readonly DepotReturns $returns, private readonly DepotPallets $pallets, private readonly DepotWorkflows $workflows) {}

    /**
     * @param  list<string>  $workflows  instantanés de flux ouverts au compte (`DepotWorkflows::allowed`)
     * @return array{entities: array<string, list<array<string, mixed>>>, complete: bool, next: string|null}
     */
    public function page(string $organizationId, string $depotId, ?string $after, int $size, bool $withTours = true, bool $withReturns = true, bool $withReceptions = true, array $workflows = []): array
    {
        $flows = $after === null ? $this->workflows->snapshot($organizationId, $depotId, $workflows) : [];
        if (! $withReceptions) {
            return [
                'entities' => $after === null
                    ? [...self::NO_RECEPTIONS, 'stockLocations' => $this->stock->locations($depotId), 'pallets' => $this->pallets->snapshot($depotId), ...($withTours ? $this->tours->snapshot($organizationId, $depotId) : self::NO_TOURS),
                        ...($withReturns ? $this->returns->snapshot($organizationId, $depotId) : self::NO_RETURNS), ...$flows]
                    : ['packages' => []],
                'complete' => true,
                'next' => null,
            ];
        }

        if ($after !== null && str_starts_with($after, self::PACKAGES)) {
            $stock = $this->stock->page($organizationId, $depotId, substr($after, strlen(self::PACKAGES)) ?: null, $size);

            return ['entities' => ['packages' => $stock['packages']], 'complete' => $stock['complete'], 'next' => $stock['complete'] ? null : self::PACKAGES.$stock['next']];
        }

        $receptions = ReceptionWindow::within(Reception::with('customer:id,code,name')->where('organization_id', $organizationId)->where('depot_id', $depotId))
            ->when($after !== null, static fn ($query) => $query->where('id', '>', $after))
            ->orderBy('id')->limit($size + 1)->get();
        $fitting = self::fitting($receptions->take($size), $size * self::LINKS_PER_PAGE_FACTOR);
        $more = $receptions->count() > $fitting->count();
        $receptions = $fitting;
        $entities = $this->serialize($receptions, $this->packagesOf($receptions->pluck('id')->all()));

        return [
            'entities' => $after === null
                ? [...$entities, 'receptionExceptions' => ReceptionExceptionRows::openAt($organizationId, $depotId), 'stockLocations' => $this->stock->locations($depotId), 'pallets' => $this->pallets->snapshot($depotId), ...($withTours ? $this->tours->snapshot($organizationId, $depotId) : self::NO_TOURS),
                    ...($withReturns ? $this->returns->snapshot($organizationId, $depotId) : self::NO_RETURNS), ...$flows]
                : $entities,
            'complete' => false,
            'next' => $more ? $receptions->last()?->id : self::PACKAGES,
        ];
    }

    /**
     * @param  list<string>  $workflows
     * @return array{upserts: array<string, list<array<string, mixed>>>, tombstones: list<array{type: string, id: string}>}
     */
    public function changes(string $organizationId, string $depotId, CarbonImmutable $since, bool $withTours = true, bool $withReturns = true, bool $withReceptions = true, array $workflows = []): array
    {
        $snapshots = [
            'stockLocations' => $this->stock->locations($depotId), 'pallets' => $this->pallets->snapshot($depotId),
            ...$this->workflows->snapshot($organizationId, $depotId, $workflows),
            ...($withTours ? $this->tours->snapshot($organizationId, $depotId) : self::NO_TOURS),
            ...($withReturns ? $this->returns->snapshot($organizationId, $depotId) : self::NO_RETURNS),
        ];
        if (! $withReceptions) {
            return ['upserts' => [...self::NO_RECEPTIONS, ...$snapshots], 'tombstones' => []];
        }

        $inScope = Reception::with('customer:id,code,name')->where('organization_id', $organizationId)->where('depot_id', $depotId)
            ->where('updated_at', '>=', $since)->orderBy('id')->get();
        $packages = $this->packagesOf($inScope->pluck('id')->all())->merge(
            self::withPackages(ReceptionPackage::where('updated_at', '>=', $since)
                ->whereHas('reception', static fn ($q) => $q->where('organization_id', $organizationId)->where('depot_id', $depotId))->get()),
        )->unique('id')->values();

        $stock = $this->stock->changes($organizationId, $depotId, $since);

        return [
            'upserts' => [...$this->serialize($inScope, $packages), 'packages' => $stock['packages'], ...$snapshots,
                'receptionExceptions' => ReceptionExceptionRows::openAt($organizationId, $depotId)],
            'tombstones' => $stock['tombstones'],
        ];
    }

    /**
     * Les premières réceptions dont les colis tiennent dans la page ; la première y va quoi qu'il arrive : elle ne se coupe pas.
     *
     * @param  EloquentCollection<int, Reception>  $receptions
     * @return EloquentCollection<int, Reception>
     */
    private static function fitting(EloquentCollection $receptions, int $maxLinks): EloquentCollection
    {
        $links = ReceptionPackage::whereIn('reception_id', $receptions->modelKeys())->selectRaw('reception_id, count(*) as total')->groupBy('reception_id')->pluck('total', 'reception_id');
        $count = 0;

        return $receptions->takeWhile(static function (Reception $reception, int $index) use ($links, &$count, $maxLinks): bool {
            $count += (int) $links->get($reception->id, 0);

            return $index === 0 || $count <= $maxLinks;
        })->values();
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
        $links->chunk(Config::integer('mobile.sync.id_chunk'))->each(static fn (EloquentCollection $chunk) => $chunk->load(ReceptionRows::PACKAGE_RELATIONS));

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
