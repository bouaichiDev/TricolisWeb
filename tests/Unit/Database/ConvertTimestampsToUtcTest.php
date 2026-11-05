<?php

use App\Shared\Database\UtcSourceZone;
use App\Shared\Database\UtcTimestampConversion;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Support\UtcConversionFixture;
use Tests\TestCase;

/**
 * La conversion UTC sur une base à part, créée et supprimée ici : hors de `RefreshDatabase`, car elle change la session
 * et du schéma, et loin des données de la base de test.
 *
 * Exigence : la valeur lue en session `+00:00` après la migration est exactement celle que l'application lisait avant dans
 * son fuseau d'origine. **Ce fuseau est forcé à `+01:00`** (`DB_UTC_SOURCE_ZONE`, jamais `SET GLOBAL` sur un serveur partagé) :
 * sur une machine en UTC, avec une source `SYSTEM`, ces tests ne prouveraient rien.
 */
uses(TestCase::class);

beforeEach(fn () => UtcConversionFixture::open($this));

afterEach(fn () => UtcConversionFixture::close($this));

it('garde exactement ce que l’application lisait, table par table, DATETIME et NULL compris', function (): void {
    $before = [
        ($this->read)('simple', 'a', 'id'), ($this->read)('simple', 'b', 'id'), ($this->read)('simple', 'd', 'id'),
        ($this->read)('composite', 'a', 'y'), DB::table('nokey')->pluck('a')->sort()->values()->all(), ($this->read)('with_generated', 'a', 'id'), ($this->read)('with_generated', 'g', 'id'),
    ];
    $instants = ($this->instants)();

    $this->migration->up();

    expect(DB::selectOne('SELECT @@session.time_zone AS tz')->tz)->toBe('+00:00')
        ->and(($this->read)('simple', 'a', 'id'))->toBe($before[0])
        ->and(($this->read)('simple', 'b', 'id'))->toBe($before[1])
        ->and(($this->read)('simple', 'd', 'id'))->toBe($before[2])
        ->and(($this->read)('composite', 'a', 'y'))->toBe($before[3])
        ->and(DB::table('nokey')->pluck('a')->sort()->values()->all())->toBe($before[4])
        ->and(($this->read)('with_generated', 'a', 'id'))->toBe($before[5])
        ->and(($this->read)('with_generated', 'g', 'id'))->toBe($before[6])
        ->and(DB::table('no_timestamps')->value('d'))->toBe('2026-07-01 12:00:00');
    // La preuve que la conversion a eu lieu : l'instant stocké a bien bougé de l'heure du fuseau d'origine.
    expect(($this->instants)()[0])->toBe($instants[0] + 3600);
});

it('revient aux instants d’origine par down(), lus dans le fuseau d’origine', function (): void {
    $before = ($this->read)('simple', 'a', 'id');
    $generated = ($this->read)('with_generated', 'g', 'id');
    $instants = ($this->instants)();

    $this->migration->up();
    $this->migration->down();
    ($this->source)();

    expect(($this->read)('simple', 'a', 'id'))->toBe($before)
        ->and(($this->read)('with_generated', 'g', 'id'))->toBe($generated)
        ->and(($this->instants)())->toBe($instants);
});

it('lit le fuseau d’origine au serveur : `SYSTEM`, UTC, décalage ou nom', function (): void {
    expect(UtcSourceZone::normalize('SYSTEM', 'Maroc'))->toBe('SYSTEM')
        ->and(UtcSourceZone::normalize('SYSTEM', 'UTC'))->toBeNull()
        ->and(UtcSourceZone::normalize('SYSTEM', 'GMT'))->toBe('SYSTEM')
        ->and(UtcSourceZone::normalize('+00:00', 'Maroc'))->toBeNull()
        ->and(UtcSourceZone::normalize('UTC', 'Maroc'))->toBeNull()
        ->and(UtcSourceZone::normalize('+01:00', 'UTC'))->toBe('+01:00')
        ->and(UtcSourceZone::normalize('Africa/Casablanca', 'UTC'))->toBe('Africa/Casablanca');
    config(['database.utc_conversion_source' => null]);
    $row = DB::selectOne('SELECT @@global.time_zone AS g, @@system_time_zone AS s');
    expect(UtcSourceZone::resolve())->toBe(UtcSourceZone::normalize($row->g, $row->s));
});

it('suit le vrai réglage du serveur sans valeur forcée, quel qu’il soit', function (): void {
    config(['database.utc_conversion_source' => null]);
    DB::statement('SET time_zone = @@global.time_zone');
    DB::table('simple')->where('id', 1)->update(['a' => '2026-07-01 12:00:00']);
    $before = ($this->read)('simple', 'a', 'id');

    $this->migration->up();

    expect(($this->read)('simple', 'a', 'id')[0])->toBe($before[0]);
});

it('ne fait rien si l’origine vaut déjà UTC', function (string $zone): void {
    config(['database.utc_conversion_source' => $zone]);
    $instants = ($this->instants)();

    $this->migration->up();

    expect(($this->instants)())->toBe($instants)
        ->and(Schema::hasTable(UtcTimestampConversion::PROGRESS))->toBeFalse();
})->with(['+00:00', 'UTC']);

it('s’arrête clairement sur un fuseau que MySQL ne sait pas convertir, sans rien écrire', function (): void {
    config(['database.utc_conversion_source' => 'Mars/Olympus']);
    $instants = ($this->instants)();

    expect(fn () => $this->migration->up())->toThrow(RuntimeException::class, 'tables de fuseaux');

    expect(($this->instants)())->toBe($instants)
        ->and(DB::table('simple')->whereNotNull('a')->whereNull('a')->count())->toBe(0);
});

it('reprend après une panne sans convertir deux fois, avec le fuseau du début', function (): void {
    $before = ($this->read)('simple', 'a', 'id');
    // Panne simulée : `composite` et les 3 premières lignes de `simple` sont déjà passées.
    DB::statement("SET time_zone = '+00:00'");
    DB::statement('CREATE TABLE utc_conversion_progress (table_name VARCHAR(64) PRIMARY KEY, direction VARCHAR(4), last_key VARCHAR(255))');
    DB::update("UPDATE simple SET a = CONVERT_TZ(a, '+00:00', '+01:00'), b = CONVERT_TZ(b, '+00:00', '+01:00') WHERE id <= 3");
    DB::update("UPDATE composite SET a = CONVERT_TZ(a, '+00:00', '+01:00')");
    DB::table('utc_conversion_progress')->insert([
        ['table_name' => 'simple', 'direction' => 'up', 'last_key' => '3'], ['table_name' => 'composite', 'direction' => 'up', 'last_key' => 'done'], ['table_name' => '@zone', 'direction' => 'up', 'last_key' => '+01:00'],
    ]);
    // Le réglage du serveur a changé depuis : la reprise garde le fuseau noté.
    config(['database.utc_conversion_source' => '+05:00']);

    $this->migration->up();

    expect(($this->read)('simple', 'a', 'id'))->toBe($before)
        ->and(($this->read)('composite', 'a', 'y'))->toBe($before);
});

it('refuse de reprendre dans l’autre sens une conversion inachevée', function (): void {
    DB::statement('CREATE TABLE utc_conversion_progress (table_name VARCHAR(64) PRIMARY KEY, direction VARCHAR(4), last_key VARCHAR(255))');
    DB::table('utc_conversion_progress')->insert(['table_name' => 'simple', 'direction' => 'up', 'last_key' => '3']);

    expect(fn () => $this->migration->down())->toThrow(RuntimeException::class, 'autre sens');
});

it('refuse d’écrire si un déclencheur réagirait à la conversion', function (): void {
    DB::statement('CREATE TRIGGER simple_touch BEFORE UPDATE ON simple FOR EACH ROW SET NEW.d = NOW()');
    $before = ($this->read)('simple', 'a', 'id');

    expect(fn () => $this->migration->up())->toThrow(RuntimeException::class, 'simple_touch');

    ($this->source)();
    expect(($this->read)('simple', 'a', 'id'))->toBe($before);
});

it('accepte en session UTC l’heure qui saute au Maroc', function (): void {
    DB::statement("SET time_zone = '+00:00'");
    DB::table('simple')->insert(['id' => 99, 'a' => '2026-03-22 02:43:41', 'b' => '2026-03-22 02:43:41']);

    expect(DB::table('simple')->where('id', 99)->value('a'))->toBe('2026-03-22 02:43:41');
});

it('convertit en lots les grosses tables et reste exact au passage des bornes', function (): void {
    DB::statement('CREATE TABLE big (id INT PRIMARY KEY, a TIMESTAMP NULL)');
    $rows = [];
    for ($i = 1; $i <= 5003; $i++) {
        $rows[] = ['id' => $i, 'a' => '2026-07-01 12:00:00'];
    }
    foreach (array_chunk($rows, 1000) as $chunk) {
        DB::table('big')->insert($chunk);
    }

    $this->migration->up();

    expect(DB::table('big')->where('a', '2026-07-01 12:00:00')->count())->toBe(5003);
});
