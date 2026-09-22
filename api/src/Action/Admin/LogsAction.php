<?php

declare(strict_types=1);

namespace App\Action\Admin;

use App\Domain\Admin\Audit;
use App\Domain\Admin\Logs;
use App\Http\Json;
use App\Http\RequireStaff;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Slim\Psr7\Stream;

/**
 * Журнал: поиск, сводка по фильтру, цепочка одного запроса и выгрузка.
 *
 * Фильтры приходят как есть и разбираются доменом — он же подставляет их
 * параметрами запроса. Выгрузку и чтение цепочки пишем в аудит: «кто смотрел
 * логи» — такой же след, как «кто их менял».
 */
final readonly class LogsAction
{
    public function __construct(private Logs $logs, private Audit $audit)
    {
    }

    public function search(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $filters = $request->getQueryParams();
        $result = $this->logs->search($filters);
        // Сводка нужна только при смене фильтра, а не при подгрузке страницы.
        if (empty($filters['before'])) {
            $result['facets'] = $this->logs->facets($filters);
        }

        return Json::respond($response, $result);
    }

    /** @param array{id: string} $args */
    public function trace(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        return Json::respond($response, ['items' => $this->logs->trace($args['id'])]);
    }

    public function export(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $filters = $request->getQueryParams();
        $member = RequireStaff::member($request);
        $this->audit->record($member['id'], 'logs.export', 'logs', null, ['filters' => $filters]);

        // Пишем во временный поток, а не в память: выгрузка бывает на десятки тысяч строк.
        $handle = fopen('php://temp', 'r+');
        if ($handle === false) {
            return Json::respond($response, ['error' => ['code' => 'internal', 'message' => '', 'fields' => (object) []]], 500);
        }
        // BOM: иначе Excel открывает кириллицу в CSV как абракадабру.
        fwrite($handle, "\xEF\xBB\xBF");
        foreach ($this->logs->export($filters) as $line) {
            fwrite($handle, $line);
        }
        rewind($handle);

        return $response
            ->withBody(new Stream($handle))
            ->withHeader('Content-Type', 'text/csv; charset=utf-8')
            ->withHeader('Content-Disposition', sprintf('attachment; filename="logs-%s.csv"', date('Y-m-d-His')))
            ->withHeader('Cache-Control', 'private, no-store');
    }

    public function audit(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        /** @var array{actor?: string|null, action?: string|null, subject?: string|null, before?: int|null, limit?: int} $filters */
        $filters = $request->getQueryParams();

        return Json::respond($response, $this->audit->list($filters));
    }
}
