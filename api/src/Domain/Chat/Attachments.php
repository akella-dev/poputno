<?php

declare(strict_types=1);

namespace App\Domain\Chat;

use App\Http\ApiException;
use App\I18n\Message;
use App\Infrastructure\ImageException;
use App\Infrastructure\Images;
use Psr\Http\Message\UploadedFileInterface;

/**
 * Вложения переписки: фото (место встречи, номер машины) и документы (билет,
 * доверенность на ребёнка). Принимаем только то, что можем проверить: картинку
 * — распаковав её, PDF — по сигнатуре. Произвольный исполняемый файл попутчику
 * от нас не придёт.
 *
 * Картинка пережимается в WebP (EXIF с геометкой не уезжает собеседнику) и
 * сохраняется дважды: 1600 px для просмотра и 480 px для ленты — в диалоге
 * десяток фото, и грузить полные незачем. Имя файла хранится только для показа:
 * путь всегда свой, случайный.
 */
final readonly class Attachments
{
    public const int MAX_BYTES = 10 * 1024 * 1024;
    /** Хватает и для «открыть на весь экран» на телефоне, и для снимка документа. */
    private const int MAX_SIDE = 1600;
    private const int THUMB_SIDE = 480;
    private const int MIN_SIDE = 16;
    /** Путь в томе media — только такой: имя из базы в файловую систему «как есть» не попадает. */
    private const string PATH = '#^chat/[0-9a-f]{24}(_t)?\.(webp|pdf)$#';

    public function __construct(private string $dir)
    {
    }

    /**
     * @return array<string, mixed> метаданные для колонки `messages.attachment`
     */
    public function store(UploadedFileInterface $file): array
    {
        $bytes = $this->read($file);
        $name = self::name($file->getClientFilename());
        $id = bin2hex(random_bytes(12));
        // Том media создаётся при первом запуске, и нового подкаталога из
        // образа в нём уже не появится — заводим сами.
        if (!is_dir($this->dir . '/chat')) {
            @mkdir($this->dir . '/chat', 0o775, true);
        }

        if (@getimagesizefromstring($bytes) !== false) {
            return $this->image($bytes, $id, $name);
        }
        if (str_starts_with($bytes, '%PDF-')) {
            $path = 'chat/' . $id . '.pdf';
            file_put_contents($this->dir . '/' . $path, $bytes);

            return ['kind' => 'file', 'path' => $path, 'name' => $name, 'mime' => 'application/pdf', 'size' => strlen($bytes)];
        }

        throw self::invalid('chat.bad_type');
    }

    /**
     * Путь к файлу на диске. Вызывается после проверки доступа к переписке.
     *
     * @param array<string, mixed> $attachment
     */
    public function path(array $attachment, bool $thumb = false): string
    {
        $key = $thumb && isset($attachment['thumb']) ? 'thumb' : 'path';
        $path = (string) ($attachment[$key] ?? '');
        if (!preg_match(self::PATH, $path) || !is_file($this->dir . '/' . $path)) {
            throw ApiException::notFound('file');
        }

        return $this->dir . '/' . $path;
    }

    /** @param array<string, mixed> $attachment */
    public function remove(array $attachment): void
    {
        foreach (['path', 'thumb'] as $key) {
            $path = (string) ($attachment[$key] ?? '');
            if (preg_match(self::PATH, $path)) {
                @unlink($this->dir . '/' . $path);
            }
        }
    }

    /** @return array<string, mixed> */
    private function image(string $bytes, string $id, string $name): array
    {
        try {
            $image = Images::fit(Images::decode($bytes, self::MIN_SIDE), self::MAX_SIDE);
        } catch (ImageException $e) {
            throw self::invalid('chat.' . $e->reason);
        }
        $path = 'chat/' . $id . '.webp';
        $thumb = 'chat/' . $id . '_t.webp';
        Images::webp($image, $this->dir . '/' . $path);
        Images::webp(Images::fit($image, self::THUMB_SIDE), $this->dir . '/' . $thumb, 74);

        return [
            'kind' => 'image',
            'path' => $path,
            'thumb' => $thumb,
            'name' => $name,
            'mime' => 'image/webp',
            'size' => (int) @filesize($this->dir . '/' . $path),
            'width' => imagesx($image),
            'height' => imagesy($image),
        ];
    }

    private function read(UploadedFileInterface $file): string
    {
        if ($file->getError() !== UPLOAD_ERR_OK) {
            throw self::invalid($file->getError() === UPLOAD_ERR_INI_SIZE ? 'chat.too_large' : 'chat.upload_failed');
        }
        if (($file->getSize() ?? 0) > self::MAX_BYTES) {
            throw self::invalid('chat.too_large');
        }

        return (string) $file->getStream();
    }

    /** Имя для показа и скачивания: без путей, переводов строки и «...». */
    private static function name(?string $client): string
    {
        $name = trim(preg_replace('/[\x00-\x1f\/\\\\]+/u', ' ', basename((string) $client)) ?? '');

        return $name === '' ? 'file' : mb_substr($name, 0, 120);
    }

    private static function invalid(string $key): ApiException
    {
        return ApiException::validation(['file' => new Message($key, ['mb' => self::MAX_BYTES >> 20])]);
    }
}
