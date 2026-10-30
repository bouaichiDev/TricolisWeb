<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Le journal idempotent des opérations envoyées par les appareils.
 *
 * `operation_id` est tiré par l'application (UUID) ; unique, il garantit
 * qu'une opération rejouée après une coupure n'est appliquée qu'une fois :
 * le serveur renvoie alors la réponse enregistrée ici.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mobile_operations', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->uuid('operation_id')->unique();
            $table->char('device_id', 26);
            $table->char('user_id', 26);
            $table->char('organization_id', 26);
            $table->string('type', 64);
            $table->string('target_type', 64)->nullable();
            $table->char('target_id', 26)->nullable();
            $table->timestamp('occurred_at_device')->nullable();
            $table->timestamp('received_at');
            $table->string('result', 16);
            $table->json('response')->nullable();
            $table->unsignedInteger('entity_version')->nullable();
            $table->timestamps();

            $table->index(['device_id', 'received_at']);
            $table->index(['organization_id', 'type']);

            $table->foreign('device_id')->references('id')->on('mobile_devices')->cascadeOnDelete();
            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('organization_id')->references('id')->on('organizations')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mobile_operations');
    }
};
