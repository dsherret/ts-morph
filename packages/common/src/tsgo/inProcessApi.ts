/**
 * Entry point to the in-process tsgo compiler.
 *
 * Runs the native TypeScript API (tsgo, TypeScript 7+) inside this process via
 * WebAssembly — no subprocess, no native addon, fully synchronous.
 */
import type { API } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";
import { createVirtualFileSystem, type FileSystem } from "./fileSystemAdapter";
import { type CompiledWasmModule, createWasmAPI } from "./wasmModule";

export type { API, FileSystem };

export interface InProcessApiOptions {
  /** Initial in-memory files (path → contents), including tsconfig.json. */
  files?: Record<string, string>;
  /** A custom virtual filesystem. Takes precedence over `files`. */
  fs?: FileSystem;
  /** Current working directory used for module resolution. Defaults to "/". */
  cwd?: string;
  /**
   * Directory the default lib files are read from, through the file system.
   * Defaults to the lib files bundled inside the wasm module.
   */
  defaultLibraryPath?: string;
  /** Whether the file system distinguishes case. Defaults to true. */
  useCaseSensitiveFileNames?: boolean;
  /**
   * The reactor module: already compiled, or the bytes to compile it from.
   * Defaults to the module shipped beside this bundle, or to whatever
   * `initializeWasm` compiled.
   */
  wasm?: Uint8Array | ArrayBuffer | CompiledWasmModule;
  /**
   * Bytes of linear memory reserved for the compiler's heap before it starts.
   * Defaults to 512 MiB; see `defaultInitialHeapSize`.
   */
  initialHeapSize?: number;
}

/** Creates a fully synchronous {@link API} backed by the in-process tsgo build. */
export function createInProcessApi(options: InProcessApiOptions = {}): API {
  return createWasmAPI({
    cwd: options.cwd ?? "/",
    fs: options.fs ?? createVirtualFileSystem(options.files ?? {}),
    wasm: options.wasm,
    defaultLibraryPath: options.defaultLibraryPath,
    useCaseSensitiveFileNames: options.useCaseSensitiveFileNames,
    initialHeapSize: options.initialHeapSize,
  });
}
