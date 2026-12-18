import { Memoize, SyntaxKind, ts } from "@ts-morph/common";
import { ProjectContext } from "../../../ProjectContext";
import { Node } from "../../ast";
import { ExtendedParser, isComment } from "../../ast/utils";
import { DocumentSpan } from "./DocumentSpan";

/**
 * Definition info.
 */
export class DefinitionInfo<TCompilerObject extends ts.DefinitionInfo = ts.DefinitionInfo> extends DocumentSpan<TCompilerObject> {
  /**
   * @private
   */
  constructor(context: ProjectContext, compilerObject: TCompilerObject) {
    super(context, compilerObject);

    // fill memoize before the source file is modified
    this.getSourceFile()._doActionPreNextModification(() => this.getDeclarationNode());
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
  @Memoize
  getDeclarationNode(): Node | undefined {
    const sourceFile = this.getSourceFile();
    const start = this.getTextSpan().getStart();
    const end = this.getTextSpan().getEnd();
    if (this.getKind() === "module" && start === sourceFile.getStart() && end === sourceFile.getEnd())
      return sourceFile;
    if (start === end)
      return undefined;

    const compilerSourceFile = sourceFile.compilerNode;
    const spanNode = findNode(compilerSourceFile);
    if (spanNode == null)
      return undefined;

    // the text span is either a declaration name (ex. an identifier or `#prop`) or,
    // for anonymous declarations (ex. `export default function() {}`), the declaration itself
    const parent = spanNode.parent;
    if (parent != null && (spanNode.kind === SyntaxKind.Identifier || ts.getNameOfDeclaration(parent as ts.Declaration) === spanNode))
      return sourceFile._getNodeFromCompilerNode(parent);
    return sourceFile._getNodeFromCompilerNode(spanNode);

    function findNode(node: ts.Node): ts.Node | undefined {
      for (const child of ExtendedParser.getCompilerChildren(node, compilerSourceFile)) {
        if (child.pos <= start && child.end >= end) {
          const inner = findNode(child);
          if (inner != null)
            return inner;
          if (child.kind !== SyntaxKind.SyntaxList && !isComment(child) && child.getStart(compilerSourceFile) === start && child.end === end)
            return child;
        }
      }

      return undefined;
    }
  }
}
