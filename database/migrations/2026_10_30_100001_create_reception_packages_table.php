<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Un colis attendu dans une réception, et son constat (`ReceptionPackage`).
 *
 * Le lien est créé par l'import, avec le colis ; le dépôt ne fait que le
 * constater. Présence (`expected`, `received`, `missing`) et état (`unknown`,
 * `intact`, `damaged`) sont deux dimensions : un colis endommagé peut être
 * reçu. Un colis supprimé (ré-import) emporte son lien.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reception_packages', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('reception_id', 26);
            $table->char('package_id', 26);
            $table->string('presence', 16)->default('expected');
            $table->string('condition', 16)->default('unknown');
            $table->string('status', 32)->default('pending');
            $table->string('comment', 500)->nullable();
            $table->char('checked_by', 26)->nullable();
            $table->timestamp('checked_at')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['reception_id', 'package_id']);
            $table->index(['reception_id', 'presence']);
            $table->index('package_id');

            $table->foreign('reception_id')->references('id')->on('receptions')->cascadeOnDelete();
            $table->foreign('package_id')->references('id')->on('packages')->cascadeOnDelete();
            $table->foreign('checked_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reception_packages');
    }
};
