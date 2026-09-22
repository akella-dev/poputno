<?php

declare(strict_types=1);

namespace App\Console;

use App\Domain\Demand\RequestMatching;
use App\Domain\Notifications\Notifier;
use App\Domain\Users\Users;
use App\I18n\Translator;
use App\Domain\Admin\Ops;
use App\Infrastructure\EventBus;
use App\Infrastructure\Mailer;
use App\Infrastructure\RequestContext;
use App\Infrastructure\Topology;
use PhpAmqpLib\Message\AMQPMessage;
use Predis\ClientInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Throwable;

/**
 * Потребитель доменных событий. Ошибка обработки пишется в лог, а сообщение
 * подтверждается: повтор того же сбоя зациклил бы очередь (для учебного стенда
 * это осознанно вместо DLQ).
 */
#[AsCommand(name: 'worker', description: 'Обработка событий RabbitMQ: матчинг запросов, письма')]
final class WorkerCommand extends Command
{
    private bool $running = true;

    public function __construct(
        private readonly EventBus $bus,
        private readonly RequestMatching $matching,
        private readonly Mailer $mailer,
        private readonly Users $users,
        private readonly Notifier $notifier,
        private readonly Translator $translator,
        private readonly RequestContext $context,
        private readonly ClientInterface $redis,
        private readonly LoggerInterface $logger,
        private readonly string $appUrl,
    ) {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        pcntl_async_signals(true);
        pcntl_signal(SIGTERM, fn () => $this->running = false);
        pcntl_signal(SIGINT, fn () => $this->running = false);

        // Брокер может подниматься дольше нас — ждём с паузой, а не падаем.
        for ($attempt = 1; ; $attempt++) {
            try {
                $channel = $this->bus->channel();
                break;
            } catch (Throwable $e) {
                if ($attempt >= 30) {
                    throw $e;
                }
                $this->logger->warning('RabbitMQ недоступен, повтор', ['attempt' => $attempt]);
                sleep(2);
            }
        }
        Topology::declare($channel);
        $channel->basic_qos(0, 5, false);

        foreach (array_keys(Topology::QUEUES) as $queue) {
            $channel->basic_consume($queue, '', false, false, false, false, function (AMQPMessage $message): void {
                $this->handle($message);
            });
        }
        $this->logger->info('Worker запущен', ['queues' => array_keys(Topology::QUEUES)]);

        while ($this->running && $channel->is_consuming()) {
            // Отметка живости: по ней админка отличает «тихо» от «умер».
            Ops::beat($this->redis, 'worker');
            try {
                $channel->wait(null, false, 5);
            } catch (\PhpAmqpLib\Exception\AMQPTimeoutException) {
                // Тишина в очередях — проверяем флаг остановки и ждём дальше.
            }
        }

        return Command::SUCCESS;
    }

    /**
     * Письмо по уведомлению — на языке получателя, ссылка ведёт на ту же
     * языковую версию сайта.
     *
     * @param array<string, mixed> $payload
     */
    private function mailUser(array $payload): void
    {
        $userId = (string) $payload['user_id'];
        $locale = $this->users->locale($userId);
        [$subject, $text] = $this->notifier->render((string) $payload['type'], (array) ($payload['params'] ?? []), $locale);
        if (isset($payload['link'])) {
            $url = $this->appUrl . Translator::path((string) $payload['link'], $locale);
            $text .= "\n\n" . $this->translator->t('mail.open', ['url' => $url], $locale);
        }
        $this->mailer->send($this->users->email($userId), $subject, $text, $locale);
    }

    private function handle(AMQPMessage $message): void
    {
        $event = json_decode($message->getBody(), true);
        $this->context->requestId = (string) ($message->has('correlation_id') ? $message->get('correlation_id') : '');
        $type = $event['type'] ?? '';
        $payload = $event['payload'] ?? [];

        try {
            match ($type) {
                'trip.published' => $this->matching->forTrip((string) $payload['trip_id']),
                'mail.send' => $this->mailer->send((string) $payload['to'], (string) $payload['subject'], (string) $payload['text'], (string) ($payload['locale'] ?? 'ru')),
                'mail.user' => $this->mailUser($payload),
                default => $this->logger->warning('Неизвестное событие', ['type' => $type]),
            };
        } catch (Throwable $e) {
            $this->logger->error('Событие не обработано', ['type' => $type, 'error' => $e->getMessage()]);
        }
        $message->ack();
    }
}
