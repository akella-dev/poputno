<?php

declare(strict_types=1);

namespace App\Domain\Demand;

use App\Domain\Geo\Point;
use App\Domain\Matching\TripMatcher;
use App\Domain\Notifications\Notifier;
use App\Domain\Users\Users;
use App\I18n\Translator;
use DateTimeImmutable;
use Psr\Log\LoggerInterface;

/**
 * Новая поездка → открытые запросы по её маршруту → точный подбор тем же
 * TripMatcher → уведомление пассажиру со ссылкой, где вариант посадки уже
 * посчитан. Выполняется в worker'е по событию `trip.published`.
 *
 * Тот же путь проходит приглашение: водитель нашёл запрос сам и зовёт в свою
 * поездку. Бронь всё равно создаёт пассажир — приглашение только показывает
 * ему готовый вариант.
 */
final readonly class RequestMatching
{
    public function __construct(
        private RideRequests $requests,
        private TripMatcher $matcher,
        private Notifier $notifier,
        private Users $users,
        private Translator $translator,
        private LoggerInterface $logger,
    ) {
    }

    public function forTrip(string $tripId): int
    {
        $notified = 0;
        foreach ($this->requests->openAlongTrip($tripId) as $r) {
            if ($this->offer($r, $tripId, 'request.matched')) {
                $notified++;
            }
        }
        $this->logger->info('Запросы сопоставлены с поездкой', ['trip_id' => $tripId, 'notified' => $notified]);

        return $notified;
    }

    /**
     * Приглашение водителя. Проверки прав и мест — в действии; здесь остаётся
     * подбор: если пассажир уже не помещается в поездку, звать его незачем.
     *
     * @param array<string, mixed> $request строка `ride_requests`
     */
    public function invite(array $request, string $tripId, string $driverName): bool
    {
        return $this->offer($request, $tripId, 'request.invited', ['driver' => $driverName], 'invite');
    }

    /**
     * @param array<string, mixed> $r
     * @param array<string, scalar|null> $extra
     */
    private function offer(array $r, string $tripId, string $type, array $extra = [], string $source = 'auto'): bool
    {
        $a = new Point((float) $r['olat'], (float) $r['olon']);
        $b = new Point((float) $r['dlat'], (float) $r['dlon']);
        // Подпись точки посадки — на языке пассажира: он её и прочтёт.
        $this->translator->setLocale($this->users->locale((string) $r['passenger_id']));
        $match = $this->matcher->search(
            $a, $b, (string) $r['origin_label'], (string) $r['dest_label'],
            new DateTimeImmutable((string) $r['window_start']), new DateTimeImmutable((string) $r['window_end']),
            (int) $r['seats'], (string) $r['passenger_id'], $tripId,
            aRadius: (int) $r['origin_radius'],
            bRadius: (int) $r['dest_radius'],
        )[0] ?? null;
        if ($match === null || !$this->requests->recordMatch((string) $r['id'], $tripId, $match['detour_s'], $source)) {
            return false;
        }

        $at = (new DateTimeImmutable($match['pickup']['at']))->setTimezone(new \DateTimeZone('Europe/Moscow'));
        $link = '/trips/' . $tripId . '?' . http_build_query([
            'from' => $a->lat . ',' . $a->lon,
            'to' => $b->lat . ',' . $b->lon,
            'from_label' => $r['origin_label'],
            'to_label' => $r['dest_label'],
            'from_radius' => $r['origin_radius'],
            'to_radius' => $r['dest_radius'],
            'seats' => $r['seats'],
        ]);
        $this->notifier->notify(
            (string) $r['passenger_id'],
            $type,
            [
                'route' => "{$r['origin_label']} → {$r['dest_label']}",
                'date' => $at->format('d.m'),
                'time' => $at->format('H:i'),
                'pickup' => $match['pickup']['label'],
                'price' => (int) $match['price']['price'],
                ...$extra,
            ],
            $link,
            email: true,
        );

        return true;
    }
}
