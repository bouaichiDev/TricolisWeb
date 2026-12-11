<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Addresses;

use App\Http\Controllers\Api\V1\Concerns\RendersPlanningFailures;
use App\Http\Controllers\Controller;
use App\Modules\Addresses\Models\Address;
use App\Modules\Planning\Services\AddressValidation;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;

class AddressValidationController extends Controller
{
    use RendersPlanningFailures;

    /**
     * Vérifier une adresse auprès du géocodeur : point trouvé et score de correspondance.
     *
     * Permission requise : `addresses.view`. **Ne modifie pas l'adresse** : la
     * correction reste un geste de l'utilisateur.
     */
    public function __invoke(Address $address, AddressValidation $validation): JsonResponse
    {
        $this->authorize('view', $address);

        try {
            return ApiResponse::ok($validation->validate($address, $this->requireOrganizationId()));
        } catch (TomTomFailure $failure) {
            return $this->tomtomFailure($failure);
        }
    }
}
