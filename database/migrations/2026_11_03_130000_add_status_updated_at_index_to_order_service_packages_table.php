<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Les colis encore dans un camion, ou revenus (`TruckLines::candidates`), se cherchent par état et par date à chaque
 * synchronisation et à chaque retour servi : quelques centaines de lignes parmi des dizaines de milliers, presque toutes
 * livrées ou à préparer. Mesuré sur 80 000 lignes dont 800 dans ces états : instantané du chauffeur 1970 → 605 ms,
 * `changes` du chauffeur 2174 → 743 ms ; création en 2,5 s sans bloquer les écritures (`LOCK=NONE`).
 *
 * Cela ne contredit pas la migration `add_updated_at_index` : là, on cherchait les lignes récentes de tous les états
 * (statuts peu sélectifs). Ici, les états visés sont justement les rares.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_service_packages', function (Blueprint $table): void {
            $table->index(['status', 'updated_at']);
        });
    }

    public function down(): void
    {
        Schema::table('order_service_packages', function (Blueprint $table): void {
            $table->dropIndex(['status', 'updated_at']);
        });
    }
};
