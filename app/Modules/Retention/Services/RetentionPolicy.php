<?php

declare(strict_types=1);

namespace App\Modules\Retention\Services;

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Config;

/**
 * Les durées de `config/retention.php`, et leurs contrôles : une valeur incohérente arrête la commande avant toute
 * écriture. Le journal doit survivre à l'appareil le plus longtemps hors ligne : supprimé avant, une opération
 * envoyée en retard serait réappliquée, puisque rien ne dirait plus qu'elle est passée.
 */
final class RetentionPolicy
{
    public function minimizeBefore(): Carbon
    {
        return now()->subDays(Config::integer('retention.mobile_operations.minimize_after_days'));
    }

    public function deleteBefore(): Carbon
    {
        return now()->subDays(Config::integer('retention.mobile_operations.delete_after_days'));
    }

    public function anonymizeBefore(): Carbon
    {
        return now()->subDays(Config::integer('retention.audit_personal_after_days'));
    }

    public function chunk(): int
    {
        return max(1, Config::integer('retention.chunk', 500));
    }

    /**
     * @return list<string>
     */
    public function protectedResults(): array
    {
        return array_values((array) config('retention.mobile_operations.protected_results'));
    }

    /**
     * @return array<string, list<string>> action => champs personnels
     */
    public function auditFields(): array
    {
        return (array) config('retention.audit_personal_fields');
    }

    /**
     * Ce qui empêche de lancer la rétention ; vide si tout va bien.
     *
     * @return list<string>
     */
    public function problems(): array
    {
        $minimize = Config::integer('retention.mobile_operations.minimize_after_days');
        $delete = Config::integer('retention.mobile_operations.delete_after_days');
        $offline = Config::integer('mobile.driver.max_offline_days');
        $problems = [];

        if ($delete <= $offline) {
            $problems[] = "delete_after_days ({$delete}) doit rester supérieur à mobile.driver.max_offline_days ({$offline}) : une opération encore sur un appareil serait réappliquée.";
        }
        if ($minimize <= $offline) {
            $problems[] = "minimize_after_days ({$minimize}) doit rester supérieur à mobile.driver.max_offline_days ({$offline}) : un appareil rejouerait une réponse déjà réduite.";
        }
        if ($minimize >= $delete) {
            $problems[] = "minimize_after_days ({$minimize}) doit rester inférieur à delete_after_days ({$delete}).";
        }
        if (Config::integer('retention.audit_personal_after_days') < 1) {
            $problems[] = 'audit_personal_after_days doit valoir au moins 1.';
        }

        return $problems;
    }
}
