<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Colis physique arrivé sans fiche et dont le client ou la commande n'est pas encore identifié (objectif 3). Ce
     * n'est pas un colis (`packages.order_id` est obligatoire) : il ne peut entrer dans aucune livraison. Il reçoit une
     * identification Tricolis (étiquette), un emplacement, des photos, un motif ; le rapprochement le rattache ensuite à
     * un colis déclaré (codes associés, sans doublon) ou crée le colis par l'Action de création exceptionnelle.
     * Table nouvelle, aucun `ALTER` ; l'identifiant vient de l'appareil (création hors ligne).
     */
    public function up(): void
    {
        Schema::create('provisional_packages', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26);
            $table->string('barcode', 64);
            $table->string('external_code', 128)->nullable();
            $table->char('reception_id', 26)->nullable();
            $table->char('customer_id', 26)->nullable();
            $table->char('package_type_id', 26)->nullable();
            $table->string('description', 255)->nullable();
            $table->decimal('weight', 12, 3)->nullable();
            $table->decimal('length', 10, 2)->nullable();
            $table->decimal('width', 10, 2)->nullable();
            $table->decimal('height', 10, 2)->nullable();
            $table->string('condition', 16)->default('intact');
            $table->text('reason');
            $table->char('stock_location_id', 26)->nullable();
            $table->string('status', 16)->default('pending');
            $table->char('package_id', 26)->nullable();
            $table->char('created_by', 26)->nullable();
            $table->char('reconciled_by', 26)->nullable();
            $table->dateTime('reconciled_at')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['organization_id', 'barcode'], 'provisional_packages_barcode_unique');
            $table->index(['depot_id', 'status'], 'provisional_packages_depot_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('reception_id')->references('id')->on('receptions')->nullOnDelete();
            $table->foreign('customer_id')->references('id')->on('customers')->nullOnDelete();
            $table->foreign('stock_location_id')->references('id')->on('stock_locations')->nullOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('provisional_packages');
    }
};
