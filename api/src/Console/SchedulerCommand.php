<?php

declare(strict_types=1);

namespace App\Console;

use App\Domain\Admin\Logs;
use App\Domain\Admin\Ops;
use App\Domain\Admin\Settings;
use App\Domain\Bookings\BookingService;
use App\Domain\Demand\RideRequests;
use Doctrine\DBAL\Connection;
use Predis\ClientInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Throwable;

/** Периодические задачи: раз в минуту приводит статусы в соответствие со временем. */
#[AsCommand(name: 'scheduler', description: 'Периодические задачи: завершение поездок, истечение запросов')]
final class SchedulerCommand extends Command
{
    private bool $running = true;

    public function __construct(
        private readonly Connection $db,
        private readonly BookingService $bookings,
        private readonly RideRequests $requests,
        private readonly Logs $logs,
        private readonly Settings $settings,
        private readonly ClientInterface $redis,
        private readonly LoggerInterface $logger,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this->addOption('once', null, InputOption::VALUE_NONE, 'Один проход и выход');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        pcntl_async_signals(true);
        pcntl_signal(SIGTERM, fn () => $this->running = false);
        pcntl_signal(SIGINT, fn () => $this->running = false);

        do {
            try {
                $this->tick();
            } catch (Throwable $e) {
                $this->logger->error('Проход планировщика упал', ['error' => $e->getMessage()]);
            }
            for ($i = 0; $i < 60 && $this->running && !$input->getOption('once'); $i++) {
                sleep(1);
            }
        } while ($this->running && !$input->getOption('once'));

        return Command::SUCCESS;
    }

    private function tick(): void
    {
        Ops::beat($this->redis, 'scheduler');
        $this->pruneLogs();
        $expired = $this->requests->expireOld();

        // Поездки, которые водитель забыл завершить: через 3 часа после расчётного прибытия.
        $stale = $this->db->fetchFirstColumn(
            "SELECT id FROM trips WHERE status IN ('published', 'in_progress') AND arrival_at < now() - interval '3 hours'",
        );
        foreach ($stale as $tripId) {
            $this->bookings->complete((string) $tripId);
        }

        // Неподтверждённые запросы к уже уехавшим поездкам.
        $rejected = $this->db->executeStatement(
            "UPDATE bookings b SET status = 'rejected', updated_at = now()
               FROM trips t
              WHERE t.id = b.trip_id AND b.status = 'pending' AND t.departure_at < now()",
        );

        if ($expired + count($stale) + $rejected > 0) {
            $this->logger->info('Планировщик', [
                'channel' => 'scheduler',
                'requests_expired' => $expired,
                'trips_completed' => count($stale),
                'bookings_rejected' => $rejected,
            ]);
        }
    }

    /**
     * Журнал растёт быстрее всего остального, поэтому чистится по сроку
     * хранения из настроек — раз в час, метка в Redis не даёт делать это на
     * каждом проходе.
     */
    private function pruneLogs(): void
    {
        try {
            if ($this->redis->set('logs:pruned', '1', 'EX', 3600, 'NX') === null) {
                return;
            }
        } catch (Throwable) {
            return;
        }
        $days = $this->settings->int('logs.retention_days');
        $removed = $this->logs->prune($days);
        if ($removed > 0) {
            $this->logger->info('Журнал подчищен', ['channel' => 'scheduler', 'days' => $days, 'removed' => $removed]);
        }
    }
}
