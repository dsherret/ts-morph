import { path, tsMorph } from "./deps.ts";
import { printDiagnostics } from "./utils/mod.ts";
const { IndentationText, NewLineKind, Project } = tsMorph;

export interface CreateDeclarationProjectOptions {
  tsConfigFilePath: string;
}

export function createDeclarationProject(opts: CreateDeclarationProjectOptions) {
  // emit into a dedicated in-memory directory so bundled .js files in dist/ do not shadow emitted .d.ts files
  const outDir = path.join(path.dirname(opts.tsConfigFilePath), "dist-declarations");
  const project = new Project({
    tsConfigFilePath: opts.tsConfigFilePath,
    manipulationSettings: {
      indentationText: IndentationText.TwoSpaces,
      newLineKind: NewLineKind.LineFeed,
    },
    compilerOptions: {
      declaration: true,
      outDir,
    },
  });

  const emitResult = project.emitToMemory({ emitOnlyDtsFiles: true });

  if (emitResult.getDiagnostics().length > 0) {
    printDiagnostics(emitResult.getDiagnostics());
    Deno.exit(1);
  }

  const declarationProject = new Project({
    tsConfigFilePath: opts.tsConfigFilePath,
    manipulationSettings: {
      indentationText: IndentationText.TwoSpaces,
      newLineKind: NewLineKind.LineFeed,
    },
    compilerOptions: {
      outDir,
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
