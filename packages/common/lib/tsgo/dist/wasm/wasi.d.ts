import type { WasmReactorInstance } from "./transport";
declare namespace WebAssembly {
    interface Module {
    }
    type Imports = Record<string, Record<string, object | number | bigint>>;
    interface Instance {
        readonly exports: Record<string, unknown>;
    }
    const Instance: new (module: Module, imports?: Imports) => Instance;
    interface Memory {
        readonly buffer: ArrayBufferLike;
        grow(delta: number): number;
    }
    const Memory: {
        readonly prototype: Memory;
        new (descriptor: object): Memory;
    };
    function instantiate(module: Module, imports?: Imports): Promise<Instance>;
}
export type { WebAssembly };
/**
 * Default linear memory (in bytes) reserved before Go initializes its heap.
 *
 * Go reads the memory size once at `osinit`, so pre-growing avoids repeated
 * `memory.grow` calls that detach buffers and trigger host major GCs.
 */
export declare const defaultInitialHeapSize: number;
export interface InstantiateWasmOptions {
    stdout?: ((text: string) => void) | undefined;
    stderr?: ((text: string) => void) | undefined;
    /** Environment variables exposed to the WASI module (e.g. `{ GOGC: "400" }`). */
    env?: Record<string, string> | undefined;
    /**
     * Bytes of linear memory to reserve before initializing the Go runtime.
     * Defaults to {@link defaultInitialHeapSize} (512 MiB). Pass `0` to skip.
     */
    initialHeapSize?: number | undefined;
}
/** Instantiate and initialize the TypeScript reactor with its minimal WASI host. */
export declare function instantiateWasm(module: WebAssembly.Module, options?: InstantiateWasmOptions): Promise<WasmReactorInstance>;
/**
 * Synchronously instantiate and initialize the TypeScript reactor with its minimal WASI host.
 *
 * Prefer `instantiateWasm` on browser main threads, where synchronous
 * instantiation of large WebAssembly modules may be rejected.
 */
export declare function instantiateWasmSync(module: WebAssembly.Module, options?: InstantiateWasmOptions): WasmReactorInstance;
