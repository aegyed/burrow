import { Injectable, Logger } from '@nestjs/common';
import { TunnelService } from './tunnel.service';

@Injectable()
export class BurrowService {
  private readonly logger = new Logger(this.constructor.name);

  constructor(private tunnelService: TunnelService) {}

  public async connectAll(): Promise<void> {
    await this.tunnelService.openAll();
  }

  public async connect(tunnelName: string): Promise<void> {
    await this.tunnelService.open(tunnelName).catch((error) => this.logger.error(`Could not open tunnel ${tunnelName}: ${error}`));
  }
}
