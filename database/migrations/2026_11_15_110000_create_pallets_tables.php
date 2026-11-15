<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Palettes physiques du dépôt (docs/depot/palettes-emplacements-dashboard.md). Une palette n'est pas un colis :
     * ni commande ni client, elle porte des colis de plusieurs commandes. Tables nouvelles, liées à `depots`,
     * `stock_locations` et `packages` sans les modifier.
     *
     * L'identifiant est créé sur l'appareil (palette créée hors ligne) ; la référence en dérive, unique par
     * organisation. Un colis est sur une palette au plus (`pallet_packages.package_id` unique).
     */
    public function up(): void
    {
        Schema::create('pallets', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26);
            $table->string('reference', 32);
            $table->char('stock_location_id', 26)->nullable();
            $table->string('status', 32)->default('active');
            $table->unsignedInteger('version')->default(1);
            $table->char('created_by', 26)->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'reference'], 'pallets_reference_unique');
            $table->index(['depot_id', 'status'], 'pallets_depot_status_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('stock_location_id')->references('id')->on('stock_locations')->restrictOnDelete();
        });

        Schema::create('pallet_packages', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('pallet_id', 26);
            $table->char('package_id', 26);
            $table->char('added_by', 26)->nullable();
            $table->timestamps();

            $table->unique('package_id', 'pallet_packages_package_unique');
            $table->index('pallet_id', 'pallet_packages_pallet_index');

            $table->foreign('pallet_id')->references('id')->on('pallets')->cascadeOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->cascadeOnDelete();
        });

        // Historique des placements et des mises sur palette (colis et palettes) : écrit, jamais modifié.
        Schema::create('depot_movements', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26);
            $table->string('kind', 32);
            $table->char('package_id', 26)->nullable();
            $table->char('pallet_id', 26)->nullable();
            $table->char('from_pallet_id', 26)->nullable();
            $table->char('from_location_id', 26)->nullable();
            $table->char('to_location_id', 26)->nullable();
            $table->string('entry_mode', 16)->nullable();
            $table->char('created_by', 26)->nullable();
            $table->dateTime('occurred_at');
            $table->timestamp('created_at')->nullable();

            $table->index(['depot_id', 'occurred_at'], 'depot_movements_depot_index');
            $table->index(['package_id', 'occurred_at'], 'depot_movements_package_index');
            $table->index(['pallet_id', 'occurred_at'], 'depot_movements_pallet_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('depot_movements');
        Schema::dropIfExists('pallet_packages');
        Schema::dropIfExists('pallets');
    }
};
