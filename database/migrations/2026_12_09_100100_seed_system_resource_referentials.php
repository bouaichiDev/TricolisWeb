<?php

use App\Modules\Resources\Actions\SeedSystemResourceReferentials;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Rattrapage : les organisations existantes reçoivent les unités système.
     * `SeedSystemResourceReferentials` est rejouable (`firstOrCreate`).
     */
    public function up(): void
    {
        $seed = app(SeedSystemResourceReferentials::class);

        DB::table('organizations')->orderBy('id')->pluck('id')
            ->each(fn (string $organizationId) => $seed->seedUnits($organizationId));
    }

    public function down(): void
    {
        // Les unités système ne se retirent pas : des capacités peuvent s'y rattacher.
    }
};
