<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Config;
use Symfony\Component\HttpFoundation\Response;

/**
 * La version du protocole parlé par l'appareil, sur chaque route de
 * synchronisation et avant toute lecture de ce qu'il envoie : un 422 vaudrait
 * refus du lot, et l'appareil perdrait sa file pour une simple question de version.
 *
 * - entre `mobile.protocol_min` et `mobile.protocol` : servi ;
 * - plus ancien : 426 `upgrade_required`, l'appareil arrête et garde sa file ;
 * - plus récent que le serveur (application mise à jour avant lui) : 400
 *   `protocol_unsupported`, une erreur temporaire qui garde sa file elle aussi.
 *
 * Un appareil qui ne dit pas sa version parle le protocole 1 : seul celui-là
 * omettait le champ, sur les lectures et les médias.
 */
final class EnsureMobileProtocol
{
    private const int UNNAMED = 1;

    public function handle(Request $request, Closure $next): Response
    {
        $said = $request->input('protocol');
        $protocol = is_numeric($said) ? (int) $said : self::UNNAMED;
        $minimum = Config::integer('mobile.protocol_min', 1);
        $current = Config::integer('mobile.protocol', 1);

        if ($protocol < $minimum) {
            return new JsonResponse(
                ['message' => 'Mettez à jour l’application pour continuer : vos opérations en attente sont gardées.', 'code' => 'upgrade_required', 'minProtocol' => $minimum],
                Response::HTTP_UPGRADE_REQUIRED,
            );
        }

        if ($protocol > $current) {
            return new JsonResponse(
                ['message' => 'Le serveur ne connaît pas encore cette version de l’application : réessayez plus tard.', 'code' => 'protocol_unsupported', 'maxProtocol' => $current],
                Response::HTTP_BAD_REQUEST,
            );
        }

        return $next($request);
    }
}
