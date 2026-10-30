<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Une réception de colis attendue dans un dépôt (`Reception`).
 *
 * Créée par l'import des commandes, jamais par le dépôt : celui-ci constate.
 * Un même numéro externe peut exister chez deux clients (`IKEA-45879`,
 * `SCHMIDT-45879`) — l'unicité est donc composée organisation + client +
 * numéro, et le préfixe n'est qu'un libellé calculé. `version` arbitre deux
 * agents qui modifient la même réception.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('receptions', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('customer_id', 26);
            $table->char('depot_id', 26);
            $table->string('external_number', 64);
            $table->string('status', 32)->default('expected');
            $table->timestamp('expected_at')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->char('closed_by', 26)->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['organization_id', 'customer_id', 'external_number']);
            $table->index(['organization_id', 'depot_id', 'status']);
            $table->index('external_number');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('customer_id')->references('id')->on('customers')->restrictOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->restrictOnDelete();
            $table->foreign('closed_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('receptions');
    }
};
