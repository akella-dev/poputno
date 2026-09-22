<?php

declare(strict_types=1);

namespace App\Domain\Live;

use App\Domain\Geo\Point;
use App\Domain\Geocoding\Places;
use App\Domain\Notifications\Notifier;
use App\Domain\Users\Users;
use App\Http\ApiException;
use App\I18n\Translator;
use App\Infrastructure\EventBus;
use App\Infrastructure\Realtime;
use Doctrine\DBAL\Connection;

/**
 * Безопасность в поездке: ссылка «где я» для близких (без входа в аккаунт)
 * и SOS — письмо доверенным контактам с этой ссылкой и последней точкой.
 */
final readonly class Safety
{
    public function __construct(
        private Connection $db,
        private Users $users,
        private Notifier $notifier,
        private Realtime $realtime,
        private EventBus $events,
        private Translator $translator,
        private string $appUrl,
    ) {
    }

    /** Участник поездки: водитель или пассажир с подтверждённой бронью. */
    public function assertParticipant(string $tripId, string $userId): void
    {
        $ok = $this->db->fetchOne(
            "SELECT 1 FROM trips t
              WHERE t.id = :t AND (t.driver_id = :u OR EXISTS (
                    SELECT 1 FROM bookings b WHERE b.trip_id = t.id AND b.passenger_id = :u
                       AND b.status IN ('confirmed', 'completed')))",
            ['t' => $tripId, 'u' => $userId],
        );
        if (!$ok) {
            throw ApiException::forbidden('error.not_participant');
        }
    }

    /** Ссылка живёт до конца поездки и ещё 6 часов. */
    public function share(string $tripId, string $userId): string
    {
        $this->assertParticipant($tripId, $userId);
        $existing = $this->db->fetchOne(
            'SELECT token FROM share_links WHERE trip_id = ? AND user_id = ? AND expires_at > now()',
            [$tripId, $userId],
        );
        if (is_string($existing)) {
            return $existing;
        }
        $token = rtrim(strtr(base64_encode(random_bytes(18)), '+/', '-_'), '=');
        $this->db->executeStatement(
            "INSERT INTO share_links (token, trip_id, user_id, expires_at)
             SELECT ?, id, ?, arrival_at + interval '6 hours' FROM trips WHERE id = ?",
            [$token, $userId, $tripId],
        );

        return $token;
    }

    /**
     * Публичная карточка по ссылке: только то, что нужно близким.
     *
     * @return array<string, mixed>|null
     */
    public function shared(string $token): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT t.id, t.status, t.departure_at, t.arrival_at,
                    ' . Places::labelSql('t.origin_label', 't.origin', $this->translator->locale()) . ' AS origin_label,
                    ' . Places::labelSql('t.dest_label', 't.dest', $this->translator->locale()) . " AS dest_label,
                    ST_AsEncodedPolyline(ST_Force2D(t.route), 6) AS polyline,
                    ST_Y(t.origin::geometry) AS olat, ST_X(t.origin::geometry) AS olon,
                    ST_Y(t.dest::geometry) AS dlat, ST_X(t.dest::geometry) AS dlon,
                    d.name AS driver_name, c.brand, c.model, c.color, c.plate,
                    s.name AS sharer_name
               FROM share_links l
               JOIN trips t ON t.id = l.trip_id
               JOIN users d ON d.id = t.driver_id
               JOIN cars c ON c.id = t.car_id
               JOIN users s ON s.id = l.user_id
              WHERE l.token = ? AND l.expires_at > now()",
            [$token],
        );
        if ($row === false) {
            return null;
        }

        return [
            'trip_id' => $row['id'],
            'status' => $row['status'],
            'route' => $row['origin_label'] . ' → ' . $row['dest_label'],
            'origin' => ['lat' => (float) $row['olat'], 'lon' => (float) $row['olon']],
            'dest' => ['lat' => (float) $row['dlat'], 'lon' => (float) $row['dlon']],
            'departure_at' => (new \DateTimeImmutable((string) $row['departure_at']))->format(DATE_ATOM),
            'arrival_at' => (new \DateTimeImmutable((string) $row['arrival_at']))->format(DATE_ATOM),
            'polyline' => $row['polyline'],
            'driver' => $row['driver_name'],
            'car' => trim("{$row['color']} {$row['brand']} {$row['model']}" . ($row['plate'] ? " · {$row['plate']}" : '')),
            'sharer' => $row['sharer_name'],
        ];
    }

    /** @return int сколько контактов получили письмо */
    public function sos(string $tripId, string $userId, ?Point $point): int
    {
        $this->assertParticipant($tripId, $userId);
        $this->db->executeStatement(
            'INSERT INTO sos_events (trip_id, user_id, point) VALUES (?, ?, ?::geography)',
            [$tripId, $userId, $point?->wkt()],
        );
        // Контакты — близкие того, кто нажал SOS: пишем на его языке.
        $locale = $this->users->locale($userId);
        $link = $this->appUrl . Translator::path('/share/' . $this->share($tripId, $userId), $locale);
        $name = $this->users->name($userId);
        $where = $point !== null
            ? $this->translator->t('sos.where', ['url' => sprintf('https://www.openstreetmap.org/?mlat=%.5F&mlon=%.5F#map=16/%.5F/%.5F', $point->lat, $point->lon, $point->lat, $point->lon)], $locale)
            : $this->translator->t('sos.nowhere', [], $locale);

        $contacts = $this->users->trustedContacts($userId);
        foreach ($contacts as $contact) {
            $this->events->publish('mail.send', [
                'to' => $contact['email'],
                'locale' => $locale,
                'subject' => $this->translator->t('sos.subject', ['name' => $name], $locale),
                'text' => $this->translator->t('sos.text', ['contact' => $contact['name'], 'name' => $name, 'where' => $where, 'link' => $link], $locale),
            ]);
        }
        $this->notifier->notify($userId, 'sos.sent', ['contacts' => count($contacts)]);
        $this->realtime->emit(['trip:' . $tripId], 'sos', ['user_id' => $userId, 'name' => $name, 'point' => $point?->jsonSerialize()]);

        return count($contacts);
    }
}
