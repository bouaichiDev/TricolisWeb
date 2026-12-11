<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * L'écran des temps du back-office (`DriverActivityListQuery`) lit les activités d'une
 * organisation sur une période : sans cet index, toutes celles de l'organisation sont
 * parcourues. Mesuré sur 200 000 activités : 873 ms → 17 ms pour un jour, 927 ms → 79 ms
 * pour une semaine ; création en 5 s, sans verrou. L'instantané du chauffeur n'en profite
 * pas : il passe par le chauffeur (`driver_activities_client_unique`, 7 ms avec ou sans).
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement('ALTER TABLE driver_activities ADD INDEX driver_activities_org_started_index (organization_id, started_at), ALGORITHM=INPLACE, LOCK=NONE');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE driver_activities DROP INDEX driver_activities_org_started_index, ALGORITHM=INPLACE, LOCK=NONE');
    }
};
