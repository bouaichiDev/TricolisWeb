<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Un gel explicite : tant qu'il n'est pas levé, la rétention ne touche à rien de ce qui concerne cette entité
 * (journal des opérations, données personnelles de l'audit). Aucune notion de gel n'existait avant. `placed_by` et `released_by`
 * restent nullables pour survivre à la suppression d'un compte : la commande les exige.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('retention_holds', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('entity_type', 64);
            $table->char('entity_id', 26);
            $table->text('reason');
            $table->char('placed_by', 26)->nullable();
            $table->dateTime('released_at')->nullable();
            $table->char('released_by', 26)->nullable();
            $table->text('release_reason')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'entity_type', 'entity_id', 'released_at'], 'retention_holds_lookup_index');
            $table->foreign('organization_id')->references('id')->on('organizations')->cascadeOnDelete();
            $table->foreign('placed_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('released_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('retention_holds');
    }
};
