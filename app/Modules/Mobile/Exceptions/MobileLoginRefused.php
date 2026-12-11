<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Exceptions;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/**
 * Un refus de connexion mobile lisible par l'application : un code stable,
 * un message neutre, et, pour un compte à plusieurs organisations, la liste
 * dans laquelle choisir.
 */
final class MobileLoginRefused extends RuntimeException
{
    /**
     * @param  array<string, mixed>  $extra
     */
    private function __construct(public readonly string $reason, private readonly int $status, string $message, private readonly array $extra = [])
    {
        parent::__construct($message);
    }

    public static function denied(): self
    {
        return new self('mobile_access_denied', 403, 'Ce compte n’a pas accès à l’application.');
    }

    public static function nothingAssigned(): self
    {
        return new self('mobile_nothing_assigned', 403, 'Aucun dépôt ni aucune tournée ne vous est affecté : contactez votre responsable.');
    }

    public static function deviceLimit(int $limit): self
    {
        return new self('device_limit_reached', 403, sprintf('Ce compte utilise déjà %d appareils : demandez à votre responsable d’en révoquer un (fiche du membre, au back-office).', $limit));
    }

    /**
     * @param  list<array{id: string, name: string}>  $organizations
     */
    public static function chooseOrganization(array $organizations): self
    {
        return new self('organization_selection_required', 409, 'Choisissez l’organisation pour laquelle vous travaillez.', ['organizations' => $organizations]);
    }

    public function render(): JsonResponse
    {
        return response()->json(['message' => $this->getMessage(), 'code' => $this->reason, ...$this->extra], $this->status);
    }
}
