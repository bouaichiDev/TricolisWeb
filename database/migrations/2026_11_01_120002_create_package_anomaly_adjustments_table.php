<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Les demandes de correction nées d'une régularisation. Une table plutôt qu'une
     * colonne sur l'anomalie : un colis porte plusieurs articles, donc plusieurs
     * demandes (une par article), et une décision refusée puis reprise en ajoute
     * encore. C'est aussi le seul lien du stock vers l'anomalie : `stock_adjustment_requests`
     * ignore tout d'elle, et n'est pas modifiée. Table nouvelle.
     *
     * Une ligne par ligne de commande corrigée : une demande porte sur un article, un colis peut
     * en porter plusieurs lignes, et plusieurs colis le même article. Ce qui a été approuvé se lit
     * donc par colis et par ligne, sur toutes les anomalies du colis : un colis physique ne se
     * compte qu'une fois. `cycle` numérote les décisions d'une anomalie : un refus clôt un cycle,
     * une nouvelle décision en ouvre un autre, le règlement ne regarde que le dernier.
     */
    public function up(): void
    {
        Schema::create('package_anomaly_adjustments', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('package_anomaly_id', 26);
            $table->char('stock_adjustment_request_id', 26);
            $table->char('package_id', 26);
            $table->char('order_line_id', 26)->nullable();
            $table->char('stock_item_id', 26);
            $table->unsignedSmallInteger('cycle')->default(1);
            // Ce que le colis retire de la ligne : la demande, elle, porte la quantité cible de l'article.
            $table->decimal('quantity', 12, 3);
            $table->dateTime('created_at');

            $table->unique(['stock_adjustment_request_id', 'order_line_id'], 'package_anomaly_adjustments_request_unique');
            $table->index(['package_id', 'order_line_id'], 'package_anomaly_adjustments_package_index');
            $table->index('order_line_id', 'package_anomaly_adjustments_line_index');
            $table->index('package_anomaly_id', 'package_anomaly_adjustments_anomaly_index');
            $table->foreign('package_anomaly_id')->references('id')->on('package_anomalies')->cascadeOnDelete();
            $table->foreign('stock_adjustment_request_id', 'package_anomaly_adjustments_request_foreign')->references('id')->on('stock_adjustment_requests')->restrictOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->cascadeOnDelete();
            $table->foreign('order_line_id')->references('id')->on('order_lines')->nullOnDelete();
            $table->foreign('stock_item_id')->references('id')->on('stock_items')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('package_anomaly_adjustments');
    }
};
