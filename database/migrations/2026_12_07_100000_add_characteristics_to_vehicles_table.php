<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Caractéristiques complètes du véhicule : permis, poids, dimensions, attelage.
 *
 * Toutes nullables : un véhicule existant n'a pas ces données. Les noms de
 * colonnes sont ceux que lit déjà `VehicleParameters` pour TomTom.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('vehicles', function (Blueprint $table): void {
            $table->string('license_category', 8)->nullable();
            $table->unsignedInteger('gross_weight_kg')->nullable();
            $table->unsignedInteger('axle_weight_kg')->nullable();
            $table->decimal('length_m', 5, 2)->nullable();
            $table->decimal('width_m', 4, 2)->nullable();
            $table->decimal('height_m', 4, 2)->nullable();
            $table->decimal('floor_length_m', 5, 2)->nullable();
            $table->string('coupling_type', 32)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('vehicles', function (Blueprint $table): void {
            $table->dropColumn([
                'license_category', 'gross_weight_kg', 'axle_weight_kg', 'length_m',
                'width_m', 'height_m', 'floor_length_m', 'coupling_type',
            ]);
        });
    }
};
