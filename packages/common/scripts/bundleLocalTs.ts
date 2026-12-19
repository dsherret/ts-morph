import { folders, path, tsMorph } from "./deps.ts";
import { updateTypeScriptImportsExports } from "./updateTypeScriptImportsExports.ts";
const { Project } = tsMorph;

const project = new Project();
const folderPath = "./dist";
const fileSystem = project.getFileSystem();

const commonFile = project.addSourceFileAtPath(`${folderPath}/ts-morph-common.js`);
updateTypeScriptImportsExports(commonFile);
commonFile.saveSync();

const localTypescriptLibFolderPath = path.join(folders.common, "node_modules/typescript/lib");
const typescriptLibFolderPath = fileSystem.directoryExistsSync(localTypescriptLibFolderPath)
  ? localTypescriptLibFolderPath
  : path.join(folders.root, "node_modules/typescript/lib");
const typeScriptSource = fileSystem.readFileSync(path.join(typescriptLibFolderPath, "typescript.js"))
  .replace("\n//# sourceMappingURL=typescript.js.map\n", "\n");
// typescript.js checks `typeof require !== "undefined"` and reads `__filename`/`__dirname`
// when initializing `ts.sys`, so provide them via `process.getBuiltinModule` in Node ESM
// without adding static `node:*` imports that would break browser bundlers.
const nodeEsmShim = [
  `const __tsMorphHasBuiltin = typeof globalThis.process?.getBuiltinModule === "function"`,
  `  && !globalThis.process.browser`,
  `  && typeof import.meta.url === "string"`,
  `  && import.meta.url.startsWith("file:");`,
  `const __filename = __tsMorphHasBuiltin ? globalThis.process.getBuiltinModule("node:url")?.fileURLToPath?.(import.meta.url) : undefined;`,
  `const __dirname = __filename != null ? globalThis.process.getBuiltinModule("node:path")?.dirname?.(__filename) : undefined;`,
  `const require = __filename != null && __dirname != null`,
  `  ? globalThis.process.getBuiltinModule("node:module")?.createRequire?.(import.meta.url)`,
  `  : undefined;`,
].join("\n");
fileSystem.writeFileSync("./dist/typescript.js", `${nodeEsmShim}\n\n${typeScriptSource}\nexport { ts };\n`);
const typescriptDtsFileText = fileSystem.readFileSync(path.join(typescriptLibFolderPath, "typescript.d.ts"));
fileSystem.writeFileSync("./lib/typescript.d.ts", typescriptDtsFileText.replace("export = ts;", "export { ts };"));

// add a _nodeWithTypeArgumentsBrand to NodeWithTypeArguments
// in order to distinguish it from TypeNode
const tsFile = project.addSourceFileAtPath("./lib/typescript.d.ts");
const nodeWithTypeArgs = tsFile
  .getModules()
  .map(m => m.getInterface("NodeWithTypeArguments"))
  .filter(m => m != null)[0]!;
nodeWithTypeArgs.insertProperty(0, {
  name: "_nodeWithTypeArgumentsBrand",
  type: "any",
});
tsFile.saveSync();
