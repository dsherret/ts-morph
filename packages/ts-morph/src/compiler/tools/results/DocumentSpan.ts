import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { Node, SourceFile } from "../../ast";
import { findDocumentSpanNode, PreModificationSpanCache } from "./PreModificationSpanCache";
import { TextSpan } from "./TextSpan";

const NO_MARK_IN_PROJECT_OPTIONS = { markInProject: false, scriptKind: undefined } as const;

/**
 * Document span.
 */
export class DocumentSpan<TCompilerObject extends ts.DocumentSpan = ts.DocumentSpan> {
  /** @internal */
  protected readonly _context: ProjectContext;
  /** @internal */
  protected readonly _compilerObject: TCompilerObject;
  /** @internal */
  protected readonly _sourceFile: SourceFile;
  #preModificationSpanCache: PreModificationSpanCache | undefined;
  #textSpan: TextSpan | undefined;
  #node: Node | undefined;
  #originalTextSpan: TextSpan | null | undefined;

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: TCompilerObject) {
    this._context = context;
    this._compilerObject = compilerObject;

    // track this span on the source file's pre-modification cache so getNode() resolves the right node
    // if the source file is manipulated before getNode() is called, without retaining this span
    this._sourceFile = this._context.compilerFactory
      .addOrGetSourceFileFromFilePath(context.fileSystemWrapper.getStandardizedAbsolutePath(this.compilerObject.fileName), NO_MARK_IN_PROJECT_OPTIONS)!;
    const preModificationSpanCache = this._sourceFile._getPreModificationSpanCache();
    preModificationSpanCache.trackNodeSpan(compilerObject.textSpan.start, compilerObject.textSpan.length);
    this.#preModificationSpanCache = preModificationSpanCache;
  }

  /**
   * Gets the compiler object.
   */
  get compilerObject() {
    return this._compilerObject;
  }

  /**
   * Gets the source file this reference is in.
   */
  getSourceFile(): SourceFile {
    return this._sourceFile;
  }

  /**
   * Gets the text span.
   */
  getTextSpan() {
    return this.#textSpan ??= new TextSpan(this.compilerObject.textSpan);
  }

  /**
   * Gets the node at the start of the text span.
   */
  getNode() {
    if (this.#node != null)
      return this.#node;

    const cache = this.#preModificationSpanCache;
    this.#preModificationSpanCache = undefined;
    const { start, length } = this.compilerObject.textSpan;
    if (cache != null && cache.isResolved())
      return this.#node = cache.getResolvedNode(start, length)!;

    return this.#node = findDocumentSpanNode(this.getSourceFile(), start, length);
  }

  /**
   * Gets the original text span if the span represents a location that was remapped.
   */
  getOriginalTextSpan() {
    if (this.#originalTextSpan === undefined) {
      const { originalTextSpan } = this.compilerObject;
      this.#originalTextSpan = originalTextSpan == null ? null : new TextSpan(originalTextSpan);
    }
    return this.#originalTextSpan ?? undefined;
  }

  /**
   * Gets the original file name if the span represents a location that was remapped.
   */
  getOriginalFileName() {
    return this.compilerObject.originalFileName;
  }
}
