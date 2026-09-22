<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\Transfers\Connection;
use App\Domain\Transfers\ConnectionScan;
use App\Domain\Transfers\TransferPlanner;
use PHPUnit\Framework\TestCase;

final class ConnectionScanTest extends TestCase
{
    private const int S = ConnectionScan::SOURCE;
    private const int T = ConnectionScan::TARGET;

    /** @param list<Connection> $c */
    private static function sorted(array $c): array
    {
        usort($c, static fn (Connection $a, Connection $b): int => $a->dep <=> $b->dep);

        return $c;
    }

    public function testFindsJourneyWithOneTransfer(): void
    {
        // A →(поездка 1)→ город 10 →(поездка 2)→ B.
        $connections = self::sorted([
            new Connection('t1', self::S, 10, 1000, 2000),
            new Connection('t2', 10, 20, 3000, 4000),
            new Connection('t2', 20, self::T, 4000, 5000),
        ]);
        $path = ConnectionScan::earliestArrival($connections, 0, 600, 3);

        self::assertNotNull($path);
        self::assertCount(2, $path);
        self::assertSame(['t1', 't2'], array_column($path, 'trip'));
        self::assertSame(10, $path[1]['from']);
        self::assertSame(5000, $path[1]['arr']);
    }

    public function testRespectsMinimalTransferTime(): void
    {
        // Вторая машина уезжает через 5 минут после прибытия первой — при запасе 20 минут не успеть.
        $connections = self::sorted([
            new Connection('t1', self::S, 10, 1000, 2000),
            new Connection('t2', 10, self::T, 2300, 3000),
        ]);

        self::assertNull(ConnectionScan::earliestArrival($connections, 0, 1200, 3));
        self::assertNotNull(ConnectionScan::earliestArrival($connections, 0, 60, 3));
    }

    public function testStayingInTheSameCarNeedsNoTransferTime(): void
    {
        $connections = self::sorted([
            new Connection('t1', self::S, 10, 1000, 2000),
            new Connection('t1', 10, 11, 2000, 2500),
            new Connection('t1', 11, self::T, 2500, 3000),
        ]);
        $path = ConnectionScan::earliestArrival($connections, 0, 1200, 3);

        self::assertNotNull($path);
        self::assertCount(1, $path, 'одно плечо — без пересадки');
    }

    public function testPicksEarliestArrivalAmongAlternatives(): void
    {
        $connections = self::sorted([
            new Connection('slow', self::S, 10, 1000, 5000),
            new Connection('fast', self::S, 11, 1500, 2500),
            new Connection('slow2', 10, self::T, 6000, 9000),
            new Connection('fast2', 11, self::T, 4000, 7000),
        ]);
        $path = ConnectionScan::earliestArrival($connections, 0, 600, 3);

        self::assertSame(['fast', 'fast2'], array_column($path ?? [], 'trip'));
    }

    public function testLimitsNumberOfLegs(): void
    {
        $connections = self::sorted([
            new Connection('a', self::S, 1, 100, 200),
            new Connection('b', 1, 2, 1000, 1100),
            new Connection('c', 2, 3, 2000, 2100),
            new Connection('d', 3, self::T, 3000, 3100),
        ]);

        self::assertNull(ConnectionScan::earliestArrival($connections, 0, 60, 3), 'четыре плеча при лимите в три');
        self::assertCount(4, ConnectionScan::earliestArrival($connections, 0, 60, 4) ?? []);
    }

    public function testConnectionsFromTripHubsAddVirtualAccessAndEgress(): void
    {
        // Поездка проходит A на 10% пути, затем города 1 и 2; B — на 90%.
        $hubs = ['t' => [
            ['place' => 1, 'at' => 2000, 'f' => 0.3],
            ['place' => 2, 'at' => 4000, 'f' => 0.7],
        ]];
        $access = ['t' => ['departure' => 0, 'm' => 1000.0, 'f' => 0.1]];
        $egress = ['t' => ['departure' => 0, 'm' => 5000.0, 'f' => 0.9]];
        $connections = TransferPlanner::connections($hubs, $access, $egress, []);

        $pairs = array_map(static fn (Connection $c): array => [$c->from, $c->to, $c->dep, $c->arr], $connections);
        self::assertContains([self::S, 1, 1000, 2000], $pairs, 'A → первый город после A');
        self::assertContains([1, 2, 2000, 4000], $pairs);
        self::assertContains([2, self::T, 4000, 5000], $pairs, 'последний город до B → B');
    }
}
