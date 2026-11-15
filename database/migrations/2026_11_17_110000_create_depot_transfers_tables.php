<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Transfert de colis entre deux dépôts (objectif 5, écart 18). Préparé au départ (colis choisis puis scannés au
     * chargement), expédié : l'expédition crée, au dépôt d'arrivée, une réception attendue par client, reliée ici
     * (`depot_transfer_receptions`) — source distincte de l'import. L'arrivée se constate par le flux de réception
     * habituel : un colis n'est au dépôt d'arrivée qu'une fois reçu. Un colis n'est que dans un transfert ouvert.
     * Tables nouvelles, aucun `ALTER` ; identifiants tirés sur l'appareil.
     */
    public function up(): void
    {
        Schema::create('depot_transfers', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('reference', 32);
            $table->char('from_depot_id', 26);
            $table->char('to_depot_id', 26);
            $table->string('status', 16);
            $table->string('transport_reference', 128)->nullable();
            $table->text('remark')->nullable();
            $table->char('created_by', 26)->nullable();
            $table->char('shipped_by', 26)->nullable();
            $table->dateTime('shipped_at')->nullable();
            $table->char('cancelled_by', 26)->nullable();
            $table->dateTime('cancelled_at')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['organization_id', 'reference'], 'depot_transfers_reference_unique');
            $table->index(['from_depot_id', 'status'], 'depot_transfers_from_index');
            $table->index(['to_depot_id', 'status'], 'depot_transfers_to_index');
            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('from_depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('to_depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('shipped_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('cancelled_by')->references('id')->on('users')->nullOnDelete();
        });

        Schema::create('depot_transfer_packages', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('depot_transfer_id', 26);
            $table->char('package_id', 26);
            $table->string('status', 16);
            $table->char('from_location_id', 26)->nullable();
            $table->char('loaded_by', 26)->nullable();
            $table->dateTime('loaded_at')->nullable();
            $table->timestamps();

            $table->unique(['depot_transfer_id', 'package_id'], 'depot_transfer_packages_unique');
            $table->index(['package_id', 'status'], 'depot_transfer_packages_package_index');
            $table->foreign('depot_transfer_id')->references('id')->on('depot_transfers')->cascadeOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->restrictOnDelete();
            $table->foreign('from_location_id')->references('id')->on('stock_locations')->nullOnDelete();
            $table->foreign('loaded_by')->references('id')->on('users')->nullOnDelete();
        });

        Schema::create('depot_transfer_receptions', function (Blueprint $table): void {
            $table->char('depot_transfer_id', 26);
            $table->char('reception_id', 26);

            $table->primary(['depot_transfer_id', 'reception_id']);
            $table->unique('reception_id');
            $table->foreign('depot_transfer_id')->references('id')->on('depot_transfers')->cascadeOnDelete();
            $table->foreign('reception_id')->references('id')->on('receptions')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('depot_transfer_receptions');
        Schema::dropIfExists('depot_transfer_packages');
        Schema::dropIfExists('depot_transfers');
    }
};
