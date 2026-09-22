<?php

declare(strict_types=1);

namespace App\Domain\Routing;

use RuntimeException;

/** Движок маршрутов не ответил или не нашёл дорогу. */
final class RoutingUnavailable extends RuntimeException
{
}
