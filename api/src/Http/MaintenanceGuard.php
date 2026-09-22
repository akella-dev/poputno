<?php

declare(strict_types=1);

namespace App\Http;

use App\Domain\Admin\Settings;
use App\Domain\Admin\Staff;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Режим обслуживания включается из админки и закрывает изменения: чтение
 * работает, а всё, что пишет, отвечает 503 с человеческим текстом.
 *
 * Исключения принципиальные: вход и сама админка. Иначе выключатель заодно
 * запер бы того, кто должен его выключить.
 */
final readonly class MaintenanceGuard implements MiddlewareInterface
{
    private const array ALWAYS = ['/api/v1/auth/', '/api/v1/admin/'];

    public function __construct(private Settings $settings, private Staff $staff)
    {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $method = $request->getMethod();
        $path = $request->getUri()->getPath();
        $writes = !in_array($method, ['GET', 'HEAD', 'OPTIONS'], true);

        foreach (self::ALWAYS as $prefix) {
            if (str_starts_with($path, $prefix)) {
                $writes = false;
            }
        }

        if ($writes && $this->settings->bool('maintenance.enabled')) {
            $userId = RequireAuth::optionalUserId($request);
            // Сотрудник продолжает работать: ему как раз и чинить.
            if ($userId === null || $this->staff->member($userId) === null) {
                throw new ApiException(503, 'maintenance', 'error.maintenance', [], [
                    'note' => $this->settings->string('maintenance.message'),
                ]);
            }
        }

        return $handler->handle($request);
    }
}
