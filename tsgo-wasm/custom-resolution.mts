// Proves the module resolution callback: the host, not the compiler, decides
// where a specifier points.
//
// The case that motivated it is Deno's, where a specifier is mapped by rules
// the compiler does not implement. `my-alias` resolves under none of its own
// modes — there is no node_modules here — so if the checker follows it to a real
// class, the host must have been asked.
//   node --experimental-strip-types --no-warnings --conditions @typescript/source tsgo-wasm/custom-resolution.mts
import { createInProcessApi, createVirtualFileSystem } from "@ts-morph/common";
import assert from "node:assert";
import { readFileSync } from "node:fs";

// The loader no longer reads the module: where it comes from is the host's
// decision, which is what lets the same loader run in a browser. Compile once
// and instantiate it per API, the way `@ts-morph/common` does.
const wasm = new WebAssembly.Module(readFileSync(new URL("../submodules/typescript-go/packages/typescript/dist/typescript.wasm", import.meta.url)));

const files = {
  "/Test.ts": `export class Test { prop = 1; }\n`,
  "/main.ts": `import { Test } from "my-alias";\nexport const value = new Test().prop;\n`,
};

const baseOptions = { strict: true, noLib: true };

// 1. Without the callback the specifier does not resolve, so the import is an error.
{
  const api = createInProcessApi({ wasm, cwd: "/", fs: createVirtualFileSystem(files) });
  const snapshot = api.createSnapshot({
    createPrograms: [{ rootFiles: ["/main.ts"], compilerOptions: baseOptions }],
    ensurePrograms: true,
  });
  const project = snapshot.getProject(snapshot.operation.createdPrograms[0].id)!;
  const diagnostics = project.program.getSemanticDiagnostics("/main.ts");
  assert.ok(
    diagnostics.some(d => d.text.includes("my-alias")),
    `expected an unresolved-module error, got ${JSON.stringify(diagnostics.map(d => d.text))}`,
  );
  console.log("without the callback:", diagnostics[0]!.text);
  api.close();
}

// 2. With it, a host that maps the alias resolves the import.
{
  const asked: string[] = [];
  const api = createInProcessApi({
    wasm,
    cwd: "/",
    fs: createVirtualFileSystem(files),
  });
  const moduleResolver = api.createModuleResolver(baseOptions, {
    resolveModuleName: (moduleName, _containingDirectory, _resolutionMode, { containingFile }) => {
      asked.push(`${moduleName} from ${containingFile}`);
      if (moduleName !== "my-alias")
        return { fallback: true }; // no opinion; the compiler resolves it
      return { resolvedFileName: "/Test.ts" };
    },
  });
  const snapshot = api.createSnapshot({
    createPrograms: [{ rootFiles: ["/main.ts"], compilerOptions: baseOptions, options: { moduleResolver } }],
    ensurePrograms: true,
  });
  const project = snapshot.getProject(snapshot.operation.createdPrograms[0].id)!;

  const diagnostics = project.program.getSemanticDiagnostics("/main.ts");
  assert.deepEqual(diagnostics.map(d => d.text), [], "the import should resolve");

  assert.ok(asked.length > 0, "the host should have been asked");
  console.log("asked about:", asked.join(", "));

  // the checker followed the resolution into the file the host named
  const main = project.program.getSourceFile("/main.ts")!;
  const declaration = (main as any).statements[1].declarationList.declarations[0];
  const type = project.checker.getTypeAtLocation(declaration.name);
  assert.equal(project.checker.typeToString(type), "number");
  console.log("resolved type of value:", project.checker.typeToString(type));
  moduleResolver.dispose();
  api.close();
}

// 3. A host that resolves to nothing is believed, and the compiler does not
//    second-guess it — `./Test` would resolve on its own, and does not here.
{
  const api = createInProcessApi({
    wasm,
    cwd: "/",
    fs: createVirtualFileSystem({
      ...files,
      "/main.ts": `import { Test } from "./Test";\nexport const value = new Test().prop;\n`,
    }),
  });
  const moduleResolver = api.createModuleResolver(baseOptions, {
    resolveModuleName: () => undefined,
  });
  const snapshot = api.createSnapshot({
    createPrograms: [{ rootFiles: ["/main.ts"], compilerOptions: baseOptions, options: { moduleResolver } }],
    ensurePrograms: true,
  });
  const project = snapshot.getProject(snapshot.operation.createdPrograms[0].id)!;
  const diagnostics = project.program.getSemanticDiagnostics("/main.ts");
  assert.ok(diagnostics.some(d => d.text.includes("./Test")), "resolving to nothing should stand");
  console.log("resolved to nothing:", diagnostics[0]!.text);
  moduleResolver.dispose();
  api.close();
}

// 4. A host that only rewrites hands back a specifier and lets the compiler
//    resolve it, which is the Deno case: `./Test.ts` is written where node would
//    write `./Test`, and stripping the extension is the whole of the host's job.
{
  const rewriteOptions = { ...baseOptions, allowImportingTsExtensions: true };
  const api = createInProcessApi({
    wasm,
    cwd: "/",
    fs: createVirtualFileSystem({
      ...files,
      "/main.ts": `import { Test } from "./Test.ts";\nexport const value = new Test().prop;\n`,
    }),
  });
  const moduleResolver = api.createModuleResolver(rewriteOptions, {
    resolveModuleName: moduleName => moduleName.endsWith(".ts") ? { rewriteModuleName: moduleName.slice(0, -".ts".length) } : { fallback: true },
  });
  const snapshot = api.createSnapshot({
    createPrograms: [{ rootFiles: ["/main.ts"], compilerOptions: rewriteOptions, options: { moduleResolver } }],
    ensurePrograms: true,
  });
  const project = snapshot.getProject(snapshot.operation.createdPrograms[0].id)!;
  const diagnostics = project.program.getSemanticDiagnostics("/main.ts");
  assert.deepEqual(diagnostics.map(d => d.text), [], "the rewritten specifier should resolve");
  assert.ok(project.program.getSourceFileNames().includes("/Test.ts"), "the resolved file should be in the program");
  console.log("rewritten ./Test.ts resolved, program:", project.program.getSourceFileNames().join(", "));
  moduleResolver.dispose();
  api.close();
}

console.log("CUSTOM RESOLUTION OK");
