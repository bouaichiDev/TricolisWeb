<?php

declare(strict_types=1);

namespace App\Modules\Packages\Labels;

use Barryvdh\DomPDF\Facade\Pdf;

/**
 * L'étiquette d'un colis en PDF (100 × 150 mm), imprimée par le service
 * d'impression du téléphone : client, commande, réception, code-barres
 * Code 128 dessiné en barres, référence, emplacement. Les textes de
 * l'étiquette sont partagés avec la ZPL.
 */
final class PackageLabel
{
    /** 100 × 150 mm, en points. */
    private const array PAPER = [0, 0, 283.46, 425.2];

    /** Largeur utile du code-barres, en millimètres, et module maximal. */
    private const float BARCODE_WIDTH = 84.0;

    private const float MAX_MODULE = 0.5;

    /**
     * @param  array<string, mixed>  $row  la ligne colis servie à l'application (`PackageRows::package`)
     */
    public function pdf(array $row): string
    {
        $modules = Code128::modules((string) $row['barcode']);
        $module = min(self::MAX_MODULE, self::BARCODE_WIDTH / strlen($modules));
        $bars = [];
        preg_match_all('/1+/', $modules, $runs, PREG_OFFSET_CAPTURE);
        foreach ($runs[0] as [$run, $offset]) {
            $bars[] = ['left' => round($offset * $module, 3), 'width' => round(strlen($run) * $module, 3)];
        }

        return Pdf::loadView('labels.package', [
            'customer' => self::customer($row), 'order' => self::order($row), 'reception' => self::reception($row),
            'barcode' => (string) $row['barcode'], 'bars' => $bars, 'reference' => self::reference($row), 'location' => self::location($row),
        ])->setPaper(self::PAPER)->output();
    }

    /**
     * @param  array<string, mixed>  $row
     */
    public static function customer(array $row): string
    {
        return (string) ($row['order']['customer']['name'] ?? $row['order']['customer']['code'] ?? '');
    }

    /**
     * @param  array<string, mixed>  $row
     */
    public static function order(array $row): string
    {
        return 'Commande '.($row['order']['number'] ?? '—');
    }

    /**
     * @param  array<string, mixed>  $row
     */
    public static function reception(array $row): string
    {
        return isset($row['reception']['displayNumber']) ? 'Réception '.$row['reception']['displayNumber'] : '';
    }

    /**
     * @param  array<string, mixed>  $row
     */
    public static function reference(array $row): string
    {
        return trim(($row['reference'] ?? '').' '.mb_substr((string) ($row['description'] ?? ''), 0, 60));
    }

    /**
     * @param  array<string, mixed>  $row
     */
    public static function location(array $row): string
    {
        return isset($row['locationCode']) ? 'Emplacement '.$row['locationCode'] : 'Non rangé';
    }
}
