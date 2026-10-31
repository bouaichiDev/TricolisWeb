<?php

declare(strict_types=1);

namespace App\Modules\Packages\Labels;

/**
 * L'étiquette d'un colis en ZPL (imprimantes thermiques Zebra, 100 × 150 mm à
 * 203 dpi) : l'imprimante dessine elle-même le Code 128 (`^BC`). Chaque champ
 * passe par `^FH` : `^`, `~` et `_` y sont échappés, un texte ne peut pas
 * injecter de commande ; dans le code-barres, `>` (invocation de sous-jeu)
 * s'écrit `><`. La largeur de module (`^BY`, 1 à 3 points) suit la longueur du
 * code pour qu'il tienne dans la largeur utile. `^CI28` : texte en UTF-8.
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
            '^FO40,240^BY'.self::module((string) $row['barcode']).'^BCN,200,Y,N,N'.self::field(str_replace('>', '><', (string) $row['barcode'])),
            '^FO40,520^A0N,32,32'.self::field(PackageLabel::reference($row)),
            '^FO40,580^A0N,64,64'.self::field(PackageLabel::location($row)),
            '^XZ',
        ];

        return implode("\n", $lines)."\n";
    }

    /** Points par module : 732 points utiles (812 moins les marges), 11 modules par caractère, départ, contrôle et arrêt en sus. */
    private static function module(string $code): int
    {
        return max(1, min(3, intdiv(732, 11 * (strlen($code) + 3) + 13)));
    }

    private static function field(string $text): string
    {
        return '^FH_^FD'.strtr($text, ['_' => '_5F', '^' => '_5E', '~' => '_7E']).'^FS';
    }
}
