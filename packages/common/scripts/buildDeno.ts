import { folders, path, tsMorph } from "./deps.ts";
import { updateTypeScriptImportsExports } from "./updateTypeScriptImportsExports.ts";
const { Node, Project } = tsMorph;

const project = new Project();
const folderPath = "./dist-deno";
const fileSystem = project.getFileSystem();

const commonFile = project.addSourceFileAtPath(`${folderPath}/ts-morph-common.js`);

updateTypeScriptImportsExports(commonFile, { includeDenoTypes: true });

commonFile.insertImportDeclarations(0, [{
  moduleSpecifier: "./DenoRuntime.ts",
  namedImports: ["DenoRuntime"],
}]);
commonFile.getClassOrThrow("NodeRuntime").remove();
commonFile.getClassOrThrow("NodeRuntimeFileSystem").remove();
commonFile.getClassOrThrow("NodeRuntimePath").remove();
commonFile.getClassOrThrow("BrowserRuntime").remove();
commonFile.getClassOrThrow("BrowserRuntimeFileSystem").remove();
commonFile.getClassOrThrow("BrowserRuntimePath").remove();
commonFile.getFunctionOrThrow("isNodeJs").remove();
commonFile.getImportDeclarationOrThrow("node:path").remove();
commonFile.getImportDeclarationOrThrow("minimatch").remove();
commonFile.getImportDeclarationOrThrow("tinyglobby").remove();
commonFile.getImportDeclarationOrThrow("node:os").remove();
commonFile.getImportDeclarationOrThrow("node:fs").remove();
commonFile.getImportDeclarationOrThrow("node:fs/promises").remove();
commonFile.getImportDeclarationOrThrow("path-browserify").remove();

const runtimeFileDestinationPath = `${folderPath}/DenoRuntime.ts`;
const runtimeFullText = fileSystem.readFileSync("./src/runtimes/DenoRuntime.ts");
fileSystem.writeFileSync(runtimeFileDestinationPath, runtimeFullText.replace(/\/\/ @ts\-ignore(\s|(\r?\n))*/g, ""));
const runtimeSourceFile = project.addSourceFileAtPath(runtimeFileDestinationPath);
runtimeSourceFile.getVariableDeclarationOrThrow("Deno").remove();
runtimeSourceFile.saveSync();

const packageJson = JSON.parse(fileSystem.readFileSync("./package.json"));

// setup the deno runtime
commonFile.getFunctionOrThrow("getRuntime").setBodyText("return new DenoRuntime();");
commonFile.saveSync();

const copyDirPath = "../../deno/common/";
fileSystem.mkdirSync(copyDirPath);
fileSystem.copySync(`${folderPath}/ts-morph-common.js`, `${copyDirPath}/ts_morph_common.js`);
fileSystem.copySync(`${folderPath}/DenoRuntime.ts`, `${copyDirPath}/DenoRuntime.ts`);

const localTsLibFolder = path.join(folders.common, "node_modules/typescript/lib");
const tsNodeModulesLibDir = fileSystem.directoryExistsSync(localTsLibFolder)
  ? localTsLibFolder
  : path.join(folders.root, "node_modules/typescript/lib");
const typeScriptSourceFile = fileSystem.readFileSync(path.join(tsNodeModulesLibDir, "typescript.js"))
  .replace("\n//# sourceMappingURL=typescript.js.map\n", "\n");
const wrappedTypeScriptSource = [
  `const ts = ((module, exports) => {`,
  typeScriptSourceFile,
  `  return ts;`,
  `})(undefined, undefined);`,
  ``,
  `export { ts };`,
  ``,
].join("\n");
fileSystem.writeFileSync(`${copyDirPath}/typescript.js`, wrappedTypeScriptSource);
const typeScriptDtsText = fileSystem.readFileSync(path.join(tsNodeModulesLibDir, "typescript.d.ts"));
fileSystem.writeFileSync(`${copyDirPath}/typescript.d.ts`, typeScriptDtsText.replace("export = ts;", "export { ts };"));
fileSystem.copySync(`./lib/ts-morph-common.d.ts`, `${copyDirPath}/ts_morph_common.d.ts`);
fileSystem.writeFileSync(`${copyDirPath}/mod.ts`, `// @deno-types="./ts_morph_common.d.ts"\nexport * from "./ts_morph_common.js";\n`);
fileSystem.writeFileSync(
  `${copyDirPath}/deno.json`,
  JSON.stringify(
    {
      "name": "@ts-morph/common",
      "version": packageJson.version,
      "license": "MIT",
      "exports": "./mod.ts",
      "imports": {
        "@std/fs": "jsr:@std/fs@1",
        "@std/path": "jsr:@std/path@1",
      },
    },
    null,
    2,
  ) + "\n",
);

const finalDeclFile = project.addSourceFileAtPath(`${copyDirPath}/ts_morph_common.d.ts`);
updateOnlyModuleSpecifiers(finalDeclFile);
finalDeclFile.saveSync();

function updateOnlyModuleSpecifiers(file: tsMorph.SourceFile) {
  for (const statement of file.getStatements()) {
    if (!Node.isExportDeclaration(statement) && !Node.isImportDeclaration(statement))
      continue;
    const moduleSpecifierValue = statement.getModuleSpecifierValue();
    if (moduleSpecifierValue === "typescript" || moduleSpecifierValue === "./typescript" || moduleSpecifierValue === "./typescript.js") {
      statement.setModuleSpecifier("./typescript.js");
      file.insertStatements(statement.getChildIndex(), `// @deno-types="./typescript.d.ts"`);
    }
  }
}
