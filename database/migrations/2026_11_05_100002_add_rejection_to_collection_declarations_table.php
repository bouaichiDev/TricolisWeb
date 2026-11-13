<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Qui a refusé une déclaration, et quand : lu jusqu'ici dans l'audit seul. Table née le même jour, pas encore en
     * production : aucune table existante n'est touchée.
     */
    public function up(): void
    {
        Schema::table('collection_declarations', function (Blueprint $table): void {
            $table->char('rejected_by', 26)->nullable()->after('validated_at');
            $table->dateTime('rejected_at')->nullable()->after('rejected_by');

            $table->foreign('rejected_by', 'collection_declarations_rejected_by_foreign')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('collection_declarations', function (Blueprint $table): void {
            $table->dropForeign('collection_declarations_rejected_by_foreign');
            $table->dropColumn(['rejected_by', 'rejected_at']);
        });
    }
};
