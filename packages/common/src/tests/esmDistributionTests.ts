import { expect } from "chai";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { rollup } from "rollup";
import { ts as sourceTs } from "../typescript";

describe("ESM distribution", () => {
  const packageDir = process.cwd();
  const distCommonPath = path.join(packageDir, "dist/ts-morph-common.js");
  const distTypeScriptPath = path.join(packageDir, "dist/typescript.js");

  it("should load dist/ts-morph-common.js as native ESM with working ts.sys", async () => {
    const mod = await import(pathToFileURL(distCommonPath).href);

    expect(mod.ts.version).to.equal(sourceTs.version);
    expect(mod.ts.sys).to.not.be.undefined;
    expect(mod.ts.sys.getCurrentDirectory()).to.be.a("string");
    expect(typeof mod.ts.createCompilerHost({}).getSourceFile).to.equal("function");
    expect(mod.SyntaxKind.ClassDeclaration).to.equal(mod.ts.SyntaxKind.ClassDeclaration);
    expect(typeof mod.FileUtils.getStandardizedAbsolutePath).to.equal("function");
    expect(typeof mod.InMemoryFileSystemHost).to.equal("function");
    expect(typeof mod.RealFileSystemHost).to.equal("function");
    expect(typeof mod.errors.InvalidOperationError).to.equal("function");
  });

  it("should not throw when process.getBuiltinModule fails in dist/typescript.js", async () => {
    const proc = globalThis.process as unknown as { getBuiltinModule?: (id: string) => unknown };
    const originalGetBuiltinModule = proc.getBuiltinModule;
    proc.getBuiltinModule = () => {
      throw new Error("simulated partial runtime");
    };
    try {
      const mod = await import(`${pathToFileURL(distTypeScriptPath).href}?partial-runtime-test=1`);
      expect(mod.ts.version).to.equal(sourceTs.version);
      expect(mod.ts.sys).to.be.undefined;
    } finally {
      proc.getBuiltinModule = originalGetBuiltinModule;
    }
  });

  it("should preserve module.exports and avoid wrapper collisions when bundled to CJS with Rollup", async function() {
    this.timeout(30000);

    const bundle = await rollup({
      input: distCommonPath,
      external: id => !id.startsWith(".") && !path.isAbsolute(id),
      onwarn() {
        // ignore upstream circular dependency warnings
      },
    });
    const { output } = await bundle.generate({ format: "cjs" });
    await bundle.close();

    const cjsCode = output[0].code;
    const cjsModule: { exports: Record<string, any> } = { exports: {} };
    const cjsRequire = createRequire(distCommonPath);
    const runner = new Function("exports", "require", "module", "__filename", "__dirname", cjsCode);
    runner(cjsModule.exports, cjsRequire, cjsModule, distCommonPath, path.dirname(distCommonPath));

    expect(cjsModule.exports).to.not.equal(cjsModule.exports.ts);
    expect(typeof cjsModule.exports.FileUtils?.getStandardizedAbsolutePath).to.equal("function");
    expect(typeof cjsModule.exports.InMemoryFileSystemHost).to.equal("function");
    expect(cjsModule.exports.ts?.version).to.equal(sourceTs.version);
    expect(cjsModule.exports.ts?.sys).to.not.be.undefined;
    expect(typeof cjsModule.exports.ts?.createCompilerHost({}).getSourceFile).to.equal("function");
  });

  it("should round-trip changeTypeScriptVersion and resetTypeScriptVersion using ESM default and named imports", async function() {
    this.timeout(30000);

    const scriptPath = path.resolve(packageDir, "../scripts/changeTypeScriptVersion.ts");
    const { changeTypeScriptVersion, resetTypeScriptVersion } = await import(pathToFileURL(scriptPath).href);

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ts-morph-change-ts-version-"));
    try {
      const libDir = path.join(tempDir, "lib");
      const distDir = path.join(tempDir, "dist");
      const nodeModulesDir = path.join(tempDir, "node_modules");
      fs.mkdirSync(libDir, { recursive: true });
      fs.mkdirSync(distDir, { recursive: true });
      fs.mkdirSync(nodeModulesDir, { recursive: true });

      const tsPackageDir = resolveTypeScriptPackageDir(packageDir);
      fs.symlinkSync(tsPackageDir, path.join(nodeModulesDir, `typescript-${sourceTs.version}`), "junction");
      fs.writeFileSync(path.join(tempDir, "package.json"), JSON.stringify({ type: "module" }));

      const dtsPath = path.join(libDir, "ts-morph-common.d.ts");
      const jsPath = path.join(distDir, "ts-morph-common.js");
      const initialDts =
        `import { ts } from "./typescript.js";\nexport interface Sample { opts: ts.CompilerOptions; }\nexport import SyntaxKind = ts.SyntaxKind;\nexport { ts };\n`;
      const initialJs = `import { ts } from "./typescript.js";\nexport { ts };\n`;
      fs.writeFileSync(dtsPath, initialDts);
      fs.writeFileSync(jsPath, initialJs);

      changeTypeScriptVersion(sourceTs.version, tempDir);

      const expectedChangedDts =
        `import ts from "typescript-${sourceTs.version}";\nexport interface Sample { opts: ts.CompilerOptions; }\nexport import SyntaxKind = ts.SyntaxKind;\nexport { ts };\n`;
      const expectedChangedJs = `import ts from "typescript-${sourceTs.version}";\nexport { ts };\n`;
      expect(fs.readFileSync(dtsPath, "utf8")).to.equal(expectedChangedDts);
      expect(fs.readFileSync(jsPath, "utf8")).to.equal(expectedChangedJs);

      const rewrittenMod = await import(pathToFileURL(jsPath).href);
      expect(rewrittenMod.ts.version).to.equal(sourceTs.version);

      const program = sourceTs.createProgram([dtsPath], {
        target: sourceTs.ScriptTarget.ES2022,
        module: sourceTs.ModuleKind.NodeNext,
        moduleResolution: sourceTs.ModuleResolutionKind.NodeNext,
        strict: true,
        noEmit: true,
        skipLibCheck: true,
      });
      const dtsDiagnostics = sourceTs.getPreEmitDiagnostics(program, program.getSourceFile(dtsPath));
      expect(dtsDiagnostics.map(d => sourceTs.flattenDiagnosticMessageText(d.messageText, "\n"))).to.deep.equal([]);

      resetTypeScriptVersion(tempDir);

      expect(fs.readFileSync(dtsPath, "utf8")).to.equal(initialDts);
      expect(fs.readFileSync(jsPath, "utf8")).to.equal(initialJs);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

function resolveTypeScriptPackageDir(packageDir: string) {
  const localPath = path.join(packageDir, "node_modules/typescript");
  if (fs.existsSync(localPath))
    return localPath;
  return path.resolve(packageDir, "../../node_modules/typescript");
}
