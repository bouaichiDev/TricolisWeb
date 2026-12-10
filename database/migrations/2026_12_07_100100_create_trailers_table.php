<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Remorque d'une organisation, éventuellement fournie par un tiers.
     *
     * Même forme que `vehicles` : pas d'horodatage, organisation portée en
     * propre, type pris au référentiel `type_items` (source `trailer`).
     */
    public function up(): void
    {
        Schema::create('trailers', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('provider_id', 26)->nullable();
            $table->char('trailer_type_id', 26);
            $table->string('code', 64);
            $table->string('registration_number', 32);
            $table->string('coupling_type', 32);
            $table->decimal('payload_capacity', 12, 3);
            $table->decimal('volume_capacity', 12, 4);
            $table->unsignedInteger('pallet_capacity');
            $table->decimal('floor_length_m', 5, 2)->nullable();
            $table->decimal('length_m', 5, 2)->nullable();
            $table->decimal('width_m', 4, 2)->nullable();
            $table->decimal('height_m', 4, 2)->nullable();
            $table->unsignedInteger('gross_weight_kg')->nullable();
            $table->string('status', 32);

            $table->unique(['organization_id', 'code']);
            // Une plaque identifie une remorque physique.
            $table->unique('registration_number');
            $table->index('provider_id');
            $table->index('trailer_type_id');
            $table->index('status');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('provider_id')->references('id')->on('providers')->restrictOnDelete();
            $table->foreign('trailer_type_id')->references('id')->on('type_items')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trailers');
    }
};
