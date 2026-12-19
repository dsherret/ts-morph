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
// isolate typescript.js inside an IIFE that shadows CJS `module`/`exports` so downstream CJS
// bundlers do not have their `module.exports` overwritten, and scope `__filename`/`__dirname`/`require`
// locally so they do not collide with CJS wrapper parameters while still initializing `ts.sys` in Node ESM.
const wrappedTypeScriptSource = [
  `const ts = ((module, exports, moduleUrl) => {`,
  `  let __filename;`,
  `  let __dirname;`,
  `  let require;`,
  `  try {`,
  `    if (`,
  `      typeof globalThis.process?.getBuiltinModule === "function"`,
  `      && !globalThis.process.browser`,
  `      && typeof moduleUrl === "string"`,
  `      && moduleUrl.startsWith("file:")`,
  `    ) {`,
  `      const fileName = globalThis.process.getBuiltinModule("node:url")?.fileURLToPath?.(moduleUrl);`,
  `      const dirName = fileName != null ? globalThis.process.getBuiltinModule("node:path")?.dirname?.(fileName) : undefined;`,
  `      const nodeRequire = fileName != null && dirName != null`,
  `        ? globalThis.process.getBuiltinModule("node:module")?.createRequire?.(moduleUrl)`,
  `        : undefined;`,
  `      if (nodeRequire != null) {`,
  `        __filename = fileName;`,
  `        __dirname = dirName;`,
  `        require = nodeRequire;`,
  `      }`,
  `    }`,
  `  } catch {`,
  `    __filename = undefined;`,
  `    __dirname = undefined;`,
  `    require = undefined;`,
  `  }`,
  ``,
  typeScriptSource,
  ``,
  `  return ts;`,
  `})(undefined, undefined, import.meta.url);`,
  ``,
  `export { ts };`,
  ``,
].join("\n");
fileSystem.writeFileSync("./dist/typescript.js", wrappedTypeScriptSource);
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
