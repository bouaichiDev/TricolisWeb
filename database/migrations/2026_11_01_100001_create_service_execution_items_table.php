<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Compte rendu d'une prestation article par article : pour chaque ligne de
     * commande allouée aux colis du service, les quantités réalisées, non
     * réalisées (impossible à monter…), manquantes, abîmées, et le motif. Une
     * ligne par exécution et par article ; table nouvelle (phase 7 mobile),
     * aucune table existante modifiée.
     */
    public function up(): void
    {
        Schema::create('service_execution_items', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('service_execution_id', 26);
            $table->char('order_line_id', 26);
            $table->decimal('quantity_done', 12, 3)->default(0);
            $table->decimal('quantity_not_done', 12, 3)->default(0);
            $table->decimal('quantity_missing', 12, 3)->default(0);
            $table->decimal('quantity_damaged', 12, 3)->default(0);
            $table->text('reason')->nullable();
            $table->timestamps();

            // Nom explicite : le nom généré dépasse les 64 caractères de MySQL.
            $table->unique(['service_execution_id', 'order_line_id'], 'service_execution_items_line_unique');
            $table->index('order_line_id');
            $table->foreign('service_execution_id')->references('id')->on('service_executions')->cascadeOnDelete();
            $table->foreign('order_line_id')->references('id')->on('order_lines')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('service_execution_items');
    }
};
