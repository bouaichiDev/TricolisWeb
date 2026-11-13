<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Une proposition d'ordre des arrêts : rien ne change tant qu'elle n'est pas acceptée.
     *
     * `base_hash` : l'empreinte de la tournée au calcul ; une tournée modifiée depuis
     * rend la proposition périmée (409). Expire (`expires_at`) et se purge comme les estimés.
     */
    public function up(): void
    {
        Schema::create('tour_optimization_proposals', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('tour_id', 26);
            $table->char('base_hash', 64);
            $table->string('provider', 32);
            $table->string('status', 32);
            $table->json('current_sequence');
            $table->json('proposed_sequence');
            $table->json('current_metrics');
            $table->json('proposed_metrics');
            $table->json('gains');
            $table->json('locked_stop_ids');
            $table->dateTime('expires_at');
            $table->char('created_by', 26)->nullable();
            $table->char('accepted_by', 26)->nullable();
            $table->dateTime('accepted_at')->nullable();
            $table->timestamps();

            $table->index(['tour_id', 'status']);
            $table->index('organization_id');
            $table->index('expires_at');

            $table->foreign('organization_id')->references('id')->on('organizations')->cascadeOnDelete();
            $table->foreign('tour_id')->references('id')->on('tours')->cascadeOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('accepted_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_optimization_proposals');
    }
};
