<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Packages;

use App\Http\Controllers\Controller;
use App\Modules\Packages\Models\PackageBarcode;
use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Historique des impressions d'étiquettes d'un sujet (colis, colis sans fiche, palette, emplacement), au back-office,
 * dans l'organisation active ; lecture avec les colis (`packages.view`).
 */
class LabelPrintController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $organizationId = $this->requireOrganizationId();
        $this->authorize('viewAny', [PackageBarcode::class, $organizationId]);
        $data = $request->validate(['subjectType' => ['required', 'string', 'in:package,provisional,pallet,location'], 'subjectId' => ['required', 'string', 'ulid']]);

        $rows = DB::table('label_prints as print')->leftJoin('users as user', 'user.id', '=', 'print.printed_by')
            ->where('print.organization_id', $organizationId)->where('print.subject_type', $data['subjectType'])->where('print.subject_id', mb_strtoupper($data['subjectId']))
            ->orderByDesc('print.printed_at')->orderByDesc('print.id')->limit(100)
            ->get(['print.id', 'print.code', 'print.format', 'print.reason', 'print.destination', 'print.outcome', 'print.error', 'print.printed_at', 'user.first_name', 'user.last_name']);

        return ApiResponse::ok($rows->map(static fn (object $row): array => [
            'id' => $row->id, 'code' => $row->code, 'format' => $row->format, 'reason' => $row->reason, 'destination' => $row->destination,
            'outcome' => $row->outcome, 'error' => $row->error, 'printedAt' => $row->printed_at, 'printedBy' => trim(($row->first_name ?? '').' '.($row->last_name ?? '')) ?: null,
        ])->values());
    }
}
