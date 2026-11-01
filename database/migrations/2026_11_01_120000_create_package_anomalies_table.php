<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Une anomalie de colis : introuvable, endommagé, réapparu. Ouverte à la clôture
     * d'un retour, à la confirmation d'un colis abîmé, ou à la main. Elle ne touche
     * jamais au stock comptable. Table nouvelle, aucune table existante modifiée.
     *
     * « Une seule anomalie non résolue par colis et par type » : MySQL n'a pas d'index
     * partiel, et une colonne générée y écrirait en dur des codes de statut réglés par
     * le référentiel. `unresolved_guard` vaut 1 tant que l'anomalie n'est pas résolue,
     * NULL ensuite (posé par le modèle) : MySQL ne compare pas les NULL dans un index
     * unique, les anomalies résolues s'accumulent donc sans se gêner.
     */
    public function up(): void
    {
        Schema::create('package_anomalies', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('organization_id', 26);
            $table->char('package_id', 26);
            $table->char('order_service_package_id', 26)->nullable();
            $table->char('tour_id', 26)->nullable();
            $table->char('tour_return_line_id', 26)->nullable();
            $table->char('depot_id', 26)->nullable();
            $table->string('anomaly_type', 32);
            $table->string('status', 32);
            $table->string('source', 16);
            $table->char('opened_by', 26)->nullable();
            $table->dateTime('opened_at');
            $table->text('reason')->nullable();
            $table->char('resolved_by', 26)->nullable();
            $table->dateTime('resolved_at')->nullable();
            $table->text('resolution')->nullable();
            $table->char('stock_location_id', 26)->nullable();
            $table->unsignedTinyInteger('unresolved_guard')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();

            $table->unique(['package_id', 'anomaly_type', 'unresolved_guard'], 'package_anomalies_unresolved_unique');
            $table->index(['organization_id', 'status', 'opened_at'], 'package_anomalies_org_status_index');
            $table->index(['organization_id', 'opened_at'], 'package_anomalies_org_opened_index');
            $table->index('tour_id');
            $table->index('depot_id');
            $table->index('updated_at');
            $table->foreign('organization_id')->references('id')->on('organizations')->restrictOnDelete();
            // Un colis ne se supprime que sur une commande encore modifiable : les contrôleurs
            // refusent déjà s'il a une anomalie ; la commande d'une autre voie l'emporte, l'audit reste.
            $table->foreign('package_id')->references('id')->on('packages')->cascadeOnDelete();
            $table->foreign('order_service_package_id')->references('id')->on('order_service_packages')->nullOnDelete();
            $table->foreign('tour_id')->references('id')->on('tours')->nullOnDelete();
            $table->foreign('tour_return_line_id')->references('id')->on('tour_return_lines')->nullOnDelete();
            $table->foreign('depot_id')->references('id')->on('depots')->nullOnDelete();
            $table->foreign('opened_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('resolved_by')->references('id')->on('users')->nullOnDelete();
            $table->foreign('stock_location_id')->references('id')->on('stock_locations')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('package_anomalies');
    }
};
