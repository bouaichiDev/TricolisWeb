<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Horaires de travail d'une ressource : une plage par ligne, en heures
     * murales (fuseau de l'organisation). Une plage dont la fin est inférieure
     * ou égale au début passe minuit. Toutes les lignes d'un même horaire
     * partagent la même période de validité.
     */
    public function up(): void
    {
        Schema::create('resource_work_schedules', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('resource_type', 32);
            $table->char('resource_id', 26);
            $table->unsignedTinyInteger('weekday');
            $table->time('starts_at');
            $table->time('ends_at');
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();

            $table->index(['resource_type', 'resource_id', 'weekday']);

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resource_work_schedules');
    }
};
