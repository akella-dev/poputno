<?php

declare(strict_types=1);

namespace App\Action\Admin;

use App\Domain\Admin\Audit;
use App\Domain\Admin\People;
use App\Domain\Admin\Staff;
use App\Domain\Auth\SessionStore;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireStaff;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * Люди: поиск, карточка, справка, переписка и меры.
 *
 * Правила здесь важнее кода. Смотреть личные данные можно только с
 * основанием — оно уходит в аудит вместе с тем, кто смотрел. Менять что-либо
 * может только `admin`. Себя нельзя ни разжаловать, ни заблокировать: иначе
 * один ошибочный клик оставляет сервис без администратора.
 */
final readonly class UsersAction
{
    public function __construct(
        private People $people,
        private Staff $staff,
        private SessionStore $sessions,
        private Audit $audit,
        private RateLimiter $limiter,
    ) {
    }

    public function list(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, $this->people->search($request->getQueryParams()));
    }

    /** @param array{id: string} $args */
    public function get(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $card = $this->people->card(self::id($args));
        if ($card === []) {
            throw ApiException::notFound('user');
        }
        $member = RequireStaff::member($request);
        $this->audit->record($member['id'], 'user.view', 'user', $card['id']);

        return Json::respond($response, $card);
    }

    /**
     * Справка по человеку — тот самый «готовый отчёт»: всё, что сервис о нём
     * хранит, одним ответом. Без основания не отдаём.
     *
     * @param array{id: string} $args
     */
    public function report(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $id = self::id($args);
        $member = RequireStaff::member($request);
        $reason = self::reason($request);
        if (!$this->people->exists($id)) {
            throw ApiException::notFound('user');
        }
        // Выгрузка личных дел — редкая операция. Ограничение не мешает работе,
        // но делает массовый слив с угнанной сессии медленным и заметным.
        $this->limiter->hit('admin:report:' . $member['id'], 30, 3600);
        $this->audit->record($member['id'], 'user.report', 'user', $id, [], $reason);

        return Json::respond($response, $this->people->dossier($id) + [
            'issued_to' => ['id' => $member['id'], 'name' => $member['name'], 'email' => $member['email']],
            'reason' => $reason,
        ]);
    }

    /**
     * Содержимое переписки: только администратору и только с основанием.
     * Самое чувствительное, что есть в сервисе, — и самый заметный след.
     *
     * @param array{id: string} $args
     */
    public function messages(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $id = self::id($args);
        $reason = self::reason($request);
        if (!$this->people->exists($id)) {
            throw ApiException::notFound('user');
        }
        $this->limiter->hit('admin:messages:' . $member['id'], 20, 3600);
        $this->audit->record($member['id'], 'user.messages', 'user', $id, [], $reason);

        return Json::respond($response, ['items' => $this->people->messages($id)]);
    }

    /** @param array{id: string} $args */
    public function role(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $id = self::id($args);
        $in = Input::body($request);
        $role = $in->enum('role', Staff::ROLES);
        $reason = $in->string('reason', 5, 500);
        $in->validate();
        if ($id === $member['id']) {
            throw ApiException::forbidden('error.not_yourself');
        }
        if (!$this->people->exists($id)) {
            throw ApiException::notFound('user');
        }

        $this->people->setRole($id, $role);
        $this->audit->record($member['id'], 'user.role', 'user', $id, ['role' => $role], $reason);

        return Json::respond($response, $this->people->card($id));
    }

    /** @param array{id: string} $args */
    public function block(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $id = self::id($args);
        $in = Input::body($request);
        $reason = $in->string('reason', 5, 500);
        $in->validate();
        if ($id === $member['id']) {
            throw ApiException::forbidden('error.not_yourself');
        }
        if (!$this->people->exists($id)) {
            throw ApiException::notFound('user');
        }

        $this->people->block($id, $reason);
        $this->audit->record($member['id'], 'user.block', 'user', $id, [], $reason);

        return Json::respond($response, $this->people->card($id));
    }

    /** @param array{id: string} $args */
    public function unblock(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $id = self::id($args);
        $this->people->unblock($id);
        $this->audit->record($member['id'], 'user.unblock', 'user', $id);

        return Json::respond($response, $this->people->card($id));
    }

    /**
     * Выход со всех устройств: первая мера при угоне аккаунта.
     *
     * @param array{id: string} $args
     */
    public function logout(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $id = self::id($args);
        $killed = $this->sessions->destroyAll($id);
        $this->audit->record($member['id'], 'user.logout', 'user', $id, ['sessions' => $killed]);

        return Json::respond($response, ['sessions' => $killed]);
    }

    /** @param array{id: string} $args */
    private static function id(array $args): string
    {
        return Input::isUuid($args['id']) ? strtolower($args['id']) : throw ApiException::notFound('user');
    }

    /** Основание — обязательное поле, а не формальность: оно уходит в аудит. */
    private static function reason(ServerRequestInterface $request): string
    {
        $in = new Input($request->getQueryParams());
        $reason = $in->string('reason', 5, 500);
        $in->validate();

        return $reason;
    }
}
