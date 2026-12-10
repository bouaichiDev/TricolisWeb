<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Exigences d'une prestation : les aptitudes que la tournée doit réunir
     * pour la rendre, avec un niveau ou une valeur minimale. Pas d'horodatage,
     * comme les autres référentiels.
     *
     * Les exigences font partie de leur prestation : elles disparaissent avec
     * elle (`cascadeOnDelete`, comme `team_members` pour son équipe). Une
     * aptitude exigée, elle, ne se supprime pas (`restrictOnDelete`).
     */
    public function up(): void
    {
        Schema::create('service_requirements', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('service_id', 26);
            $table->char('qualification_id', 26);
            $table->unsignedTinyInteger('min_level')->nullable();
            $table->decimal('min_value', 12, 3)->nullable();

            $table->unique(['service_id', 'qualification_id']);
            $table->index('qualification_id');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('service_id')->references('id')->on('services')->cascadeOnDelete();
            $table->foreign('qualification_id')->references('id')->on('qualifications')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('service_requirements');
    }
};
