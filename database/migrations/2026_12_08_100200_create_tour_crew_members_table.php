<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Équipage d'une tournée : les personnes qui accompagnent le chauffeur principal.
     *
     * `role` reprend le `kind` de la personne (driver | helper). `team_id` n'est
     * qu'une trace de l'équipe d'origine : l'équipage est une copie, la
     * suppression d'une équipe ne touche pas les tournées (`nullOnDelete`).
     * Le « même jour sur deux tournées » est une règle de l'Action.
     */
    public function up(): void
    {
        Schema::create('tour_crew_members', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('tour_id', 26);
            $table->char('driver_id', 26);
            $table->string('role', 16);
            $table->char('team_id', 26)->nullable();

            $table->unique(['tour_id', 'driver_id']);
            $table->index('driver_id');

            $table->foreign('tour_id')->references('id')->on('tours')->restrictOnDelete();
            $table->foreign('driver_id')->references('id')->on('drivers')->restrictOnDelete();
            $table->foreign('team_id')->references('id')->on('teams')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_crew_members');
    }
};
