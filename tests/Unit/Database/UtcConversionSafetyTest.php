<?php

use App\Shared\Database\UtcTimestampConversion;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\Support\UtcConversionFixture;
use Tests\TestCase;

/**
 * Ce qui empêche une double conversion, et ce qui la révèle : le marqueur durable, le verrou, le contrôle après coup.
 * Même montage que `ConvertTimestampsToUtcTest` : une base à part, un fuseau d'origine forcé à `+01:00`.
 */
uses(TestCase::class);

beforeEach(fn () => UtcConversionFixture::open($this));

afterEach(fn () => UtcConversionFixture::close($this));

it('garde son marqueur à la fin, et une relance avant l’écriture dans `migrations` ne convertit pas deux fois', function (): void {
    $before = ($this->read)('simple', 'a', 'id');

    $this->migration->up();
    expect(DB::table(UtcTimestampConversion::PROGRESS)->where('table_name', UtcTimestampConversion::COMPLETE)->value('direction'))->toBe('up');

    $this->migration->up();

    expect(($this->read)('simple', 'a', 'id'))->toBe($before);
});

it('ne fait rien si `migrations` l’inscrit déjà : un second `migrate` qui a lu la liste trop tôt', function (): void {
    DB::statement('CREATE TABLE migrations (id INT AUTO_INCREMENT PRIMARY KEY, migration VARCHAR(255), batch INT)');
    DB::table('migrations')->insert(['migration' => $this->name, 'batch' => 1]);
    $instants = ($this->instants)();

    $this->migration->up();
    expect(($this->instants)())->toBe($instants)->and(Schema::hasTable(UtcTimestampConversion::PROGRESS))->toBeFalse();

    DB::table('migrations')->delete();
    $this->migration->down();

    expect(($this->instants)())->toBe($instants);
});

it('refuse de tourner en même temps qu’une autre conversion', function (): void {
    config(['database.connections.holder' => config('database.connections.mysql')]);
    $holder = DB::connection('holder');
    expect((int) $holder->selectOne('SELECT GET_LOCK(?, 0) AS taken', [UtcTimestampConversion::lockName()])->taken)->toBe(1);
    $instants = ($this->instants)();

    try {
        expect(fn () => $this->migration->up())->toThrow(RuntimeException::class, 'autre conversion');
    } finally {
        $holder->selectOne('SELECT RELEASE_LOCK(?)', [UtcTimestampConversion::lockName()]);
        DB::purge('holder');
    }

    expect(($this->instants)())->toBe($instants);
});

it('rouvre le verrou après un échec : la relance passe', function (): void {
    DB::statement('CREATE TRIGGER simple_touch BEFORE UPDATE ON simple FOR EACH ROW SET NEW.d = NOW()');
    expect(fn () => $this->migration->up())->toThrow(RuntimeException::class);
    DB::statement('DROP TRIGGER simple_touch');
    ($this->source)();
    $before = ($this->read)('simple', 'a', 'id');

    $this->migration->up();

    expect(($this->read)('simple', 'a', 'id'))->toBe($before);
});

it('retire le marqueur par la migration suivante, seulement', function (): void {
    $this->migration->up();
    expect(Schema::hasTable(UtcTimestampConversion::PROGRESS))->toBeTrue();

    (require database_path('migrations/2026_11_03_120001_drop_utc_conversion_progress_table.php'))->up();

    expect(Schema::hasTable(UtcTimestampConversion::PROGRESS))->toBeFalse();
});

it('dit le réglage du serveur dans le contrôle, et échoue sur une session hors UTC ou une conversion inachevée', function (): void {
    $row = DB::selectOne('SELECT @@global.time_zone AS g, @@system_time_zone AS s');
    DB::statement("SET time_zone = '+00:00'");

    expect(Artisan::call('tricolis:db-timezone-check'))->toBe(0);
    expect(Artisan::output())->toContain($row->g)->toContain($row->s)->toContain('@@global.time_zone');

    DB::statement('CREATE TABLE utc_conversion_progress (table_name VARCHAR(64) PRIMARY KEY, direction VARCHAR(4), last_key VARCHAR(255))');
    DB::table('utc_conversion_progress')->insert(['table_name' => 'simple', 'direction' => 'up', 'last_key' => '3']);
    expect(Artisan::call('tricolis:db-timezone-check'))->toBe(1);
    expect(Artisan::output())->toContain('inachevée');

    DB::table('utc_conversion_progress')->insert(['table_name' => UtcTimestampConversion::COMPLETE, 'direction' => 'up', 'last_key' => 'done']);
    expect(Artisan::call('tricolis:db-timezone-check'))->toBe(0);

    DB::statement("SET time_zone = '+03:00'");
    expect(Artisan::call('tricolis:db-timezone-check'))->toBe(1);
});
