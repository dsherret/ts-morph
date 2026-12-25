import { type ClientSocketOptions, type ClientSpawnOptions, type SyncClientOptions } from "../options";
import { TransportClient } from "./transportClient";
export type { ClientSocketOptions, ClientSpawnOptions };
export type { ClientTransportOptions, SyncClientOptions as ClientOptions } from "../options";
export type { SyncTransport } from "./transport";
export declare class Client extends TransportClient {
    private readonly channel;
    private readonly timingDump;
    private closed;
    constructor(options: SyncClientOptions);
    close(): void;
}
