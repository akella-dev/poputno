<?php

declare(strict_types=1);

namespace App\Domain\Weather;

use App\Domain\Geo\Point;
use App\I18n\Translator;
use App\Infrastructure\Cache;
use DateTimeImmutable;

/**
 * Погода по маршруту в момент проезда. Маршрут режется на точки каждые
 * ~20 минут пути; время проезда точки = отправление + её M-координата.
 * Для каждой точки берётся прогноз на час проезда.
 */
final readonly class RouteWeather
{
    /** Шаг выборки точек по времени пути, с. */
    public const int STEP_S = 1200;

    public function __construct(private OpenMeteo $meteo, private Cache $cache, private Translator $translator)
    {
    }

    /**
     * @param list<array{point: Point, offset: float}> $samples
     * @param int $shiftRangeS в каких пределах подбирать время выезда (0 — не подбирать)
     * @return array<string, mixed>
     */
    public function forecast(array $samples, DateTimeImmutable $departure, int $shiftRangeS = 0): array
    {
        $horizon = new DateTimeImmutable('+' . (OpenMeteo::HORIZON_DAYS - 1) . ' days');
        $end = $departure->modify('+' . (int) end($samples)['offset'] . ' seconds');
        if ($end > $horizon) {
            return ['available' => false, 'reason' => $this->translator->t('weather.too_early')];
        }

        // Точки округлены до ~2 км: соседние поездки попадают в один кэш.
        $points = array_map(static fn (array $s): Point => new Point(round($s['point']->lat, 2), round($s['point']->lon, 2)), $samples);
        $key = 'wx:' . md5(implode(';', array_map(static fn (Point $p): string => $p->lat . ',' . $p->lon, $points)) . date('YmdH'));
        $series = $this->cache->remember($key, 1800, fn (): ?array => $this->meteo->hourly($points));
        if ($series === null || count($series) !== count($samples)) {
            return ['available' => false, 'reason' => $this->translator->t('weather.unavailable')];
        }

        $timeline = $this->evaluate($samples, $series, $departure);
        $result = [
            'available' => true,
            'points' => $timeline['points'],
            'score' => $timeline['score'],
            'level' => $timeline['level'],
            'summary' => $timeline['summary'],
        ];

        if ($shiftRangeS > 0) {
            $result['departures'] = $this->departureOptions($samples, $series, $departure, $shiftRangeS);
        }

        return $result;
    }

    /**
     * @param list<array{point: Point, offset: float}> $samples
     * @param list<array<string, array<int, float|null>>> $series
     * @return array{points: list<array<string, mixed>>, score: int, level: int, summary: list<string>}
     */
    private function evaluate(array $samples, array $series, DateTimeImmutable $departure): array
    {
        $points = [];
        $score = 0;
        $level = 0;
        $summary = [];
        foreach ($samples as $i => $sample) {
            $at = $departure->modify('+' . (int) $sample['offset'] . ' seconds');
            $hour = self::hourOf($at);
            $h = [];
            foreach ($series[$i] as $var => $values) {
                $h[$var] = $values[$hour] ?? null;
            }
            if ($h['temperature_2m'] === null) {
                continue;
            }
            $rules = RiskRules::evaluate($h);
            $score += RiskRules::score($rules);
            $risks = [];
            foreach ($rules as $rule) {
                $text = $this->translator->message($rule['message']);
                $risks[] = ['type' => $rule['type'], 'level' => $rule['level'], 'text' => $text];
                $level = max($level, $rule['level']);
                $summary[$rule['type']] ??= $text;
            }
            $points[] = [
                'point' => $sample['point']->jsonSerialize(),
                'offset_s' => (int) $sample['offset'],
                'at' => $at->format(DATE_ATOM),
                'temperature' => $h['temperature_2m'],
                'precipitation' => $h['precipitation'],
                'snowfall' => $h['snowfall'],
                'gusts' => $h['wind_gusts_10m'],
                'visibility' => $h['visibility'],
                'code' => $h['weather_code'] === null ? null : (int) $h['weather_code'],
                'risks' => $risks,
            ];
        }

        return ['points' => $points, 'score' => $score, 'level' => $level, 'summary' => array_values($summary)];
    }

    /**
     * Оценка риска для сдвигов времени выезда с шагом 30 минут — по тем же
     * прогнозам, без новых запросов.
     *
     * @param list<array{point: Point, offset: float}> $samples
     * @param list<array<string, array<int, float|null>>> $series
     * @return array{best: array<string, mixed>|null, options: list<array<string, mixed>>}
     */
    private function departureOptions(array $samples, array $series, DateTimeImmutable $departure, int $rangeS): array
    {
        $options = [];
        $now = new DateTimeImmutable('+30 minutes');
        for ($shift = -$rangeS; $shift <= $rangeS; $shift += 1800) {
            $start = $departure->modify(($shift >= 0 ? '+' : '') . $shift . ' seconds');
            if ($start < $now) {
                continue;
            }
            $eval = $this->evaluate($samples, $series, $start);
            if ($eval['points'] === []) {
                continue;
            }
            $options[] = ['departure_at' => $start->format(DATE_ATOM), 'shift_s' => $shift, 'score' => $eval['score'], 'level' => $eval['level']];
        }
        $best = null;
        foreach ($options as $option) {
            // При равном риске — ближайший к задуманному времени.
            if ($best === null || [$option['score'], abs($option['shift_s'])] < [$best['score'], abs($best['shift_s'])]) {
                $best = $option;
            }
        }

        return ['best' => $best, 'options' => $options];
    }

    private static function hourOf(DateTimeImmutable $at): int
    {
        $ts = $at->getTimestamp();

        return $ts - $ts % 3600 + ($ts % 3600 >= 1800 ? 3600 : 0);
    }
}
