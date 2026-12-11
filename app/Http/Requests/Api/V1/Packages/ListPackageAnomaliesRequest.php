<?php

declare(strict_types=1);

namespace App\Http\Requests\Api\V1\Packages;

use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Shared\Http\Requests\ListRequest;
use Illuminate\Validation\Rule;

/**
 * La liste des anomalies : `search` (code-barres, référence, numéro de commande), statut,
 * type, source, dépôt, tournée, période d'ouverture (jours de l'organisation).
 */
class ListPackageAnomaliesRequest extends ListRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return array_merge(parent::rules(), [
            'status' => ['sometimes', 'string', Rule::in(AnomalyCodes::statuses())],
            'type' => ['sometimes', 'string', Rule::in(AnomalyCodes::types())],
            'source' => ['sometimes', 'string', Rule::in([PackageAnomaly::SOURCE_TOUR_RETURN, PackageAnomaly::SOURCE_MANUAL, PackageAnomaly::SOURCE_RECEPTION])],
            'depotId' => ['sometimes', 'ulid'],
            'tourId' => ['sometimes', 'ulid'],
            'from' => ['sometimes', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);
    }
}
