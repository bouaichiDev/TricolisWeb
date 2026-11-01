<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Le retour d'une tournée au dépôt, en deux temps : le chauffeur déclare la
     * fin du déchargement (`submitted_*`, motif s'il reste des colis dans le
     * camion), puis le dépôt clôt le rapprochement (`reconciled_*`, motif s'il
     * manque des colis). Un retour par tournée ; table nouvelle (phase 8
     * mobile), aucune table existante modifiée.
     */
    public function up(): void
    {
        Schema::create('tour_returns', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('tour_id', 26);
            $table->char('depot_id', 26)->nullable();
            $table->dateTime('submitted_at')->nullable();
            $table->dateTime('submitted_at_device')->nullable();
            $table->char('submitted_by', 26)->nullable();
            $table->text('submission_reason')->nullable();
            $table->dateTime('reconciled_at')->nullable();
            $table->char('reconciled_by', 26)->nullable();
            $table->text('reconciliation_reason')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique('tour_id');
            // Les retours d'un dépôt encore à clôturer (instantané du dépôt).
            $table->index(['organization_id', 'depot_id', 'reconciled_at'], 'tour_returns_depot_open_index');
            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            // Un retour porte la chaîne de garde de colis : la tournée ne se supprime pas avec (`DeleteTourAction`).
            $table->foreign('tour_id')->references('id')->on('tours')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('submitted_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('reconciled_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_returns');
    }
};
