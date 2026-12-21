import { errors, Memoize, StandardizedFilePath, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { SourceFile } from "../../ast";
import { TextSpan } from "./TextSpan";

/**
 * Represents an item in a call hierarchy.
 */
export class CallHierarchyItem {
  /** @internal */
  readonly #context: ProjectContext;
  /** @internal */
  readonly #compilerObject: ts.CallHierarchyItem;
  /** @internal */
  readonly #sourceFile: SourceFile;

  /** @private */
  constructor(context: ProjectContext, compilerObject: ts.CallHierarchyItem) {
    this.#context = context;
    this.#compilerObject = compilerObject;
    this.#sourceFile = context.compilerFactory
      .addOrGetSourceFileFromFilePath(context.fileSystemWrapper.getStandardizedAbsolutePath(compilerObject.file), {
        markInProject: false,
        scriptKind: undefined,
      })!;
  }

  /** Gets the compiler call hierarchy item. */
  get compilerObject(): ts.CallHierarchyItem {
    return this.#compilerObject;
  }

  /**
   * Gets the source file containing this call hierarchy item.
   */
  getSourceFile(): SourceFile {
    return this.#sourceFile;
  }

  /**
   * Gets the standardized file path containing this call hierarchy item.
   */
  getFilePath(): StandardizedFilePath {
    return this.#context.fileSystemWrapper.getStandardizedAbsolutePath(this.compilerObject.file);
  }

  /**
   * Gets the name of this call hierarchy item.
   */
  getName(): string {
    return this.compilerObject.name;
  }

  /**
   * Gets the script element kind.
   */
  getKind(): ts.ScriptElementKind {
    return this.compilerObject.kind;
  }

  /**
   * Gets the comma-separated kind modifiers (ex. `"export,declare"`).
   */
  getKindModifiers(): string {
    return this.compilerObject.kindModifiers ?? "";
  }

  /**
   * Gets the name of the containing symbol, if present.
   */
  getContainerName(): string | undefined {
    return this.compilerObject.containerName;
  }

  /**
   * Gets the name of the containing symbol or throws if it does not exist.
   * @param message - Optional error message.
   */
  getContainerNameOrThrow(message?: string | (() => string)): string {
    return errors.throwIfNullOrUndefined(this.getContainerName(), message ?? "Expected call hierarchy item to have a container name.");
  }

  /**
   * Gets the span enclosing this call hierarchy item.
   */
  @Memoize
  getSpan(): TextSpan {
    return new TextSpan(this.compilerObject.span);
  }

  /**
   * Gets the selection span of this call hierarchy item (ex. the declaration name).
   */
  @Memoize
  getSelectionSpan(): TextSpan {
    return new TextSpan(this.compilerObject.selectionSpan);
  }
}
