<?php

declare(strict_types=1);

namespace App\Action\Admin;

use App\Domain\Admin\Audit;
use App\Domain\Admin\Logs;
use App\Domain\Admin\Ops;
use App\Domain\Admin\Settings;
use App\Domain\Admin\Staff;
use App\Domain\Notifications\Notifier;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireStaff;
use Doctrine\DBAL\Connection;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Обслуживание: состояние сервисов, настройки, справочник цен на топливо,
 * чистка журнала и объявление всем.
 *
 * Чего здесь намеренно нет — выполнения команд. Форма «введите команду» в
 * админке равна удалённой консоли на сервере: одна украденная сессия
 * сотрудника превращается в полный доступ. Всё нужное сделано отдельными
 * действиями с понятными границами.
 */
final readonly class SystemAction
{
    public function __construct(
        private Ops $ops,
        private Logs $logs,
        private Settings $settings,
        private Staff $staff,
        private Audit $audit,
        private Notifier $notifier,
        private Connection $db,
    ) {
    }

    public function state(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, [
            'services' => $this->ops->services(),
            'tables' => $this->ops->tables(),
            'logs' => $this->logs->volume(),
            'settings' => $this->settings->all(),
            'schema' => Settings::SCHEMA,
            'fuel' => $this->fuelPrices(),
        ]);
    }

    /** Точечная правка настройки: ключ и значение проверяет схема. */
    public function saveSetting(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $in = Input::body($request);
        $key = $in->enum('key', array_keys(Settings::SCHEMA));
        $in->validate();
        $body = (array) $request->getParsedBody();

        $before = $this->settings->all()[$key] ?? null;
        $value = $this->settings->set($key, $body['value'] ?? null, $member['id']);
        $this->audit->record($member['id'], 'settings.save', 'setting', $key, ['from' => $before, 'to' => $value]);

        return Json::respond($response, ['settings' => $this->settings->all()]);
    }

    /** Цены топлива — основа расчёта расходов; раньше их правили только SQL. */
    public function saveFuel(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $in = Input::body($request);
        $fuel = $in->enum('fuel', ['ai92', 'ai95', 'diesel', 'lpg', 'electric']);
        $price = $in->float('price', 1, 500);
        $in->validate();

        $before = $this->db->fetchOne('SELECT price FROM fuel_prices WHERE fuel = ?', [$fuel]);
        $this->db->executeStatement('UPDATE fuel_prices SET price = ?, updated_at = now() WHERE fuel = ?', [$price, $fuel]);
        $this->audit->record($member['id'], 'fuel.save', 'fuel', $fuel, ['from' => $before, 'to' => $price]);

        return Json::respond($response, ['fuel' => $this->fuelPrices()]);
    }

    /** Чистка журнала по сроку хранения — вручную, не дожидаясь планировщика. */
    public function prune(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $days = $this->settings->int('logs.retention_days');
        $removed = $this->logs->prune($days);
        $this->audit->record($member['id'], 'logs.prune', 'logs', null, ['days' => $days, 'removed' => $removed]);

        return Json::respond($response, ['removed' => $removed, 'logs' => $this->logs->volume()]);
    }

    /** Объявление всем: техработы, новые правила, предупреждение. */
    public function broadcast(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $in = Input::body($request);
        $title = $in->string('title', 3, 120);
        $body = $in->string('body', 3, 500);
        $link = $in->optionalString('link', 200);
        $in->validate();

        $count = $this->notifier->broadcast($title, $body, $link);
        $this->audit->record($member['id'], 'broadcast', null, null, ['title' => $title, 'recipients' => $count]);

        return Json::respond($response, ['recipients' => $count]);
    }

    /** @return list<array{fuel: string, price: float, updated_at: string}> */
    private function fuelPrices(): array
    {
        return array_map(static fn (array $r): array => [
            'fuel' => (string) $r['fuel'],
            'price' => (float) $r['price'],
            'updated_at' => (new \DateTimeImmutable((string) $r['updated_at']))->format(DATE_ATOM),
        ], $this->db->fetchAllAssociative('SELECT fuel, price, updated_at FROM fuel_prices ORDER BY fuel'));
    }
}
