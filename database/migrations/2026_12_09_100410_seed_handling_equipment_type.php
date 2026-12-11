<?php

use App\Modules\Types\Actions\SeedSystemTypes;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Rattrapage : les organisations existantes reçoivent la source `handling_equipment`.
     *
     * `SeedSystemTypes` est rejouable (`firstOrCreate`) et crée aussi les
     * sources déjà présentes sans les modifier.
     */
    public function up(): void
    {
        $seed = app(SeedSystemTypes::class);

        DB::table('organizations')->orderBy('id')->pluck('id')
            ->each(fn (string $organizationId) => $seed->execute($organizationId));
    }

    public function down(): void
    {
        // Les sources système ne se retirent pas : des types peuvent s'y rattacher.
    }
};
