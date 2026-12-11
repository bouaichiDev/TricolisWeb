<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Historique des impressions d'étiquettes (objectif 7) : sujet (colis, colis sans fiche, palette, emplacement),
     * code imprimé, format, motif (réimpression, code-barres abîmé, code externe non conforme), destination et résultat
     * réel (`dispatched` remis au service d'impression, `failed` avec l'erreur). Une impression ne crée jamais de colis.
     * Écrit une fois ; l'identifiant d'opération mobile rend l'envoi idempotent. Table nouvelle.
     */
    public function up(): void
    {
        Schema::create('label_prints', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('depot_id', 26)->nullable();
            $table->string('subject_type', 32);
            $table->char('subject_id', 26);
            $table->string('code', 128);
            $table->string('format', 16);
            $table->string('reason', 32);
            $table->string('destination', 16);
            $table->string('outcome', 16);
            $table->string('error', 500)->nullable();
            $table->char('printed_by', 26)->nullable();
            $table->dateTime('printed_at');
            $table->timestamp('created_at')->nullable();

            $table->index(['subject_type', 'subject_id', 'printed_at'], 'label_prints_subject_index');
            $table->index(['organization_id', 'printed_at'], 'label_prints_organization_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('label_prints');
    }
};
