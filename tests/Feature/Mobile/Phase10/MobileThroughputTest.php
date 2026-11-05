<?php

use App\Modules\Documents\Models\Document;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Support\MobileUsers;

/**
 * `deviceUid` est choisi par le client : compter par appareil seul se contourne en en déclarant d'autres. Les débits
 * se comptent donc aussi par compte, et un quota journalier borne ce qu'un compte peut déposer sur le disque.
 */
beforeEach(function (): void {
    Storage::fake('local');
    $this->seed();
    [, $this->depot] = MobileUsers::depotAgent(authOrganization());
    MobileUsers::depotAgent(authOrganization(), 'autre@depot.test');
    $this->tokenFor = function (string $email, string $uid): string {
        app('auth')->forgetGuards();

        return MobileUsers::login($this, $email, ['deviceUid' => $uid])->assertOk()->json('data.token');
    };
    $this->media = function (string $token, UploadedFile $file) {
        app('auth')->forgetGuards();

        return $this->withHeaders(['Authorization' => "Bearer {$token}", 'Accept' => 'application/json'])
            ->post('/api/v1/mobile/sync/media', ['file' => $file, 'sha256' => hash_file('sha256', $file->getRealPath()), 'operationId' => (string) Str::uuid()]);
    };
    // Une taille différente à chaque fois : deux images identiques auraient la même empreinte, et le second envoi serait un renvoi.
    $this->size = 8;
    $this->photo = fn (): UploadedFile => UploadedFile::fake()->image(Str::random(6).'.jpg', ++$this->size, 8);
});

it('compte la synchronisation par compte : un second appareil ne contourne pas le plafond', function (): void {
    Config::set('mobile_security.per_user_per_minute.sync', 3);
    Config::set('mobile.rate_limits.sync_per_minute', 100);
    $one = ($this->tokenFor)('agent@depot.test', 'telephone-a');
    $two = ($this->tokenFor)('agent@depot.test', 'telephone-b');
    $other = ($this->tokenFor)('autre@depot.test', 'telephone-c');
    $pull = function (string $token) {
        app('auth')->forgetGuards();

        return $this->withHeaders(['Authorization' => "Bearer {$token}"])->postJson('/api/v1/mobile/sync/operations', ['protocol' => 1, 'operations' => []]);
    };

    expect($pull($one)->status())->not->toBe(429)
        ->and($pull($one)->status())->not->toBe(429)
        ->and($pull($two)->status())->not->toBe(429);

    $limited = $pull($two)->assertStatus(429);

    expect($limited->headers->get('Retry-After'))->not->toBeNull()
        ->and($pull($other)->status())->not->toBe(429);
});

it('compte les médias par compte de la même façon', function (): void {
    Config::set('mobile_security.per_user_per_minute.media', 2);
    $one = ($this->tokenFor)('agent@depot.test', 'telephone-a');
    $two = ($this->tokenFor)('agent@depot.test', 'telephone-b');

    ($this->media)($one, ($this->photo)())->assertCreated();
    ($this->media)($two, ($this->photo)())->assertCreated();
    ($this->media)($two, ($this->photo)())->assertStatus(429);
    ($this->media)(($this->tokenFor)('autre@depot.test', 'telephone-c'), ($this->photo)())->assertCreated();
});

it('garde le plafond par appareil', function (): void {
    Config::set('mobile.rate_limits.media_per_minute', 1);
    $one = ($this->tokenFor)('agent@depot.test', 'telephone-a');

    ($this->media)($one, ($this->photo)())->assertCreated();
    ($this->media)($one, ($this->photo)())->assertStatus(429);
    ($this->media)(($this->tokenFor)('agent@depot.test', 'telephone-b'), ($this->photo)())->assertCreated();
});

it('applique un quota journalier de médias par compte, sans perte : 429 à reprendre, renvoi toujours servi', function (): void {
    Config::set('mobile_security.media_daily.files', 2);
    $token = ($this->tokenFor)('agent@depot.test', 'telephone-a');
    $kept = ($this->photo)();
    ($this->media)($token, $kept)->assertCreated();
    ($this->media)(($this->tokenFor)('agent@depot.test', 'telephone-b'), ($this->photo)())->assertCreated();

    $refused = ($this->media)($token, ($this->photo)())->assertStatus(429)->assertJsonPath('code', 'media_quota_exceeded');

    expect($refused->headers->get('Retry-After'))->not->toBeNull()
        ->and(Document::count())->toBe(2)
        ->and(Storage::disk('local')->allFiles())->toHaveCount(2);
    // Une reprise après coupure n'est pas un nouvel envoi : elle ne doit jamais être refusée.
    ($this->media)($token, $kept)->assertOk();
    // Un autre compte a son propre quota.
    ($this->media)(($this->tokenFor)('autre@depot.test', 'telephone-c'), ($this->photo)())->assertCreated();

    $this->travel(25)->hours();

    ($this->media)(($this->tokenFor)('agent@depot.test', 'telephone-a'), ($this->photo)())->assertCreated();
});

it('borne aussi le volume déposé par jour', function (): void {
    $token = ($this->tokenFor)('agent@depot.test', 'telephone-a');
    $file = ($this->photo)();
    Config::set('mobile_security.media_daily.megabytes', 0);

    ($this->media)($token, $file)->assertStatus(429)->assertJsonPath('code', 'media_quota_exceeded');

    expect(Document::count())->toBe(0);
});

it('n’accepte plus de PDF : l’application n’envoie que des images', function (): void {
    $token = ($this->tokenFor)('agent@depot.test', 'telephone-a');
    $pdf = UploadedFile::fake()->createWithContent('a.pdf', "%PDF-1.4\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

    ($this->media)($token, $pdf)->assertStatus(422);
    ($this->media)($token, UploadedFile::fake()->image('signature.png', 8, 8))->assertCreated();

    expect(Document::count())->toBe(1);
});
