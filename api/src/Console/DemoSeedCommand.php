<?php

declare(strict_types=1);

namespace App\Console;

use App\Domain\Admin\Settings;
use App\Domain\Admin\Staff;
use App\Domain\Bookings\BookingService;
use App\Domain\Geo\Point;
use App\Domain\Matching\TripMatcher;
use App\Domain\Pricing\PriceCalculator;
use App\Domain\Routing\RoutingUnavailable;
use App\Domain\Routing\Valhalla;
use App\Domain\Trips\Trips;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Throwable;

/**
 * Демо-данные для защиты: люди, машины, поездки по популярным направлениям
 * ЦФО и СЗФО на ближайшие дни, брони, прошедшие поездки с отзывами и запросы
 * пассажиров для карты спроса. Маршруты — настоящие, из Valhalla.
 *
 * Для входа: driver@poputno.local и passenger@poputno.local, пароль demo12345.
 */
#[AsCommand(name: 'demo:seed', description: 'Заполнить базу демо-данными')]
final class DemoSeedCommand extends Command
{
    private const string PASSWORD = 'demo12345';

    /**
     * Постоянные демо-аккаунты: [почта, имя, о себе, телефон, роль]. Сотрудники
     * тоже ездят — иначе их карточки в админке пустые и показывать на них
     * нечего.
     */
    private const array PEOPLE = [
        ['driver@poputno.local', 'Андрей Водитель', 'Езжу Москва — Питер по выходным. Не курю, музыка негромко.', '+7 916 240-11-07', 'user'],
        ['passenger@poputno.local', 'Мария Попутчица', 'Студентка, часто езжу к родителям в Тверь.', '+7 916 240-11-08', 'user'],
        ['admin@poputno.local', 'Ольга Администратор', 'Слежу за порядком: модерация, поддержка и настройки сервиса.', '+7 916 240-11-09', Staff::ADMIN],
        ['support@poputno.local', 'Пётр Поддержка', 'Отвечаю на вопросы и разбираю жалобы. Сам вожу по выходным.', '+7 916 240-11-10', Staff::SUPPORT],
    ];

    /** Направления: [откуда, куда, вес]. Названия — как в places. */
    private const array CORRIDORS = [
        ['Москва', 'Санкт-Петербург', 10], ['Москва', 'Тверь', 6], ['Москва', 'Ярославль', 6],
        ['Москва', 'Владимир', 5], ['Москва', 'Рязань', 5], ['Москва', 'Тула', 5], ['Москва', 'Калуга', 4],
        ['Москва', 'Смоленск', 4], ['Москва', 'Воронеж', 5], ['Москва', 'Курск', 3], ['Москва', 'Белгород', 3],
        ['Москва', 'Брянск', 3], ['Москва', 'Орёл', 3], ['Москва', 'Иваново', 3], ['Москва', 'Кострома', 3],
        ['Москва', 'Вологда', 2], ['Москва', 'Великий Новгород', 3], ['Москва', 'Липецк', 3], ['Москва', 'Тамбов', 2],
        ['Санкт-Петербург', 'Петрозаводск', 4], ['Санкт-Петербург', 'Псков', 4], ['Санкт-Петербург', 'Великий Новгород', 5],
        ['Санкт-Петербург', 'Тверь', 3], ['Санкт-Петербург', 'Вологда', 2], ['Санкт-Петербург', 'Выборг', 3],
        ['Ярославль', 'Вологда', 2], ['Тверь', 'Ярославль', 1], ['Тула', 'Орёл', 1], ['Воронеж', 'Белгород', 2],
        ['Рязань', 'Тула', 1], ['Великий Новгород', 'Псков', 1], ['Смоленск', 'Брянск', 1],
    ];

    private const array FIRST_NAMES = [
        'Александр', 'Дмитрий', 'Максим', 'Сергей', 'Андрей', 'Алексей', 'Артём', 'Илья', 'Кирилл', 'Михаил',
        'Никита', 'Роман', 'Егор', 'Павел', 'Иван', 'Анна', 'Мария', 'Елена', 'Ольга', 'Наталья', 'Екатерина',
        'Татьяна', 'Юлия', 'Ирина', 'Дарья', 'Алина', 'Полина', 'Виктория', 'Ксения', 'Софья',
    ];

    private const array CARS = [
        ['Lada', 'Vesta', 'ai92', 7.2], ['Lada', 'Granta', 'ai92', 6.9], ['Kia', 'Rio', 'ai92', 6.8],
        ['Hyundai', 'Solaris', 'ai92', 6.7], ['Skoda', 'Octavia', 'ai95', 6.8], ['Volkswagen', 'Polo', 'ai95', 6.4],
        ['Toyota', 'Camry', 'ai95', 8.9], ['Haval', 'Jolion', 'ai95', 8.1], ['Chery', 'Tiggo 7 Pro', 'ai95', 8.6],
        ['Geely', 'Coolray', 'ai95', 7.9], ['Renault', 'Duster', 'diesel', 6.3], ['Kia', 'Sportage', 'ai95', 8.7],
        ['Lada', 'Largus', 'lpg', 10.5], ['Tesla', 'Model 3', 'electric', 15.5],
    ];

    private const array COLORS = ['белый', 'чёрный', 'серый', 'серебристый', 'синий', 'красный', 'зелёный'];

    private const array REVIEWS = [
        5 => ['Отличная поездка, всё вовремя', 'Аккуратно водит, приятная музыка', 'Рекомендую, забрал прямо у заправки', 'Всё супер, поедем ещё'],
        4 => ['Хорошо, но задержались на полчаса', 'Нормально, чуть шумно в салоне', 'Всё ок, немного разговорчивый'],
        3 => ['Опоздал на посадку', 'Долго стояли на заправке'],
    ];

    /** @var array<string, array{id: int, point: Point, name: string}> */
    private array $cityCache = [];

    /** Пароль у всех демо-аккаунтов один, а argon2id дорог — считаем хэш однажды. */
    private ?string $passwordHash = null;

    public function __construct(
        private readonly Connection $db,
        private readonly Valhalla $valhalla,
        private readonly Trips $trips,
        private readonly PriceCalculator $pricing,
        private readonly BookingService $bookings,
        private readonly TripMatcher $matcher,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('trips', null, InputOption::VALUE_REQUIRED, 'Сколько будущих поездок', '140')
            ->addOption('days', null, InputOption::VALUE_REQUIRED, 'На сколько дней вперёд', '7')
            ->addOption('fresh', null, InputOption::VALUE_NONE, 'Сначала очистить все пользовательские данные (справочники OSM остаются)');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        mt_srand(20260919);
        if ($input->getOption('fresh')) {
            // Полный сброс пользовательских данных: на поездки людей ссылаются
            // брони, отзывы и чаты — чистим всё разом, справочники OSM не трогаем.
            $this->db->executeStatement('TRUNCATE users CASCADE');
            // CASCADE задевает и служебные таблицы со ссылками на людей —
            // журнал, аудит и настройки. Журнал с аудитом после сброса и
            // должны быть пустыми, а настройки возвращаем к значениям по умолчанию.
            foreach (Settings::SCHEMA as $key => $rules) {
                $this->db->executeStatement(
                    'INSERT INTO app_settings (key, value) VALUES (?, ?::jsonb) ON CONFLICT (key) DO NOTHING',
                    [$key, json_encode($rules['default'])],
                );
            }
            $output->writeln('→ пользовательские данные очищены');
        }
        if ($this->db->fetchOne("SELECT 1 FROM users WHERE email = 'driver@poputno.local'")) {
            // Повторный запуск не пересоздаёт стенд, но доводит его до
            // текущего состава: появился новый демо-аккаунт — он добавится
            // к уже накопленным данным, без сброса всего.
            $added = $this->topUp($output);
            if ($added === 0) {
                $output->writeln('<comment>Демо-данные уже есть — запустите с --fresh, чтобы пересоздать</comment>');
            }

            return Command::SUCCESS;
        }

        $users = $this->createUsers(46);
        $output->writeln('→ людей: ' . count($users));
        $drivers = array_slice($users, 0, 30);
        $passengers = array_slice($users, 30);
        array_unshift($passengers, $this->userId('passenger@poputno.local'));
        // Поддержка возит сама, администратор ездит попутчиком: в админке обе
        // карточки должны быть живыми, а не пустыми строчками списка.
        $support = $this->userId('support@poputno.local');
        $admin = $this->userId('admin@poputno.local');
        $drivers[] = $support;
        $passengers[] = $admin;

        $cars = [];
        foreach ($drivers as $driverId) {
            $cars[$driverId] = $this->createCar($driverId);
        }

        $tz = new DateTimeZone('Europe/Moscow');
        $days = (int) $input->getOption('days');
        $count = (int) $input->getOption('trips');

        // Прошедшие поездки — для рейтингов и отзывов.
        $past = 0;
        for ($i = 0; $i < 40; $i++) {
            $driver = $drivers[array_rand($drivers)];
            $when = (new DateTimeImmutable('today', $tz))->modify('-' . mt_rand(3, 60) . ' days')->setTime(mt_rand(6, 19), [0, 15, 30, 45][mt_rand(0, 3)]);
            $tripId = $this->createTrip($driver, $cars[$driver], $when, allowPast: true);
            if ($tripId !== null) {
                $this->completeWithReviews($tripId, $driver, $passengers);
                $past++;
            }
        }
        $output->writeln("→ прошедших поездок с отзывами: {$past}");

        // Будущие поездки. Демо-водитель получает свою пару на завтра — для живой поездки.
        $demoDriver = $this->userId('driver@poputno.local');
        $tomorrow = (new DateTimeImmutable('tomorrow', $tz))->setTime(9, 0);
        // Крюк до 20 минут и без мгновенной брони — чтобы показать и подбор посадки, и подтверждение.
        $demoTrip = $this->createTrip($demoDriver, $cars[$demoDriver], $tomorrow, corridor: ['Москва', 'Санкт-Петербург'], maxDetourS: 1200, instant: false);
        $future = [];
        $progress = 0;
        while (count($future) < $count && $progress++ < $count * 2) {
            $driver = $drivers[array_rand($drivers)];
            $day = (new DateTimeImmutable('today', $tz))->modify('+' . mt_rand(0, $days - 1) . ' days');
            $hour = [6, 7, 7, 8, 8, 9, 10, 12, 14, 16, 17, 18, 19, 21][mt_rand(0, 13)];
            $when = $day->setTime($hour, [0, 15, 30, 45][mt_rand(0, 3)]);
            if ($when < new DateTimeImmutable('+2 hours')) {
                $when = $when->modify('+1 day');
            }
            $tripId = $this->createTrip($driver, $cars[$driver], $when);
            if ($tripId !== null) {
                $future[] = $tripId;
                if (count($future) % 20 === 0) {
                    $output->writeln('  поездок: ' . count($future));
                }
            }
        }
        $output->writeln('→ будущих поездок: ' . count($future) + ($demoTrip ? 1 : 0));

        // Брони: пассажиры садятся по пути — маршруты водителей перестраиваются.
        $booked = 0;
        foreach (array_slice($future, 0, 45) as $tripId) {
            $booked += $this->bookAlong($tripId, $passengers);
        }
        if ($demoTrip !== null) {
            // На демо-поездке — двое попутчиков по пути, одно место свободно:
            // водителю есть что показать в живой поездке, пассажиру — что забронировать.
            $booked += $this->bookBetween($demoTrip, $passengers[1], 'Зеленоград', 'Санкт-Петербург');
            $booked += $this->bookBetween($demoTrip, $passengers[2], 'Химки', 'Окуловка');
        }
        // Случайный выбор мог обойти сотрудников стороной — их поездку и бронь
        // делаем отдельно, чтобы показ админки не зависел от жребия.
        $staffTrip = $this->createTrip(
            $support,
            $cars[$support],
            (new DateTimeImmutable('tomorrow', $tz))->setTime(18, 30),
            corridor: ['Москва', 'Тула'],
        );
        if ($staffTrip !== null) {
            $future[] = $staffTrip;
            $booked += $this->bookAlong($staffTrip, $passengers);
        }
        foreach (array_slice($future, 0, 12) as $tripId) {
            if ($this->bookAlong($tripId, [$admin]) > 0) {
                $booked++;
                break;
            }
        }
        $output->writeln("→ подтверждённых броней: {$booked}");

        // Переписка: пустой список сообщений в демо показывать нечего, а
        // договориться о месте встречи — главный повод писать друг другу.
        $chats = 0;
        if ($demoTrip !== null) {
            $chats += $this->chat($demoTrip, $demoDriver, $passengers[1], [
                [false, 'Здравствуйте! Подскажите, где удобнее встретиться?', 210],
                [true, 'Привет! Могу подобрать на съезде с трассы — точное место пришлю утром.', 205],
                [false, 'Хорошо. У меня рюкзак и небольшой чемодан, влезет?', 40],
                [true, 'Да, багажник почти пустой.', 35],
                [false, 'Спасибо! Тогда до завтра.', 6],
            ]);
        }
        $first = $future[0] ?? null;
        if ($first !== null) {
            $chats += $this->chat($first, (string) $this->db->fetchOne('SELECT driver_id FROM trips WHERE id = ?', [$first]), $passengers[0], [
                [false, 'Добрый день! Еду с небольшой собакой в переноске — ничего?', 120],
                [true, 'Здравствуйте! Да, если переноска на коленях — без проблем.', 95],
                [true, 'Выезжаю вовремя, напишу, когда буду подъезжать.', 90],
            ]);
        }
        $output->writeln("→ сообщений в диалогах: {$chats}");

        $requests = $this->createRequests($passengers, $days);
        $output->writeln("→ запросов попуток: {$requests}");
        $output->writeln('<info>✓ готово. Вход: ' . implode(' / ', array_column(self::PEOPLE, 0)) . ', пароль ' . self::PASSWORD . '</info>');

        return Command::SUCCESS;
    }

    /**
     * Диалог по поездке. Последнее сообщение остаётся непрочитанным — так в
     * демо видно и счётчик в шапке, и черту «новые сообщения» в переписке.
     *
     * @param list<array{bool, string, int}> $lines [от водителя?, текст, сколько минут назад]
     * @return int сколько сообщений записано
     */
    private function chat(string $tripId, string $driverId, string $passengerId, array $lines): int
    {
        $last = count($lines) - 1;
        foreach ($lines as $i => [$fromDriver, $body, $ago]) {
            $this->db->executeStatement(
                'INSERT INTO messages (trip_id, passenger_id, sender_id, body, created_at, read_at)
                 VALUES (?, ?, ?, ?, now() - make_interval(mins => ?), ' . ($i === $last ? 'NULL' : 'now()') . ')',
                [$tripId, $passengerId, $fromDriver ? $driverId : $passengerId, $body, $ago],
            );
        }

        return count($lines);
    }

    /** @return list<string> */
    private function createUsers(int $count): array
    {
        $ids = [];
        // Постоянные аккаунты идут первыми: на них построен сценарий показа.
        // Сотрудники создаются здесь же, но в общий список не попадают — их
        // роли в поездках назначаются отдельно.
        foreach (self::PEOPLE as [$email, $name, $bio, $phone, $role]) {
            $id = $this->insertUser($email, $name, $bio, $phone);
            if ($role !== 'user') {
                $this->db->executeStatement('UPDATE users SET role = ? WHERE id = ?', [$role, $id]);
                continue;
            }
            $ids[] = $id;
        }
        for ($i = 1; count($ids) < $count; $i++) {
            $name = self::FIRST_NAMES[mt_rand(0, count(self::FIRST_NAMES) - 1)];
            $ids[] = $this->insertUser("user{$i}@poputno.local", $name);
        }
        // Демо-пассажир — не водитель: убираем его из начала списка водителей.
        [$driver, $passenger] = [$ids[0], $ids[1]];

        return [$driver, ...array_slice($ids, 2), $passenger];
    }

    private function insertUser(string $email, string $name, ?string $bio = null, ?string $phone = null): string
    {
        $prefs = [
            'chat' => ['quiet', 'normal', 'talkative'][mt_rand(0, 2)],
            'music' => ['no', 'quiet', 'yes'][mt_rand(0, 2)],
            'smoking' => mt_rand(0, 9) === 0 ? 'yes' : 'no',
            'pets' => mt_rand(0, 3) === 0 ? 'yes' : 'no',
        ];

        $this->passwordHash ??= password_hash(self::PASSWORD, PASSWORD_ARGON2ID);

        return (string) $this->db->fetchOne(
            'INSERT INTO users (email, password_hash, name, bio, phone, birth_year, avatar_seed, prefs, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, now() - make_interval(days => ?)) RETURNING id',
            [$email, $this->passwordHash, $name, $bio, $phone, mt_rand(1968, 2004), bin2hex(random_bytes(6)), json_encode($prefs), mt_rand(30, 900)],
        );
    }

    private function userId(string $email): string
    {
        return (string) $this->db->fetchOne('SELECT id FROM users WHERE email = ?', [$email]);
    }

    /**
     * Довести существующий стенд до нынешнего состава демо-аккаунтов: завести
     * тех, кого ещё нет, и дать им историю на уже созданных поездках. Появился
     * новый демо-аккаунт — пересоздавать ради него весь стенд незачем.
     *
     * @return int сколько аккаунтов добавили
     */
    private function topUp(OutputInterface $output): int
    {
        $touched = 0;
        foreach (self::PEOPLE as [$email, $name, $bio, $phone, $role]) {
            $id = $this->db->fetchOne('SELECT id FROM users WHERE email = ?', [$email]);
            if (!is_string($id)) {
                $id = $this->insertUser($email, $name, $bio, $phone);
                if ($role !== 'user') {
                    $this->db->executeStatement('UPDATE users SET role = ? WHERE id = ?', [$role, $id]);
                }
                $output->writeln("→ добавлен демо-аккаунт {$email} ({$role})");
                $touched++;
            }
            // Аккаунт без единой поездки и брони показывать нечем — добавляем
            // историю и тем, кто уже был заведён раньше, но пустым.
            $has = $this->db->fetchOne(
                'SELECT 1 FROM (SELECT 1 FROM trips WHERE driver_id = :id
                                UNION ALL SELECT 1 FROM bookings WHERE passenger_id = :id) t LIMIT 1',
                ['id' => $id],
            );
            if ($has === false) {
                $this->fillHistory($id, asDriver: $role === Staff::SUPPORT);
                $output->writeln("→ {$email}: добавлена история поездок");
                $touched++;
            }
        }

        return $touched;
    }

    /** История новому аккаунту: водителю — поездка с попутчиком, остальным — бронь. */
    private function fillHistory(string $userId, bool $asDriver): void
    {
        $tz = new DateTimeZone('Europe/Moscow');
        if ($asDriver) {
            $trip = $this->createTrip(
                $userId,
                $this->createCar($userId),
                (new DateTimeImmutable('tomorrow', $tz))->setTime(18, 30),
                corridor: ['Москва', 'Тула'],
            );
            if ($trip !== null) {
                $riders = $this->db->fetchFirstColumn(
                    "SELECT id FROM users WHERE role = 'user' AND id <> ? ORDER BY random() LIMIT 5",
                    [$userId],
                );
                $this->bookAlong($trip, array_map(strval(...), $riders));
            }

            return;
        }
        // Первая поездка, куда попутчик вообще влезает: не каждая подходит по
        // местам и крюку, поэтому перебираем ближайшие.
        foreach ($this->db->fetchFirstColumn(
            "SELECT id FROM trips WHERE status = 'published' AND departure_at > now() + interval '3 hours'
              ORDER BY departure_at LIMIT 12",
        ) as $tripId) {
            if ($this->bookAlong((string) $tripId, [$userId]) > 0) {
                return;
            }
        }
    }

    /** @return array{id: string, fuel: string, consumption: float, seats: int} */
    private function createCar(string $userId): array
    {
        [$brand, $model, $fuel, $consumption] = self::CARS[mt_rand(0, count(self::CARS) - 1)];
        $seats = mt_rand(0, 4) === 0 ? 4 : 3;
        $letters = 'АВЕКМНОРСТУХ';
        $plate = mb_substr($letters, mt_rand(0, 11), 1) . mt_rand(100, 999) . mb_substr($letters, mt_rand(0, 11), 1) . mb_substr($letters, mt_rand(0, 11), 1) . [77, 97, 199, 777, 78, 178, 69, 76, 50][mt_rand(0, 8)];
        $id = (string) $this->db->fetchOne(
            'INSERT INTO cars (user_id, brand, model, color, plate, fuel, consumption, seats) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
            [$userId, $brand, $model, self::COLORS[mt_rand(0, count(self::COLORS) - 1)], $plate, $fuel, $consumption, $seats],
        );

        return ['id' => $id, 'fuel' => $fuel, 'consumption' => $consumption, 'seats' => $seats];
    }

    /**
     * @param array{id: string, fuel: string, consumption: float, seats: int} $car
     * @param array{0: string, 1: string}|null $corridor
     */
    private function createTrip(string $driverId, array $car, DateTimeImmutable $when, ?array $corridor = null, bool $allowPast = false, ?int $maxDetourS = null, ?bool $instant = null): ?string
    {
        [$from, $to] = $corridor ?? $this->pickCorridor();
        $a = $this->city($from);
        $b = $this->city($to);
        if ($a === null || $b === null) {
            return null;
        }
        // Старт и финиш — не точно в центре: водители живут в разных районах.
        $origin = self::jitter($a['point'], 4000);
        $dest = self::jitter($b['point'], 3000);
        try {
            $routes = $this->valhalla->route([$origin, $dest], alternates: 1);
        } catch (RoutingUnavailable) {
            return null;
        }
        // Каждый четвёртый выбирает альтернативу — часто это бесплатная дорога.
        $route = count($routes) > 1 && mt_rand(0, 3) === 0 ? $routes[1] : $routes[0];

        $seats = $car['seats'];
        $cost = $this->pricing->tripCost($route->distanceM, $route->tollM, $car['fuel'], $car['consumption'], $seats);
        $price = max(PriceCalculator::ROUND_TO, (int) (round($cost['seat_cap'] * mt_rand(75, 100) / 100 / 10) * 10));
        if (!$allowPast && $when < new DateTimeImmutable()) {
            return null;
        }

        $id = $this->trips->insert([
            'driver_id' => $driverId,
            'car_id' => $car['id'],
            'origin' => $origin,
            'origin_label' => $from,
            'dest' => $dest,
            'dest_label' => $to,
            'departure_at' => $when,
            'seats' => $seats,
            'max_detour_s' => $maxDetourS ?? [600, 900, 900, 1200, 1500][mt_rand(0, 4)],
            'price' => min($price, $cost['seat_cap']),
            'price_cap' => $cost['seat_cap'],
            'cost' => $cost,
            'instant_booking' => $instant ?? mt_rand(0, 2) === 0,
            'comment' => [null, null, 'Багаж — один чемодан на человека.', 'Выезжаю без опозданий, жду не больше 5 минут.', 'Могу взять небольшую посылку.', 'Остановка на кофе по пути.'][mt_rand(0, 5)],
        ], $route);
        $this->trips->rebuildHubs($id);

        return $id;
    }

    /** @return array{0: string, 1: string} */
    private function pickCorridor(): array
    {
        $total = array_sum(array_column(self::CORRIDORS, 2));
        $roll = mt_rand(1, $total);
        foreach (self::CORRIDORS as [$a, $b, $w]) {
            $roll -= $w;
            if ($roll <= 0) {
                return mt_rand(0, 1) === 0 ? [$a, $b] : [$b, $a];
            }
        }

        return ['Москва', 'Тверь'];
    }

    /** @return array{id: int, point: Point, name: string}|null */
    private function city(string $name): ?array
    {
        if (!isset($this->cityCache[$name])) {
            $row = $this->db->fetchAssociative(
                "SELECT id, name, ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lon
                   FROM places WHERE name = ? AND kind IN ('city', 'town') ORDER BY population DESC NULLS LAST LIMIT 1",
                [$name],
            );
            if ($row === false) {
                return null;
            }
            $this->cityCache[$name] = ['id' => (int) $row['id'], 'point' => new Point((float) $row['lat'], (float) $row['lon']), 'name' => $row['name']];
        }

        return $this->cityCache[$name];
    }

    private static function jitter(Point $p, int $meters): Point
    {
        $dLat = (mt_rand(-1000, 1000) / 1000) * $meters / 111_000;
        $dLon = (mt_rand(-1000, 1000) / 1000) * $meters / (111_000 * cos(deg2rad($p->lat)));

        return new Point($p->lat + $dLat, $p->lon + $dLon);
    }

    /**
     * Пассажиры садятся в городах по пути: берём узлы маршрута (trip_hubs) и
     * ищем вариант тем же TripMatcher, что и живой поиск.
     *
     * @param list<string> $passengers
     */
    private function bookAlong(string $tripId, array $passengers, int $max = 1): int
    {
        $hubs = $this->trips->hubs($tripId);
        if (count($hubs) < 2) {
            return 0;
        }
        $trip = $this->trips->find($tripId);
        $booked = 0;
        for ($k = 0; $k < $max; $k++) {
            $i = mt_rand(0, count($hubs) - 2);
            $j = mt_rand($i + 1, count($hubs) - 1);
            $from = $this->placePoint((int) $hubs[$i]['place_id']);
            $to = $this->placePoint((int) $hubs[$j]['place_id']);
            $passenger = $passengers[mt_rand(0, count($passengers) - 1)];
            if ($from === null || $to === null || $passenger === $trip['driver_id']) {
                continue;
            }
            try {
                $departure = new DateTimeImmutable((string) $trip['departure_at']);
                $match = $this->matcher->search(
                    $from['point'], $to['point'], $from['name'], $to['name'],
                    $departure->modify('-1 day'), $departure->modify('+2 days'), 1, $passenger, $tripId,
                    aRadius: $from['radius'], bRadius: $to['radius'],
                )[0] ?? null;
                if ($match === null) {
                    continue;
                }
                $bookingId = $this->bookings->book(
                    $tripId, $passenger, $from['point'], $to['point'], $from['name'], $to['name'], 1,
                    ['pickup' => $match['pickup']['key'], 'dropoff' => $match['dropoff']['key']],
                    null, aRadius: $from['radius'], bRadius: $to['radius'],
                );
                if ($this->db->fetchOne('SELECT status FROM bookings WHERE id = ?', [$bookingId]) === 'pending') {
                    $this->bookings->confirm($bookingId, (string) $trip['driver_id']);
                }
                $booked++;
            } catch (Throwable) {
                continue;
            }
        }

        return $booked;
    }

    /** Бронь между двумя городами по имени — для предсказуемой демо-поездки. */
    private function bookBetween(string $tripId, string $passenger, string $from, string $to): int
    {
        $a = $this->db->fetchOne("SELECT id FROM places WHERE name = ? AND kind IN ('city', 'town') ORDER BY population DESC NULLS LAST LIMIT 1", [$from]);
        $b = $this->db->fetchOne("SELECT id FROM places WHERE name = ? AND kind IN ('city', 'town') ORDER BY population DESC NULLS LAST LIMIT 1", [$to]);
        $a = $a === false ? null : $this->placePoint((int) $a);
        $b = $b === false ? null : $this->placePoint((int) $b);
        $trip = $this->trips->find($tripId);
        if ($a === null || $b === null || $trip === null) {
            return 0;
        }
        try {
            $departure = new DateTimeImmutable((string) $trip['departure_at']);
            $match = $this->matcher->search(
                $a['point'], $b['point'], $a['name'], $b['name'],
                $departure->modify('-1 day'), $departure->modify('+2 days'), 1, $passenger, $tripId,
                aRadius: $a['radius'], bRadius: $b['radius'],
            )[0] ?? null;
            if ($match === null) {
                return 0;
            }
            $bookingId = $this->bookings->book(
                $tripId, $passenger, $a['point'], $b['point'], $a['name'], $b['name'], 1,
                ['pickup' => $match['pickup']['key'], 'dropoff' => $match['dropoff']['key']],
                'Добрый день! Буду вовремя.', aRadius: $a['radius'], bRadius: $b['radius'],
            );
            if ($this->db->fetchOne('SELECT status FROM bookings WHERE id = ?', [$bookingId]) === 'pending') {
                $this->bookings->confirm($bookingId, (string) $trip['driver_id']);
            }

            return 1;
        } catch (Throwable) {
            return 0;
        }
    }

    /** @return array{point: Point, name: string, radius: int}|null */
    private function placePoint(int $placeId): ?array
    {
        $row = $this->db->fetchAssociative(
            'SELECT name, kind, population, ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lon FROM places WHERE id = ?',
            [$placeId],
        );

        return $row === false ? null : [
            'point' => new Point((float) $row['lat'], (float) $row['lon']),
            'name' => (string) $row['name'],
            'radius' => \App\Domain\Geocoding\Places::flexRadius((string) $row['kind'], $row['population'] === null ? null : (int) $row['population']),
        ];
    }

    /** @param list<string> $passengers */
    private function completeWithReviews(string $tripId, string $driverId, array $passengers): void
    {
        $trip = $this->trips->find($tripId);
        $riders = array_rand(array_flip($passengers), mt_rand(1, 3));
        foreach ((array) $riders as $passengerId) {
            $this->db->executeStatement(
                "INSERT INTO bookings (trip_id, passenger_id, seats, pickup, pickup_label, dropoff, dropoff_label,
                        pickup_offset_s, dropoff_offset_s, distance_m, price, price_parts, status)
                 VALUES (?, ?, 1, ?::geography, ?, ?::geography, ?, 0, ?, ?, ?, '{}', 'completed')",
                [$tripId, $passengerId, 'SRID=4326;POINT(' . $trip['origin_lon'] . ' ' . $trip['origin_lat'] . ')', $trip['origin_label'],
                    'SRID=4326;POINT(' . $trip['dest_lon'] . ' ' . $trip['dest_lat'] . ')', $trip['dest_label'],
                    $trip['duration_s'], $trip['distance_m'], $trip['price']],
            );
            $rating = [5, 5, 5, 5, 4, 4, 3][mt_rand(0, 6)];
            $texts = self::REVIEWS[$rating];
            $this->db->executeStatement(
                "INSERT INTO reviews (trip_id, author_id, target_id, role, rating, text, created_at) VALUES (?, ?, ?, 'driver', ?, ?, ?)",
                [$tripId, $passengerId, $driverId, $rating, mt_rand(0, 3) === 0 ? null : $texts[mt_rand(0, count($texts) - 1)], $trip['arrival_at']],
            );
            $this->db->executeStatement(
                "INSERT INTO reviews (trip_id, author_id, target_id, role, rating, text, created_at) VALUES (?, ?, ?, 'passenger', ?, ?, ?)",
                [$tripId, $driverId, $passengerId, [5, 5, 5, 4][mt_rand(0, 3)], mt_rand(0, 1) === 0 ? null : 'Пунктуальный попутчик', $trip['arrival_at']],
            );
        }
        $this->db->executeStatement(
            "UPDATE trips SET status = 'completed', started_at = departure_at, finished_at = arrival_at WHERE id = ?",
            [$tripId],
        );
    }

    /**
     * Запросы пассажиров: из городов и сёл вдоль популярных направлений —
     * на них держится карта спроса и уведомления «нашлась попутка».
     *
     * @param list<string> $passengers
     */
    private function createRequests(array $passengers, int $days): int
    {
        $tz = new DateTimeZone('Europe/Moscow');
        $count = 0;
        for ($i = 0; $i < 90; $i++) {
            [$from, $to] = $this->pickCorridor();
            $a = $this->city($from);
            $b = $this->city($to);
            if ($a === null || $b === null) {
                continue;
            }
            // Часть запросов — из сёл рядом с городом: их видит только поиск по маршруту.
            $origin = mt_rand(0, 2) === 0 ? self::jitter($a['point'], 25000) : self::jitter($a['point'], 3000);
            $label = $this->db->fetchOne(
                'SELECT name FROM places ORDER BY point <-> ?::geography LIMIT 1',
                [$origin->wkt()],
            ) ?: $from;
            $day = (new DateTimeImmutable('today', $tz))->modify('+' . mt_rand(0, $days - 1) . ' days');
            $fromHour = mt_rand(6, 16);
            $this->db->executeStatement(
                'INSERT INTO ride_requests (passenger_id, origin, origin_label, dest, dest_label, window_start, window_end, seats)
                 VALUES (?, ?::geography, ?, ?::geography, ?, ?, ?, ?)',
                [
                    $passengers[mt_rand(0, count($passengers) - 1)],
                    $origin->wkt(), $label, self::jitter($b['point'], 3000)->wkt(), $to,
                    $day->setTime($fromHour, 0)->format(DATE_ATOM), $day->setTime(min(23, $fromHour + mt_rand(3, 8)), 0)->format(DATE_ATOM),
                    mt_rand(0, 4) === 0 ? 2 : 1,
                ],
            );
            $count++;
        }

        return $count;
    }
}
