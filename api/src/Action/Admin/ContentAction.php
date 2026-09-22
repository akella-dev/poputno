<?php

declare(strict_types=1);

namespace App\Action\Admin;

use App\Domain\Admin\Audit;
use App\Domain\Admin\Content;
use App\Domain\Admin\Staff;
use App\Domain\Bookings\BookingService;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireStaff;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/** Модерация: поездки, отзывы и тревожные кнопки. */
final readonly class ContentAction
{
    public function __construct(
        private Content $content,
        private BookingService $bookings,
        private Staff $staff,
        private Audit $audit,
    ) {
    }

    public function trips(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, $this->content->trips($request->getQueryParams()));
    }

    public function reviews(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, $this->content->reviews($request->getQueryParams()));
    }

    public function safety(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $member = RequireStaff::member($request);
        // В списке тревог есть телефоны — это тоже личные данные.
        $this->audit->record($member['id'], 'safety.view');

        return Json::respond($response, ['items' => $this->content->safety()]);
    }

    /** @param array{id: string} $args */
    public function cancelTrip(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $id = Input::isUuid($args['id']) ? $args['id'] : throw ApiException::notFound('trip');
        $in = Input::body($request);
        $reason = $in->string('reason', 5, 500);
        $in->validate();

        $affected = $this->bookings->cancelByStaff($id, $reason);
        $this->audit->record($member['id'], 'trip.cancel', 'trip', $id, ['passengers' => $affected], $reason);

        return Json::respond($response, ['passengers' => $affected]);
    }

    /** @param array{id: string} $args */
    public function deleteReview(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $member = RequireStaff::member($request);
        $this->staff->requireAdmin($member['role']);
        $id = Input::isUuid($args['id']) ? $args['id'] : throw ApiException::notFound('review');
        $in = Input::body($request);
        $reason = $in->string('reason', 5, 500);
        $in->validate();

        // Текст удаляемого отзыва сохраняем в аудите: иначе спор «что там было»
        // не разрешить, а сама запись уже стёрта.
        $review = $this->content->review($id);
        $this->content->deleteReview($id);
        $this->audit->record($member['id'], 'review.delete', 'review', $id, $review, $reason);

        return Json::noContent($response);
    }
}
