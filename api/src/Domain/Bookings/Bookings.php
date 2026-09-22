<?php

declare(strict_types=1);

namespace App\Domain\Bookings;

use App\Domain\Geocoding\Places;
use App\Domain\Users\Avatars;
use App\I18n\Translator;
use Doctrine\DBAL\Connection;

/** Чтение броней в форме, удобной интерфейсу. */
final readonly class Bookings
{
    private const string COLUMNS = "
        b.*,
        ST_Y(b.pickup::geometry) AS pickup_lat, ST_X(b.pickup::geometry) AS pickup_lon,
        ST_Y(b.dropoff::geometry) AS dropoff_lat, ST_X(b.dropoff::geometry) AS dropoff_lon,
        t.departure_at, t.origin_label, t.dest_label, t.status AS trip_status, t.driver_id,
        p.name AS passenger_name, p.avatar_seed AS passenger_seed, p.avatar_path AS passenger_avatar, p.phone AS passenger_phone,
        (SELECT round(avg(rating)::numeric, 1) FROM reviews WHERE target_id = b.passenger_id) AS passenger_rating,
        d.name AS driver_name, d.avatar_seed AS driver_seed, d.avatar_path AS driver_avatar, d.phone AS driver_phone";

    private const string FROM = '
        FROM bookings b
        JOIN trips t ON t.id = b.trip_id
        JOIN users p ON p.id = b.passenger_id
        JOIN users d ON d.id = t.driver_id';

    public function __construct(private Connection $db, private Translator $translator)
    {
    }

    /** Подписи поездки — на языке запроса (см. Places::labelSql). */
    private function columns(): string
    {
        $locale = $this->translator->locale();

        return str_replace(
            't.origin_label, t.dest_label',
            Places::labelSql('t.origin_label', 't.origin', $locale) . ' AS origin_label, ' . Places::labelSql('t.dest_label', 't.dest', $locale) . ' AS dest_label',
            self::COLUMNS,
        );
    }

    /** @return array<string, mixed>|null */
    public function find(string $id): ?array
    {
        $row = $this->db->fetchAssociative('SELECT ' . $this->columns() . self::FROM . ' WHERE b.id = ?', [$id]);

        return $row === false ? null : $row;
    }

    /** @return array<string, mixed>|null */
    public function activeFor(string $tripId, string $passengerId): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT ' . $this->columns() . self::FROM . "
              WHERE b.trip_id = ? AND b.passenger_id = ? AND b.status IN ('pending', 'confirmed', 'completed')
              ORDER BY b.created_at DESC LIMIT 1",
            [$tripId, $passengerId],
        );

        return $row === false ? null : self::present($row, true);
    }

    /**
     * Брони поездки для водителя.
     *
     * @return list<array<string, mixed>>
     */
    public function ofTrip(string $tripId): array
    {
        return array_map(
            static fn (array $r): array => self::present($r, true),
            $this->db->fetchAllAssociative(
                'SELECT ' . $this->columns() . self::FROM . " WHERE b.trip_id = ? AND b.status <> 'cancelled' ORDER BY b.created_at",
                [$tripId],
            ),
        );
    }

    /**
     * Поездки пассажира.
     *
     * @return list<array<string, mixed>>
     */
    public function ofPassenger(string $passengerId, bool $upcoming): array
    {
        $rows = $this->db->fetchAllAssociative(
            'SELECT ' . $this->columns() . ', ST_AsEncodedPolyline(ST_Simplify(ST_Force2D(t.route), 0.002), 6) AS polyline' . self::FROM . '
              WHERE b.passenger_id = :p AND ' . ($upcoming
                ? "b.status IN ('pending', 'confirmed') AND t.arrival_at > now() - interval '6 hours'"
                : "(b.status IN ('completed', 'rejected', 'cancelled') OR t.arrival_at <= now() - interval '6 hours')") . '
              ORDER BY t.departure_at ' . ($upcoming ? 'ASC' : 'DESC') . ' LIMIT 50',
            ['p' => $passengerId],
        );

        return array_map(static fn (array $r): array => self::present($r, $upcoming) + ['polyline' => $r['polyline']], $rows);
    }

    /**
     * @param array<string, mixed> $row
     * @param bool $withContacts телефон виден только участникам подтверждённой брони
     * @return array<string, mixed>
     */
    public static function present(array $row, bool $withContacts = false): array
    {
        $departure = new \DateTimeImmutable((string) $row['departure_at']);
        $confirmed = in_array($row['status'], ['confirmed', 'completed'], true);

        return [
            'id' => $row['id'],
            'trip_id' => $row['trip_id'],
            'status' => $row['status'],
            'trip_status' => $row['trip_status'],
            'seats' => (int) $row['seats'],
            'price' => (int) $row['price'],
            'price_parts' => json_decode((string) $row['price_parts'], true),
            'detour_s' => (int) $row['detour_s'],
            'distance_m' => (int) $row['distance_m'],
            'message' => $row['message'],
            'journey_id' => $row['journey_id'],
            'leg' => $row['leg'] === null ? null : (int) $row['leg'],
            'route' => $row['origin_label'] . ' → ' . $row['dest_label'],
            'pickup' => [
                'label' => $row['pickup_label'],
                'kind' => $row['pickup_kind'],
                'walk_s' => (int) $row['pickup_walk_s'],
                'access' => $row['pickup_access'],
                'point' => ['lat' => (float) $row['pickup_lat'], 'lon' => (float) $row['pickup_lon']],
                'at' => $departure->modify('+' . (int) $row['pickup_offset_s'] . ' seconds')->format(DATE_ATOM),
            ],
            'dropoff' => [
                'label' => $row['dropoff_label'],
                'kind' => $row['dropoff_kind'],
                'walk_s' => (int) $row['dropoff_walk_s'],
                'access' => $row['dropoff_access'],
                'point' => ['lat' => (float) $row['dropoff_lat'], 'lon' => (float) $row['dropoff_lon']],
                'at' => $departure->modify('+' . (int) $row['dropoff_offset_s'] . ' seconds')->format(DATE_ATOM),
            ],
            'passenger' => [
                'id' => $row['passenger_id'],
                'name' => $row['passenger_name'],
                'avatar_seed' => $row['passenger_seed'],
                'avatar_url' => Avatars::url($row['passenger_avatar']),
                'rating' => $row['passenger_rating'] === null ? null : (float) $row['passenger_rating'],
                'phone' => $withContacts && $confirmed ? $row['passenger_phone'] : null,
            ],
            'driver' => [
                'id' => $row['driver_id'],
                'name' => $row['driver_name'],
                'avatar_seed' => $row['driver_seed'],
                'avatar_url' => Avatars::url($row['driver_avatar']),
                'phone' => $withContacts && $confirmed ? $row['driver_phone'] : null,
            ],
            'created_at' => $row['created_at'],
        ];
    }
}
