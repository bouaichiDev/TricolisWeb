<?php

use App\Modules\Resources\Actions\SeedUnavailabilityReasons;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** Rattrapage : les organisations existantes reçoivent la source et les quatre motifs (rejouable). */
    public function up(): void
    {
        $seed = app(SeedUnavailabilityReasons::class);

        DB::table('organizations')->orderBy('id')->pluck('id')
            ->each(fn (string $organizationId) => $seed->execute($organizationId));
    }

    public function down(): void
    {
        // Les sources système ne se retirent pas : des indisponibilités peuvent s'y rattacher.
    }
};
