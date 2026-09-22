<?php

declare(strict_types=1);

namespace App\Action\Admin;

use App\Domain\Admin\Audit;
use App\Domain\Admin\Staff;
use App\Domain\Admin\Totp;
use App\Domain\Users\Users;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Infrastructure\RateLimiter;
use Predis\ClientInterface;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Log\LoggerInterface;

/**
 * Вход в админку вторым фактором.
 *
 * Обычной сессии мало: её cookie можно украсть с чужого ноутбука, а в админке
 * лежат чужие переписки и персональные данные. Поэтому — код из
 * аутентификатора, замок на 15 минут простоя и запись в аудит на каждый шаг,
 * включая неудачные попытки.
 */
final readonly class AdminSessionAction
{
    /** Секрет живёт в Redis, пока сотрудник не подтвердит его кодом. */
    private const string PENDING = 'adm:setup:';
    private const int PENDING_TTL = 600;
    /**
     * Промахов кода за окно. Шестизначный код за 10 попыток в 15 минут не
     * подобрать; число не выносим в `.env` — ослабить его на стенде не нужно.
     */
    private const int CODE_FAILS = 10;
    private const int CODE_WINDOW_S = 900;

    public function __construct(
        private Staff $staff,
        private Users $users,
        private Audit $audit,
        private RateLimiter $limiter,
        private ClientInterface $redis,
        private LoggerInterface $logger,
        private string $issuer,
    ) {
    }

    /** Что показывать интерфейсу: не сотрудник, нужен код или уже открыто. */
    public function state(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $member = $this->staff->member(RequireAuth::userId($request));
        if ($member === null) {
            return Json::respond($response, ['staff' => false]);
        }
        $token = $request->getAttribute('sessionToken');

        return Json::respond($response, [
            'staff' => true,
            'role' => $member['role'],
            'name' => $member['name'],
            'totp' => $member['totp'],
            'unlocked' => is_string($token) && $this->staff->unlocked($token) !== null,
            // Кнопку «пропустить» показываем, только если стенд это разрешает
            // и аутентификатор ещё не подключён: с подключённым — только код.
            'can_skip' => !$member['totp'] && $this->staff->totpOptional(),
        ]);
    }

    /**
     * Подключение аутентификатора. Спрашиваем пароль: по одной лишь украденной
     * cookie второй фактор перепривязать нельзя — иначе он бессмысленен.
     */
    public function setup(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $member = $this->staff->member($userId) ?? throw ApiException::forbidden('error.not_staff');
        $in = Input::body($request);
        $password = $in->string('password', 1, 200);
        $in->validate();
        $bucket = 'admin:setup:' . $userId;
        $this->limiter->ensure($bucket, self::CODE_FAILS, self::CODE_WINDOW_S);

        $credentials = $this->users->credentials($member['email']);
        if ($credentials === null || !password_verify($password, $credentials['password_hash'])) {
            $this->limiter->fail($bucket, self::CODE_WINDOW_S);
            $this->logger->warning('Неверный пароль при подключении второго фактора', [
                'channel' => 'security', 'user_id' => $userId,
            ]);

            throw new ApiException(401, 'invalid_credentials', 'error.invalid_credentials');
        }

        $this->limiter->reset($bucket);
        $secret = Totp::secret();
        $this->redis->setex(self::PENDING . $userId, self::PENDING_TTL, $secret);

        return Json::respond($response, [
            'secret' => $secret,
            'uri' => Totp::uri($secret, $member['email'], $this->issuer),
        ]);
    }

    /** Подтверждение кодом: секрет попадает в базу только рабочим. */
    public function confirm(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $member = $this->staff->member($userId) ?? throw ApiException::forbidden('error.not_staff');
        $in = Input::body($request);
        $code = $in->string('code', 6, 10);
        $in->validate();
        $bucket = 'admin:confirm:' . $userId;
        $this->limiter->ensure($bucket, self::CODE_FAILS, self::CODE_WINDOW_S);

        $secret = $this->redis->get(self::PENDING . $userId);
        if (!is_string($secret) || !Totp::verify($secret, $code)) {
            $this->limiter->fail($bucket, self::CODE_WINDOW_S);

            throw new ApiException(422, 'invalid_code', 'error.invalid_code');
        }
        $this->limiter->reset($bucket);
        $this->staff->setSecret($userId, $secret);
        $this->redis->del([self::PENDING . $userId]);

        $token = $request->getAttribute('sessionToken');
        if (is_string($token)) {
            $this->staff->unlock($token, $member['role']);
        }
        $this->audit->record($userId, 'admin.2fa.enabled');

        return Json::respond($response, ['ok' => true, 'role' => $member['role']]);
    }

    /** Открыть замок кодом. */
    public function unlock(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $member = $this->staff->member($userId) ?? throw ApiException::forbidden('error.not_staff');
        $in = Input::body($request);
        $code = $in->string('code', 6, 10);
        $in->validate();
        // Перебор шестизначного кода лечится только ограничением промахов;
        // верный код их обнуляет — замок открывают по нескольку раз за смену.
        $bucket = 'admin:unlock:' . $userId;
        $this->limiter->ensure($bucket, self::CODE_FAILS, self::CODE_WINDOW_S);

        $secret = $this->staff->secret($userId);
        if ($secret === null || !Totp::verify($secret, $code)) {
            $this->limiter->fail($bucket, self::CODE_WINDOW_S);
            $this->logger->warning('Неверный код второго фактора', [
                'channel' => 'security', 'user_id' => $userId,
            ]);
            $this->audit->record($userId, 'admin.unlock.failed');

            throw new ApiException(422, 'invalid_code', 'error.invalid_code');
        }

        $this->limiter->reset($bucket);
        $token = $request->getAttribute('sessionToken');
        if (is_string($token)) {
            $this->staff->unlock($token, $member['role']);
        }
        $this->audit->record($userId, 'admin.unlock');

        return Json::respond($response, ['ok' => true, 'role' => $member['role']]);
    }

    /**
     * Войти без аутентификатора — когда стенд это разрешает флагом окружения.
     * Замок открывается на тот же срок, но запись об этом остаётся и в аудите,
     * и в журнале безопасности: вход без второго фактора должен быть заметен.
     */
    public function skip(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $member = $this->staff->member($userId) ?? throw ApiException::forbidden('error.not_staff');
        if (!$this->staff->totpOptional() || $member['totp']) {
            throw new ApiException(403, 'totp_required', 'error.totp_required');
        }

        $token = $request->getAttribute('sessionToken');
        if (is_string($token)) {
            $this->staff->unlock($token, $member['role']);
        }
        $this->logger->warning('Вход в админку без второго фактора', [
            'channel' => 'security',
            'user_id' => $userId,
        ]);
        $this->audit->record($userId, 'admin.unlock.skipped');

        return Json::respond($response, ['ok' => true, 'role' => $member['role']]);
    }

    public function lock(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $token = $request->getAttribute('sessionToken');
        if (is_string($token)) {
            $this->staff->lock($token);
        }

        return Json::noContent($response);
    }
}
