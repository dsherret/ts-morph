import { expect } from "chai";
import { API } from "../../../../../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";
import { instantiateWasmSync, WasmTransport } from "../../../../../submodules/typescript-go/packages/typescript/dist/wasm/index.js";
import { createVirtualFileSystem, toFileSystemCallbacks } from "../../tsgo/fileSystemAdapter";
import { getDefaultWasmModule } from "../../tsgo/wasmModule";

describe("wasi shim", () => {
  function runCheck() {
    const output: string[] = [];
    const instance = instantiateWasmSync(getDefaultWasmModule(), {
      stdout: text => output.push(text),
      stderr: text => output.push(text),
      initialHeapSize: 0,
    });
    const transport = new WasmTransport({
      instance,
      cwd: "/",
      fs: toFileSystemCallbacks(createVirtualFileSystem({
        "/tsconfig.json": JSON.stringify({ compilerOptions: { strict: true } }),
        "/main.ts": "export const values: number[] = [1, 2, 3];\nexport const total = values.reduce((a, b) => a + b, 0);\n",
      })),
    });
    const api = new API({ transport });
    try {
      const snapshot = api.createSnapshot({ openProjects: ["/tsconfig.json"], ensurePrograms: true });
      const project = snapshot.getConfiguredProject("/tsconfig.json")!;
      expect(project.program.getSemanticDiagnostics("/main.ts").length).to.equal(0);
      return { output };
    } finally {
      api.close();
    }
  }

  it("should instantiate cleanly over two sessions and write nothing to stdout or stderr", () => {
    const first = runCheck();
    const second = runCheck();
    expect(first.output).to.deep.equal([]);
    expect(second.output).to.deep.equal([]);
  });
});
