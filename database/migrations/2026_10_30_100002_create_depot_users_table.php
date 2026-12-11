<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Rattachement d'un membre de l'organisation à un dépôt (`DepotUser`).
 *
 * Écrit seulement au back-office. Un agent peut servir plusieurs dépôts ;
 * c'est ce rattachement qui borne ce qu'il voit et constate.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('depot_users', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('organization_user_id', 26);
            $table->char('depot_id', 26);
            $table->timestamps();

            $table->unique(['organization_user_id', 'depot_id']);
            $table->index('depot_id');

            $table->foreign('organization_user_id')->references('id')->on('organization_users')->cascadeOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('depot_users');
    }
};
