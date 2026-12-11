<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api\V1\Mobile;

use App\Shared\Http\Responses\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;

final class MobileAppReleaseController
{
    public function __invoke(): JsonResponse
    {
        $manifest = Storage::disk('local')->json('mobile-app/releases.json');
        $releases = collect(is_array($manifest) ? $manifest : [])
            ->filter(static fn ($row): bool => is_array($row)
                && is_string($row['version'] ?? null) && trim($row['version']) !== ''
                && is_string($row['releasedAt'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/D', $row['releasedAt']) === 1
                && is_string($row['url'] ?? null) && filter_var($row['url'], FILTER_VALIDATE_URL) !== false
                && parse_url($row['url'], PHP_URL_SCHEME) === 'https')
            ->sortByDesc('releasedAt')
            ->unique('version')
            ->take(4)
            ->map(static fn (array $row): array => [
                'version' => $row['version'],
                'releasedAt' => $row['releasedAt'],
                'url' => $row['url'],
            ])
            ->values();

        return ApiResponse::ok($releases);
    }
}
