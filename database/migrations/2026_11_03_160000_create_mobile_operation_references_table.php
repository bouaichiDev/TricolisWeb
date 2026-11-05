<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Ce que le serveur a résolu d'une opération (tournée, service, ligne, colis, réception), à côté du journal : le journal ne garde
 * pas la charge utile, et sa cible est celle que dit l'appareil. La rétention en a besoin pour qu'un gel protège ce qui concerne
 * l'entité. Table nouvelle, aucun ALTER de `mobile_operations`. Les références partent avec l'opération.
 *
 * Pas de reprise : une opération déjà au journal, sans référence, n'est protégée que par sa cible. La table est vide en production.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mobile_operation_references', function (Blueprint $table) {
            $table->char('mobile_operation_id', 26);
            $table->string('entity_type', 64);
            $table->char('entity_id', 26);

            $table->primary(['mobile_operation_id', 'entity_type', 'entity_id'], 'mobile_operation_references_primary');
            $table->index(['entity_type', 'entity_id'], 'mobile_operation_references_entity_index');
            $table->foreign('mobile_operation_id', 'mobile_operation_references_operation_foreign')->references('id')->on('mobile_operations')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('mobile_operation_references');
    }
};
