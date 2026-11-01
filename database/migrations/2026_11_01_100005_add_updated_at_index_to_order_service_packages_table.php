<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * La synchronisation du dépôt relit à chaque passage les lignes de service
 * changées depuis son curseur (`DepotStock::changes`, `DepotStockAway::leftSince`).
 * Sans index, c'est un parcours complet. Mesuré sur 1 million de lignes : 1291 ms
 * → 86 ms pour les lignes récentes, 11,4 s → 199 ms pour les départs de stock ;
 * création en 6 s sans bloquer les écritures. Un index `(status, updated_at)` n'apporte
 * rien (statuts trop peu sélectifs : parcours complet maintenu).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_service_packages', function (Blueprint $table): void {
            $table->index('updated_at');
        });
    }

    public function down(): void
    {
        Schema::table('order_service_packages', function (Blueprint $table): void {
            $table->dropIndex(['updated_at']);
        });
    }
};
