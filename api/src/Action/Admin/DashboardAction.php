<?php

declare(strict_types=1);

namespace App\Action\Admin;

use App\Domain\Admin\Audit;
use App\Domain\Admin\Logs;
use App\Domain\Admin\Stats;
use App\Http\Json;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/** Сводка: цифры сервиса, нагрузка, ошибки и последние действия сотрудников. */
final readonly class DashboardAction
{
    public function __construct(private Stats $stats, private Logs $logs, private Audit $audit)
    {
    }

    public function __invoke(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $days = (int) ($request->getQueryParams()['days'] ?? 14);
        $days = max(7, min($days, 90));

        return Json::respond($response, $this->stats->overview($days) + [
            'days' => $days,
            'logs' => $this->logs->volume(),
            'audit' => $this->audit->summary(),
        ]);
    }
}
