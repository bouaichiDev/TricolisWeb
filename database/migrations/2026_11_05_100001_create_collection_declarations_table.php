<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Ce qu'un chauffeur dit avoir encaissé, à valider ou refuser au back-office : une déclaration n'est jamais un paiement.
     *
     * `operation_id` : l'identifiant de l'opération mobile. Pas de clé vers le journal, qui se purge (`mobile_operations`) ;
     * unique, il garantit à lui seul qu'une même opération ne déclare pas deux fois.
     */
    public function up(): void
    {
        Schema::create('collection_declarations', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('order_service_collection_id', 26);
            $table->decimal('amount', 12, 2);
            $table->char('currency_code', 3);
            $table->string('method', 32);
            $table->string('reference')->nullable();
            $table->char('declared_by', 26)->nullable();
            $table->char('driver_id', 26)->nullable();
            $table->dateTime('declared_at_device')->nullable();
            $table->dateTime('declared_at');
            $table->uuid('operation_id')->unique();
            $table->string('status', 32);
            $table->char('validated_by', 26)->nullable();
            $table->dateTime('validated_at')->nullable();
            $table->string('rejection_reason', 500)->nullable();
            $table->timestamps();

            $table->index(['order_service_collection_id', 'status'], 'collection_declarations_collection_status_index');
            $table->index(['organization_id', 'status', 'declared_at'], 'collection_declarations_organization_status_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('order_service_collection_id', 'collection_declarations_collection_foreign')->references('id')->on('order_service_collections')->restrictOnDelete();
            // Le départ d'un collaborateur ou d'un chauffeur n'efface pas ce qu'il a déclaré.
            $table->foreign('declared_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('driver_id')->references('id')->on('drivers')->nullOnDelete();
            $table->foreign('validated_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('collection_declarations');
    }
};
