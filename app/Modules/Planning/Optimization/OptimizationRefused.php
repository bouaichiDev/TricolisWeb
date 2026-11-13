<?php

declare(strict_types=1);

namespace App\Modules\Planning\Optimization;

use RuntimeException;

/** Proposition ou acceptation refusée, avec un code stable pour l'interface et un statut HTTP. */
final class OptimizationRefused extends RuntimeException
{
    public function __construct(public readonly string $reason, string $message, public readonly int $status)
    {
        parent::__construct($message);
    }

    public static function of(string $code, string $message, int $status = 422): self
    {
        return new self($code, $message, $status);
    }
}
