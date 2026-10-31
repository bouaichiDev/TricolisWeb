<?php

declare(strict_types=1);

namespace Database\Seeders;

use App\Modules\Statuses\Services\ServiceLifecycle;
use Illuminate\Database\Seeder;

/**
 * Le cycle de vie validé des services du chauffeur (`ServiceLifecycle`) :
 * n'ajoute que ce qui manque, rejouable. En production, la même chose se fait
 * par `php artisan tricolis:service-lifecycle --apply`.
 */
class ServiceLifecycleSeeder extends Seeder
{
    public function run(ServiceLifecycle $lifecycle): void
    {
        $lifecycle->apply();
    }
}
