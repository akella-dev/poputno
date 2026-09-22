<?php

declare(strict_types=1);

namespace App\Action\Search;

use App\Domain\Matching\TripMatcher;
use App\Domain\Transfers\TransferPlanner;
use App\Domain\Trips\Trips;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\I18n\Translator;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/** Поиск попуток по маршруту: кто проезжает мимо A в сторону B в этот день. */
final readonly class SearchAction
{
    public function __construct(
        private TripMatcher $matcher,
        private TransferPlanner $transfers,
        private Trips $trips,
        private RateLimiter $limiter,
        private Translator $translator,
    ) {
    }

    public function __invoke(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->limiter->hit('search:' . ($request->getServerParams()['REMOTE_ADDR'] ?? '-'), 60, 60);
        $q = $this->query($request);

        $matches = $this->matcher->search(
            $q['a'], $q['b'], $q['a_label'], $q['b_label'], $q['day'], $q['day']->modify('+1 day'), $q['seats'],
            RequireAuth::optionalUserId($request),
            aRadius: $q['a_radius'],
            bRadius: $q['b_radius'],
        );

        $trips = $this->trips->findMany(array_column($matches, 'trip_id'));
        $items = [];
        foreach ($matches as $match) {
            if (isset($trips[$match['trip_id']])) {
                $items[] = $match + ['trip' => Trips::present($trips[$match['trip_id']])];
            }
        }

        return Json::respond($response, ['items' => $items]);
    }

    /**
     * Варианты с пересадкой — отдельным запросом: прямая выдача показывается
     * сразу, а пересадки догружаются следом.
     */
    public function transfers(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $this->limiter->hit('search:' . ($request->getServerParams()['REMOTE_ADDR'] ?? '-'), 60, 60);
        $q = $this->query($request);
        $exclude = array_filter(
            explode(',', Input::query($request)->optionalString('exclude', 2000) ?? ''),
            Input::isUuid(...),
        );

        $journeys = $this->transfers->find(
            $q['a'], $q['b'], $q['a_label'], $q['b_label'], $q['day'], $q['day']->modify('+1 day'), $q['seats'],
            RequireAuth::optionalUserId($request),
            array_values($exclude),
            $q['a_radius'],
            $q['b_radius'],
        );
        $trips = $this->trips->findMany(TransferPlanner::tripIds($journeys));
        foreach ($journeys as &$journey) {
            foreach ($journey['legs'] as &$leg) {
                $leg['trip'] = isset($trips[$leg['trip_id']]) ? Trips::present($trips[$leg['trip_id']]) : null;
            }
        }

        return Json::respond($response, ['items' => $journeys]);
    }

    /** @return array{a: \App\Domain\Geo\Point, b: \App\Domain\Geo\Point, a_label: string, b_label: string, day: \DateTimeImmutable, seats: int, a_radius: int, b_radius: int} */
    private function query(ServerRequestInterface $request): array
    {
        $in = Input::query($request);
        $a = $in->point('from');
        $b = $in->point('to');
        $aLabel = $in->optionalString('from_label', 160) ?? $this->translator->t('place.origin');
        $bLabel = $in->optionalString('to_label', 160) ?? $this->translator->t('place.dest');
        $day = $in->date('date');
        $seats = $in->int('seats', 1, 8, 1);
        // Радиус «готов сесть»: для города — весь город (см. Places::flexRadius).
        $aRadius = $in->int('from_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
        $bRadius = $in->int('to_radius', 0, TripMatcher::MAX_FLEX_RADIUS_M, TripMatcher::STOP_WALK_RADIUS_M);
        $in->validate();
        if ($a->distanceTo($b) < 1000) {
            $in->fail('to', 'search.too_close');
            $in->validate();
        }

        return ['a' => $a, 'b' => $b, 'a_label' => $aLabel, 'b_label' => $bLabel, 'day' => $day, 'seats' => $seats, 'a_radius' => $aRadius, 'b_radius' => $bRadius];
    }
}
