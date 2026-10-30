<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync;

use Illuminate\Contracts\Container\Container;

/**
 * Les types d'opérations que le serveur sait appliquer, déclarés dans
 * `config/mobile.php` (`operations`). Chaque phase y ajoute les siens ; un
 * type absent est rejeté `unknown_type`, jamais deviné.
 */
final class OperationRegistry
{
    /** @var array<string, OperationHandler>|null */
    private ?array $handlers = null;

    public function __construct(private readonly Container $container) {}

    public function find(string $type): ?OperationHandler
    {
        return $this->handlers()[$type] ?? null;
    }

    /**
     * @return array<string, OperationHandler>
     */
    private function handlers(): array
    {
        if ($this->handlers !== null) {
            return $this->handlers;
        }

        $this->handlers = [];

        foreach ((array) config('mobile.operations', []) as $class) {
            /** @var OperationHandler $handler */
            $handler = $this->container->make($class);
            $this->handlers[$handler->type()] = $handler;
        }

        return $this->handlers;
    }
}
