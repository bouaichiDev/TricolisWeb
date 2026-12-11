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
 * déjà (`2026_08_26_120100_link_drivers_to_users`) : cette migration se limite
 * à ajouter la colonne `kind`.
 *
 * `kind` vaut `driver` par défaut : tout chauffeur existant reste un chauffeur.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('drivers', 'kind')) {
            return;
        }

        Schema::table('drivers', function (Blueprint $table): void {
            $table->string('kind', 16)->default('driver')->after('status');
            $table->index('kind');
        });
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
};
