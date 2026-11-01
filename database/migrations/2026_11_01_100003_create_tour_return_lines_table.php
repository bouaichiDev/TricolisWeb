<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Un colis d'un retour de tournée, par ligne de service : le scan de
     * déchargement du chauffeur (`unload_*` : état, motif ; photos en
     * documents liés), puis la confirmation physique du dépôt (`confirm_*` :
     * état, motif, emplacement). L'un peut arriver sans l'autre, ou dans
     * l'ordre inverse (réseau) : les écarts se lisent ici. La clôture crée la
     * ligne d'un colis non retrouvé : sans confirmation sur un retour clos, il
     * manque. Table nouvelle (phase 8 mobile), aucune table existante modifiée.
     */
    public function up(): void
    {
        Schema::create('tour_return_lines', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('tour_return_id', 26);
            $table->char('order_service_package_id', 26);
            $table->char('package_id', 26);
            $table->dateTime('unloaded_at')->nullable();
            $table->dateTime('unloaded_at_device')->nullable();
            $table->char('unloaded_by', 26)->nullable();
            $table->string('unload_condition', 32)->nullable();
            $table->text('unload_reason')->nullable();
            $table->dateTime('confirmed_at')->nullable();
            $table->dateTime('confirmed_at_device')->nullable();
            $table->char('confirmed_by', 26)->nullable();
            $table->string('confirm_condition', 32)->nullable();
            $table->text('confirm_reason')->nullable();
            $table->char('stock_location_id', 26)->nullable();
            $table->timestamps();

            // Nom explicite : le nom généré dépasse les 64 caractères de MySQL.
            $table->unique(['tour_return_id', 'order_service_package_id'], 'tour_return_lines_line_unique');
            $table->index('order_service_package_id');
            $table->index('package_id');
            $table->foreign('tour_return_id')->references('id')->on('tour_returns')->cascadeOnDelete();
            $table->foreign('order_service_package_id')->references('id')->on('order_service_packages')->cascadeOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->cascadeOnDelete();
            $table->foreign('unloaded_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('confirmed_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('stock_location_id')->references('id')->on('stock_locations')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_return_lines');
    }
};
