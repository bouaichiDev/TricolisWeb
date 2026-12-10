<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Remorques attelées à une tournée, dans l'ordre de l'ensemble roulant.
     *
     * `position` (1 ou 2) est unique par tournée ; une remorque n'y figure
     * qu'une fois. Le « même jour sur deux tournées » est une règle métier
     * vérifiée par l'Action, pas une contrainte de base.
     */
    public function up(): void
    {
        Schema::create('tour_trailers', function (Blueprint $table): void {
            $table->char('id', 26)->primary();
            $table->char('tour_id', 26);
            $table->char('trailer_id', 26);
            $table->unsignedTinyInteger('position');

            $table->unique(['tour_id', 'trailer_id']);
            $table->unique(['tour_id', 'position']);
            $table->index('trailer_id');

            $table->foreign('tour_id')->references('id')->on('tours')->restrictOnDelete();
            $table->foreign('trailer_id')->references('id')->on('trailers')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tour_trailers');
    }
};
