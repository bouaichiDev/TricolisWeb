<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Engins de manutention (transpalette, gerbeur, monte-charge...) et leur
     * embarquement sur une tournée.
     *
     * Un engin n'apporte aucune capacité : il occupe de la place dans le
     * véhicule (poids, volume, plancher). Comme `trailers`, pas d'horodatage ;
     * le type vient du référentiel `type_items` (source `handling_equipment`).
     * « Un seul engin par jour » est une règle de l'Action, pas de la base.
     */
    public function up(): void
    {
        Schema::create('handling_equipment', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26)->nullable();
            $table->char('handling_type_id', 26);
            $table->string('code', 64);
            $table->string('name', 150);
            $table->string('serial_number', 64)->nullable();
            $table->unsignedInteger('weight_kg');
            $table->decimal('occupied_volume_m3', 8, 4)->default(0);
            $table->decimal('occupied_floor_m', 5, 2)->default(0);
            $table->string('status', 32);

            $table->unique(['organization_id', 'code']);
            $table->index('depot_id');
            $table->index('handling_type_id');
            $table->index('status');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('handling_type_id')->references('id')->on('type_items')->restrictOnDelete();
        });

        Schema::create('tour_handling_equipment', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('tour_id', 26);
            $table->char('handling_equipment_id', 26);

            $table->unique(['tour_id', 'handling_equipment_id']);
            $table->index('handling_equipment_id');

            $table->foreign('tour_id')->references('id')->on('tours')->restrictOnDelete();
            $table->foreign('handling_equipment_id')->references('id')->on('handling_equipment')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_handling_equipment');
        Schema::dropIfExists('handling_equipment');
    }
};
