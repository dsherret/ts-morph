/// <reference lib="esnext.disposable" />
import type { AsyncClientTransportOptions } from "../options";
import type { APIMethodInfo, APIRequest, SourceFileResponseMethod } from "../proto";
import { TimingCollector, type TimingInfo } from "../timing";
import type { AsyncTransport } from "./transport";
export declare function createTransportClient(options: AsyncClientTransportOptions): TransportClient;
/** Protocol client for an injected asynchronous transport. */
export declare class TransportClient {
    private readonly encoder;
    private readonly timing;
    private readonly transport;
    private readonly maxResponseBytesPerPage;
    private closed;
    private closing;
    private nextBatch;
    private batchGeneration;
    private batchedRequests;
    private readonly pendingOperations;
    constructor(transport: AsyncTransport, collectTiming: boolean, maxResponseBytesPerPage?: number);
    batchContext(): {
        [Symbol.dispose](): void;
    };
    apiRequest<K extends APIRequest["method"]>(method: K, params: APIMethodInfo[K]["params"]): Promise<APIMethodInfo[K]["result"]>;
    apiRequestBinary<K extends SourceFileResponseMethod>(method: K, params: APIMethodInfo[K]["params"]): Promise<Uint8Array | undefined>;
    registerCallback(name: string, callback: (params: unknown) => unknown | Promise<unknown>): () => void;
    getTimingCollector(): TimingCollector | undefined;
    getTimingInfo(): Promise<TimingInfo>;
    resetTimingInfo(): Promise<void>;
    close(): Promise<void>;
    private closeWorker;
    private scheduleBatch;
    private doBatch;
    private sendRequest;
    private sendBinaryRequest;
    private invokeTransport;
    private recordTiming;
}
