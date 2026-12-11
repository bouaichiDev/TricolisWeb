<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Un appareil mobile enregistré à la connexion (`MobileDevice`).
 *
 * L'identifiant d'appareil est tiré par l'application et unique **par
 * utilisateur** : deux personnes peuvent partager un terminal. Révoquer un
 * appareil coupe ses jetons à la requête suivante.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mobile_devices', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('user_id', 26);
            $table->char('organization_id', 26);
            $table->string('device_uid', 64);
            $table->string('name', 120);
            $table->string('platform', 16);
            $table->string('app_version', 32)->nullable();
            $table->timestamp('last_seen_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'device_uid']);
            $table->index(['organization_id', 'revoked_at']);

            $table->foreign('user_id')->references('id')->on('users')->cascadeOnDelete();
            $table->foreign('organization_id')->references('id')->on('organizations')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mobile_devices');
    }
};
