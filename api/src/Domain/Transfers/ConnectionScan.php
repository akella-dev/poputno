<?php

declare(strict_types=1);

namespace App\Domain\Transfers;

/**
 * Connection Scan Algorithm (Dibbelt, Pajor, Strasser, Wagner, 2013) —
 * самое раннее прибытие по расписанию за один проход по связям,
 * отсортированным по времени отправления.
 *
 * Узлы — города на маршрутах (id из places) и два виртуальных: SOURCE (точка
 * пассажира) и TARGET (куда ему надо). Пересесть в городе можно, если после
 * прибытия туда остаётся не меньше `$minTransferS`. Число плеч ограничено.
 */
final class ConnectionScan
{
    public const int SOURCE = -1;
    public const int TARGET = -2;

    /**
     * @param list<Connection> $connections отсортированы по dep
     * @return list<array{trip: string, from: int, to: int, dep: int, arr: int}>|null плечи пути или null
     */
    public static function earliestArrival(array $connections, int $startTs, int $minTransferS, int $maxLegs): ?array
    {
        /** @var array<int, int> $arrival самое раннее прибытие в узел */
        $arrival = [self::SOURCE => $startTs];
        /** @var array<int, int> $legs сколько плеч понадобилось, чтобы попасть в узел */
        $legs = [self::SOURCE => 0];
        /** @var array<string, array{0: Connection, 1: int}> $boarded поездка → связь, где сели, и номер плеча */
        $boarded = [];
        /** @var array<int, array{0: Connection, 1: Connection}> $via узел → [связь посадки, связь высадки] */
        $via = [];

        foreach ($connections as $c) {
            if (isset($arrival[self::TARGET]) && $c->dep >= $arrival[self::TARGET]) {
                break; // дальше только более поздние отправления — лучше уже не будет
            }
            if (!isset($boarded[$c->trip])) {
                $at = $arrival[$c->from] ?? null;
                if ($at === null) {
                    continue;
                }
                $transfer = $c->from === self::SOURCE ? 0 : $minTransferS;
                $leg = $legs[$c->from] + 1;
                if ($at + $transfer > $c->dep || $leg > $maxLegs) {
                    continue;
                }
                $boarded[$c->trip] = [$c, $leg];
            }
            [$enter, $leg] = $boarded[$c->trip];
            if ($c->arr < ($arrival[$c->to] ?? PHP_INT_MAX)) {
                $arrival[$c->to] = $c->arr;
                $legs[$c->to] = $leg;
                $via[$c->to] = [$enter, $c];
            }
        }

        if (!isset($via[self::TARGET])) {
            return null;
        }

        $path = [];
        $stop = self::TARGET;
        $guard = 0;
        while ($stop !== self::SOURCE && $guard++ < 10) {
            [$enter, $exit] = $via[$stop];
            array_unshift($path, ['trip' => $enter->trip, 'from' => $enter->from, 'to' => $exit->to, 'dep' => $enter->dep, 'arr' => $exit->arr]);
            $stop = $enter->from;
        }

        return $stop === self::SOURCE ? $path : null;
    }
}
