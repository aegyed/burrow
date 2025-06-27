import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { AddressInfo, createServer, Server, Socket } from 'net';
import { BurrowConfigService } from './burrow-config.service';
import { SshConnectionService } from './ssh-connection.service';
import { Client } from 'ssh2';
import { ForwardOptions } from './types';

@Injectable()
export class TunnelService implements OnApplicationShutdown {
  private readonly logger = new Logger(this.constructor.name);

  private readonly tunnels: Map<string, Server> = new Map();
  private readonly promisedTunnels: Map<string, Promise<void>> = new Map();

  constructor(
    private burrowConfigService: BurrowConfigService,
    private sshConnectionService: SshConnectionService,
  ) {}

  public async openAll(): Promise<void> {
    for (const tunnelName of this.burrowConfigService.getTunnelNames()) {
      this.open(tunnelName).catch((error) => this.logger.error(`Could not open tunnel ${tunnelName}: ${error}`));
    }
  }

  public async open(tunnelName: string): Promise<void> {
    if (this.tunnels.has(tunnelName)) {
      this.logger.verbose(`Tunnel ${tunnelName} already open`);
      return;
    }
    const tunnelConfig = this.burrowConfigService.getTunnelConfig(tunnelName);
    const promisedTunnel = this.startServer(tunnelName, tunnelConfig.forwardOptions).then((server) => {
      server
        .on('connection', (socket: Socket) => {
          const serverAddress = server.address() as AddressInfo;
          if (tunnelConfig.forwardOptions.listenOptions?.port && tunnelConfig.forwardOptions.listenOptions.port !== serverAddress.port) {
            this.logger.warn(
              `Tunnel ${tunnelName} will listen on different port as requested port ${tunnelConfig.forwardOptions.listenOptions.port} is already in use`,
            );
          }
          const extendedName = `${tunnelName} (${serverAddress.address}:${serverAddress.port} -> ${tunnelConfig.forwardOptions.destinationAddress}:${tunnelConfig.forwardOptions.destinationPort} over ${tunnelConfig.connectionName})`;
          socket.on('error', (error) => {
            this.logger.warn(`Error on socket of ${extendedName}: ${error}`);
          });
          this.sshConnectionService
            .getConnection(tunnelConfig.connectionName)
            .then((client: Client) => {
              this.logger.verbose(`Creating port forward ${extendedName}`);
              client.forwardOut(
                serverAddress.address,
                serverAddress.port,
                tunnelConfig.forwardOptions.destinationAddress,
                tunnelConfig.forwardOptions.destinationPort,
                (error, stream) => {
                  if (error) {
                    this.logger.error(`Error creating port forward: ${error}`);
                  } else {
                    socket.pipe(stream).pipe(socket);
                    this.logger.debug(`Port forward created: ${extendedName}`);
                  }
                },
              );
            })
            .catch((error) => this.logger.error(`Could not create port forward ${extendedName}: ${error}`));
        })
        .on('close', () => {
          this.tunnels.delete(tunnelName);
          this.logger.debug(`Server ${tunnelName} closed.`);
        });
      this.tunnels.set(tunnelName, server);
      this.promisedTunnels.delete(tunnelName);
      return;
    });
    this.promisedTunnels.set(tunnelName, promisedTunnel);
    return promisedTunnel;
  }

  private async startServer(tunnelName: string, forwardOptions: ForwardOptions): Promise<Server> {
    let listenOptions = forwardOptions.listenOptions;
    if (listenOptions?.path) {
      throw new Error(`Port forward does not work with path: ${listenOptions.path}`);
    }
    if (!listenOptions?.host && !listenOptions?.port) {
      listenOptions = null;
    }
    const plannedServerAddress = `${listenOptions ? (listenOptions.host ? (listenOptions.port ? listenOptions.host + ':' + listenOptions.port : 'local port ' + listenOptions.host + ' random port') : (listenOptions.port ?? 'random local port')) : 'random local port'}`;
    this.logger.debug(`Starting server ${tunnelName} on ${plannedServerAddress}...`);
    return new Promise((resolve, reject) => {
      const server = createServer(Object.assign({}, forwardOptions.serverOpts));
      const errorHandler = (error: Error) => {
        this.logger.error(`Could not start server ${tunnelName} on ${plannedServerAddress}: ${error}`);
        reject(error);
      };
      server.on('error', errorHandler);
      //process.on('uncaughtException', errorHandler);
      server.listen(listenOptions);
      server.on('listening', () => {
        const serverAddress = server.address() as AddressInfo;
        this.logger.log(`Server ${tunnelName} listening on ${serverAddress.address}:${serverAddress.port}`);
        if (!!listenOptions?.port && listenOptions.port !== serverAddress.port) {
          this.logger.warn(`Actual port ${serverAddress.port} is different from planned ${listenOptions.port}`);
        }
        server.removeListener('error', errorHandler);
        //process.removeListener('uncaughtException', errorHandler);
        resolve(server);
      });
    });
  }

  public async closeAll(): Promise<void> {
    for (const tunnelName of this.burrowConfigService.getTunnelNames()) {
      this.close(tunnelName).catch((error) => this.logger.error(`Error while closing tunnel ${tunnelName}: ${error}`));
    }
    await this.sshConnectionService.disconnectAll();
  }

  public async close(tunnelName: string): Promise<void> {
    if (this.tunnels.has(tunnelName)) {
      this.logger.debug(`Closing tunnel ${tunnelName}`);
      this.tunnels.get(tunnelName)?.close();
    }
  }

  async onApplicationShutdown(signal?: string): Promise<void> {
    this.logger.log(`Signal '${signal}' received, shutting down...`);
    return this.closeAll();
  }
}
