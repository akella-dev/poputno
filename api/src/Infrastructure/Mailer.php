<?php

declare(strict_types=1);

namespace App\Infrastructure;

use App\I18n\Translator;
use Symfony\Component\Mailer\Mailer as SymfonyMailer;
use Symfony\Component\Mailer\Transport;
use Symfony\Component\Mime\Address;
use Symfony\Component\Mime\Email;

/** Письма уходят только из worker'а: HTTP-запрос не ждёт SMTP. */
final readonly class Mailer
{
    private SymfonyMailer $mailer;

    public function __construct(string $host, int $port, private string $from, private Translator $translator)
    {
        $this->mailer = new SymfonyMailer(Transport::fromDsn(sprintf('smtp://%s:%d', $host, $port)));
    }

    /** `$locale` — язык получателя: на нём и имя отправителя. */
    public function send(string $to, string $subject, string $text, string $locale = Translator::DEFAULT): void
    {
        $this->mailer->send(
            (new Email())
                ->from(new Address($this->from, $this->translator->t('mail.from', [], $locale)))
                ->to($to)
                ->subject($subject)
                ->text($text),
        );
    }
}
