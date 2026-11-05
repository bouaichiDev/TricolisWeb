<?php

declare(strict_types=1);

namespace App\Modules\Tours\Services;

use App\Modules\Drivers\Models\DriverActivity;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Tours\Models\Tour;
use App\Modules\Tours\Models\TourReturn;
use App\Modules\Tours\Models\TourReturnLine;
use Illuminate\Database\Eloquent\Builder;

/**
 * Ce qui reste anormal au moment de clôturer une tournée, calculé sur le serveur
 * à l'application de l'opération. Rien ne bloque ici (les arrêts ouverts, seuls
 * bloquants, sont vus par `CompleteDriverTour`) ; chaque anomalie se justifie :
 *
 * - `on_truck` : colis chargé sans issue, encore dans le camion ; il se décharge après. Un colis resté
 *   chez le chauffeur précédent n'y est pas : le chauffeur courant n'en répond pas (`TruckCustody`) ;
 * - `refused` : colis refusé ou non livré, encore dans le camion ; même chose ;
 * - `return_not_submitted` : le chauffeur n'a pas déclaré la fin du déchargement,
 *   alors qu'il reste des colis ou qu'un retour est commencé, autrement que par les seules
 *   restitutions d'un ancien chauffeur (`TourDeparture::restitutionsOnly`) ; il le peut encore ;
 * - `open_services` : service sans issue. Pas bloquant : son statut ne dépend pas
 *   des colis, un arrêt passé n'en pose aucune, et le référentiel peut ne déclarer
 *   aucune transition (clôture impossible pour de bon) ;
 * - `open_activities` : activité ouverte liée à la tournée (fait du chauffeur,
 *   jamais fermée pour lui) ;
 * - `missing` : colis non retrouvé d'un retour clos ; ne se résout pas au chauffeur.
 *
 * Les colis sont nommés par code-barres, les services par numéro.
 */
final class TourCompletionAnomalies
{
    /** @var array<string, string> */
    private const array LABELS = [
        'on_truck' => 'colis encore dans le camion', 'refused' => 'colis refusés ou non livrés encore dans le camion',
        'return_not_submitted' => 'fin du déchargement non déclarée pour', 'open_services' => 'services sans issue',
        'open_activities' => 'activités ouvertes', 'missing' => 'colis non retrouvés au retour',
    ];

    /**
     * @return array<string, list<string>> par type, seulement ceux qui ont une anomalie
     */
    public static function of(Tour $tour): array
    {
        $return = TourReturn::where('tour_id', $tour->id)->first();
        $returnable = array_values((array) config('mobile.returns.returnable'));
        $missing = self::missing($return, $returnable);
        $refusedCodes = array_diff((array) config('mobile.driver.delivery.outcomes'), [(string) config('mobile.driver.delivery.delivered')]);
        [$refused, $loaded] = TruckCustody::withDriver(TruckLines::onBoard($tour, $returnable), $tour)->reject(static fn (OrderServicePackage $line): bool => isset($missing[$line->id]))
            ->partition(static fn (OrderServicePackage $line): bool => in_array($line->status, $refusedCodes, true));
        $started = $return !== null && ! TourDeparture::restitutionsOnly($tour, $return);
        $unsubmitted = $return?->submitted_at === null && $return?->reconciled_at === null && ($started || $refused->isNotEmpty() || $loaded->isNotEmpty());

        return array_filter([
            'on_truck' => self::names($loaded->map(self::barcode(...))->all()),
            'refused' => self::names($refused->map(self::barcode(...))->all()),
            'return_not_submitted' => $unsubmitted ? [(string) $tour->tour_number] : [],
            'open_services' => self::openServices($tour),
            'open_activities' => self::names(DriverActivity::where('tour_id', $tour->id)->whereNull('ended_at')->pluck('activity_type')->all()),
            'missing' => self::names(array_values($missing)),
        ], static fn (array $names): bool => $names !== []);
    }

    /**
     * Ce qu'un chauffeur peut lire dans un refus.
     *
     * @param  array<string, list<string>>  $anomalies
     */
    public static function describe(array $anomalies): string
    {
        return collect($anomalies)->map(static fn (array $names, string $type): string => (self::LABELS[$type] ?? $type).' ('.implode(', ', $names).')')->implode(' ; ');
    }

    /**
     * Ligne de retour sans confirmation d'un retour clos, colis pas revenu depuis.
     *
     * @param  list<string>  $returnable
     * @return array<string, string> ligne => code-barres
     */
    private static function missing(?TourReturn $return, array $returnable): array
    {
        if ($return?->reconciled_at === null) {
            return [];
        }

        return $return->lines()->with('orderServicePackage.package:id,barcode')->whereNull('confirmed_at')
            ->whereHas('orderServicePackage', static fn (Builder $line) => $line->whereIn('status', [...$returnable, (string) config('mobile.returns.unloaded')]))->get()
            ->mapWithKeys(static fn (TourReturnLine $line): array => [$line->order_service_package_id => self::barcode($line->orderServicePackage)])->all();
    }

    /**
     * @return list<string>
     */
    private static function openServices(Tour $tour): array
    {
        $done = [...(array) config('mobile.driver.service_final'), ...(array) config('mobile.driver.completion.settled_services')];

        return self::names(OrderService::whereHas('tourStopServices', static fn (Builder $planned) => $planned->where('is_active_assignment', true)
            ->whereHas('tourStop', static fn (Builder $stop) => $stop->where('tour_id', $tour->id)))->whereNotIn('status', $done)->get(['id', 'service_number'])
            ->map(static fn (OrderService $service): string => (string) ($service->service_number ?? $service->id))->all());
    }

    private static function barcode(?OrderServicePackage $line): string
    {
        return (string) ($line?->package?->barcode ?? $line?->id);
    }

    /**
     * @param  array<int|string, string>  $names
     * @return list<string>
     */
    private static function names(array $names): array
    {
        sort($names);

        return array_values(array_unique($names));
    }
}
