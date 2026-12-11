<?php

use App\Modules\Resources\Support\BackfillCharacteristicVersions;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * Rattrapage : une première version pour chaque véhicule, remorque et
     * personne existants, datée de cette migration (on ne connaît rien
     * d’antérieur). Idempotent, voir la classe appelée.
     */
    public function up(): void
    {
        (new BackfillCharacteristicVersions)();
    }

    public function down(): void
    {
        // Les versions sont supprimées avec leur table (migration précédente).
    }
};
