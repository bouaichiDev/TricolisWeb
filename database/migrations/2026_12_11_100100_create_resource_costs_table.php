<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Coûts datés d'une ressource : un montant par type de coût (jour, tournée,
     * km, heure, arrêt), dans la devise de l'organisation, sur une période de
     * validité qui ne chevauche pas une autre du même type.
     */
    public function up(): void
    {
        Schema::create('resource_costs', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->string('resource_type', 32);
            $table->char('resource_id', 26);
            $table->string('cost_type', 16);
            $table->decimal('amount', 12, 4);
            $table->char('currency_code', 3);
            $table->date('valid_from')->nullable();
            $table->date('valid_to')->nullable();
            $table->char('created_by', 26)->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['resource_type', 'resource_id', 'cost_type']);
            $table->index('organization_id');

            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('created_by')->references('id')->on('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('resource_costs');
    }
};
