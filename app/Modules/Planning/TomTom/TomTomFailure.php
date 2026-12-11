<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

use RuntimeException;

/**
 * Échec typé d'un appel TomTom. Le message ne contient jamais la clé ni l'URL complète.
 *
 * - `unavailable` : réseau, délai, 5xx, 596 — après réessais ;
 * - `quota_exceeded` : 429 persistant, ou 403 de quota ;
 * - `invalid_key` : clé absente, refusée (401/403) ;
 * - `no_route` : NO_ROUTE_FOUND, MAP_MATCHING_FAILURE ;
 * - `bad_request` : 400 et autres refus définitifs.
 */
final class TomTomFailure extends RuntimeException
{
    public const string UNAVAILABLE = 'unavailable';

    public const string QUOTA_EXCEEDED = 'quota_exceeded';

    public const string INVALID_KEY = 'invalid_key';

    public const string NO_ROUTE = 'no_route';

    public const string BAD_REQUEST = 'bad_request';

    private function __construct(public readonly string $reason, string $message, public readonly ?int $status = null)
    {
        parent::__construct($message);
    }

    public static function unavailable(string $detail, ?int $status = null): self
    {
        return new self(self::UNAVAILABLE, 'TomTom indisponible : '.$detail, $status);
    }

    public static function quotaExceeded(int $status): self
    {
        return new self(self::QUOTA_EXCEEDED, 'Quota TomTom dépassé.', $status);
    }

    public static function invalidKey(?int $status = null): self
    {
        return new self(self::INVALID_KEY, 'Clé TomTom absente ou refusée.', $status);
    }

    public static function noRoute(string $code): self
    {
        return new self(self::NO_ROUTE, 'Aucun itinéraire TomTom ('.$code.').', 400);
    }

    public static function badRequest(int $status, string $code): self
    {
        return new self(self::BAD_REQUEST, 'Requête TomTom refusée ('.$code.').', $status);
    }
}
