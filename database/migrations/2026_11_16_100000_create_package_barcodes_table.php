<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Codes-barres alternatifs d'un colis (code externe porté par le colis physique) : chacun désigne le même colis
     * métier, sans toucher à `packages.barcode` (référence principale). Table nouvelle, aucun `ALTER`.
     *
     * Un code n'appartient qu'à un colis dans l'organisation, même désactivé (unicité permanente) : un code retiré
     * ne peut pas désigner plus tard un autre colis, ce qui ferait scanner le mauvais. Réactivable par son colis.
     */
    public function up(): void
    {
        Schema::create('package_barcodes', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('package_id', 26);
            $table->string('code', 128);
            $table->string('status', 16)->default('active');
            $table->string('reason', 255)->nullable();
            $table->char('created_by', 26)->nullable();
            $table->char('deactivated_by', 26)->nullable();
            $table->dateTime('deactivated_at')->nullable();
            $table->timestamps();

            $table->unique(['organization_id', 'code'], 'package_barcodes_code_unique');
            $table->index(['package_id', 'status'], 'package_barcodes_package_index');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('package_barcodes');
    }
};
