<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Instantané des ressources d’une tournée, pris à son premier départ : une
     * ligne par ressource engagée (`role` : driver, crew, vehicle, trailer,
     * handling_equipment), `snapshot` = la ressource à l’instant du départ,
     * coûts compris. Jamais modifié ni supprimé par l’API ; il suit la tournée
     * comme le reste de son agrégat (arrêts, périodes, préparation) : cascade.
     */
    public function up(): void
    {
        Schema::create('tour_resource_snapshots', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('tour_id', 26);
            $table->string('resource_type', 32);
            $table->char('resource_id', 26);
            $table->string('role', 32); // « handling_equipment » fait 18 caractères
            $table->json('snapshot');
            $table->dateTime('captured_at');

            $table->unique(['tour_id', 'resource_type', 'resource_id'], 'tour_resource_snapshots_unique');
            $table->index(['resource_type', 'resource_id'], 'tour_resource_snapshots_resource_index');
            $table->index('organization_id');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('tour_id')->references('id')->on('tours')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_resource_snapshots');
    }
};
