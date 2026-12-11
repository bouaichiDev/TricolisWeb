<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Les activités déclarées par le chauffeur, hors ligne : service (prise →
     * fin), pause, attente (`mobile.driver.activities`). Chaque borne garde
     * l'heure de l'appareil et celle de la réception serveur ; une correction
     * du back-office (`source`) réécrit les heures serveur, qui font alors foi.
     * La clé client (`client_reference`) est unique par chauffeur : un rejeu
     * ne crée pas de doublon. `clock_offset_seconds` : l'écart connu de l'horloge
     * de l'appareil (secondes à ajouter à ses heures), noté s'il dépasse la
     * tolérance ; `device_time_discarded` : heures de l'appareil écartées (elles
     * tombaient dans une activité close, ou l'horloge a changé en route). Table
     * nouvelle (phase 8 mobile), aucune table existante modifiée.
     */
    public function up(): void
    {
        Schema::create('driver_activities', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('driver_id', 26);
            $table->char('tour_id', 26)->nullable();
            $table->string('activity_type', 32);
            $table->uuid('client_reference');
            // Facultative : une heure d'appareil invraisemblable n'est pas enregistrée (`ApplyOperations::deviceTime`).
            $table->dateTime('started_at_device')->nullable();
            $table->dateTime('started_at');
            $table->dateTime('ended_at_device')->nullable();
            $table->dateTime('ended_at')->nullable();
            $table->integer('clock_offset_seconds')->nullable();
            $table->boolean('device_time_discarded')->default(false);
            $table->string('source', 16)->default('device');
            $table->char('corrected_by', 26)->nullable();
            $table->dateTime('corrected_at')->nullable();
            $table->text('correction_reason')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            // Noms explicites : les noms générés approchent ou dépassent les 64 caractères de MySQL.
            $table->unique(['driver_id', 'client_reference'], 'driver_activities_client_unique');
            $table->index(['driver_id', 'started_at_device'], 'driver_activities_driver_start_index');
            $table->index(['organization_id', 'driver_id'], 'driver_activities_org_driver_index');
            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            // Des temps de travail ne disparaissent pas avec le chauffeur : sa suppression est refusée.
            $table->foreign('driver_id')->references('id')->on('drivers')->restrictOnDelete();
            $table->foreign('tour_id')->references('id')->on('tours')->nullOnDelete();
            $table->foreign('corrected_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('driver_activities');
    }
};
