<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Équipes d'une organisation et leurs membres.
     *
     * Même forme que `vehicles` : pas d'horodatage, organisation portée en propre.
     * La suppression d'une équipe emporte ses appartenances ; celle d'une
     * personne est refusée tant qu'elle appartient à une équipe.
     */
    public function up(): void
    {
        Schema::create('teams', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('code', 64);
            $table->string('name');
            $table->string('status', 32);

            $table->unique(['organization_id', 'code']);
            $table->index('status');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
        });

        Schema::create('team_members', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('team_id', 26);
            $table->char('driver_id', 26);
            $table->string('role', 16);

            $table->unique(['team_id', 'driver_id']);
            $table->index('driver_id');

            $table->foreign('team_id')->references('id')->on('teams')->cascadeOnDelete();
            $table->foreign('driver_id')->references('id')->on('drivers')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('team_members');
        Schema::dropIfExists('teams');
    }
};
