<?php

declare(strict_types=1);

namespace App\Action\Chat;

use App\Domain\Chat\Attachments;
use App\Domain\Chat\Chat;
use App\Http\ApiException;
use App\Http\Input;
use App\Http\Json;
use App\Http\RequireAuth;
use App\Infrastructure\RateLimiter;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Message\UploadedFileInterface;
use Slim\Psr7\Stream;
use Throwable;

final readonly class ChatAction
{
    public function __construct(private Chat $chat, private Attachments $attachments, private RateLimiter $limiter)
    {
    }

    public function threads(ServerRequestInterface $request, ResponseInterface $response): ResponseInterface
    {
        return Json::respond($response, ['items' => $this->chat->threads(RequireAuth::userId($request))]);
    }

    /** @param array{trip: string, passenger: string} $args */
    public function thread(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        [$trip, $passenger] = self::ids($args);

        return Json::respond($response, $this->chat->thread($trip, $passenger, RequireAuth::userId($request)));
    }

    /**
     * Текст (JSON) или вложение с подписью (multipart, поле `file`).
     *
     * @param array{trip: string, passenger: string} $args
     */
    public function send(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        [$trip, $passenger] = self::ids($args);
        $userId = RequireAuth::userId($request);
        $this->limiter->hit('chat:' . $userId, 30, 60);
        $file = $request->getUploadedFiles()['file'] ?? null;
        $upload = $file instanceof UploadedFileInterface;

        $in = Input::body($request);
        // С вложением текст — необязательная подпись.
        $body = $upload ? $in->optionalString('body', 2000) : $in->string('body', 1, 2000);
        $in->validate();

        $attachment = null;
        if ($upload) {
            $this->limiter->hit('chat:file:' . $userId, 30, 3600);
            $attachment = $this->attachments->store($file);
        }
        try {
            $message = $this->chat->send($trip, $passenger, $userId, $body, $attachment);
        } catch (Throwable $e) {
            // Диалог оказался чужим или база отказала — файл в томе не оставляем.
            if ($attachment !== null) {
                $this->attachments->remove($attachment);
            }
            throw $e;
        }

        return Json::respond($response, ['message' => $message], 201);
    }

    /**
     * Вложение. Ссылка ведёт в API, а не в том media: доступ к файлу проверяется
     * так же, как к переписке, и чужой ссылкой файл не откроют.
     *
     * @param array{trip: string, passenger: string, id: string} $args
     */
    public function file(ServerRequestInterface $request, ResponseInterface $response, array $args): ResponseInterface
    {
        [$trip, $passenger] = self::ids($args);
        $id = filter_var($args['id'], FILTER_VALIDATE_INT);
        if ($id === false) {
            throw ApiException::notFound('file');
        }
        $file = $this->chat->attachment($trip, $passenger, RequireAuth::userId($request), $id);
        // Миниатюра есть только у картинок: у документа её не подсунуть.
        $thumb = ($request->getQueryParams()['size'] ?? '') === 'thumb' && isset($file['thumb']);
        $path = $this->attachments->path($file, $thumb);
        $handle = fopen($path, 'rb');
        if ($handle === false) {
            throw ApiException::notFound('file');
        }
        $image = ($file['kind'] ?? '') === 'image';

        return $response
            ->withBody(new Stream($handle))
            ->withHeader('Content-Type', $thumb ? 'image/webp' : (string) $file['mime'])
            ->withHeader('Content-Length', (string) filesize($path))
            // Картинку показываем в переписке, документ — сохраняем: открывать
            // присланный PDF прямо во вкладке сайта незачем.
            ->withHeader('Content-Disposition', ($image ? 'inline' : 'attachment') . "; filename*=UTF-8''" . rawurlencode((string) $file['name']))
            ->withHeader('Cache-Control', 'private, max-age=86400, immutable')
            ->withHeader('Content-Security-Policy', "default-src 'none'")
            ->withHeader('X-Content-Type-Options', 'nosniff');
    }

    /**
     * @param array{trip: string, passenger: string} $args
     * @return array{string, string}
     */
    private static function ids(array $args): array
    {
        if (!Input::isUuid($args['trip']) || !Input::isUuid($args['passenger'])) {
            throw ApiException::notFound('chat');
        }

        return [$args['trip'], $args['passenger']];
    }
}
