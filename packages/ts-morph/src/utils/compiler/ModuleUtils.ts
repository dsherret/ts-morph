import { CompilerOptions, FileUtils, StandardizedFilePath, SyntaxKind, ts } from "@ts-morph/common";
import { SourceFile, StringLiteral, Symbol } from "../../compiler";

export class ModuleUtils {
  private constructor() {
  }

  static isModuleSpecifierRelative(text: string) {
    return text.startsWith("./")
      || text.startsWith("../");
  }

  /**
   * Removes the file extension, treating declaration file extensions (ex. `.d.mts`) as a single extension.
   * An arbitrary extension declaration file (ex. `styles.d.css.ts`) becomes the file it describes (ex. `styles.css`).
   */
  static removeFileExtension(path: string) {
    return path.replace(
      /\.d\.([^/.]+)\.ts$|\.d\.[cm]?ts$|\.[^/.]+$/i,
      (_match, arbitraryExtension: string | undefined) => arbitraryExtension == null ? "" : "." + arbitraryExtension,
    );
  }

  /**
   * Gets the full module file extension in lowercase, including declaration and arbitrary extension forms
   * (ex. `.ts`, `.d.ts`, `.d.mts`, `.d.cts`, `.d.css.ts`).
   */
  static getModuleFileExtension(filePath: StandardizedFilePath) {
    const baseName = FileUtils.getBaseName(filePath);
    const match = /\.d\.[^/.]+\.[cm]?ts$|\.d\.[cm]?ts$|\.[^/.]+$/i.exec(baseName);
    return match != null && match.index > 0 ? match[0].toLowerCase() : "";
  }

  /** Gets the extension a module specifier should use to import the file or undefined when it's not a known module extension. */
  static getModuleSpecifierExtension(filePath: string, compilerOptions: CompilerOptions) {
    // the specifier for an arbitrary extension declaration file already ends with the extension it describes
    if (/\.d\.[^/.]+\.ts$/i.test(filePath))
      return undefined;
    const extension = /\.d\.[cm]?ts$|\.[^/.]+$/i.exec(filePath)?.[0].toLowerCase();
    switch (extension) {
      case ".ts":
      case ".d.ts":
      case ".js":
        return ".js";
      case ".tsx":
        return compilerOptions.jsx === ts.JsxEmit.Preserve ? ".jsx" : ".js";
      case ".jsx":
        return ".jsx";
      case ".mts":
      case ".d.mts":
      case ".mjs":
        return ".mjs";
      case ".cts":
      case ".d.cts":
      case ".cjs":
        return ".cjs";
      case ".json":
        return ".json";
      default:
        return undefined;
    }
  }

  static getReferencedSourceFileFromSymbol(symbol: Symbol) {
    const declarations = symbol.getDeclarations();
    if (declarations.length === 0 || declarations[0].getKind() !== SyntaxKind.SourceFile)
      return undefined;
    return declarations[0] as SourceFile;
  }

  static getReferencedSourceFileFromResolvedModule(literal: StringLiteral): SourceFile | undefined {
    const context = literal._context;
    if (!context.hasLanguageService())
      return undefined;

    const program = context.program.compilerObject;
    const resolvedModule = getResolvedModule(program, literal._sourceFile.compilerNode, literal.compilerNode);
    if (resolvedModule == null)
      return undefined;

    const resolvedCompilerSourceFile = program.getSourceFile(resolvedModule.resolvedFileName);
    if (resolvedCompilerSourceFile == null)
      return undefined;

    return context.compilerFactory.getSourceFile(resolvedCompilerSourceFile, { markInProject: false });
  }
}

function getResolvedModule(
  program: ts.Program,
  sourceFile: ts.SourceFile,
  literal: ts.StringLiteral,
): ts.ResolvedModuleFull | undefined {
  const programAny = program as any;
  if (typeof programAny.getResolvedModuleFromModuleSpecifier === "function")
    return programAny.getResolvedModuleFromModuleSpecifier(literal, sourceFile)?.resolvedModule;

  // fallback for TypeScript versions prior to 5.0
  const resolvedModules = (sourceFile as any).resolvedModules as Map<string, ts.ResolvedModuleFull | undefined> | undefined;
  return resolvedModules?.get(literal.text);
}
