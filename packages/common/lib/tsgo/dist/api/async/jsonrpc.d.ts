import { type MessageConnection, RAL } from "../../../vendor/vscode-jsonrpc/lib/common/api";
export { type MessageConnection, RequestType } from "../../../vendor/vscode-jsonrpc/lib/common/api";
interface EventSource {
    on(event: string, listener: (...args: any[]) => void): unknown;
    off(event: string, listener: (...args: any[]) => void): unknown;
}
type WriteCallback = (error: Error | null | undefined) => void;
interface WritableStream extends EventSource {
    write(data: Uint8Array, callback: WriteCallback): unknown;
    write(data: string, encoding: RAL.MessageBufferEncoding, callback: WriteCallback): unknown;
    end(): unknown;
}
/** Creates a JSON-RPC connection over Node.js streams. */
export declare function createStreamConnection(readable: EventSource, writable: WritableStream): MessageConnection;
