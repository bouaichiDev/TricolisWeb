<?php

declare(strict_types=1);

namespace App\Modules\PackageAnomalies\Actions;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\PackageAnomalies\Models\PackageAnomaly;
use App\Modules\PackageAnomalies\Models\PackageAnomalyNote;
use App\Modules\PackageAnomalies\Services\AnomalyTransitions;
use App\Modules\PackageAnomalies\Support\AnomalyCodes;
use App\Shared\Support\AuditContext;
use Illuminate\Support\Facades\DB;

/**
 * Une note d'enquête. La première ouvre l'enquête (ouverte → en enquête) : c'est ce
 * passage qui rend une régularisation possible, une décision de stock ne se prend pas
 * sans trace de recherche. Une anomalie résolue ne prend plus de note.
 */
final readonly class AddPackageAnomalyNote
{
    public function __construct(private AnomalyTransitions $transitions, private WriteAuditLog $audit) {}

    public function execute(PackageAnomaly $anomaly, string $note, ?int $version, AuditContext $context): PackageAnomaly
    {
        return DB::transaction(function () use ($anomaly, $note, $version, $context): PackageAnomaly {
            $locked = $this->transitions->lock($anomaly, $version);
            $note = trim($note);

            $row = PackageAnomalyNote::create(['package_anomaly_id' => $locked->id, 'author_id' => $context->user?->id, 'note' => $note, 'created_at' => now()]);
            $this->audit->execute($context->organizationId, $context->user, 'package_anomaly.note_added', $locked, null,
                ['noteId' => $row->id, 'note' => $note], null, $context->ipAddress);

            if ($locked->status === AnomalyCodes::open()) {
                return $this->transitions->apply($locked, AnomalyCodes::investigating(), 'investigating', [], [], $context);
            }
            $locked->forceFill(['version' => $locked->version + 1])->save();

            return $locked;
        });
    }
}
