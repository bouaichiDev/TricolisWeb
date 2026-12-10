<?php

declare(strict_types=1);

namespace App\Modules\Resources\Support;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Validation\ValidationException;

/**
 * Période de validité au jour près, bornes incluses. `null` = sans limite.
 */
final readonly class ValidityPeriod
{
    private function __construct(
        public ?CarbonImmutable $from,
        public ?CarbonImmutable $to,
    ) {}

    public static function fromNullable(?string $from, ?string $to): self
    {
        $start = $from === null || $from === '' ? null : CarbonImmutable::parse($from)->startOfDay();
        $end = $to === null || $to === '' ? null : CarbonImmutable::parse($to)->startOfDay();

        if ($start !== null && $end !== null && $end->lt($start)) {
            throw ValidationException::withMessages([
                'validTo' => ['La date de fin doit suivre la date de début.'],
            ]);
        }

        return new self($start, $end);
    }

    public function covers(CarbonInterface $date): bool
    {
        $day = CarbonImmutable::instance($date)->startOfDay();

        return ($this->from === null || $day->gte($this->from))
            && ($this->to === null || $day->lte($this->to));
    }

    public function overlaps(self $other): bool
    {
        return ($this->from === null || $other->to === null || $this->from->lte($other->to))
            && ($other->from === null || $this->to === null || $other->from->lte($this->to));
    }
}
