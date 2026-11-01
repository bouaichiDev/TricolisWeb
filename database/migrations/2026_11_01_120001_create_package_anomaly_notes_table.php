<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Le journal d'enquête d'une anomalie : une note ne se modifie pas. Table nouvelle. */
    public function up(): void
    {
        Schema::create('package_anomaly_notes', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('package_anomaly_id', 26);
            $table->char('author_id', 26)->nullable();
            $table->text('note');
            $table->dateTime('created_at');

            $table->index(['package_anomaly_id', 'created_at'], 'package_anomaly_notes_anomaly_index');
            $table->foreign('package_anomaly_id')->references('id')->on('package_anomalies')->cascadeOnDelete();
            $table->foreign('author_id')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('package_anomaly_notes');
    }
};
