<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Unités de mesure d'une organisation et capacités qu'elles qualifient.
     *
     * Même forme que `vehicles` : pas d'horodatage, organisation portée en
     * propre. Une capacité vise une ressource par couple type/identifiant
     * (morph map), sans clé étrangère : la cible varie selon le type.
     */
    public function up(): void
    {
        Schema::create('measurement_units', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('code', 32);
            $table->string('name');
            $table->string('symbol', 16);
            $table->string('dimension', 16);
            $table->boolean('is_system')->default(false);
            $table->string('status', 32);

            $table->unique(['organization_id', 'code']);

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
        });

        Schema::create('resource_capacities', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('resource_type', 32);
            $table->char('resource_id', 26);
            $table->char('unit_id', 26);
            $table->decimal('value', 14, 4);
            $table->unsignedTinyInteger('level')->nullable();
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->char('created_by', 26)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['resource_type', 'resource_id', 'unit_id']);
            $table->index('unit_id');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('unit_id')->references('id')->on('measurement_units')->restrictOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resource_capacities');
        Schema::dropIfExists('measurement_units');
    }
};
