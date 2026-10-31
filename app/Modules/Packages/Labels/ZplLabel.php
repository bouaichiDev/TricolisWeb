<?php

declare(strict_types=1);

namespace App\Modules\Packages\Labels;

/**
 * L'étiquette d'un colis en ZPL (imprimantes thermiques Zebra, 100 × 150 mm à
 * 203 dpi) : l'imprimante dessine elle-même le Code 128 (`^BC`). Chaque champ
 * passe par `^FH` : `^`, `~` et `_` y sont échappés, un texte ne peut pas
 * injecter de commande. `^CI28` : texte en UTF-8.
 */
final class ZplLabel
{
    /**
     * @param  array<string, mixed>  $row  la ligne colis servie à l'application (`PackageRows::package`)
     */
    public function render(array $row): string
    {
        $lines = [
            '^XA', '^CI28', '^PW812', '^LL1218',
            '^FO40,40^A0N,48,48'.self::field(PackageLabel::customer($row)),
            '^FO40,110^A0N,32,32'.self::field(PackageLabel::order($row)),
            '^FO40,160^A0N,32,32'.self::field(PackageLabel::reception($row)),
            '^FO40,240^BY3^BCN,200,Y,N,N'.self::field((string) $row['barcode']),
            '^FO40,520^A0N,32,32'.self::field(PackageLabel::reference($row)),
            '^FO40,580^A0N,64,64'.self::field(PackageLabel::location($row)),
            '^XZ',
        ];

        return implode("\n", $lines)."\n";
    }

    private static function field(string $text): string
    {
        return '^FH_^FD'.strtr($text, ['_' => '_5F', '^' => '_5E', '~' => '_7E']).'^FS';
    }
}
