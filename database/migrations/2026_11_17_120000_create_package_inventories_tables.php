<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Inventaire des colis d'un dépôt (objectif 6, écart 15 partie colis) — distinct de l'inventaire des articles
     * (StockInventory, exclu des diagrammes de stock). Une session couvre le dépôt, une zone ou un emplacement ; à
     * l'ouverture, les colis attendus sont figés (`package_inventory_lines`, avec leur emplacement enregistré) ; les
     * scans sont gardés tels quels (`package_inventory_scans`, doublons compris). La soumission calcule les écarts ;
     * un responsable (`inventory.validate`) valide ou rejette. **Aucun effet automatique sur le stock.**
     */
    public function up(): void
    {
        Schema::create('package_inventories', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26);
            $table->string('reference', 32);
            $table->string('scope', 16);
            $table->string('zone_code', 64)->nullable();
            $table->char('stock_location_id', 26)->nullable();
            $table->string('status', 16);
            $table->char('created_by', 26)->nullable();
            $table->dateTime('started_at');
            $table->char('submitted_by', 26)->nullable();
            $table->dateTime('submitted_at')->nullable();
            $table->char('decided_by', 26)->nullable();
            $table->dateTime('decided_at')->nullable();
            $table->text('decision_note')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['organization_id', 'reference'], 'package_inventories_reference_unique');
            $table->index(['depot_id', 'status'], 'package_inventories_depot_index');
            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('stock_location_id')->references('id')->on('stock_locations')->nullOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('submitted_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('decided_by')->references('id')->on('users')->nullOnDelete();
        });

        Schema::create('package_inventory_lines', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('package_inventory_id', 26);
            $table->char('package_id', 26);
            $table->char('expected_location_id', 26)->nullable();

            $table->unique(['package_inventory_id', 'package_id'], 'package_inventory_lines_unique');
            $table->foreign('package_inventory_id')->references('id')->on('package_inventories')->cascadeOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->restrictOnDelete();
            $table->foreign('expected_location_id')->references('id')->on('stock_locations')->nullOnDelete();
        });

        Schema::create('package_inventory_scans', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('package_inventory_id', 26);
            $table->string('code', 128);
            $table->char('package_id', 26)->nullable();
            $table->char('stock_location_id', 26)->nullable();
            $table->string('entry_mode', 16)->nullable();
            $table->char('scanned_by', 26)->nullable();
            $table->dateTime('scanned_at');

            $table->index(['package_inventory_id', 'package_id'], 'package_inventory_scans_package_index');
            $table->foreign('package_inventory_id')->references('id')->on('package_inventories')->cascadeOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->nullOnDelete();
            $table->foreign('stock_location_id')->references('id')->on('stock_locations')->nullOnDelete();
            $table->foreign('scanned_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('package_inventory_scans');
        Schema::dropIfExists('package_inventory_lines');
        Schema::dropIfExists('package_inventories');
    }
};
