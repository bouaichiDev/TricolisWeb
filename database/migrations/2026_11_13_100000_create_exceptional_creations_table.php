<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Traçabilité des créations exceptionnelles (écart 4) : réception créée au
     * back-office pour un transport non annoncé, colis physique sans fiche, colis
     * existant associé hors import. Les imports créent normalement réceptions,
     * commandes et colis : ce qui naît ici est distinct, autorisé, motivé et audité.
     *
     * Table nouvelle : elle référence `receptions` et `reception_exceptions` sans
     * les modifier (aucun `ALTER` sur les tables existantes). Le sujet (réception ou
     * colis) est un morph de la `MorphMap`.
     *
     * `reception_exception_id` est unique : un colis inconnu signalé ne se résout
     * que par une création (MySQL ne compare pas les NULL dans un index unique).
     */
    public function up(): void
    {
        Schema::create('exceptional_creations', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('reception_id', 26);
            $table->string('kind', 32);
            $table->string('subject_type', 64);
            $table->char('subject_id', 26);
            $table->text('reason');
            $table->json('incoming_transport')->nullable();
            $table->json('details')->nullable();
            $table->char('reception_exception_id', 26)->nullable();
            $table->char('created_by', 26)->nullable();
            $table->timestamps();

            $table->unique('reception_exception_id', 'exceptional_creations_exception_unique');
            $table->index(['organization_id', 'reception_id', 'created_at'], 'exceptional_creations_reception_index');
            $table->index(['subject_type', 'subject_id'], 'exceptional_creations_subject_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('reception_id')->references('id')->on('receptions')->cascadeOnDelete();
            $table->foreign('reception_exception_id')->references('id')->on('reception_exceptions')->nullOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('exceptional_creations');
    }
};
