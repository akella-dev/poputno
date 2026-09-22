<?php

declare(strict_types=1);

namespace App\Domain\Matching;

/**
 * Вставка пассажира в маршрут водителя — чистая функция над матрицей времён.
 *
 * Крюк считается локально, между «якорями» на маршруте: Pa− и Pa+ — точки
 * маршрута за Δ до и после точки пассажира A (но не дальше соседних
 * подтверждённых остановок), Pb−, Pb+ — то же для B. Путь водителя между якорями
 * известен, поэтому
 *
 *   крюк посадки c = t(Pa− → c) + t(c → Pa+) − t(Pa− → Pa+).
 *
 * Если окна A и B перекрываются (пассажир едет недалеко), посадка и высадка
 * вставляются одним куском: t(Pa− → c) + t(c → d) + t(d → Pb+) − t(Pa− → Pb+).
 *
 * Матрица (время и расстояние) строится так:
 *   источники: [Pa−, Pb−, посадки…, высадки…]
 *   цели:      [Pa+, Pb+, посадки…, высадки…]
 */
final class InsertionPlanner
{
    /**
     * @param list<Option> $pickups
     * @param list<Option> $dropoffs
     * @param list<list<array{time: float, distance: float}|null>> $matrix
     * @param float $anchorA M-координата Pa−
     * @param float $anchorB M-координата Pb−
     * @param bool $overlap окна посадки и высадки перекрываются
     * @param int $riders сколько людей уже едет (им тоже ждать крюка)
     */
    public static function best(
        array $pickups,
        array $dropoffs,
        array $matrix,
        float $anchorA,
        float $anchorB,
        bool $overlap,
        int $riders,
        float $maxDetourS,
    ): ?Plan {
        $n = count($pickups);
        $cell = static fn (int $s, int $t): ?array => $matrix[$s][$t] ?? null;
        $p = static fn (int $i): int => 2 + $i;
        $d = static fn (int $j): int => 2 + $n + $j;
        // Крюк отнимает время у водителя и всех, кто уже едет; пешком идёт один пассажир.
        $weight = (1 + $riders) / 2;

        $best = null;

        if ($overlap) {
            $base = $cell(0, 1);
            if ($base === null) {
                return null;
            }
            foreach ($pickups as $i => $pickup) {
                foreach ($dropoffs as $j => $dropoff) {
                    $toC = $cell(0, $p($i));
                    $cToD = $cell($p($i), $d($j));
                    $dToEnd = $cell($d($j), 1);
                    if ($toC === null || $cToD === null || $dToEnd === null) {
                        continue;
                    }
                    $detourS = max(0.0, $toC['time'] + $cToD['time'] + $dToEnd['time'] - $base['time']);
                    $detourM = max(0.0, $toC['distance'] + $cToD['distance'] + $dToEnd['distance'] - $base['distance']);
                    $plan = self::candidate($pickup, $dropoff, $detourS, $detourM, $anchorA + $toC['time'], $anchorA + $toC['time'] + $cToD['time'], $weight, $maxDetourS);
                    if ($plan !== null && ($best === null || $plan->score < $best->score)) {
                        $best = $plan;
                    }
                }
            }

            return $best;
        }

        // Окна не пересекаются: крюки посадки и высадки независимы и складываются.
        $baseA = $cell(0, 0);
        $baseB = $cell(1, 1);
        if ($baseA === null || $baseB === null) {
            return null;
        }
        $ups = [];
        foreach ($pickups as $i => $pickup) {
            $to = $cell(0, $p($i));
            $back = $cell($p($i), 0);
            if ($to !== null && $back !== null) {
                $ups[] = [
                    'option' => $pickup,
                    's' => max(0.0, $to['time'] + $back['time'] - $baseA['time']),
                    'm' => max(0.0, $to['distance'] + $back['distance'] - $baseA['distance']),
                    'at' => $anchorA + $to['time'],
                ];
            }
        }
        $downs = [];
        foreach ($dropoffs as $j => $dropoff) {
            $to = $cell(1, $d($j));
            $back = $cell($d($j), 1);
            if ($to !== null && $back !== null) {
                $downs[] = [
                    'option' => $dropoff,
                    's' => max(0.0, $to['time'] + $back['time'] - $baseB['time']),
                    'm' => max(0.0, $to['distance'] + $back['distance'] - $baseB['distance']),
                    'to' => $to['time'],
                ];
            }
        }
        // Пар не больше 7×7: полный перебор честнее жадного выбора — лучшая
        // посадка и лучшая высадка по отдельности могут вместе превысить лимит крюка.
        foreach ($ups as $up) {
            foreach ($downs as $down) {
                $plan = self::candidate(
                    $up['option'],
                    $down['option'],
                    $up['s'] + $down['s'],
                    $up['m'] + $down['m'],
                    $up['at'],
                    // Крюк на посадке сдвигает всё, что после неё.
                    $anchorB + $up['s'] + $down['to'],
                    $weight,
                    $maxDetourS,
                );
                if ($plan !== null && ($best === null || $plan->score < $best->score)) {
                    $best = $plan;
                }
            }
        }

        return $best;
    }

    private static function candidate(
        Option $pickup,
        Option $dropoff,
        float $detourS,
        float $detourM,
        float $pickupAtS,
        float $dropoffAtS,
        float $weight,
        float $maxDetourS,
    ): ?Plan {
        if ($detourS > $maxDetourS || $pickup->tooFar() || $dropoff->tooFar()) {
            return null;
        }

        return new Plan(
            pickup: $pickup,
            dropoff: $dropoff,
            detourS: $detourS,
            detourM: $detourM,
            pickupAtS: $pickupAtS,
            dropoffAtS: $dropoffAtS,
            score: $detourS * $weight + $pickup->walkS + $dropoff->walkS,
        );
    }
}
