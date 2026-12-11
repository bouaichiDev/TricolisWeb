<?php

use Illuminate\Support\Facades\Storage;

it('publishes the four newest distinct HTTPS Android releases', function (): void {
    $disk = Storage::fake('local');
    $endpoint = '/api/v1/mobile-app/releases';

    $this->getJson($endpoint)->assertOk()->assertJsonCount(0, 'data');

    $rows = collect([2, 4, 1, 5, 3, 5])->map(static fn (int $version): array => [
        'version' => "1.0.{$version}",
        'releasedAt' => "2026-12-0{$version}",
        'url' => "https://example.com/tricolis-{$version}.apk",
    ])->push(['version' => 'invalid', 'releasedAt' => '2026-12-10', 'url' => 'http://example.com/invalid.apk']);
    $disk->put('mobile-app/releases.json', $rows->toJson());

    $response = $this->getJson($endpoint)->assertOk()->assertJsonCount(4, 'data');
    expect(array_column($response->json('data'), 'version'))->toBe(['1.0.5', '1.0.4', '1.0.3', '1.0.2']);
});
