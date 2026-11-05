<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Ce qu'un chauffeur doit encaisser sur un service : un seul attendu par service.
     *
     * Rien à voir avec le prix de transport (`customer_total_price`) : ni facture, ni règlement. L'attendu rend la commande
     * engagée (`OrderContentEngagement`), sa réécriture le refuse ; supprimer le service l'emporte, sauf déclaration (`restrict`).
     */
    public function up(): void
    {
        Schema::create('order_service_collections', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('order_service_id', 26);
            // Montant : DECIMAL(12,2), convention des prix et coûts.
            $table->decimal('expected_amount', 12, 2);
            $table->char('currency_code', 3);
            $table->string('beneficiary')->nullable();
            $table->string('reference')->nullable();
            $table->string('status', 32);
            $table->char('created_by', 26)->nullable();
            $table->timestamps();

            $table->unique('order_service_id');
            $table->index(['organization_id', 'status']);

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('order_service_id')->references('id')->on('order_services')->cascadeOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_service_collections');
    }
};
