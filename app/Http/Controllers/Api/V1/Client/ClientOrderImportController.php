<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Client;

use App\Http\Controllers\Controller;
use App\Modules\Customers\Services\CustomerDefaultAgency;
use App\Modules\Integrations\DTOs\ImportOutcome;
use App\Modules\Integrations\DTOs\ImportRun;
use App\Modules\Integrations\Exceptions\PermanentIntegrationFailure;
use App\Modules\Integrations\Models\CustomerImportConfiguration;
use App\Modules\Integrations\Services\CustomerApiContext;
use App\Modules\Integrations\Services\Import\ImportPipeline;
use App\Modules\Integrations\Services\Import\ImportRunAudit;
use App\Modules\Integrations\Services\Sources\ImportSourceKind;
use App\Modules\Integrations\Services\Sources\IntegrationActor;
use App\Modules\Integrations\Services\Validation\ImportValidationRules;
use App\Modules\Orders\Enums\OrderSource;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ClientOrderImportController extends Controller
{
    public function store(Request $request, CustomerApiContext $context, IntegrationActor $actors, CustomerDefaultAgency $agencies, ImportPipeline $pipeline, ImportRunAudit $audit): JsonResponse
    {
        $input = $request->validate([
            'configurationId' => ['required', 'ulid'],
            'order' => ['required', 'array'],
        ]);
        $configuration = CustomerImportConfiguration::query()
            ->where('customer_id', $context->customerId())
            ->where('source_type', ImportSourceKind::REST_PUSH)
            ->where('is_active', true)
            ->with('customer')
            ->findOrFail($input['configurationId']);

        $actorId = $configuration->validation_rules[ImportValidationRules::PUSH_ACTOR] ?? null;
        try {
            $actor = $actors->resolve($context->organizationId(), is_string($actorId) ? $actorId : null, null);
        } catch (PermanentIntegrationFailure) {
            return ApiResponse::error('Le compte d’exécution de cet import doit être configuré par le transporteur.', 409);
        }

        if (blank($configuration->mapping)) {
            return ApiResponse::error('La correspondance de cet import doit être configurée par le transporteur.', 409);
        }

        $run = new ImportRun(
            $configuration, $context->organizationId(), $actor, $agencies->for($configuration->customer),
            null, OrderSource::REST_API, 'skip', true, $request, ImportRun::PUSH,
        );
        $summary = $pipeline->run($run, [$input['order']]);
        $audit->record($run, $summary, ['apiConfigurationId' => $context->configuration()?->id]);
        $outcome = $summary->outcomes[0] ?? null;

        return match ($outcome?->status) {
            ImportOutcome::CREATED => ApiResponse::created($outcome->toArray()),
            ImportOutcome::SKIPPED_DUPLICATE => ApiResponse::ok($outcome->toArray()),
            ImportOutcome::FAILED => ApiResponse::error('L’import a échoué. Réessayez avec la même référence.', 503),
            default => ApiResponse::error('La commande est invalide.', 422, $outcome?->errors ?? []),
        };
    }
}
