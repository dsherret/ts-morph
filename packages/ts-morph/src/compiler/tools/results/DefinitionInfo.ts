import { ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { Node } from "../../ast";
import { DocumentSpan } from "./DocumentSpan";
import { findDefinitionDeclarationNode, PreModificationSpanCache } from "./PreModificationSpanCache";

/**
 * Definition info.
 */
export class DefinitionInfo<TCompilerObject extends ts.DefinitionInfo = ts.DefinitionInfo> extends DocumentSpan<TCompilerObject> {
  #preModificationDeclarationCache: PreModificationSpanCache | undefined;
  #declarationNode: Node | null | undefined;

  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: TCompilerObject) {
    super(context, compilerObject);

    // track the declaration span so getDeclarationNode() resolves across modifications without retaining this info
    const preModificationSpanCache = this._sourceFile._getPreModificationSpanCache();
    preModificationSpanCache.trackDeclarationSpan(
      compilerObject.textSpan.start,
      compilerObject.textSpan.length,
      compilerObject.kind === "module",
    );
    this.#preModificationDeclarationCache = preModificationSpanCache;
  }

  /**
   * Gets the kind.
   */
  getKind() {
    return this.compilerObject.kind;
  }

  /**
   * Gets the name.
   */
  getName() {
    return this.compilerObject.name;
  }

  /**
   * Gets the container kind.
   */
  getContainerKind() {
    return this.compilerObject.containerKind;
  }

  /**
   * Gets the container name.
   */
  getContainerName() {
    return this.compilerObject.containerName;
  }

  /**
   * Gets the declaration node.
   */
  getDeclarationNode(): Node | undefined {
    if (this.#declarationNode === undefined) {
      const cache = this.#preModificationDeclarationCache;
      this.#preModificationDeclarationCache = undefined;
      const { start, length } = this.compilerObject.textSpan;
      const isModule = this.getKind() === "module";
      const node = cache != null && cache.isResolved()
        ? cache.getResolvedDeclarationNode(start, length, isModule)
        : findDefinitionDeclarationNode(this.getSourceFile(), start, length, isModule);
      this.#declarationNode = node ?? null;
    }
    return this.#declarationNode ?? undefined;
  }
}
