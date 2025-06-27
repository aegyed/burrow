import { Injectable, Logger } from '@nestjs/common';
import { BurrowConfig, MappedBurrowConfig, TunnelConfig } from './types';
import { ConnectConfig } from 'ssh2';
import * as fs from 'fs';
import * as yaml from 'js-yaml';
import { getBurrowArgv } from './main';

@Injectable()
export class BurrowConfigService {
  private readonly logger = new Logger(this.constructor.name);

  private burrowConfigPath: string;
  private burrowConfig = {} as BurrowConfig;
  private config: MappedBurrowConfig;

  constructor() {
    this.loadConfig();
  }

  public getConnectConfig(connectionName: string): ConnectConfig {
    if (this.config.connections.has(connectionName)) {
      return this.config.connections.get(connectionName);
    }
    throw new Error(`Connection config does not exist: ${connectionName}`);
  }

  public getConnectionNames(): MapIterator<string> {
    return this.config.connections.keys();
  }

  public getTunnelConfig(tunnelName: string): TunnelConfig {
    if (this.config.tunnels.has(tunnelName)) {
      return this.config.tunnels.get(tunnelName);
    }
    throw new Error(`Tunnel config does not exist: ${tunnelName}`);
  }

  public getTunnelNames(): MapIterator<string> {
    return this.config.tunnels.keys();
  }

  private loadConfig(): void {
    const burrowArgv = getBurrowArgv();
    this.burrowConfigPath = burrowArgv.burrowConfigPath;
    if (!/^.+\.(json|ya?ml)$/.test(burrowArgv.burrowConfigPath)) {
      throw new Error(`Invalid burrow configuration path ${this.burrowConfigPath}`);
    }
    if (fs.existsSync(this.burrowConfigPath)) {
      this.logger.log(`Reading burrow configuration from: ${this.burrowConfigPath}`);
      const burrowConfigContents = fs.readFileSync(this.burrowConfigPath, 'utf8');
      if (burrowConfigContents) {
        if (this.burrowConfigPath.endsWith('.json')) {
          this.burrowConfig = JSON.parse(burrowConfigContents) as BurrowConfig;
        } else if (this.burrowConfigPath.endsWith('.yml') || this.burrowConfigPath.endsWith('.yaml')) {
          this.burrowConfig = yaml.load(burrowConfigContents) as BurrowConfig;
        }
      }
    } else {
      this.logger.warn(`Burrow configuration file ${this.burrowConfigPath} does not exist!`);
    }
    if (!this.burrowConfig.sshConnections?.length) {
      throw new Error(`No tunnel configurations were found in ${this.burrowConfigPath}!`);
    }
    this.validateSshConnections();
    this.mapConfig();
  }

  private validateSshConnections(): void {
    const sshConnectionNames: string[] = [];
    this.burrowConfig.sshConnections.forEach((sshConnection) => {
      if (!sshConnection.name) {
        throw new Error(`Connection name must be defined!`);
      }
      if (sshConnectionNames.includes(sshConnection.name)) {
        throw new Error(`Connection ${sshConnection.name} is defined multiple times!`);
      }
      sshConnectionNames.push(sshConnection.name);
      if (!sshConnection.connectConfig) {
        throw new Error(`Connection config for SSH connection ${sshConnection.name} is required!`);
      }
      if (!sshConnection.connectConfig.host) {
        throw new Error(`Host must be specified for SSH connection ${sshConnection.name}!`);
      }
      if (!sshConnection.connectConfig.username) {
        throw new Error(`Username must be specified for SSH connection ${sshConnection.name}!`);
      }
      if (!sshConnection.connectConfig.password && !sshConnection.connectConfig.agent && !sshConnection.connectConfig.privateKeyPath) {
        throw new Error(
          `Either agent, privateKeyPath (optionally with passphrase), or password must be specified for SSH connection ${sshConnection.name}!`,
        );
      }
      if (sshConnection.connectConfig.privateKeyPath) {
        sshConnection.connectConfig.privateKey = fs.readFileSync(sshConnection.connectConfig.privateKeyPath);
      }
      if (sshConnection.connectConfig.tryKeyboard) {
        throw new Error(`Keyboard interactive login is not supported!`);
      }
      if (!sshConnection.tunnels?.length) {
        throw new Error(`No tunnels defined for SSH connection ${sshConnection.name}! Please define at least one for each SSH connection!`);
      }
      const tunnelNames: string[] = [];
      const listeningAddresses: string[] = [];
      sshConnection.tunnels.forEach((tunnel) => {
        if (!tunnel.name) {
          throw new Error(`Tunnel name must be defined!`);
        }
        if (tunnelNames.includes(tunnel.name)) {
          throw new Error(`Tunnel ${tunnel.name} is defined multiple times!`);
        }
        tunnelNames.push(tunnel.name);
        if (!tunnel.forwardOptions) {
          throw new Error(`Forward options for tunnel ${tunnel.forwardOptions} is required!`);
        }
        if (!tunnel.forwardOptions.destinationPort) {
          throw new Error(`Destination port for tunnel ${tunnel.forwardOptions} is required!`);
        }
        const listeningAddress = `${tunnel.forwardOptions.listenOptions?.host ?? 'localhost'}:${tunnel.forwardOptions.listenOptions?.port}`;
        if (listeningAddress) {
          if (listeningAddresses.includes(listeningAddress)) {
            throw new Error(`Listening address ${listeningAddress} is defined multiple times!`);
          }
          listeningAddresses.push(listeningAddress);
        }
      });
    });
  }

  private mapConfig(): void {
    const connections = new Map<string, ConnectConfig>();
    const tunnels = new Map<string, TunnelConfig>();
    this.burrowConfig.sshConnections?.forEach((sshConnection) => {
      connections.set(sshConnection.name, sshConnection.connectConfig);
      sshConnection.tunnels.forEach((tunnel) => {
        tunnels.set(
          tunnel.name,
          Object.assign({
            connectionName: sshConnection.name,
            forwardOptions: tunnel.forwardOptions,
          } as TunnelConfig),
        );
      });
    });
    this.config = Object.assign({ connections, tunnels } as MappedBurrowConfig);
  }
}
