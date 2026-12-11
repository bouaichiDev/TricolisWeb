<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Exécution d'une prestation à un arrêt (montage, déballage, tout service
     * chronométré) : début et fin, aux heures de l'appareil (le terrain, même
     * hors ligne) et du serveur (la réception de l'opération), quantités et
     * motif. Table approuvée avec la conception mobile ; une exécution par
     * service et par arrêt.
     */
    public function up(): void
    {
        Schema::create('service_executions', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('order_service_id', 26);
            $table->char('tour_stop_id', 26);
            $table->char('user_id', 26)->nullable();
            $table->dateTime('started_at_device')->nullable();
            $table->dateTime('started_at');
            $table->dateTime('ended_at_device')->nullable();
            $table->dateTime('ended_at')->nullable();
            $table->decimal('quantity_done', 12, 3)->nullable();
            $table->decimal('quantity_not_done', 12, 3)->nullable();
            $table->text('reason')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['order_service_id', 'tour_stop_id']);
            $table->index('tour_stop_id');
            $table->foreign('order_service_id')->references('id')->on('order_services')->cascadeOnDelete();
            $table->foreign('tour_stop_id')->references('id')->on('tour_stops')->cascadeOnDelete();
            $table->foreign('user_id')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('service_executions');
    }
};
