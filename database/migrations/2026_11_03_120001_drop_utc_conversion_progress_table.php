<?php

declare(strict_types=1);

use App\Shared\Database\UtcTimestampConversion;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

/**
 * Retire le marqueur de la conversion UTC. Elle est à part : la conversion précédente est forcément inscrite dans
 * `migrations` quand celle-ci tourne, il ne reste donc plus de fenêtre où une relance convertirait deux fois.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists(UtcTimestampConversion::PROGRESS);
    }

    /** Rien à rendre : la conversion recrée son marqueur si elle tourne de nouveau. */
    public function down(): void {}
};
