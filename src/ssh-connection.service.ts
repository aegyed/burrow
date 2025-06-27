import { Injectable, Logger } from '@nestjs/common';
import { Client, ClientErrorExtensions } from 'ssh2';
import { BurrowConfigService } from './burrow-config.service';

@Injectable()
export class SshConnectionService {
  private readonly logger = new Logger(this.constructor.name);

  private readonly connections: Map<string, Promise<Client>> = new Map();

  constructor(private burrowConfigService: BurrowConfigService) {}

  public async getConnection(connectionName: string): Promise<Client> {
    if (this.connections.has(connectionName)) {
      this.logger.verbose(`Reusing connection ${connectionName}`);
      return this.connections.get(connectionName);
    }
    const connectConfig = this.burrowConfigService.getConnectConfig(connectionName);
    const extendedName = `${connectionName} (${connectConfig.username}@${connectConfig.host ?? 'localhost'}:${connectConfig.port ?? 22})`;
    this.logger.debug(`Connecting to ${extendedName}...`);
    const clientPromise = new Promise<Client>((resolve, reject) => {
      const client = new Client();
      const connectionErrorHandler = (error: Error & ClientErrorExtensions) => {
        this.logger.error(`Connection to ${extendedName} failed: ${error}`);
        reject(error);
      };
      client
        .on('error', connectionErrorHandler)
        .on('ready', () => {
          this.logger.log(`Connected to ${extendedName}.`);
          client.removeListener('error', connectionErrorHandler);
          client.on('error', (error: Error & ClientErrorExtensions) => {
            this.logger.error(`Error on connection ${extendedName}: ${error}`);
          });
          resolve(client);
        })
        .on('close', () => {
          this.connections.delete(connectionName);
          this.logger.debug(`Connection closed to ${extendedName}.`);
        })
        .connect(connectConfig);
    });
    this.connections.set(connectionName, clientPromise);
    return clientPromise;
  }

  public async disconnectAll(): Promise<void> {
    for (const connectionName of this.burrowConfigService.getConnectionNames()) {
      await this.disconnect(connectionName).catch((error) => this.logger.error(`Error while closing connection ${connectionName}: ${error}`));
    }
  }

  public async disconnect(connectionName: string): Promise<void> {
    if (this.connections.has(connectionName)) {
      this.logger.debug(`Closing connection ${connectionName}`);
      this.connections
        .get(connectionName)
        .then((client: Client) => client?.end())
        .catch(() => {});
    }
  }
}
