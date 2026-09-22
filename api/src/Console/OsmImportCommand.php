<?php

declare(strict_types=1);

namespace App\Console;

use App\I18n\Latin;
use Doctrine\DBAL\Connection;
use Generator;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Загружает выборки OSM (scripts/prepare-osm.sh) в справочники: регионы,
 * населённые пункты, точки остановки. Полностью перезаписывает их — справочники
 * выводятся из OSM и руками не правятся.
 */
#[AsCommand(name: 'osm:import', description: 'Импорт регионов, населённых пунктов и точек остановки из OSM')]
final class OsmImportCommand extends Command
{
    private const int BATCH = 1000;

    public function __construct(private readonly Connection $db)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('dir', null, InputOption::VALUE_REQUIRED, 'Каталог с *.geojsonseq', '/data/osm');
        $this->addOption('names', null, InputOption::VALUE_NONE, 'Только английские названия мест и регионов, без переимпорта');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $dir = rtrim((string) $input->getOption('dir'), '/');
        if ($input->getOption('names')) {
            $output->writeln('→ английские названия: ' . $this->updateNames($dir));

            return Command::SUCCESS;
        }

        $this->db->executeStatement('TRUNCATE regions, stop_points RESTART IDENTITY');
        // places держат ссылки из trip_hubs — чистим и их, хабы пересчитаются.
        $this->db->executeStatement('TRUNCATE trip_hubs');
        $this->db->executeStatement('DELETE FROM places');

        $output->writeln('→ регионы: ' . $this->importRegions("$dir/regions.geojsonseq"));
        $output->writeln('→ населённые пункты: ' . $this->importPlaces("$dir/places.geojsonseq"));
        $output->writeln('→ точки остановки: ' . $this->importStops("$dir/stops.geojsonseq"));

        $this->db->executeStatement('ANALYZE regions; ANALYZE places; ANALYZE stop_points');
        $output->writeln('<info>✓ готово</info>');

        return Command::SUCCESS;
    }

    private function importRegions(string $file): int
    {
        $count = 0;
        foreach (self::features($file) as $feature) {
            $p = $feature['properties'];
            if (($p['boundary'] ?? '') !== 'administrative' || ($p['admin_level'] ?? '') !== '4' || !isset($p['name'])) {
                continue;
            }
            $name = (string) ($p['name:ru'] ?? $p['name']);
            $this->db->executeStatement(
                'INSERT INTO regions (name, short_name, short_name_en, geom)
                 VALUES (?, ?, ?, ST_Multi(ST_SimplifyPreserveTopology(ST_SetSRID(ST_GeomFromGeoJSON(?), 4326), 0.0005)))',
                [$name, self::shortRegion($name), self::englishRegion($p, $name), json_encode($feature['geometry'])],
            );
            $count++;
        }

        return $count;
    }

    private function importPlaces(string $file): int
    {
        $weights = ['city' => 4, 'town' => 3, 'village' => 2, 'hamlet' => 1];
        $rows = [];
        foreach (self::features($file) as $feature) {
            $p = $feature['properties'];
            $kind = $p['place'] ?? '';
            $name = $p['name:ru'] ?? $p['name'] ?? null;
            if (!isset($weights[$kind]) || !is_string($name) || $feature['geometry']['type'] !== 'Point') {
                continue;
            }
            $population = self::population($p['population'] ?? null);
            [$lon, $lat] = $feature['geometry']['coordinates'];
            $rows[] = [
                (int) $p['@id'],
                $name,
                self::englishName($p, $name),
                $kind,
                $population,
                sprintf('SRID=4326;POINT(%.7F %.7F)', $lon, $lat),
                $weights[$kind] * 10_000_000 + min($population ?? 0, 9_999_999),
            ];
        }
        $this->insertBatches('places (id, name, name_en, kind, population, point, rank)', '(?, ?, ?, ?, ?, ?::geography, ?)', $rows);

        // Регион — по попаданию в границу; всё вне наших 29 регионов (приграничье
        // соседних стран попадает в выгрузку) выбрасываем.
        $this->db->executeStatement(
            'UPDATE places p SET region = r.short_name, region_en = r.short_name_en FROM regions r WHERE ST_Intersects(r.geom, p.point::geometry)',
        );
        $this->db->executeStatement('DELETE FROM places WHERE region IS NULL');

        return (int) $this->db->fetchOne('SELECT count(*) FROM places');
    }

    private function importStops(string $file): int
    {
        $rows = [];
        foreach (self::features($file) as $feature) {
            $p = $feature['properties'];
            $type = $feature['geometry']['type'];
            // Замкнутый way osmium отдаёт дважды: линией и площадью. Берём точки и площади.
            if (!in_array($type, ['Point', 'Polygon', 'MultiPolygon'], true)) {
                continue;
            }
            $kind = match (true) {
                ($p['amenity'] ?? '') === 'fuel' => 'fuel',
                ($p['highway'] ?? '') === 'bus_stop' => 'bus_stop',
                ($p['amenity'] ?? '') === 'parking' => 'parking',
                in_array($p['highway'] ?? '', ['services', 'rest_area'], true) => 'rest_area',
                default => null,
            };
            if ($kind === null) {
                continue;
            }
            // Закрытые и подземные парковки для посадки не годятся.
            if ($kind === 'parking' && (
                in_array($p['access'] ?? '', ['private', 'no'], true)
                || in_array($p['parking'] ?? '', ['underground', 'multi-storey', 'rooftop'], true)
            )) {
                continue;
            }
            $name = $p['name:ru'] ?? $p['name'] ?? $p['brand'] ?? null;
            $rows[] = [
                substr((string) $p['@type'], 0, 1) . $p['@id'],
                $kind,
                is_string($name) ? mb_substr($name, 0, 120) : null,
                json_encode($feature['geometry']),
            ];
        }
        $this->insertBatches(
            'stop_points (osm_id, kind, name, point)',
            '(?, ?, ?, ST_PointOnSurface(ST_SetSRID(ST_GeomFromGeoJSON(?), 4326))::geography)',
            $rows,
            'ON CONFLICT (osm_id) DO NOTHING',
        );
        // Точки вне региона сервиса не нужны.
        $this->db->executeStatement(
            'DELETE FROM stop_points s WHERE NOT EXISTS (SELECT 1 FROM regions r WHERE ST_Intersects(r.geom, s.point::geometry))',
        );

        return (int) $this->db->fetchOne('SELECT count(*) FROM stop_points');
    }

    /** @param list<list<mixed>> $rows */
    private function insertBatches(string $target, string $placeholder, array $rows, string $suffix = ''): void
    {
        foreach (array_chunk($rows, self::BATCH) as $chunk) {
            $this->db->executeStatement(
                "INSERT INTO {$target} VALUES " . implode(',', array_fill(0, count($chunk), $placeholder)) . ' ' . $suffix,
                array_merge(...$chunk),
            );
        }
    }

    /** @return Generator<array{type: string, geometry: array<string, mixed>, properties: array<string, mixed>}> */
    private static function features(string $file): Generator
    {
        $handle = fopen($file, 'rb') ?: throw new \RuntimeException("Нет файла {$file}: запустите scripts/prepare-osm.sh");
        while (($line = fgets($handle)) !== false) {
            // geojsonseq (RFC 8142): каждая запись начинается с символа RS.
            $line = trim(ltrim($line, "\x1e"));
            if ($line !== '') {
                yield json_decode($line, true, flags: JSON_THROW_ON_ERROR);
            }
        }
        fclose($handle);
    }

    private static function population(mixed $raw): ?int
    {
        if (!is_string($raw) && !is_int($raw)) {
            return null;
        }
        $digits = preg_replace('/\D/', '', (string) $raw);

        return $digits === '' || $digits === null ? null : (int) $digits;
    }

    /**
     * Английские названия для уже загруженной базы: переимпорт мест сбросил бы
     * узлы пересадок у всех поездок.
     */
    private function updateNames(string $dir): int
    {
        foreach (self::features("$dir/regions.geojsonseq") as $feature) {
            $p = $feature['properties'];
            if (($p['boundary'] ?? '') === 'administrative' && ($p['admin_level'] ?? '') === '4' && isset($p['name'])) {
                $name = (string) ($p['name:ru'] ?? $p['name']);
                $this->db->executeStatement('UPDATE regions SET short_name_en = ? WHERE name = ?', [self::englishRegion($p, $name), $name]);
            }
        }
        $rows = [];
        foreach (self::features("$dir/places.geojsonseq") as $feature) {
            $p = $feature['properties'];
            $name = $p['name:ru'] ?? $p['name'] ?? null;
            if (is_string($name)) {
                $rows[] = [(int) $p['@id'], self::englishName($p, $name)];
            }
        }
        foreach (array_chunk($rows, self::BATCH) as $chunk) {
            $this->db->executeStatement(
                'UPDATE places p SET name_en = v.name_en FROM (VALUES ' . implode(', ', array_fill(0, count($chunk), '(?::bigint, ?)')) . ') AS v (id, name_en) WHERE p.id = v.id',
                array_merge(...$chunk),
            );
        }
        $this->db->executeStatement('UPDATE places p SET region_en = r.short_name_en FROM regions r WHERE p.region = r.short_name');

        return (int) $this->db->fetchOne('SELECT count(*) FROM places WHERE name_en IS NOT NULL');
    }

    /** @param array<string, mixed> $p теги OSM */
    private static function englishName(array $p, string $name): string
    {
        $en = $p['name:en'] ?? null;

        return is_string($en) && $en !== '' ? $en : Latin::transliterate($name);
    }

    /** @param array<string, mixed> $p теги OSM */
    private static function englishRegion(array $p, string $name): string
    {
        return strtr(self::englishName($p, $name), ['Autonomous Okrug' => 'AO']);
    }

    private static function shortRegion(string $name): string
    {
        return strtr($name, [
            ' область' => ' обл.',
            'Республика ' => 'Респ. ',
            'Ненецкий автономный округ' => 'НАО',
        ]);
    }
}
