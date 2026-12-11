<?php

declare(strict_types=1);

namespace App\Modules\Planning\TomTom;

/**
 * Ce qu'il faut pour appeler TomTom au nom d'une organisation.
 *
 * La clé vient de la configuration de l'organisation (chiffrée) ou, à défaut,
 * du serveur (`services.tomtom.key`). `__debugInfo` la masque : un `dump()` ou
 * une trace d'exception ne doit pas la révéler.
 */
final readonly class TomTomAccount
{
    public function __construct(
        public string $organizationId,
        #[\SensitiveParameter] public string $key,
        public string $baseUrl,
        public int $timeoutSeconds,
        public string $travelMode,
        /** `organization` (ligne de configuration) ou `server` (clé du serveur). */
        public string $source,
    ) {}

    /** @return array<string, mixed> */
    public function __debugInfo(): array
    {
        return [
            'organizationId' => $this->organizationId,
            'key' => '***',
            'baseUrl' => $this->baseUrl,
            'source' => $this->source,
        ];
    }

    public function url(string $path): string
    {
        return rtrim($this->baseUrl, '/').'/'.ltrim($path, '/');
    }
}
