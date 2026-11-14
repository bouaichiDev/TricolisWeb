<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    /*
     * TomTom (itinéraires, matrices, géocodage) : docs/planning/tomtom-integration.md.
     * La clé ne sort jamais du serveur : ni journal, ni réponse d'API.
     */
    'tomtom' => [
        'key' => env('TOM_TOM_API_KEY') ?: null,
        'base_url' => env('TOMTOM_BASE_URL', 'https://api.tomtom.com'),
        'timeout_seconds' => (int) env('TOMTOM_TIMEOUT_SECONDS', 20),
        'connect_timeout_seconds' => (int) env('TOMTOM_CONNECT_TIMEOUT_SECONDS', 5),
        // Réessais sur 429, 5xx et délais dépassés ; 403 et 400 ne se réessaient pas.
        'retries' => (int) env('TOMTOM_RETRIES', 3),
        'backoff_ms' => (int) env('TOMTOM_BACKOFF_MS', 500),
        'max_backoff_ms' => (int) env('TOMTOM_MAX_BACKOFF_MS', 8000),
        // Retry-After plus long : on abandonne (quota) plutôt que de bloquer le processus.
        'max_retry_after_seconds' => (int) env('TOMTOM_MAX_RETRY_AFTER_SECONDS', 30),
        // Sous les QPS par défaut du compte (Routing 5, Matrix 10, Geocoding 5).
        'qps' => ['routing' => 4, 'matrix' => 8, 'geocoding' => 4],
        // Durée de vie d'un Résultat (CGU art. 11.4) : bornée par Cache-Control max-age ; sans en-tête, aucun cache.
        'result_ttl_hours' => (int) env('TOMTOM_RESULT_TTL_HOURS', 24),
        // Droits de conservation accordés par écrit (geocodes, route_plan, proposal_metrics) : aucun par défaut.
        'storage_rights' => array_filter(explode(',', (string) env('TOMTOM_STORAGE_RIGHTS', ''))),
        'travel_mode' => env('TOMTOM_TRAVEL_MODE', 'truck'),
        'default_country' => env('TOMTOM_DEFAULT_COUNTRY', 'MA'),
        // Score de correspondance minimal d'une adresse (aucun seuil officiel : à calibrer).
        'min_match_confidence' => (float) env('TOMTOM_MIN_MATCH_CONFIDENCE', 0.8),
        // Recalcul différé après une modification : plusieurs gestes rapprochés n'en font qu'un.
        'recompute_debounce_seconds' => (int) env('TOMTOM_RECOMPUTE_DEBOUNCE_SECONDS', 30),
        'matrix_poll_seconds' => (int) env('TOMTOM_MATRIX_POLL_SECONDS', 2),
        'matrix_poll_attempts' => (int) env('TOMTOM_MATRIX_POLL_ATTEMPTS', 30),
        'optimizer_budget_ms' => (int) env('TOMTOM_OPTIMIZER_BUDGET_MS', 3000),
        'proposal_ttl_minutes' => (int) env('TOMTOM_PROPOSAL_TTL_MINUTES', 60),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
