<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * La réponse écrite **pour le client** à une demande de correction, distincte du commentaire interne du valideur
 * (`stock_adjustment_requests.review_comment`, recopié en note d'enquête). Facultative : seul ce texte sort au portail.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_adjustment_customer_replies', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('stock_adjustment_request_id', 26)->unique('stock_adjustment_replies_request_unique');
            $table->text('message');
            $table->char('created_by', 26)->nullable();
            $table->dateTime('created_at');

            $table->foreign('stock_adjustment_request_id', 'stock_adjustment_replies_request_foreign')->references('id')->on('stock_adjustment_requests')->cascadeOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_adjustment_customer_replies');
    }
};
