<?php

declare(strict_types=1);

// Консольные команды bin/console.
return [
    App\Console\OsmImportCommand::class,
    App\Console\WorkerCommand::class,
    App\Console\SchedulerCommand::class,
    App\Console\DemoSeedCommand::class,
    App\Console\AdminGrantCommand::class,
];
