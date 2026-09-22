<?php

declare(strict_types=1);

use App\Http\AccessLog;
use App\Http\ErrorHandler;
use App\Http\LocaleMiddleware;
use App\Http\MaintenanceGuard;
use App\Http\OriginGuard;
use App\Http\RequestIdMiddleware;
use App\Http\SessionMiddleware;
use Slim\Factory\AppFactory;

require __DIR__ . '/../vendor/autoload.php';

$container = (require __DIR__ . '/../config/di.php')();

AppFactory::setContainer($container);
$app = AppFactory::create();

$app->addBodyParsingMiddleware();
// Глубже сессии: режиму обслуживания нужно знать, не сотрудник ли это.
$app->add($container->get(MaintenanceGuard::class));
$app->add($container->get(SessionMiddleware::class));
$app->add($container->get(OriginGuard::class));
$app->addRoutingMiddleware();

$settings = $container->get('settings');
$errors = $app->addErrorMiddleware($settings['app']['env'] !== 'prod', true, true);
$errors->setDefaultErrorHandler($container->get(ErrorHandler::class));

// Снаружи обработчика ошибок: в журнал попадает уже готовый ответ, с кодом.
$app->add($container->get(AccessLog::class));

// Последние add() — самые внешние: язык и request-id известны и ответам-исключениям.
$app->add($container->get(LocaleMiddleware::class));
$app->add($container->get(RequestIdMiddleware::class));

(require __DIR__ . '/../config/routes.php')($app);

$app->run();
