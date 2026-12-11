<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Modules\Audit\Actions\WriteAuditLog;
use App\Modules\Organizations\Models\Organization;
use App\Modules\Retention\Models\RetentionHold;
use App\Modules\Retention\Services\RetentionHoldTargets;
use Illuminate\Console\Command;

/**
 * Poser ou lever un gel de rétention : `tricolis:retention-hold <organisation> tour <id> --by=<adresse> --reason="Litige"`, ou
 * `--release`, à motif lui aussi. Tant qu'il tient, la rétention ne touche à rien de ce qui concerne cette entité (`RetentionHoldScope`).
 * L'entité doit exister dans l'organisation, l'auteur en être membre. Audité sous son compte ; les motifs restent dans la table, seuls
 * le type et l'identifiant vont à l'audit.
 */
class RetentionHoldCommand extends Command
{
    protected $signature = 'tricolis:retention-hold {organization} {type} {id} {--by= : Adresse ou identifiant du membre qui agit, obligatoire} {--reason= : Motif, obligatoire} {--release : Lever le gel}';

    protected $description = 'Pose ou lève un gel de rétention sur une entité';

    public function handle(WriteAuditLog $audit): int
    {
        $organization = Organization::find($this->argument('organization'));
        $type = (string) $this->argument('type');
        $id = (string) $this->argument('id');
        $reason = trim((string) $this->option('reason'));

        if ($organization === null || ! in_array($type, RetentionHoldTargets::TYPES, true)) {
            return $this->refuse('Organisation inconnue, ou type non pris en charge : '.implode(', ', RetentionHoldTargets::TYPES));
        }
        $author = RetentionHoldTargets::author($organization->id, (string) $this->option('by'));
        if ($author === null) {
            return $this->refuse('Indiquez qui agit (--by) : un membre de cette organisation.');
        }
        if ($reason === '') {
            return $this->refuse('Le motif est obligatoire (--reason).');
        }
        $active = RetentionHold::where('organization_id', $organization->id)->where('entity_type', $type)->where('entity_id', $id)->whereNull('released_at')->first();

        if ($this->option('release')) {
            if ($active !== null) {
                $active->update(['released_at' => now(), 'released_by' => $author->id, 'release_reason' => $reason]);
                $audit->execute($organization->id, $author, 'retention_hold.released', $organization, null, ['entityType' => $type, 'entityId' => $id]);
            }
            $this->info($active === null ? 'Aucun gel à lever.' : 'Gel levé.');

            return self::SUCCESS;
        }
        if ($active === null) {
            if (! RetentionHoldTargets::exists($organization->id, $type, $id)) {
                return $this->refuse('Cette entité n’existe pas dans cette organisation : aucun gel posé.');
            }
            RetentionHold::create(['organization_id' => $organization->id, 'entity_type' => $type, 'entity_id' => $id, 'reason' => $reason, 'placed_by' => $author->id]);
            $audit->execute($organization->id, $author, 'retention_hold.placed', $organization, null, ['entityType' => $type, 'entityId' => $id]);
        }
        $this->info($active === null ? 'Gel posé.' : 'Déjà gelé.');

        return self::SUCCESS;
    }

    private function refuse(string $message): int
    {
        $this->error($message);

        return self::FAILURE;
    }
}
