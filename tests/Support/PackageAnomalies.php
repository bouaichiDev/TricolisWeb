<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Catalogs\Models\CustomerCatalog;
use App\Modules\Catalogs\Models\CustomerCatalogItem;
use App\Modules\Orders\Models\OrderLine;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\Packages\Models\Package;
use App\Modules\Packages\Models\PackageOrderLine;
use App\Modules\Stock\Actions\CreateStockAdjustmentRequestAction;
use App\Modules\Stock\Actions\CreateStockMovementAction;
use App\Modules\Stock\DTOs\CreateStockMovementData;
use App\Modules\Stock\Models\StockAdjustmentRequest;
use App\Modules\Stock\Models\StockItem;
use App\Modules\Stock\Models\StockLocation;
use App\Modules\Tours\Enums\TourStatus;
use App\Shared\Database\MorphMap;
use App\Shared\Support\AuditContext;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Un retour de tournée mené par l'API mobile, comme l'appareil le fait, jusqu'au
 * colis non retrouvé ; et le lien d'un colis au stock comptable, posé comme la
 * chaîne réelle : colis → répartition → ligne de commande → article de catalogue
 * → article de stock du client (`OrderStockPlanner`), le solde par un mouvement.
 */
final class PackageAnomalies
{
    /** La tournée de `DriverLoading`, partie, et de quoi parler à l'API mobile. */
    public static function scenario(mixed $test): object
    {
        $s = DriverLoading::scenario();
        $s->tour->update(['status' => TourStatus::IN_PROGRESS, 'actual_start_at' => now()]);
        $s->headers = ['driver' => MobileUsers::headers($test, 'chauffeur@depot.test'), 'depot' => MobileUsers::headers($test, 'agent@depot.test')];
        $s->package = static fn (string $barcode): Package => Package::where('barcode', $barcode)->sole();

        return $s;
    }

    /**
     * @param  list<array<string, mixed>>  $operations
     * @return list<array<string, mixed>>
     */
    public static function sync(mixed $test, object $s, string $who, array $operations): array
    {
        app('auth')->forgetGuards();

        return $test->withHeaders($s->headers[$who])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => $operations])->assertOk()->json('results');
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return list<array<string, mixed>>
     */
    public static function operation(mixed $test, object $s, string $who, string $type, array $payload = []): array
    {
        return self::sync($test, $s, $who, [DriverLoading::operation($type, $s->tour, $payload)]);
    }

    /** Un colis chargé, déchargement déclaré, retour clos sans le retrouver : il manque. */
    public static function closeWithMissing(mixed $test, object $s, string $barcode = 'B-1', string $reason = 'Introuvable au quai'): void
    {
        self::operation($test, $s, 'driver', 'tour.package.load', ['packageBarcode' => $barcode]);
        self::operation($test, $s, 'driver', 'tour.return.submit', ['reason' => 'Oublié au fond']);
        [$closed] = self::operation($test, $s, 'depot', 'depot.return.close', ['reason' => $reason]);
        expect($closed['result'])->toBe('accepted');
    }

    /** Une anomalie de retour passée en enquête : la décision peut se prendre. */
    public static function investigated(mixed $test, object $s): PackageAnomaly
    {
        self::closeWithMissing($test, $s);
        $anomaly = PackageAnomaly::sole();
        self::admin()->postJson("/api/v1/package-anomalies/{$anomaly->id}/notes", ['note' => 'Recherches sans résultat'])->assertCreated();

        return $anomaly;
    }

    /**
     * Rattache au colis un article suivi en stock : `$onHand` au solde de son emplacement.
     *
     * @return object{item: StockItem, location: StockLocation, line: OrderLine}
     */
    public static function linkToStock(Package $package, string $quantity = '2', string $onHand = '10'): object
    {
        $order = $package->order;
        $catalog = CustomerCatalog::factory()->create(['customer_id' => $order->customer_id]);
        $article = CustomerCatalogItem::factory()->forCatalog($catalog)->create();
        $item = StockItem::factory()->forCustomer($order->customer)->create(['catalog_item_id' => $article->id, 'article_code' => $article->article_code]);
        $line = OrderLine::factory()->forOrder($order)->create(['catalog_item_id' => $article->id, 'article_code' => $article->article_code, 'quantity' => $quantity]);
        PackageOrderLine::create(['package_id' => $package->id, 'order_line_id' => $line->id, 'quantity' => $quantity]);
        $location = StockLocation::factory()->forDepot($order->depot)->create();

        app(CreateStockMovementAction::class)->execute(
            new CreateStockMovementData($item->id, 'inbound', $onHand, destinationLocationId: $location->id),
            new AuditContext($order->organization_id),
            now()->toDateTimeString(),
        );

        return (object) ['item' => $item, 'location' => $location, 'line' => $line];
    }

    /** Une autre ligne de la commande du colis, du même article : plusieurs colis peuvent le porter. */
    public static function shareItem(Package $package, object $link, string $quantity): OrderLine
    {
        $line = OrderLine::factory()->forOrder($package->order)->create(['catalog_item_id' => $link->line->catalog_item_id, 'article_code' => $link->line->article_code, 'quantity' => $quantity]);
        PackageOrderLine::create(['package_id' => $package->id, 'order_line_id' => $line->id, 'quantity' => $quantity]);

        return $line;
    }

    /** Ouvre une anomalie à la main ; rend son identifiant. */
    public static function openManual(Package $package, string $type = 'missing', string $reason = 'Inventaire'): string
    {
        return self::admin()->postJson('/api/v1/package-anomalies', ['packageId' => $package->id, 'type' => $type, 'reason' => $reason])->assertCreated()->json('data.id');
    }

    public static function note(string $id, string $note = 'Recherches'): void
    {
        self::admin()->postJson("/api/v1/package-anomalies/{$id}/notes", ['note' => $note])->assertCreated();
    }

    /** @return TestResponse */
    public static function regularize(string $id, string $reason = 'Perdu : décision du responsable'): mixed
    {
        return self::admin()->postJson("/api/v1/package-anomalies/{$id}/regularize", ['reason' => $reason]);
    }

    /** L'article est sorti du stock à la confirmation de sa commande (`ConsumeOrderStock`). */
    public static function consume(object $link, string $organizationId, string $quantity = '2'): void
    {
        app(CreateStockMovementAction::class)->execute(
            new CreateStockMovementData($link->item->id, 'order_confirmation', $quantity, sourceLocationId: $link->location->id, sourceEntityType: MorphMap::ORDER_LINE, sourceEntityId: $link->line->id),
            new AuditContext($organizationId),
            now()->toDateTimeString(),
        );
    }

    /** Une demande de correction sans rapport avec une anomalie, comme au portail. */
    public static function unrelatedRequest(object $link, string $organizationId): StockAdjustmentRequest
    {
        return app(CreateStockAdjustmentRequestAction::class)->execute($link->item, $link->location, '9', 'Inventaire', null, new AuditContext($organizationId, authUser()));
    }

    /**
     * L'administrateur de l'organisation, au back-office.
     *
     * @return TestCase
     */
    public static function admin(): mixed
    {
        app('auth')->forgetGuards();

        return test()->actingAs(authUser(), 'sanctum')->withHeaders(['X-Organization-Id' => authOrganization()->id]);
    }

    /**
     * Un membre qui n'a que ces permissions.
     *
     * @param  list<string>  $permissions
     * @return TestCase
     */
    public static function memberWith(array $permissions, string $code = 'anomalies-role'): mixed
    {
        $organization = authOrganization();
        $role = organizationRole($organization, $code);
        givePermissions($role, $permissions);
        $member = MobileUsers::member($organization, $code, $code.'@anomalies.test');
        app('auth')->forgetGuards();

        return test()->actingAs($member->user, 'sanctum')->withHeaders(['X-Organization-Id' => $organization->id]);
    }
}
