import { errors, StandardizedFilePath, ts } from "@ts-morph/common";
import type { ProjectContext } from "../../ProjectContext";
import type { Node } from "../ast/common";

const JS_FILE_EXTENSIONS = [".js", ".jsx", ".mjs", ".cjs"] as const;

/** @internal */
export function getLanguageServiceError(context: ProjectContext, filePath: StandardizedFilePath, err: unknown): unknown {
  if (
    err instanceof Error
    && err.message === `Could not find source file: '${filePath}'.`
    && isExcludedJsSourceFile(context, filePath)
  ) {
    return createAllowJsError(filePath);
  }
  return err;
}

/** @internal */
export function getProgramSourceFileError(context: ProjectContext, node: Node | undefined, err: unknown): unknown {
  if (
    node != null
    && isProgramUnboundSourceFileError(err)
    && node._context === context
    && context.hasLanguageService()
    && !node.wasForgotten()
    && context.program._isCompilerProgramCreated()
  ) {
    const filePath = node._sourceFile.getFilePath();
    if (isExcludedJsSourceFile(context, filePath) && context.program.compilerObject.getSourceFile(filePath) == null)
      return createAllowJsError(filePath);
  }
  return err;
}

/** @internal */
export function hasJsFileExtension(filePath: string): boolean {
  return JS_FILE_EXTENSIONS.some(ext => filePath.length > ext.length && filePath.endsWith(ext));
}

function isProgramUnboundSourceFileError(err: unknown): boolean {
  return err instanceof TypeError || (err instanceof Error && err.message.startsWith("Debug Failure."));
}

function isExcludedJsSourceFile(context: ProjectContext, filePath: StandardizedFilePath): boolean {
  if (!hasJsFileExtension(filePath))
    return false;

  const compilerOptions = context.compilerOptions.get();
  if (isAllowJsEnabled(compilerOptions) || compilerOptions.allowNonTsExtensions)
    return false;

  return context.compilerFactory.containsSourceFileAtPath(filePath);
}

function isAllowJsEnabled(compilerOptions: ts.CompilerOptions): boolean {
  // matches TypeScript's getAllowJSCompilerOption: checkJs implies allowJs unless allowJs is explicitly false
  return compilerOptions.allowJs === undefined ? Boolean(compilerOptions.checkJs) : compilerOptions.allowJs;
}

function createAllowJsError(filePath: StandardizedFilePath): errors.InvalidOperationError {
  return new errors.InvalidOperationError(
    `Could not find source file '${filePath}' in the TypeScript program because it is a JavaScript file `
      + `and the 'allowJs' compiler option is not enabled. `
      + `Did you mean to set \`compilerOptions: { allowJs: true }\`?`,
  );
}
