<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Retrait client au dépôt (objectif 4, écart 14) : la remise d'un service « retrait » au bénéficiaire, sans tournée.
     * La preuve reste `proofs_of_delivery` (arrêt nul) ; cette table garde ce que la preuve ne porte pas : le dépôt, le
     * rôle du bénéficiaire, la pièce présentée réduite à son type et ses 4 derniers caractères (choix RGPD), remise
     * complète ou partielle et le motif des colis manquants. Les colis remis ou manquants sont listés. Tables nouvelles,
     * aucun `ALTER` ; l'identifiant vient de l'appareil (remise hors ligne, rejouée sans doublon).
     */
    public function up(): void
    {
        Schema::create('depot_pickups', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26);
            $table->char('order_id', 26);
            $table->char('order_service_id', 26);
            $table->char('proof_of_delivery_id', 26)->nullable();
            $table->string('recipient_name', 120);
            $table->string('recipient_role', 16);
            $table->string('identity_type', 32)->nullable();
            $table->string('identity_last4', 4)->nullable();
            $table->string('status', 16);
            $table->unsignedSmallInteger('handed_count');
            $table->unsignedSmallInteger('missing_count');
            $table->text('missing_reason')->nullable();
            $table->char('created_by', 26)->nullable();
            $table->dateTime('picked_up_at');
            $table->timestamps();

            $table->index(['depot_id', 'picked_up_at'], 'depot_pickups_depot_index');
            $table->index('order_service_id');
            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('order_id')->references('id')->on('orders')->restrictOnDelete();
            $table->foreign('order_service_id')->references('id')->on('order_services')->restrictOnDelete();
            $table->foreign('proof_of_delivery_id')->references('id')->on('proofs_of_delivery')->restrictOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });

        Schema::create('depot_pickup_packages', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('depot_pickup_id', 26);
            $table->char('order_service_package_id', 26);
            $table->char('package_id', 26);
            $table->string('outcome', 16);
            $table->char('from_location_id', 26)->nullable();

            $table->unique(['depot_pickup_id', 'order_service_package_id'], 'depot_pickup_packages_unique');
            $table->index('package_id');
            $table->foreign('depot_pickup_id')->references('id')->on('depot_pickups')->cascadeOnDelete();
            $table->foreign('order_service_package_id')->references('id')->on('order_service_packages')->restrictOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->restrictOnDelete();
            $table->foreign('from_location_id')->references('id')->on('stock_locations')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('depot_pickup_packages');
        Schema::dropIfExists('depot_pickups');
    }
};
