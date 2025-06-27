#!/usr/bin/env node

import { NestFactory } from '@nestjs/core';
import { BurrowModule } from './burrow.module';
import { INestApplicationContext, LogLevel } from '@nestjs/common';
import { BurrowService } from './burrow.service';
import yargs, { ArgumentsCamelCase, CommandModule } from 'yargs';
import { hideBin } from 'yargs/helpers';
import * as os from 'node:os';
import * as path from 'node:path';

const LOG_LEVELS: LogLevel[] = ['fatal', 'error', 'warn', 'log', 'debug', 'verbose'];

export interface BurrowArgs {
  burrowConfigPath: string;
  tunnel?: string;
  logLevel: number;
}

let burrowArgv: ArgumentsCamelCase<BurrowArgs>;

export function getBurrowArgv(): ArgumentsCamelCase<BurrowArgs> {
  // console.debug(`BurrowArgv: \n${JSON.stringify(burrowArgv, null, '  ')}`);
  return structuredClone(burrowArgv);
}

async function createApp(argv: ArgumentsCamelCase<BurrowArgs>): Promise<INestApplicationContext> {
  burrowArgv = argv;
  return NestFactory.createApplicationContext(BurrowModule, {
    logger: argv.logLevel > 0 ? LOG_LEVELS.slice(0, Math.min(argv.logLevel, LOG_LEVELS.length)) : [],
  }).then((app) => app.enableShutdownHooks());
}

async function startAll(argv: ArgumentsCamelCase<BurrowArgs>) {
  return createApp(argv).then((app) => app.get(BurrowService).connectAll());
}

async function startSingle(argv: ArgumentsCamelCase<BurrowArgs>) {
  return createApp(argv).then((app) => app.get(BurrowService).connect(argv.tunnel));
}

async function bootstrap() {
  await yargs(hideBin(process.argv))
    .scriptName('burrow')
    .command({ command: ['$0', 'all'], describe: 'Open all tunnels.', handler: startAll })
    .command({
      command: 'single <tunnel>',
      describe: 'Open the named tunnel.',
      builder: (yargs) => {
        yargs.positional('tunnel', { describe: 'name of the tunnel to open', type: 'string' });
      },
      handler: startSingle,
    } as CommandModule)
    .demandCommand()
    .completion()
    .string('burrowConfigPath')
    .default('burrowConfigPath', path.join(os.homedir(), '.burrowConfig.yml'))
    .alias('c', 'burrowConfigPath')
    .number('logLevel')
    .default('logLevel', 4)
    .describe('logLevel', 'Set log level. 0 and below = off, 1 = fatal, 2 = error, 3 = warn, 4 = log, 5 = debug, 6 and above = verbose')
    .version()
    .epilog('Bye!').argv;
}

bootstrap().then(() => {});
