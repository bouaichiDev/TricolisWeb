<?php

use App\Modules\Planning\TomTom\TomTomAccount;
use App\Modules\Planning\TomTom\TomTomClient;
use App\Modules\Planning\TomTom\TomTomFailure;
use App\Modules\Planning\TomTom\TomTomUsage;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Sleep;
use Tests\Support\TomTomTours;

/**
 * Client TomTom : réessais (429, 5xx, réseau) avec `Retry-After`, erreurs typées,
 * compteur d'usage, et jamais la clé dans un journal ni un message.
 */
beforeEach(function (): void {
    Cache::flush();
    TomTomTours::enable();
    $this->account = new TomTomAccount('org-1', TomTomTours::KEY, 'https://api.tomtom.com', 5, 'truck', 'server');
    $this->call = fn () => app(TomTomClient::class)->get($this->account, 'routing', 'routing/1/calculateRoute/1,1:2,2/json');
});

it('réessaie un 429 en respectant Retry-After, puis réussit', function (): void {
    Http::fake(['api.tomtom.com/*' => Http::sequence()
        ->push(['error' => 'Too many requests'], 429, ['Retry-After' => '2'])
        ->push(['routes' => []], 200, ['Cache-Control' => 'max-age=600'])]);

    $response = ($this->call)();

    expect($response->maxAgeSeconds)->toBe(600);
    Sleep::assertSlept(fn ($duration): bool => (int) $duration->totalSeconds === 2);
    Http::assertSentCount(2);
});

it('ne garde un résultat que le temps permis par Cache-Control, et jamais sans en-tête (CGU 11.4.1)', function (?string $header, int $ttl): void {
    Http::fake(['api.tomtom.com/*' => Http::response(['routes' => []], 200, $header === null ? [] : ['Cache-Control' => $header])]);

    expect(($this->call)()->ttlSeconds())->toBe($ttl);
})->with([
    'sans en-tête' => [null, 0],
    'no-cache' => ['no-cache, no-transform', 0],
    'max-age' => ['max-age=600', 600],
]);

it('rend « quota dépassé » quand le 429 persiste', function (): void {
    Http::fake(['api.tomtom.com/*' => Http::response(['error' => 'Too many requests'], 429)]);

    expect(fn () => ($this->call)())->toThrow(fn (TomTomFailure $failure) => expect($failure->reason)->toBe(TomTomFailure::QUOTA_EXCEEDED));
    Http::assertSentCount(3);
});

it('distingue un 403 de quota d’un 403 de clé, sans réessayer', function (string $body, string $reason): void {
    Http::fake(['api.tomtom.com/*' => Http::response($body, 403)]);

    expect(fn () => ($this->call)())->toThrow(fn (TomTomFailure $failure) => expect($failure->reason)->toBe($reason));
    Http::assertSentCount(1);
})->with([
    'quota' => ['<h1>Developer Over Rate</h1>', TomTomFailure::QUOTA_EXCEEDED],
    'clé' => ['<h1>Developer Inactive</h1>', TomTomFailure::INVALID_KEY],
]);

it('rend « indisponible » après des 5xx ou des coupures réseau', function (): void {
    Http::fake(['api.tomtom.com/*' => fn () => throw new ConnectionException('cURL error 28 for https://api.tomtom.com/?key='.TomTomTours::KEY)]);

    expect(fn () => ($this->call)())->toThrow(fn (TomTomFailure $failure) => expect($failure->reason)->toBe(TomTomFailure::UNAVAILABLE)
        ->and($failure->getMessage())->not->toContain(TomTomTours::KEY));
});

it('envoie la clé à TomTom mais ne la journalise jamais', function (): void {
    Log::spy();
    Http::fake(['api.tomtom.com/*' => Http::response(['detailedError' => ['code' => 'BAD_INPUT']], 400)]);

    expect(fn () => ($this->call)())->toThrow(TomTomFailure::class);

    Http::assertSent(function ($request): bool {
        parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $query);

        return ($query['key'] ?? null) === TomTomTours::KEY;
    });
    Log::shouldHaveReceived('warning')->withArgs(fn (string $message, array $context): bool => ! str_contains(json_encode($context), TomTomTours::KEY)
        && ! str_contains(json_encode($context), '1,1'));
});

it('masque la clé dans une URL', function (): void {
    expect(TomTomClient::mask('https://api.tomtom.com/x.json?a=1&key=SECRET&b=2'))->toBe('https://api.tomtom.com/x.json?a=1&key=***&b=2')
        ->and(print_r($this->account, true))->not->toContain(TomTomTours::KEY);
});

it('compte les appels et les transactions de matrice par organisation et par jour', function (): void {
    Http::fake(['api.tomtom.com/*' => Http::response(['routes' => []])]);

    ($this->call)();
    ($this->call)();

    expect(TomTomUsage::of('org-1')['routing'])->toBe(['requests' => 2, 'failures' => 0, 'transactions' => 0])
        ->and(TomTomUsage::matrixTransactions(6, 100))->toBe(500)
        ->and(TomTomUsage::matrixTransactions(5, 5))->toBe(25);
});

it('refuse tout appel en test sans interdiction des requêtes non simulées', function (): void {
    Http::preventStrayRequests(false);

    expect(fn () => ($this->call)())->toThrow(LogicException::class);
});
