<?php

declare(strict_types=1);

namespace App\Console;

use App\Domain\Admin\Staff;
use App\Domain\Auth\SessionStore;
use Doctrine\DBAL\Connection;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * Первый сотрудник заводится отсюда: раздавать роли через саму админку может
 * только тот, у кого доступ уже есть, — иначе получилась бы дверь без замка.
 * Дальше роли выдаются из интерфейса, с аудитом.
 */
#[AsCommand(name: 'admin:grant', description: 'Выдать или снять роль сотрудника')]
final class AdminGrantCommand extends Command
{
    public function __construct(private readonly Connection $db, private readonly SessionStore $sessions)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addArgument('email', InputArgument::REQUIRED, 'Почта сотрудника')
            ->addOption('role', null, InputOption::VALUE_REQUIRED, 'user | support | admin', Staff::ADMIN)
            ->addOption('reset-2fa', null, InputOption::VALUE_NONE, 'Отвязать аутентификатор (потерян телефон)');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $email = (string) $input->getArgument('email');
        $role = (string) $input->getOption('role');
        if (!in_array($role, Staff::ROLES, true)) {
            $output->writeln('<error>Роль может быть: ' . implode(', ', Staff::ROLES) . '</error>');

            return Command::INVALID;
        }

        $id = $this->db->fetchOne('SELECT id FROM users WHERE email = ?', [$email]);
        if (!is_string($id)) {
            $output->writeln("<error>Пользователь {$email} не найден</error>");

            return Command::FAILURE;
        }

        $this->db->executeStatement('UPDATE users SET role = ? WHERE id = ?', [$role, $id]);
        if ($input->getOption('reset-2fa')) {
            $this->db->executeStatement('UPDATE users SET totp_secret = NULL WHERE id = ?', [$id]);
            $output->writeln('→ аутентификатор отвязан, при следующем входе в админку подключается заново');
        }
        // Смена роли не должна догонять человека в уже открытых вкладках.
        $closed = $this->sessions->destroyAll($id);

        $output->writeln("<info>{$email}: роль {$role}</info>");
        $output->writeln("→ закрыто сессий: {$closed}");

        return Command::SUCCESS;
    }
}
