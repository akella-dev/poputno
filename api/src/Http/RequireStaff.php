<?php

declare(strict_types=1);

namespace App\Http;

use App\Domain\Admin\Staff;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;

/**
 * Вход в админку: роль сотрудника плюс открытый замок (подтверждённый код из
 * аутентификатора). Проверяется на каждом запросе к `/admin/*` — интерфейс
 * ничего не решает, он только показывает.
 */
final readonly class RequireStaff implements MiddlewareInterface
{
    public function __construct(private Staff $staff)
    {
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $token = $request->getAttribute('sessionToken');
        $member = $this->staff->session(RequireAuth::userId($request), is_string($token) ? $token : '');

        // Ответы админки — чужие персональные данные: им не место ни в кэше
        // браузера, ни в промежуточных кэшах.
        return $handler->handle($request->withAttribute('staff', $member))
            ->withHeader('Cache-Control', 'private, no-store');
    }

    /**
     * Сотрудник этого запроса; вызывать только за RequireStaff.
     *
     * @return array{id: string, name: string, email: string, role: string, totp: bool}
     */
    public static function member(ServerRequestInterface $request): array
    {
        $member = $request->getAttribute('staff');
        if (!is_array($member)) {
            throw ApiException::forbidden('error.not_staff');
        }

        /** @var array{id: string, name: string, email: string, role: string, totp: bool} $member */
        return $member;
    }
}
