<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

/**
 * La réponse du serveur à une opération : acceptée (avec la nouvelle version
 * de l'entité), rejetée définitivement (code stable, message lisible), ou en
 * conflit (l'état serveur, pour que l'appareil le montre au lieu d'écraser).
 */
final readonly class OperationResult
{
    public const string ACCEPTED = 'accepted';

    public const string REJECTED = 'rejected';

    public const string CONFLICT = 'conflict';

    /**
     * @param  array<string, mixed>  $payload
     */
    private function __construct(public string $result, public array $payload, public ?int $version = null) {}

    /**
     * @param  array<string, mixed>  $data
     */
    public static function accepted(array $data = [], ?int $version = null): self
    {
        return new self(self::ACCEPTED, ['data' => $data, 'version' => $version], $version);
    }

    /**
     * @param  array<string, mixed>  $errors
     */
    public static function rejected(string $code, string $message, array $errors = []): self
    {
        return new self(self::REJECTED, ['code' => $code, 'message' => $message, ...($errors === [] ? [] : ['errors' => $errors])]);
    }

    /**
     * @param  array<string, mixed>  $current
     */
    public static function conflict(array $current, string $message = 'Cette donnée a changé sur le serveur.'): self
    {
        return new self(self::CONFLICT, ['code' => 'conflict', 'message' => $message, 'current' => $current]);
    }

    /** Ordre fixe des clés d'une réponse : le journal JSON les réordonne. */
    private const array KEYS = ['operationId', 'result', 'code', 'message', 'data', 'version', 'current', 'errors'];

    /**
     * @return array<string, mixed>
     */
    public function toResponse(string $operationId): array
    {
        return self::canonical(['operationId' => $operationId, 'result' => $this->result, ...array_filter($this->payload, static fn ($value): bool => $value !== null)]);
    }

    /**
     * @param  array<string, mixed>  $response
     * @return array<string, mixed>
     */
    public static function canonical(array $response): array
    {
        return array_replace(array_intersect_key(array_flip(self::KEYS), $response), $response);
    }
}
