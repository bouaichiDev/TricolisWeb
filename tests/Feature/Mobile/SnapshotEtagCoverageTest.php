<?php

use App\Modules\Mobile\Sync\SnapshotEtag;

/**
 * Sur une empreinte inchangée, l'appareil écarte toute liste qu'il tient pour un instantané (`cache.ts`,
 * `snapshot: true`) : chacune doit donc entrer dans l'empreinte, sinon un changement ne lui arriverait jamais
 * (vu sur le téléphone : retraits attendus jamais reçus).
 */
it('couvre dans l’empreinte chaque instantané déclaré par l’appareil', function (): void {
    $cache = (string) file_get_contents(base_path('mobile/src/offline/cache.ts'));
    preg_match_all('/^\s*(\w+): \{[^}]*snapshot: true/m', $cache, $matches);
    $covered = (new ReflectionClassConstant(SnapshotEtag::class, 'SNAPSHOTS'))->getValue();

    expect($matches[1])->not->toBeEmpty()->and(array_values(array_diff($matches[1], $covered)))->toBe([]);
});
