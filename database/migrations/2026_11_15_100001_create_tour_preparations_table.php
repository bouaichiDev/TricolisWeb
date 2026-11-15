<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * La fin de préparation d'une tournée et son quai (écart 9). Table nouvelle, sans `ALTER`
     * de `tours` : le cycle de vie de la tournée (référentiel `tour`) reste inchangé, une tournée
     * confirmée n'est jamais modifiée par la préparation. Une ligne par tournée ; le reste à
     * préparer au moment de la fin est gardé (AppIndoor permettait de terminer avec un reste).
     */
    public function up(): void
    {
        Schema::create('tour_preparations', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('tour_id', 26);
            $table->char('depot_dock_id', 26)->nullable();
            $table->unsignedInteger('remaining_count')->default(0);
            $table->char('finished_by', 26)->nullable();
            $table->dateTime('finished_at');
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique('tour_id', 'tour_preparations_tour_unique');
            $table->index(['depot_dock_id'], 'tour_preparations_dock_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('tour_id')->references('id')->on('tours')->cascadeOnDelete();
            $table->foreign('depot_dock_id')->references('id')->on('depot_docks')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_preparations');
    }
};
