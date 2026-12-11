<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Deux contraintes en base pour le stock d'un colis régularisé, tables nouvelles (aucun ALTER) :
 *
 * - `package_anomaly_reintegrations` : une correction approuvée se réintègre une fois,
 *   unique sur `stock_adjustment_request_id` ;
 * - `package_regularization_guards` : une ligne de commande d'un colis ne couvre une même quantité cumulée qu'une fois (correction
 *   en attente, ou approuvée et pas réintégrée). Un complément, parce que la quantité du colis a augmenté, couvre davantage : il
 *   passe. `active` vaut 1, ou NULL une fois libérée (refus, réintégration) : MySQL n'applique pas l'unicité aux NULL, même
 *   idiome que `package_anomalies.unresolved_guard`.
 *
 * Pas de reprise des corrections déjà déposées : la base de développement n'en a aucune, et cette phase n'est pas déployée. Le
 * grand livre (`RegularizationLedger`) continue de les compter.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('package_anomaly_reintegrations', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('package_anomaly_id', 26);
            $table->char('package_id', 26);
            $table->char('stock_adjustment_request_id', 26)->unique('package_reintegrations_request_unique');
            $table->char('stock_item_id', 26);
            $table->char('stock_location_id', 26);
            $table->char('stock_movement_id', 26)->nullable();
            $table->decimal('quantity', 12, 3);
            $table->text('reason');
            $table->char('created_by', 26)->nullable();
            $table->dateTime('created_at');

            $table->index('package_id');
            $table->foreign('organization_id', 'package_reintegrations_org_foreign')->references('id')->on('organizations')->restrictOnDelete();
            $table->foreign('package_anomaly_id', 'package_reintegrations_anomaly_foreign')->references('id')->on('package_anomalies')->restrictOnDelete();
            $table->foreign('package_id', 'package_reintegrations_package_foreign')->references('id')->on('packages')->restrictOnDelete();
            $table->foreign('stock_adjustment_request_id', 'package_reintegrations_request_foreign')->references('id')->on('stock_adjustment_requests')->restrictOnDelete();
            $table->foreign('stock_item_id', 'package_reintegrations_item_foreign')->references('id')->on('stock_items')->restrictOnDelete();
            $table->foreign('stock_location_id', 'package_reintegrations_location_foreign')->references('id')->on('stock_locations')->restrictOnDelete();
            $table->foreign('stock_movement_id', 'package_reintegrations_movement_foreign')->references('id')->on('stock_movements')->nullOnDelete();
            $table->foreign('created_by', 'package_reintegrations_author_foreign')->references('id')->on('users')->nullOnDelete();
        });

        Schema::create('package_regularization_guards', function (Blueprint $table) {
            $table->char('id', 26)->primary();
            $table->char('package_id', 26);
            $table->char('order_line_id', 26);
            $table->char('stock_adjustment_request_id', 26);
            $table->decimal('covered_quantity', 12, 3);
            $table->unsignedTinyInteger('active')->nullable()->default(1);
            $table->dateTime('created_at');

            $table->unique(['package_id', 'order_line_id', 'covered_quantity', 'active'], 'package_regularization_guards_unique');
            $table->foreign('package_id', 'package_guards_package_foreign')->references('id')->on('packages')->cascadeOnDelete();
            $table->foreign('order_line_id', 'package_guards_line_foreign')->references('id')->on('order_lines')->cascadeOnDelete();
            $table->foreign('stock_adjustment_request_id', 'package_guards_request_foreign')->references('id')->on('stock_adjustment_requests')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('package_regularization_guards');
        Schema::dropIfExists('package_anomaly_reintegrations');
    }
};
