<?php

use App\Modules\Resources\Actions\SeedSystemResourceReferentials;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Rattrapage : les organisations existantes reçoivent le hayon élévateur
     * et les six permis. `SeedSystemResourceReferentials` est rejouable.
     */
    public function up(): void
    {
        $seed = app(SeedSystemResourceReferentials::class);

        DB::table('organizations')->orderBy('id')->pluck('id')
            ->each(fn (string $organizationId) => $seed->execute($organizationId));
    }

    public function down(): void
    {
        // Les aptitudes système ne se retirent pas : des attributions peuvent s'y rattacher.
    }
};
