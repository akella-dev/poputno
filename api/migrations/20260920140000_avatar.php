<?php

declare(strict_types=1);

use Phinx\Migration\AbstractMigration;

/** Фото профиля: путь внутри тома media (`avatars/<хэш>.webp`); без фото — аватар из инициалов. */
final class Avatar extends AbstractMigration
{
    public function up(): void
    {
        $this->execute('ALTER TABLE users ADD COLUMN avatar_path text');
    }

    public function down(): void
    {
        $this->execute('ALTER TABLE users DROP COLUMN avatar_path');
    }
}
