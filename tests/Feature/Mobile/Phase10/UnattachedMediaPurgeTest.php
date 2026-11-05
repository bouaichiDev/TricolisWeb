<?php

use App\Console\Commands\MobileMediaPurgeCommand;
use App\Modules\Audit\Models\AuditLog;
use App\Modules\Documents\Models\Document;
use App\Modules\Mobile\Actions\StoreMobileMedia;
use App\Shared\Database\MorphMap;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Un média envoyé dont aucune opération n'arrive reste sans rattachement : on le purge après N jours, avec une trace.
 * Jamais une preuve : rien de rattaché, rien de retypé, rien de cité, et pas tant qu'une file d'appareil peut encore le citer.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    $this->org = authOrganization();
    $this->document = function (int $ageDays, array $overrides = []): Document {
        $path = 'documents/'.$this->org->id.'/'.Str::random(12).'.jpg';
        Storage::disk('local')->put($path, 'photo');
        $document = Document::create([
            'organization_id' => $this->org->id, 'reference_number' => hash('sha256', Str::random()), 'document_type' => StoreMobileMedia::DOCUMENT_TYPE, 'status' => 'active',
            'file_name' => 'photo.jpg', 'storage_path' => $path, 'mime_type' => 'image/jpeg', 'size' => 5, 'created_by' => authUser()->id, ...$overrides,
        ]);
        DB::table('documents')->where('id', $document->id)->update(['created_at' => now()->subDays($ageDays)]);

        return $document;
    };
});

it('purge un média jamais rattaché après le délai, fichier compris, et laisse une trace par organisation', function (): void {
    $old = ($this->document)(31);
    $recent = ($this->document)(29);

    $this->artisan('tricolis:mobile-media-purge')->assertSuccessful();

    expect(Document::withTrashed()->find($old->id))->toBeNull()
        ->and(Storage::disk('local')->exists($old->storage_path))->toBeFalse()
        ->and(Document::find($recent->id))->not->toBeNull()
        ->and(Storage::disk('local')->exists($recent->storage_path))->toBeTrue();
    $audit = AuditLog::where('action', MobileMediaPurgeCommand::AUDIT_ACTION)->where('organization_id', $this->org->id)->sole();
    expect($audit->new_values)->toMatchArray(['purged' => 1, 'days' => 30, 'bytes' => 5]);
});

it('ne touche jamais une preuve : rattachée, retypée, citée par une preuve de livraison', function (): void {
    $linked = ($this->document)(90);
    $linked->links()->create(['entity_type' => MorphMap::ORGANIZATION, 'entity_id' => $this->org->id]);
    $typed = ($this->document)(90, ['document_type' => 'return_photo']);
    $cited = ($this->document)(90);
    DB::statement('SET FOREIGN_KEY_CHECKS=0');
    DB::table('proofs_of_delivery')->insert(['id' => (string) Str::ulid(), 'order_id' => (string) Str::ulid(), 'recipient_name' => 'Anne', 'photo_document_id' => $cited->id, 'delivered_at' => now()]);
    DB::statement('SET FOREIGN_KEY_CHECKS=1');

    $this->artisan('tricolis:mobile-media-purge')->assertSuccessful();

    foreach ([$linked, $typed, $cited] as $document) {
        expect(Document::find($document->id))->not->toBeNull()
            ->and(Storage::disk('local')->exists($document->storage_path))->toBeTrue();
    }
});

it('en simulation, n’écrit rien', function (): void {
    $old = ($this->document)(31);

    $this->artisan('tricolis:mobile-media-purge --dry-run')->assertSuccessful();

    expect(Document::find($old->id))->not->toBeNull()
        ->and(Storage::disk('local')->exists($old->storage_path))->toBeTrue()
        ->and(AuditLog::where('action', MobileMediaPurgeCommand::AUDIT_ACTION)->count())->toBe(0);
});

it('refuse un délai plus court que ce qu’une file d’appareil peut encore citer', function (): void {
    Config::set('mobile_security.unattached_media_days', 7);
    $old = ($this->document)(31);

    $this->artisan('tricolis:mobile-media-purge')->assertFailed();

    expect(Document::find($old->id))->not->toBeNull();
});

it('reste silencieux dans l’audit quand il n’y a rien à purger', function (): void {
    $this->artisan('tricolis:mobile-media-purge')->assertSuccessful();

    expect(AuditLog::where('action', MobileMediaPurgeCommand::AUDIT_ACTION)->count())->toBe(0);
});

it('est planifiée', function (): void {
    $commands = collect(app(Schedule::class)->events())->map(static fn ($event) => (string) $event->command);

    expect($commands->contains(static fn (string $command): bool => str_contains($command, 'tricolis:mobile-media-purge')))->toBeTrue();
});
