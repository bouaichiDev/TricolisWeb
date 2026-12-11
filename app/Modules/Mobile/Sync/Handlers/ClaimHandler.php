<?php

declare(strict_types=1);

namespace App\Modules\Mobile\Sync\Handlers;

use App\Modules\Claims\Actions\CreateClaimAction;
use App\Modules\Claims\DTOs\CreateClaimData;
use App\Modules\Claims\Models\Claim;
use App\Modules\Mobile\Actions\LinkMobileMedia;
use App\Modules\Mobile\Services\CurrentMobileContext;
use App\Modules\Mobile\Sync\OperationHandler;
use App\Modules\Mobile\Sync\OperationResult;
use App\Modules\Mobile\Sync\TourLines;
use App\Modules\Orders\Models\OrderService;
use App\Modules\Orders\Models\OrderServicePackage;
use App\Modules\Statuses\Services\DefaultStatuses;
use App\Modules\Tours\Services\ServiceArticles;
use App\Shared\Database\MorphMap;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * `tour.claim.create` : une réclamation déclarée par le chauffeur sur un service
 * de sa tournée, par l'Action existante (`Claim` : commande, service, tournée) ;
 * l'article ou le colis concerné, s'il y en a un, doit être de ce service et se
 * lit dans le titre (borné à la colonne). Type parmi ceux configurés. Seule une
 * réclamation identique encore ouverte (même auteur, service, type, objet et
 * description : un double appui) n'est pas doublée, la réponse la rend ; une
 * autre description est une autre réclamation. Photos rattachées.
 */
final readonly class ClaimHandler implements OperationHandler
{
    public function __construct(private TourLines $lines, private CreateClaimAction $claims, private LinkMobileMedia $media, private DefaultStatuses $defaults) {}

    public function type(): string
    {
        return 'tour.claim.create';
    }

    public function apply(array $operation, CurrentMobileContext $context): OperationResult
    {
        $types = (array) config('mobile.driver.claim_types');
        $data = Validator::make((array) ($operation['payload'] ?? []), [
            'tourId' => ['required', 'string', 'ulid'], 'orderServiceId' => ['required', 'string', 'ulid'],
            'claimType' => ['required', 'string', 'in:'.implode(',', array_keys($types))], 'description' => ['required', 'string', 'max:2000'],
            'orderLineId' => ['nullable', 'string', 'ulid'], 'servicePackageId' => ['nullable', 'string', 'ulid'],
            'photoSha256s' => ['array', 'max:5'], 'photoSha256s.*' => ['string', 'size:64'],
        ])->validate();

        $tour = $this->lines->driverTour($context, $data['tourId'], $operation);
        $this->lines->serviceStop($tour, $data['orderServiceId']);
        $service = OrderService::with('order:id,customer_id')->findOrFail($data['orderServiceId']);
        if ($this->defaults->chosen(MorphMap::CLAIM) === null && DefaultStatuses::columnDefault('claims') === null) {
            throw ValidationException::withMessages(['claimType' => ['Aucun statut de réclamation n’est configuré : prévenez le back-office.']]);
        }
        $title = Str::limit($types[$data['claimType']].' — '.$this->subject($service, $data), 250);
        $audit = $context->auditContext();

        $claim = DB::transaction(function () use ($service, $tour, $data, $title, $audit): Claim {
            $existing = Claim::where('order_service_id', $service->id)->where('claim_type', $data['claimType'])->where('title', $title)
                ->where('description', $data['description'])->where('created_by', $audit->user?->id)->whereNull('closed_at')->lockForUpdate()->first();
            $claim = $existing ?? $this->claims->execute(new CreateClaimData(
                customerId: (string) $service->order?->customer_id, title: $title, claimType: $data['claimType'], orderId: $service->order_id,
                orderServiceId: $service->id, tourId: $tour->id, description: $data['description'],
            ), $audit, now()->toDateTimeString());
            foreach ($data['photoSha256s'] ?? [] as $sha) {
                $this->media->execute($claim, $sha, 'claim_photo', 'claim.photo_linked', $audit);
            }

            return $claim;
        });

        return OperationResult::accepted(['id' => $claim->id, 'title' => $claim->title, 'status' => $claim->status, 'orderServiceId' => $service->id]);
    }

    /**
     * L'objet de la réclamation : un article ou un colis du service, sinon le service.
     *
     * @param  array<string, mixed>  $data
     */
    private function subject(OrderService $service, array $data): string
    {
        if (isset($data['orderLineId'])) {
            $article = collect(ServiceArticles::of([$service->id])->get($service->id, []))->firstWhere('orderLineId', $data['orderLineId'])
                ?? throw ValidationException::withMessages(['orderLineId' => ['Cet article ne fait pas partie de la prestation.']]);

            return (string) ($article['name'] ?? $article['orderLineId']);
        }
        if (isset($data['servicePackageId'])) {
            $line = OrderServicePackage::with('package:id,barcode')->where('order_service_id', $service->id)->whereKey($data['servicePackageId'])->first()
                ?? throw ValidationException::withMessages(['servicePackageId' => ['Ce colis ne fait pas partie de la prestation.']]);

            return 'colis '.($line->package?->barcode ?? $line->id);
        }

        return 'service '.($service->service_number ?? $service->id);
    }
}
