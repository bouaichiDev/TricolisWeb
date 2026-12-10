<?php

declare(strict_types=1);

namespace App\Modules\Resources\DTOs;

/**
 * Verdict du contrôle d'éligibilité : ce qui manque à la tournée, en codes
 * (`missing`) et en phrases prêtes pour l'erreur de validation (`messages`).
 *
 * @phpstan-type Missing array{qualificationCode: string, name: string, reason: 'absent'|'level'|'value'|'expired'}
 */
final readonly class EligibilityResult
{
    /** Libellé français de chaque motif, repris dans le message. */
    public const array REASON_LABELS = [
        'absent' => 'absent de la tournée',
        'level' => 'niveau insuffisant',
        'value' => 'capacité insuffisante',
        'expired' => 'expiré à cette date',
    ];

    /**
     * @param  list<Missing>  $missing
     * @param  list<string>  $messages
     */
    public function __construct(
        public bool $ok,
        public array $missing = [],
        public array $messages = [],
    ) {}

    public static function eligible(): self
    {
        return new self(true);
    }

    /**
     * Ce qui manque à une prestation, nommée par son numéro de prestation
     * (`order_services.service_number`).
     *
     * @param  list<Missing>  $missing
     */
    public static function forService(string $number, array $missing): self
    {
        if ($missing === []) {
            return self::eligible();
        }

        $messages = array_map(
            static fn (array $item): string => "Prestation {$number} : exige {$item['name']} (".self::REASON_LABELS[$item['reason']].').',
            $missing,
        );

        return new self(false, $missing, $messages);
    }

    /**
     * Réunit les verdicts de plusieurs prestations.
     *
     * @param  iterable<self>  $results
     */
    public static function combine(iterable $results): self
    {
        $missing = [];
        $messages = [];

        foreach ($results as $result) {
            array_push($missing, ...$result->missing);
            array_push($messages, ...$result->messages);
        }

        return $missing === [] ? self::eligible() : new self(false, $missing, $messages);
    }
}
