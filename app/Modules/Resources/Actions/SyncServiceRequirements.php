<?php

declare(strict_types=1);

namespace App\Modules\Resources\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Orders\Models\Service;
use App\Modules\Resources\Models\Qualification;
use App\Modules\Resources\Models\ServiceRequirement;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Remplace l'ensemble des exigences d'une prestation.
 *
 * Chaque aptitude doit être de l'organisation active ; un niveau minimal
 * n'est admis que pour une aptitude à niveaux (entre 1 et son maximum), une
 * valeur minimale que pour une aptitude mesurée. Les aptitudes sont
 * verrouillées : une suppression concurrente ne passe pas entre le contrôle
 * et l'écriture. Audit `service.requirements_synced`, avant et après.
 *
 * @phpstan-type Input array{qualificationId: string, minLevel?: int|null, minValue?: int|float|string|null}
 */
final readonly class SyncServiceRequirements
{
    public function __construct(private WriteAuditLog $audit) {}

    /** @param  list<Input>  $requirements */
    public function execute(Service $service, array $requirements, AuditContext $context): Service
    {
        return DB::transaction(function () use ($service, $requirements, $context): Service {
            $service = Service::whereKey($service->id)->lockForUpdate()->firstOrFail();
            $qualifications = Qualification::inOrganization($context->organizationId)
                ->whereIn('id', array_column($requirements, 'qualificationId'))
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');

            $rows = $this->rows($requirements, $qualifications->all());
            $before = $this->snapshot($service);

            ServiceRequirement::where('service_id', $service->id)->delete();
            foreach ($rows as $row) {
                ServiceRequirement::create(['organization_id' => $context->organizationId, 'service_id' => $service->id, ...$row]);
            }

            $this->audit->execute(
                $context->organizationId,
                $context->user,
                'service.requirements_synced',
                $service,
                ['requirements' => $before],
                ['requirements' => $this->snapshot($service)],
                null,
                $context->ipAddress,
            );

            return $service->load('requirements.qualification');
        });
    }

    /**
     * Les lignes à écrire, ou toutes les erreurs ensemble.
     *
     * @param  list<Input>  $requirements
     * @param  array<string, Qualification>  $qualifications
     * @return list<array{qualification_id: string, min_level: int|null, min_value: int|float|string|null}>
     */
    private function rows(array $requirements, array $qualifications): array
    {
        $rows = [];
        $errors = [];

        foreach ($requirements as $index => $requirement) {
            $qualification = $qualifications[$requirement['qualificationId']] ?? null;
            $minLevel = isset($requirement['minLevel']) ? (int) $requirement['minLevel'] : null;
            $minValue = $requirement['minValue'] ?? null;
            $prefix = "requirements.{$index}";

            if ($qualification === null) {
                $errors["{$prefix}.qualificationId"] = ['Cette aptitude n’appartient pas à l’organisation active.'];

                continue;
            }

            $max = $qualification->max_level;
            if ($minLevel !== null && $max === null) {
                $errors["{$prefix}.minLevel"] = ['Cette aptitude n’a pas de niveau.'];
            } elseif ($minLevel !== null && $minLevel > $max) {
                $errors["{$prefix}.minLevel"] = ["Le niveau doit être compris entre 1 et {$max}."];
            }

            if ($minValue !== null && $qualification->value_unit_id === null) {
                $errors["{$prefix}.minValue"] = ['Cette aptitude n’a pas de valeur.'];
            }

            $rows[] = ['qualification_id' => $qualification->id, 'min_level' => $minLevel, 'min_value' => $minValue];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        return $rows;
    }

    /** @return list<array{qualificationId: string, minLevel: int|null, minValue: string|null}> */
    private function snapshot(Service $service): array
    {
        return ServiceRequirement::where('service_id', $service->id)->orderBy('qualification_id')->get()
            ->map(static fn (ServiceRequirement $requirement): array => [
                'qualificationId' => $requirement->qualification_id,
                'minLevel' => $requirement->min_level,
                'minValue' => $requirement->min_value,
            ])->all();
    }
}
