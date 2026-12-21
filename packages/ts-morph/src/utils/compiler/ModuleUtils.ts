import { CompilerOptions, FileUtils, StandardizedFilePath, SyntaxKind, ts } from "@ts-morph/common";
import { ResolveModuleSpecifierOptions, SourceFile, StringLiteral, Symbol } from "../../compiler";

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
    return path.replace(removeFileExtensionRegex, replaceFileExtension);
  }

  /**
   * Gets the full module file extension in lowercase, including declaration and arbitrary extension forms
   * (ex. `.ts`, `.d.ts`, `.d.mts`, `.d.cts`, `.d.css.ts`).
   */
  static getModuleFileExtension(filePath: StandardizedFilePath) {
    const baseName = FileUtils.getBaseName(filePath);
    const match = moduleFileExtensionRegex.exec(baseName);
    return match != null && match.index > 0 ? match[0].toLowerCase() : "";
  }

  /** Gets the extension a module specifier should use to import the file or undefined when it's not a known module extension. */
  static getModuleSpecifierExtension(filePath: string, compilerOptions: CompilerOptions) {
    // the specifier for an arbitrary extension declaration file already ends with the extension it describes
    if (arbitraryExtensionDeclRegex.test(filePath))
      return undefined;
    const extension = moduleSpecifierExtensionRegex.exec(filePath)?.[0].toLowerCase();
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
    const resolvedModule: ts.ResolvedModuleFull | undefined = (program as any)
      .getResolvedModuleFromModuleSpecifier(literal.compilerNode, literal._sourceFile.compilerNode)?.resolvedModule;
    if (resolvedModule == null)
      return undefined;

    const resolvedCompilerSourceFile = program.getSourceFile(resolvedModule.resolvedFileName);
    if (resolvedCompilerSourceFile == null)
      return undefined;

    return context.compilerFactory.getSourceFile(resolvedCompilerSourceFile, { markInProject: false });
  }

  static parseResolveModuleSpecifierOrThrowArgs<TOptions extends ResolveModuleSpecifierOptions>(
    optionsOrMessage: TOptions | string | (() => string) | undefined,
    message: string | (() => string) | undefined,
  ): { options: TOptions | undefined; message: string | (() => string) | undefined } {
    if (typeof optionsOrMessage === "string" || typeof optionsOrMessage === "function")
      return { options: undefined, message: optionsOrMessage };
    return { options: optionsOrMessage, message };
  }
}

const removeFileExtensionRegex = /\.d\.([^/.]+)\.ts$|\.d\.[cm]?ts$|\.[^/.]+$/i;
const moduleFileExtensionRegex = /\.d\.[^/.]+\.[cm]?ts$|\.d\.[cm]?ts$|\.[^/.]+$/i;
const arbitraryExtensionDeclRegex = /\.d\.[^/.]+\.ts$/i;
const moduleSpecifierExtensionRegex = /\.d\.[cm]?ts$|\.[^/.]+$/i;

function replaceFileExtension(_match: string, arbitraryExtension: string | undefined) {
  return arbitraryExtension == null ? "" : "." + arbitraryExtension;
}
