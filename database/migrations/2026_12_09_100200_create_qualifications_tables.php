<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Aptitudes (permis, habilitations, équipements) et leurs attributions
     * datées aux ressources. Même forme que `measurement_units` : pas
     * d'horodatage. L'attribution vise sa ressource par couple
     * type/identifiant (morph map), sans clé étrangère.
     */
    public function up(): void
    {
        Schema::create('qualifications', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('code', 64);
            $table->string('name');
            $table->string('kind', 16);
            $table->string('target', 16);
            $table->unsignedTinyInteger('max_level')->nullable();
            $table->char('value_unit_id', 26)->nullable();
            $table->boolean('is_system')->default(false);
            $table->string('status', 32);

            $table->unique(['organization_id', 'code']);

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('value_unit_id')->references('id')->on('measurement_units')->restrictOnDelete();
        });

        Schema::create('resource_qualifications', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('resource_type', 32);
            $table->char('resource_id', 26);
            $table->char('qualification_id', 26);
            $table->unsignedTinyInteger('level')->nullable();
            $table->decimal('value', 12, 3)->nullable();
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->char('created_by', 26)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['resource_type', 'resource_id']);
            $table->index('qualification_id');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('qualification_id')->references('id')->on('qualifications')->restrictOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resource_qualifications');
        Schema::dropIfExists('qualifications');
    }
};
