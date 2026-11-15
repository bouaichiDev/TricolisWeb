<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Les quais d'un dépôt (écart 9, AppIndoor `Planquais` / `_InDoor_Gestion_quais`) : où une
     * tournée préparée attend son chargement. Table nouvelle, liée à `depots` sans la modifier.
     * Un quai ne se supprime pas une fois utilisé : il se désactive (`status`).
     */
    public function up(): void
    {
        Schema::create('depot_docks', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26);
            $table->string('code', 32);
            $table->string('name', 120);
            $table->string('status', 32)->default('active');
            $table->timestamps();

            $table->unique(['depot_id', 'code'], 'depot_docks_depot_code_unique');
            $table->index(['organization_id', 'depot_id', 'status'], 'depot_docks_depot_status_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('depot_docks');
    }
};
