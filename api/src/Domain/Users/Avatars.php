<?php

declare(strict_types=1);

namespace App\Domain\Users;

use App\Http\ApiException;
use App\I18n\Message;
use App\Infrastructure\ImageException;
use App\Infrastructure\Images;
use Doctrine\DBAL\Connection;
use Psr\Http\Message\UploadedFileInterface;

/**
 * Фото профиля: квадрат 256×256 в WebP (подробности обработки — в Images).
 */
final readonly class Avatars
{
    public const int SIZE = 256;
    public const int MAX_BYTES = 5 * 1024 * 1024;
    private const int MIN_SIDE = 64;

    public function __construct(private Connection $db, private string $dir)
    {
    }

    /** Публичный адрес фото (nginx отдаёт том media по /media/). */
    public static function url(?string $path): ?string
    {
        return $path === null || $path === '' ? null : '/media/' . $path;
    }

    /** @return string адрес нового фото */
    public function store(string $userId, UploadedFileInterface $file): string
    {
        if ($file->getError() !== UPLOAD_ERR_OK) {
            throw self::invalid($file->getError() === UPLOAD_ERR_INI_SIZE ? 'avatar.too_large' : 'avatar.upload_failed');
        }
        if (($file->getSize() ?? 0) > self::MAX_BYTES) {
            throw self::invalid('avatar.too_large');
        }
        try {
            $image = Images::decode((string) $file->getStream(), self::MIN_SIDE);
        } catch (ImageException $e) {
            throw self::invalid('avatar.' . $e->reason);
        }

        $path = 'avatars/' . bin2hex(random_bytes(12)) . '.webp';
        Images::webp(Images::square($image, self::SIZE), $this->dir . '/' . $path);

        $old = $this->db->fetchOne('SELECT avatar_path FROM users WHERE id = ?', [$userId]);
        $this->db->executeStatement('UPDATE users SET avatar_path = ? WHERE id = ?', [$path, $userId]);
        $this->unlink(is_string($old) ? $old : null);

        return (string) self::url($path);
    }

    public function remove(string $userId): void
    {
        $old = $this->db->fetchOne('SELECT avatar_path FROM users WHERE id = ?', [$userId]);
        $this->db->executeStatement('UPDATE users SET avatar_path = NULL WHERE id = ?', [$userId]);
        $this->unlink(is_string($old) ? $old : null);
    }

    private function unlink(?string $path): void
    {
        // Только свои файлы из avatars/ — никаких путей из базы «как есть».
        if ($path !== null && preg_match('#^avatars/[0-9a-f]{24}\.webp$#', $path)) {
            @unlink($this->dir . '/' . $path);
        }
    }

    private static function invalid(string $key): ApiException
    {
        return ApiException::validation(['avatar' => new Message($key, ['mb' => self::MAX_BYTES >> 20])]);
    }
}
