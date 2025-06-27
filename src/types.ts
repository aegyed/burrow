import { ConnectConfig } from 'ssh2';
import { ListenOptions, ServerOpts } from 'net';

/**
 * If the `listenOptions` is not defined, the address will be taken from the local TCP server.
 */
export interface ForwardOptions {
  /**
   * Listen options for TCP server, which is equal to the local address and port to forward traffic from.
   * If not defined, the address will be taken from the local TCP server using a random open port.
   */
  listenOptions?: ListenOptions;
  /**
   * Additional options for TCP server. Can be used to set up keepAlive, keepAliveInitialDelay, etc.
   */
  serverOpts?: ServerOpts;
  /*
   * The address we want to forward traffic to.
   * @default "localhost"
   **/
  destinationAddress?: string;
  /*
   * The port we want to forward traffic to.
   */
  destinationPort: number;
}

export interface TunnelConfig {
  connectionName: string;
  forwardOptions: ForwardOptions;
}

export interface MappedBurrowConfig {
  connections: Map<string, ConnectConfig>;
  tunnels: Map<string, TunnelConfig>;
}

export interface Tunnel {
  name: string;
  forwardOptions: ForwardOptions;
}

export type SshConnectConfig = { privateKeyPath: string } & ConnectConfig;

export interface SshConnection {
  name: string;
  connectConfig: SshConnectConfig;
  tunnels: Tunnel[];
}

export interface BurrowConfig {
  sshConnections: SshConnection[];
}
