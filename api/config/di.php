<?php

declare(strict_types=1);

use App\Action\Admin\AdminSessionAction;
use App\Console\WorkerCommand;
use App\Domain\Admin\Ops;
use App\Domain\Admin\Staff;
use App\Domain\Auth\LoginPolicy;
use App\Domain\Auth\SessionStore;
use App\Domain\Chat\Attachments;
use App\Domain\Geocoding\Photon;
use App\Domain\Live\Safety;
use App\Domain\Notifications\Notifier;
use App\Domain\Routing\Valhalla;
use App\Domain\Users\Avatars;
use App\Domain\Users\Users;
use App\Domain\Weather\OpenMeteo;
use App\Http\ErrorHandler;
use App\Http\OriginGuard;
use App\I18n\Translator;
use App\Infrastructure\DatabaseHandler;
use App\Infrastructure\EventBus;
use App\Infrastructure\Logging;
use App\Infrastructure\Mailer;
use App\Infrastructure\Realtime;
use App\Infrastructure\RequestContext;
use DI\ContainerBuilder;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use GuzzleHttp\Client as HttpClient;
use GuzzleHttp\ClientInterface as HttpClientInterface;
use Predis\Client as RedisClient;
use Predis\ClientInterface as RedisClientInterface;
use Psr\Container\ContainerInterface;
use Psr\Http\Message\ResponseFactoryInterface;
use Psr\Log\LoggerInterface;
use Slim\Psr7\Factory\ResponseFactory;

return static function (): ContainerInterface {
    /** @var array<string, array<string, mixed>> $settings */
    $settings = require __DIR__ . '/settings.php';
    $debug = $settings['app']['env'] !== 'prod';

    $builder = new ContainerBuilder();
    $builder->addDefinitions([
        'settings' => $settings,

        RequestContext::class => static fn (): RequestContext => new RequestContext(),

        Translator::class => static fn (): Translator => new Translator(__DIR__ . '/../lang'),

        // Логгер пишет и в stderr, и в таблицу `logs` — по ней ищет админка.
        LoggerInterface::class => static fn (ContainerInterface $c): LoggerInterface => Logging::create(
            'poputno-' . (PHP_SAPI === 'cli' ? 'cli' : 'api'),
            $debug,
            $c->get(RequestContext::class),
            $c->get(DatabaseHandler::class),
        ),

        Connection::class => static fn (): Connection => DriverManager::getConnection([
            'driver' => 'pdo_pgsql',
            'host' => $settings['db']['host'],
            'port' => (int) $settings['db']['port'],
            'dbname' => $settings['db']['name'],
            'user' => $settings['db']['user'],
            'password' => $settings['db']['password'],
        ]),

        RedisClientInterface::class => static fn (): RedisClientInterface => new RedisClient(
            (string) $settings['redis']['url'],
            ['parameters' => ['timeout' => 2.0, 'read_write_timeout' => 5.0]],
        ),

        HttpClientInterface::class => static fn (): HttpClientInterface => new HttpClient([
            'headers' => ['User-Agent' => 'poputno/0.1 (course project)'],
            'http_errors' => true,
        ]),

        ResponseFactoryInterface::class => static fn (): ResponseFactoryInterface => new ResponseFactory(),

        ErrorHandler::class => static fn (ContainerInterface $c): ErrorHandler => new ErrorHandler(
            $c->get(ResponseFactoryInterface::class),
            $c->get(LoggerInterface::class),
            $c->get(Translator::class),
            $debug,
        ),

        OriginGuard::class => static fn (): OriginGuard => new OriginGuard((string) $settings['app']['url']),

        LoginPolicy::class => static fn (): LoginPolicy => new LoginPolicy(
            (int) $settings['auth']['login_fails'],
            (int) $settings['auth']['login_ip_fails'],
            (int) $settings['auth']['login_window'],
        ),

        SessionStore::class => static fn (ContainerInterface $c): SessionStore => new SessionStore(
            $c->get(RedisClientInterface::class),
            (int) $settings['session']['ttl'],
        ),

        EventBus::class => static fn (ContainerInterface $c): EventBus => new EventBus(
            (string) $settings['rabbitmq']['url'],
            $c->get(LoggerInterface::class),
            $c->get(RequestContext::class),
        ),

        Mailer::class => static fn (ContainerInterface $c): Mailer => new Mailer(
            (string) $settings['mail']['host'],
            (int) $settings['mail']['port'],
            (string) $settings['mail']['from'],
            $c->get(Translator::class),
        ),

        Valhalla::class => static fn (ContainerInterface $c): Valhalla => new Valhalla(
            $c->get(HttpClientInterface::class),
            (string) $settings['valhalla']['url'],
        ),

        Photon::class => static fn (ContainerInterface $c): Photon => new Photon(
            $c->get(HttpClientInterface::class),
            (string) $settings['photon']['url'],
        ),

        Safety::class => static fn (ContainerInterface $c): Safety => new Safety(
            $c->get(Connection::class),
            $c->get(Users::class),
            $c->get(Notifier::class),
            $c->get(Realtime::class),
            $c->get(EventBus::class),
            $c->get(Translator::class),
            (string) $settings['app']['url'],
        ),

        WorkerCommand::class => \DI\autowire()->constructorParameter('appUrl', (string) $settings['app']['url']),

        // Том media: пишет api. Аватары отдаёт nginx по /media/, вложения
        // переписки — само api (там нужна проверка доступа).
        Avatars::class => static fn (ContainerInterface $c): Avatars => new Avatars(
            $c->get(Connection::class),
            (string) $settings['media']['dir'],
        ),

        Attachments::class => static fn (): Attachments => new Attachments((string) $settings['media']['dir']),

        // Проверки живости для страницы обслуживания: адреса — те же, что у клиентов.
        Ops::class => static fn (ContainerInterface $c): Ops => new Ops(
            $c->get(Connection::class),
            $c->get(RedisClientInterface::class),
            $c->get(HttpClientInterface::class),
            $c->get(EventBus::class),
            (string) $settings['valhalla']['url'],
            (string) $settings['realtime']['url'],
        ),

        // Имя, под которым админка появится в аутентификаторе сотрудника.
        AdminSessionAction::class => \DI\autowire()->constructorParameter('issuer', 'Попутно'),

        Staff::class => static fn (ContainerInterface $c): Staff => new Staff(
            $c->get(Connection::class),
            $c->get(RedisClientInterface::class),
            (bool) $settings['admin']['totp_optional'],
        ),

        OpenMeteo::class => static fn (ContainerInterface $c): OpenMeteo => new OpenMeteo(
            $c->get(HttpClientInterface::class),
            (string) $settings['open_meteo']['url'],
        ),
    ]);

    return $builder->build();
};
