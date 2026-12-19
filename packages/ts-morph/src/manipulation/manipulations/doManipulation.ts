import { StandardizedFilePath } from "@ts-morph/common";
import { Diagnostic, SourceFile } from "../../compiler";
import { Project, ProjectOptions } from "../../Project";
import { NodeHandler } from "../nodeHandlers";
import { TextManipulator } from "../textManipulators";
import { ManipulationError } from "./ManipulationError";

export function doManipulation(sourceFile: SourceFile, textManipulator: TextManipulator, nodeHandler: NodeHandler, newFilePath?: StandardizedFilePath) {
  sourceFile._firePreModified();
  const oldFileText = sourceFile.getFullText();
  const newFileText = textManipulator.getNewText(oldFileText);
  const compilerFactory = sourceFile._context.compilerFactory;

  if (compilerFactory.hasNodesForgottenSubscriptions())
    compilerFactory.batchNodesForgotten(runManipulation);
  else
    runManipulation();

  function runManipulation() {
    try {
      // reuse impliedNodeFormat on same-path edits to avoid walking ancestor directories for package.json
      const sourceFileOptions = newFilePath == null
        ? {
          languageVersion: sourceFile.compilerNode.languageVersion,
          impliedNodeFormat: sourceFile.compilerNode.impliedNodeFormat,
        }
        : undefined;
      const replacementSourceFile = compilerFactory.createCompilerSourceFileFromText(
        newFilePath || sourceFile.getFilePath(),
        newFileText,
        sourceFile.getScriptKind(),
        sourceFileOptions,
      );
      nodeHandler.handleNode(sourceFile, replacementSourceFile, replacementSourceFile);
    } catch (err: any) {
      const diagnostics = getSyntacticDiagnostics(sourceFile, newFileText);
      const errorDetails = err.message + "\n\n"
        + `-- Details --\n`
        + "Path: " + sourceFile.getFilePath() + "\n"
        + "Text: " + JSON.stringify(textManipulator.getTextForError(newFileText)) + "\n"
        + "Stack: " + err.stack;

      if (diagnostics.length > 0) {
        throwError(
          "Manipulation error: " + "A syntax error was inserted." + "\n\n"
            + sourceFile._context.project.formatDiagnosticsWithColorAndContext(diagnostics, { newLineChar: "\n" })
            + "\n" + errorDetails,
        );
      }

      throwError("Manipulation error: " + errorDetails);

      function throwError(message: string): never {
        throw new ManipulationError(
          sourceFile.getFilePath(),
          oldFileText,
          newFileText,
          message,
        );
      }
    }
  }
}

function getSyntacticDiagnostics(sourceFile: SourceFile, newText: string) {
  try {
    // hack to avoid circular references
    const projectOptions: ProjectOptions = { useInMemoryFileSystem: true };
    const project = new (sourceFile._context.project.constructor as any)(projectOptions) as Project;
    const newFile = project.createSourceFile(sourceFile.getFilePath(), newText);
    return project.getProgram().getSyntacticDiagnostics(newFile);
  } catch (err) {
    return [] as Diagnostic[];
  }
}
