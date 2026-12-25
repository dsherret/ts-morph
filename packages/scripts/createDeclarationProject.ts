import { tsMorph } from "./deps.ts";
import { printDiagnostics } from "./utils/mod.ts";
const { IndentationText, NewLineKind, Project } = tsMorph;

export interface CreateDeclarationProjectOptions {
  tsConfigFilePath: string;
}

export function createDeclarationProject(opts: CreateDeclarationProjectOptions) {
  const project = new Project({
    tsConfigFilePath: opts.tsConfigFilePath,
    manipulationSettings: {
      indentationText: IndentationText.TwoSpaces,
      newLineKind: NewLineKind.LineFeed,
    },
    compilerOptions: {
      declaration: true,
    },
  });

  const emitResult = project.emitToMemory({ emitOnlyDtsFiles: true });

  if (emitResult.getDiagnostics().length > 0) {
    printDiagnostics(emitResult.getDiagnostics());
    Deno.exit(1);
  }

  const outDir = project.getCompilerOptions().outDir;
  const declarationProject = new Project({
    tsConfigFilePath: opts.tsConfigFilePath,
    fileSystem: outDir != null ? createOutDirIgnoringFileSystem(project.getFileSystem(), outDir) : undefined,
    manipulationSettings: {
      indentationText: IndentationText.TwoSpaces,
      newLineKind: NewLineKind.LineFeed,
    },
    skipAddingFilesFromTsConfig: true,
  });

  for (const file of emitResult.getFiles())
    declarationProject.createSourceFile(file.filePath, file.text, { overwrite: true });

  const declDiagnostics = declarationProject.getPreEmitDiagnostics();
  if (declDiagnostics.length > 0) {
    console.log(declarationProject.formatDiagnosticsWithColorAndContext(declDiagnostics));
    Deno.exit(1);
  }

  return declarationProject;
}

// hides pre-existing files in outDir on disk (e.g. dist/typescript.js) so emitted .d.ts files resolve against each other
function createOutDirIgnoringFileSystem(baseFs: tsMorph.FileSystemHost, outDir: string): tsMorph.FileSystemHost {
  const normalized = outDir.replace(/\\/g, "/");
  const outDirPrefix = normalized.endsWith("/") ? normalized : `${normalized}/`;
  const isInOutDir = (filePath: string) => filePath.replace(/\\/g, "/").startsWith(outDirPrefix);

  return new Proxy(baseFs, {
    get(target, prop, receiver) {
      if (prop === "fileExistsSync")
        return (filePath: string) => !isInOutDir(filePath) && target.fileExistsSync(filePath);
      if (prop === "fileExists")
        return (filePath: string) => isInOutDir(filePath) ? Promise.resolve(false) : target.fileExists(filePath);
      const value = Reflect.get(target, prop, receiver);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
