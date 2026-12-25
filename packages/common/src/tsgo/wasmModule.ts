/**
 * Acquiring and instantiating the tsgo WebAssembly compiler.
 *
 * When loaded from disk (`file:` URL in Node or Deno), `typescript.wasm` is read
 * synchronously from beside the bundle on first use so `new Project()` stays
 * synchronous. When loaded over HTTP/HTTPS (browsers), call
 * {@link initializeWasm} once before creating a `Project`; every call after that
 * is synchronous.
 */

import { API } from "../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";
import { defaultInitialHeapSize, instantiateWasmSync, WasmTransport } from "../../../../submodules/typescript-go/packages/typescript/dist/wasm/index.js";
import { type FileSystem, toFileSystemCallbacks } from "./fileSystemAdapter";

export { defaultInitialHeapSize };

/**
 * The WebAssembly globals used here, declared locally because this package's
 * `lib` does not include the DOM, which is where TypeScript declares them.
 */
declare namespace WebAssembly {
  interface Module {}
}
declare const WebAssembly: {
  Module: new(bytes: Uint8Array | ArrayBuffer) => WebAssembly.Module;
  compile(bytes: Uint8Array | ArrayBuffer): Promise<WebAssembly.Module>;
  compileStreaming(source: Response | Promise<Response>): Promise<WebAssembly.Module>;
};

export interface InitializeWasmOptions {
  /**
   * Where the compiler comes from. Defaults to `typescript.wasm` beside this
   * bundle, fetched from the same place the bundle was served from.
   *
   * A `Response` is accepted so a cached copy (e.g. from `caches.match(...)`)
   * can be compiled off the stream. A compiled `WebAssembly.Module` is accepted
   * so one thread can compile the reactor once and `postMessage` it to workers.
   */
  // resolve Response and URL from globalThis conditionally so consumers without DOM or @types/node compile cleanly
  wasm?:
    | (typeof globalThis extends { Response: { prototype: infer TResponse } } ? TResponse | Promise<TResponse> : never)
    | (typeof globalThis extends { URL: { prototype: infer TUrl } } ? TUrl : never)
    | Uint8Array
    | ArrayBuffer
    | CompiledWasmModule;
}

/**
 * A compiled `WebAssembly.Module`, ready to instantiate.
 */
export interface CompiledWasmModule {}

export interface WasmApiOptions {
  cwd?: string;
  fs?: FileSystem;
  defaultLibraryPath?: string;
  useCaseSensitiveFileNames?: boolean;
  wasm?: Uint8Array | ArrayBuffer | CompiledWasmModule;
  /**
   * Bytes of linear memory reserved for the compiler's heap before it starts.
   * Defaults to {@link defaultInitialHeapSize} (512 MiB).
   */
  initialHeapSize?: number;
}

let defaultModule: WebAssembly.Module | undefined;
let defaultModuleGeneration = 0;
let pendingDefaultInit: Promise<void> | undefined;

export function hasDefaultWasmModule(): boolean {
  return defaultModule !== undefined;
}

export function setDefaultWasmModule(module: CompiledWasmModule): void {
  defaultModule = module;
  defaultModuleGeneration++;
}

export function getDefaultWasmModule(): WebAssembly.Module {
  if (defaultModule !== undefined)
    return defaultModule;
  const bytes = readDefaultWasmBytes();
  defaultModule = new WebAssembly.Module(bytes);
  defaultModuleGeneration++;
  return defaultModule;
}

/**
 * Compiles the TypeScript compiler so that everything after it can be
 * synchronous.
 *
 * Required in a browser (inside a Web Worker) and when loaded over HTTP/HTTPS
 * (such as JSR in Deno) before creating a `Project`. Calling it on local Node
 * or Deno (`file:` URL) is optional and front-loads the synchronous read.
 * Calling it with an explicit `wasm` replaces whatever was compiled before.
 */
export async function initializeWasm(options: InitializeWasmOptions = {}): Promise<void> {
  if (options.wasm !== undefined) {
    setDefaultWasmModule(await compileSource(options.wasm));
    return;
  }
  if (hasDefaultWasmModule())
    return;
  const url = defaultWasmUrl();
  if (url.protocol === "file:") {
    getDefaultWasmModule();
    return;
  }
  if (pendingDefaultInit !== undefined)
    return pendingDefaultInit;
  const generation = defaultModuleGeneration;
  const init = (async () => {
    const compiled = await compileResponse(fetch(url));
    // only install if an explicit initializeWasm({ wasm }) did not supersede this fetch
    if (defaultModuleGeneration === generation)
      setDefaultWasmModule(compiled);
  })();
  pendingDefaultInit = init;
  try {
    await init;
  } finally {
    if (pendingDefaultInit === init)
      pendingDefaultInit = undefined;
  }
}

/** Creates a synchronous {@link API} backed by an in-process Wasm reactor. */
export function createWasmAPI(options: WasmApiOptions = {}): API {
  const wasmModule = resolveWasmModule(options.wasm);
  const instance = instantiateWasmSync(wasmModule, {
    env: { GOGC: "400" },
    initialHeapSize: options.initialHeapSize,
  });
  const transport = new WasmTransport({
    instance,
    cwd: options.cwd ?? "/",
    defaultLibraryPath: options.defaultLibraryPath,
    useCaseSensitiveFileNames: options.useCaseSensitiveFileNames,
    fs: options.fs != null ? toFileSystemCallbacks(options.fs) : undefined,
  });
  return new API({ transport });
}

function resolveWasmModule(wasm: Uint8Array | ArrayBuffer | CompiledWasmModule | undefined): WebAssembly.Module {
  if (wasm === undefined)
    return getDefaultWasmModule();
  if (wasm instanceof Uint8Array || wasm instanceof ArrayBuffer)
    return new WebAssembly.Module(wasm);
  return wasm;
}

function readDefaultWasmBytes(): Uint8Array {
  const url = defaultWasmUrl();
  const read = findSyncFileReader();
  if (read === undefined) {
    throw new Error(
      "Cannot load the TypeScript compiler synchronously in this environment. "
        + "In a browser, call `await initializeWasm()` inside a Web Worker before creating a `Project`.",
    );
  }
  if (url.protocol !== "file:") {
    throw new Error(
      `Cannot read the TypeScript compiler synchronously from ${url.href} (${url.protocol}). `
        + "Call `await initializeWasm()` before creating a `Project`, or pass `{ wasm }` to `initializeWasm`.",
    );
  }

  const candidates = [
    url,
    new URL("../../../../submodules/typescript-go/packages/typescript/dist/typescript.wasm", import.meta.url),
  ];
  let lastError: unknown;
  for (const candidate of candidates) {
    try {
      return read(candidate);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function findSyncFileReader(): ((url: URL) => Uint8Array) | undefined {
  const deno = (globalThis as { Deno?: { readFileSync?: (url: URL) => Uint8Array } }).Deno;
  if (typeof deno?.readFileSync === "function")
    return url => deno.readFileSync!(url);
  const proc = (globalThis as { process?: { getBuiltinModule?: (id: string) => { readFileSync?: (url: URL) => Uint8Array } | undefined } }).process;
  const builtinFs = proc?.getBuiltinModule?.("node:fs");
  if (typeof builtinFs?.readFileSync === "function")
    return url => builtinFs.readFileSync!(url);
  if (typeof require === "function") {
    try {
      // assemble the specifier so browser bundlers do not rewrite it into a static stub import
      const fs = require("node" + ":fs") as { readFileSync?: (url: URL) => Uint8Array };
      if (typeof fs?.readFileSync === "function")
        return url => fs.readFileSync!(url);
    } catch {
      // not available in this host
    }
  }
  return undefined;
}

async function compileSource(wasm: unknown): Promise<WebAssembly.Module> {
  if (isThenable(wasm))
    return compileSource(await wasm);
  if (wasm instanceof URL)
    return compileResponse(fetch(wasm));
  if (wasm instanceof Uint8Array || wasm instanceof ArrayBuffer)
    return WebAssembly.compile(wasm);
  if (isCompiledModule(wasm))
    return wasm;
  if (isResponse(wasm))
    return compileResponse(wasm);
  throw new Error(
    `The \`wasm\` option was given a value of type ${typeof wasm}, which is not a source the compiler can be loaded from. `
      + "Pass a Response or a promise of one, a URL, the module's bytes, or an already compiled WebAssembly.Module. "
      + "A file path is not one of them: read the file and pass the bytes.",
  );
}

function isThenable(wasm: unknown): wasm is Promise<unknown> {
  return typeof (wasm as { then?: unknown } | null | undefined)?.then === "function";
}

function isCompiledModule(wasm: unknown): wasm is WebAssembly.Module {
  return wasm instanceof WebAssembly.Module;
}

function isResponse(wasm: unknown): wasm is Response {
  return typeof (wasm as { arrayBuffer?: unknown } | null | undefined)?.arrayBuffer === "function";
}

async function compileResponse(source: Response | Promise<Response>): Promise<WebAssembly.Module> {
  const response = await source;
  if (!response.ok)
    throw new Error(`Fetching the TypeScript compiler from ${response.url} failed with status ${response.status}.`);
  try {
    return isWasmContentType(response)
      ? await WebAssembly.compileStreaming(response)
      : await WebAssembly.compile(await response.arrayBuffer());
  } catch (error) {
    throw compilationFailed(error, response.url);
  }
}

function isWasmContentType(response: Response): boolean {
  return (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase() === "application/wasm";
}

function compilationFailed(error: unknown, url: string): Error {
  const reason = messageOf(error) || messageOf((error as { cause?: unknown } | null | undefined)?.cause) || String(error);
  return new Error(
    `The TypeScript compiler${url === "" ? "" : ` at ${url}`} could not be compiled: ${reason}. `
      + "An incomplete or corrupted download is the usual cause.",
    { cause: error },
  );
}

function messageOf(error: unknown): string {
  const message = (error as { message?: unknown } | null | undefined)?.message;
  return typeof message === "string" ? message : "";
}

function defaultWasmUrl(): URL {
  return new URL("./typescript.wasm", import.meta.url);
}
