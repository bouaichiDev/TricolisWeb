<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Versions datées des caractéristiques fixes d’une ressource (véhicule,
     * remorque, personne). Une ligne par changement d’une colonne suivie ;
     * `valid_from` est un instant UTC à la microseconde, pour que deux
     * versions rapprochées restent ordonnées.
     */
    public function up(): void
    {
        Schema::create('resource_characteristic_versions', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('resource_type', 32);
            $table->char('resource_id', 26);
            $table->dateTime('valid_from', 6);
            $table->json('characteristics');
            $table->char('created_by', 26)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['resource_type', 'resource_id', 'valid_from'], 'rcv_resource_valid_from_index');
            $table->index('organization_id');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resource_characteristic_versions');
    }
};
