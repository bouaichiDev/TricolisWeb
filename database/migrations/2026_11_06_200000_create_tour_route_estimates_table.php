<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * L'horaire estimé d'une tournée (ETA, segments, tracé simplifié) : un cache borné, pas une donnée métier.
     *
     * Une ligne par tournée, valable pour une empreinte d'entrées (`inputs_hash`) et
     * jusqu'à `expires_at` (TTL TomTom, CGU art. 11.4) ; purgée ensuite. `stale_at` :
     * une entrée a changé depuis, un recalcul est en file.
     */
    public function up(): void
    {
        Schema::create('tour_route_estimates', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('tour_id', 26);
            $table->char('inputs_hash', 64);
            $table->string('provider', 32);
            $table->boolean('complete')->default(false);
            $table->json('summary');
            $table->json('stops');
            $table->json('breaks');
            $table->json('endpoints');
            $table->json('alerts');
            $table->json('geometry');
            $table->dateTime('computed_at');
            $table->dateTime('expires_at');
            $table->dateTime('stale_at')->nullable();
            $table->timestamps();

            $table->unique('tour_id');
            $table->index('organization_id');
            $table->index('expires_at');

            $table->foreign('organization_id')->references('id')->on('organizations')->cascadeOnDelete();
            $table->foreign('tour_id')->references('id')->on('tours')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_route_estimates');
    }
};
