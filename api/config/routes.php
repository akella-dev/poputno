<?php

declare(strict_types=1);

use App\Action\Admin\AdminSessionAction;
use App\Action\Admin\ContentAction;
use App\Action\Admin\DashboardAction;
use App\Action\Admin\LogsAction;
use App\Action\Admin\SystemAction;
use App\Action\Admin\UsersAction;
use App\Action\Auth\LoginAction;
use App\Action\Auth\LogoutAction;
use App\Action\Auth\RegisterAction;
use App\Action\Bookings\BookingAction;
use App\Action\Cars\CarsAction;
use App\Action\Chat\ChatAction;
use App\Action\Geo\AreaAction;
use App\Action\Geo\SearchAction as GeoAction;
use App\Action\Live\LiveAction;
use App\Action\Notifications\NotificationsAction;
use App\Action\Overview\OverviewAction;
use App\Action\Requests\RequestsAction;
use App\Action\Reviews\ReviewAction;
use App\Action\Search\SearchAction;
use App\Action\Seo\DirectionsAction;
use App\Action\Trips\LifecycleAction;
use App\Action\Trips\PublishAction;
use App\Action\Trips\TripAction;
use App\Action\Users\AvatarAction;
use App\Action\Users\MeAction;
use App\Action\Users\ProfileAction;
use App\Action\Weather\WeatherAction;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Http\RequireStaff;
use Psr\Http\Message\ResponseInterface;
use Slim\App;
use Slim\Routing\RouteCollectorProxy;

return static function (App $app): void {
    // Не static: Slim привязывает замыкание-обработчик к контейнеру, а к
    // статическому PHP 8.5 привязку не допускает — проверка отвечала 500.
    $app->get('/healthz', fn ($req, ResponseInterface $res): ResponseInterface => Json::respond($res, ['status' => 'ok']));

    $app->group('/api/v1', function (RouteCollectorProxy $api): void {
        // --- Публичное ---------------------------------------------------------
        $api->post('/auth/register', RegisterAction::class);
        $api->post('/auth/login', LoginAction::class);
        $api->post('/auth/logout', LogoutAction::class);
        $api->get('/session', [MeAction::class, 'session']);

        $api->get('/geo/search', [GeoAction::class, 'search']);
        $api->get('/geo/reverse', [GeoAction::class, 'reverse']);
        // Контур рабочего региона: карты показывают, где сервис возит.
        $api->get('/geo/area', AreaAction::class);

        $api->get('/search', SearchAction::class);
        $api->get('/search/transfers', [SearchAction::class, 'transfers']);

        $api->get('/trips/{id}', [TripAction::class, 'get']);
        $api->get('/trips/{id}/weather', [WeatherAction::class, 'trip']);

        $api->get('/users/{id}', ProfileAction::class);
        $api->get('/demand', [RequestsAction::class, 'demand']);
        // Во сколько обойдётся дорога, пока водителя ещё нет.
        $api->get('/requests/estimate', [RequestsAction::class, 'estimate']);
        // Посадочные страницы направлений и карта сайта.
        $api->get('/directions', [DirectionsAction::class, 'popular']);
        $api->get('/directions/{from:[a-z0-9-]{2,60}}/{to:[a-z0-9-]{2,60}}', [DirectionsAction::class, 'show']);
        $api->get('/seo/sitemap', [DirectionsAction::class, 'sitemap']);

        $api->get('/overview', OverviewAction::class);
        $api->get('/share/{token}', [LiveAction::class, 'shared']);

        // --- Только для вошедших -----------------------------------------------
        $api->group('', function (RouteCollectorProxy $auth): void {
            $auth->get('/me', [MeAction::class, 'get']);
            $auth->patch('/me', [MeAction::class, 'update']);
            $auth->post('/me/avatar', [AvatarAction::class, 'upload']);
            $auth->delete('/me/avatar', [AvatarAction::class, 'remove']);

            $auth->get('/me/cars', [CarsAction::class, 'list']);
            $auth->post('/me/cars', [CarsAction::class, 'create']);
            $auth->patch('/me/cars/{id}', [CarsAction::class, 'update']);
            $auth->delete('/me/cars/{id}', [CarsAction::class, 'delete']);

            // Водитель.
            $auth->post('/trips/preview', [PublishAction::class, 'preview']);
            $auth->post('/trips', [PublishAction::class, 'publish']);
            $auth->post('/weather/preview', [WeatherAction::class, 'preview']);
            $auth->get('/me/trips', [TripAction::class, 'mine']);
            // Обратный поиск: кого водитель подобрал бы по дороге, и приглашение.
            $auth->get('/requests/search', [RequestsAction::class, 'search']);
            $auth->get('/me/demand', [RequestsAction::class, 'mine']);
            $auth->post('/requests/{id}/invite', [RequestsAction::class, 'invite']);
            $auth->post('/trips/{id}/{action:cancel|start|finish}', LifecycleAction::class);
            $auth->post('/bookings/{id}/confirm', [BookingAction::class, 'confirm']);
            $auth->post('/bookings/{id}/reject', [BookingAction::class, 'reject']);

            // Пассажир.
            $auth->post('/trips/{id}/bookings', [BookingAction::class, 'create']);
            $auth->post('/bookings/{id}/cancel', [BookingAction::class, 'cancel']);
            $auth->get('/me/bookings', [BookingAction::class, 'mine']);
            $auth->get('/me/requests', [RequestsAction::class, 'list']);
            $auth->post('/me/requests', [RequestsAction::class, 'create']);
            $auth->delete('/me/requests/{id}', [RequestsAction::class, 'close']);

            // Общение и репутация.
            $auth->get('/chats', [ChatAction::class, 'threads']);
            $auth->get('/chats/{trip}/{passenger}', [ChatAction::class, 'thread']);
            $auth->post('/chats/{trip}/{passenger}', [ChatAction::class, 'send']);
            $auth->get('/chats/{trip}/{passenger}/files/{id}', [ChatAction::class, 'file']);
            $auth->get('/trips/{id}/reviews', [ReviewAction::class, 'pending']);
            $auth->post('/trips/{id}/reviews', [ReviewAction::class, 'create']);
            $auth->get('/notifications', [NotificationsAction::class, 'list']);
            $auth->post('/notifications/read', [NotificationsAction::class, 'readAll']);

            // Живая поездка.
            $auth->post('/trips/{id}/share', [LiveAction::class, 'share']);
            $auth->post('/trips/{id}/sos', [LiveAction::class, 'sos']);

            // --- Админка -------------------------------------------------------
            // Замок открывается кодом из аутентификатора: эти четыре пути
            // доступны сотруднику до открытия, всё остальное — только после.
            $auth->get('/admin/session', [AdminSessionAction::class, 'state']);
            $auth->post('/admin/session', [AdminSessionAction::class, 'unlock']);
            $auth->delete('/admin/session', [AdminSessionAction::class, 'lock']);
            $auth->post('/admin/2fa', [AdminSessionAction::class, 'setup']);
            $auth->post('/admin/2fa/confirm', [AdminSessionAction::class, 'confirm']);
            $auth->post('/admin/2fa/skip', [AdminSessionAction::class, 'skip']);

            $auth->group('/admin', function (RouteCollectorProxy $admin): void {
                $admin->get('/overview', DashboardAction::class);

                $admin->get('/logs', [LogsAction::class, 'search']);
                $admin->get('/logs/export', [LogsAction::class, 'export']);
                $admin->get('/logs/trace/{id:[A-Za-z0-9._-]{8,64}}', [LogsAction::class, 'trace']);
                $admin->get('/audit', [LogsAction::class, 'audit']);

                $admin->get('/users', [UsersAction::class, 'list']);
                $admin->get('/users/{id}', [UsersAction::class, 'get']);
                $admin->get('/users/{id}/report', [UsersAction::class, 'report']);
                $admin->get('/users/{id}/messages', [UsersAction::class, 'messages']);
                $admin->post('/users/{id}/role', [UsersAction::class, 'role']);
                $admin->post('/users/{id}/block', [UsersAction::class, 'block']);
                $admin->post('/users/{id}/unblock', [UsersAction::class, 'unblock']);
                $admin->post('/users/{id}/logout', [UsersAction::class, 'logout']);

                $admin->get('/trips', [ContentAction::class, 'trips']);
                $admin->post('/trips/{id}/cancel', [ContentAction::class, 'cancelTrip']);
                $admin->get('/reviews', [ContentAction::class, 'reviews']);
                $admin->delete('/reviews/{id}', [ContentAction::class, 'deleteReview']);
                $admin->get('/safety', [ContentAction::class, 'safety']);

                $admin->get('/system', [SystemAction::class, 'state']);
                $admin->post('/system/settings', [SystemAction::class, 'saveSetting']);
                $admin->post('/system/fuel', [SystemAction::class, 'saveFuel']);
                $admin->post('/system/prune', [SystemAction::class, 'prune']);
                $admin->post('/system/broadcast', [SystemAction::class, 'broadcast']);
            })->add(RequireStaff::class);
        })->add(RequireAuth::class);
    });
};
