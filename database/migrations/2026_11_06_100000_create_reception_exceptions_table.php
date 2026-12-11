<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Une exception de réception : un code scanné au dépôt qui n'appartient pas à la
     * réception (« colis inconnu »). Signalée par l'agent, traitée au back-office. Elle ne
     * crée ni colis ni lien. Table nouvelle, elle référence `receptions` sans la modifier.
     *
     * « Une seule exception ouverte par réception et par code » : comme `package_anomalies`,
     * `open_guard` vaut 1 tant qu'elle est ouverte, NULL ensuite (posé par le modèle) ;
     * MySQL ne compare pas les NULL dans un index unique.
     */
    public function up(): void
    {
        Schema::create('reception_exceptions', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('reception_id', 26);
            $table->string('code', 128);
            $table->text('comment')->nullable();
            $table->char('photo_document_id', 26)->nullable();
            $table->string('status', 32);
            $table->char('reported_by', 26)->nullable();
            $table->dateTime('reported_at');
            $table->string('resolution', 32)->nullable();
            $table->text('resolution_note')->nullable();
            $table->char('resolved_by', 26)->nullable();
            $table->dateTime('resolved_at')->nullable();
            $table->unsignedTinyInteger('open_guard')->nullable();
            $table->timestamps();

            $table->unique(['reception_id', 'code', 'open_guard'], 'reception_exceptions_open_unique');
            $table->index(['organization_id', 'status', 'reported_at'], 'reception_exceptions_org_status_index');
            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('reception_id')->references('id')->on('receptions')->cascadeOnDelete();
            $table->foreign('photo_document_id')->references('id')->on('documents')->nullOnDelete();
            $table->foreign('reported_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('resolved_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reception_exceptions');
    }
};
