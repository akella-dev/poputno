<?php

declare(strict_types=1);

namespace App\Action\Cars;

use App\Domain\Cars\Cars;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

final readonly class CarsAction
{
    public function __construct(private Cars $cars)
    {
    }

    public function list(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, ['items' => $this->cars->ofUser(RequireAuth::userId($request))]);
    }

    public function create(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        $userId = RequireAuth::userId($request);
        $id = $this->cars->create($userId, self::read($request));

        return Json::respond($response, ['car' => $this->cars->find($id)], 201);
    }

    /** @param array{id: string} $args */
    public function update(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $car = $this->own($request, $args['id']);
        $this->cars->update($car['id'], self::read($request));

        return Json::respond($response, ['car' => $this->cars->find($car['id'])]);
    }

    /** @param array{id: string} $args */
    public function delete(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        $this->cars->archive($this->own($request, $args['id'])['id']);

        return Json::noContent($response);
    }

    /** @return array<string, mixed> */
    private function own(ServerRequestInterface $request, string $id): array
    {
        $car = Input::isUuid($id) ? $this->cars->find($id) : null;
        if ($car === null || $car['user_id'] !== RequireAuth::userId($request)) {
            throw ApiException::notFound('car');
        }

        return $car;
    }

    /** @return array<string, mixed> */
    private static function read(ServerRequestInterface $request): array
    {
        $in = Input::body($request);
        $data = [
            'brand' => $in->string('brand', 1, 40),
            'model' => $in->string('model', 1, 40),
            'color' => $in->string('color', 2, 30),
            'plate' => $in->optionalString('plate', 12),
            'fuel' => $in->enum('fuel', Cars::FUELS),
            'consumption' => $in->float('consumption', 2.0, 40.0),
            'seats' => $in->int('seats', 1, 8),
        ];
        $in->validate();

        return $data;
    }
}
