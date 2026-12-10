<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Chauffeurs internes et aides-chauffeurs : `drivers.kind`.
 *
 * Le fournisseur facultatif et l'unicité `(organization_id, code)` existent
 * déjà (`2026_08_26_120100_link_drivers_to_users`). Cette migration ne fait
 * que les **garantir** avant d'ajouter la colonne : si deux personnes d'une
 * même organisation portaient le même code, l'unicité ne pourrait pas être
 * posée, et on le détecte **avant** toute modification pour ne jamais laisser
 * une base à moitié migrée.
 *
 * `kind` vaut `driver` par défaut : tout chauffeur existant reste un chauffeur.
 */
return new class extends Migration
{
    public function up(): void
    {
        $duplicates = DB::table('drivers')
            ->select('organization_id', 'code')
            ->groupBy('organization_id', 'code')
            ->havingRaw('COUNT(*) > 1')
            ->get();

        if ($duplicates->isNotEmpty()) {
            $codes = $duplicates->pluck('code')->unique()->implode(', ');

            throw new RuntimeException(
                "Migration impossible : plusieurs chauffeurs partagent le même code dans une organisation ({$codes}). "
                .'Rendez ces codes uniques, puis relancez la migration.',
            );
        }

        Schema::table('drivers', function (Blueprint $table): void {
            $table->char('provider_id', 26)->nullable()->change();
        });

        if (! $this->hasUnique('drivers', 'drivers_organization_id_code_unique')) {
            Schema::table('drivers', function (Blueprint $table): void {
                $table->unique(['organization_id', 'code']);
            });
        }

        if (! Schema::hasColumn('drivers', 'kind')) {
            Schema::table('drivers', function (Blueprint $table): void {
                $table->string('kind', 16)->default('driver')->after('status');
                $table->index('kind');
            });
        }
    }

    public function down(): void
    {
        // Les aides n'ont pas de place dans l'ancien schéma : retirer `kind`
        // en ferait des chauffeurs. On refuse plutôt que de changer leur rôle.
        $helpers = DB::table('drivers')->where('kind', 'helper')->count();

        if ($helpers > 0) {
            throw new RuntimeException(
                "Retour arrière impossible : {$helpers} aide(s)-chauffeur(s). Supprimez-les d'abord.",
            );
        }

        Schema::table('drivers', function (Blueprint $table): void {
            $table->dropIndex(['kind']);
            $table->dropColumn('kind');
        });
    }

    private function hasUnique(string $table, string $name): bool
    {
        return collect(Schema::getIndexes($table))->contains(
            fn (array $index): bool => $index['name'] === $name && $index['unique'],
        );
    }
};
