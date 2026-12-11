<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var list<string> */
    private const array TABLES = ['drivers', 'vehicles', 'trailers'];

    /**
     * Dépôts de rattachement des ressources (ALTER A3, approuvé).
     *
     * Colonnes seulement : `end_depot_id` nul signifie « retour au dépôt de
     * départ ». Un dépôt encore rattaché ne peut pas être supprimé.
     */
    public function up(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) use ($name): void {
                $table->char('start_depot_id', 26)->nullable();
                $table->char('end_depot_id', 26)->nullable();

                $table->index('start_depot_id', "{$name}_start_depot_id_index");
                $table->index('end_depot_id', "{$name}_end_depot_id_index");

                $table->foreign('start_depot_id', "{$name}_start_depot_id_foreign")->references('id')->on('depots')->restrictOnDelete();
                $table->foreign('end_depot_id', "{$name}_end_depot_id_foreign")->references('id')->on('depots')->restrictOnDelete();
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) use ($name): void {
                $table->dropForeign("{$name}_start_depot_id_foreign");
                $table->dropForeign("{$name}_end_depot_id_foreign");
                $table->dropIndex("{$name}_start_depot_id_index");
                $table->dropIndex("{$name}_end_depot_id_index");
                $table->dropColumn(['start_depot_id', 'end_depot_id']);
            });
        }
    }
};
