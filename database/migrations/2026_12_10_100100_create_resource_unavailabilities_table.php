<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Indisponibilités exceptionnelles d'une ressource (congé, maladie, entretien, panne).
     *
     * Les bornes sont des instants UTC. On annule (`cancelled_at`), on ne supprime
     * pas : la trace de ce qui a été déclaré reste lisible.
     */
    public function up(): void
    {
        Schema::create('resource_unavailabilities', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('resource_type', 32);
            $table->char('resource_id', 26);
            $table->dateTime('starts_at');
            $table->dateTime('ends_at');
            $table->char('reason_id', 26);
            $table->text('comment')->nullable();
            $table->char('created_by', 26)->nullable();
            $table->dateTime('created_at');
            $table->char('cancelled_by', 26)->nullable();
            $table->dateTime('cancelled_at')->nullable();

            $table->index(['resource_type', 'resource_id', 'starts_at'], 'resource_unavail_resource_starts_idx');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('reason_id')->references('id')->on('type_items')->restrictOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('cancelled_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resource_unavailabilities');
    }
};
