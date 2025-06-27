import { Module } from '@nestjs/common';
import { BurrowService } from './burrow.service';
import { TunnelService } from './tunnel.service';
import { SshConnectionService } from './ssh-connection.service';
import { BurrowConfigService } from './burrow-config.service';

@Module({
  providers: [BurrowService, TunnelService, SshConnectionService, BurrowConfigService],
})
export class BurrowModule {}
