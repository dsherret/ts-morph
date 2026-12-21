import { errors, getSyntaxKindName, SyntaxKind, ts } from "@ts-morph/common";
import { Constructor } from "../../../types";
import { Node } from "../common";
import { HeritageClause } from "../general/HeritageClause";

export type HeritageClauseableNodeExtensionType = Node<ts.Node & { heritageClauses?: ts.NodeArray<ts.HeritageClause> }>;

export interface HeritageClauseableNode {
  /**
   * Gets the heritage clauses of the node.
   */
  getHeritageClauses(): HeritageClause[];
  /**
   * Gets the heritage clause by kind.
   * @kind - Kind of heritage clause.
   */
  getHeritageClauseByKind(kind: SyntaxKind.ExtendsKeyword | SyntaxKind.ImplementsKeyword): HeritageClause | undefined;
  /**
   * Gets the heritage clause by kind or throws if it doesn't exist.
   * @kind - Kind of heritage clause.
   */
  getHeritageClauseByKindOrThrow(kind: SyntaxKind.ExtendsKeyword | SyntaxKind.ImplementsKeyword): HeritageClause;
}

export function HeritageClauseableNode<T extends Constructor<HeritageClauseableNodeExtensionType>>(Base: T): Constructor<HeritageClauseableNode> & T {
  return class extends Base implements HeritageClauseableNode {
    getHeritageClauses(): HeritageClause[] {
      const heritageClauses = this.compilerNode.heritageClauses;
      if (heritageClauses == null || heritageClauses.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<HeritageClause>(heritageClauses.length);
      for (let i = 0; i < heritageClauses.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(heritageClauses[i], sourceFile);
      return result;
    }

    getHeritageClauseByKindOrThrow(kind: SyntaxKind.ExtendsKeyword | SyntaxKind.ImplementsKeyword, message?: string | (() => string)): HeritageClause {
      const clause = this.getHeritageClauseByKind(kind);
      if (clause != null)
        return clause;
      throw new errors.InvalidOperationError(
        typeof message === "function" ? message() : (message ?? `Expected to have heritage clause of kind ${getSyntaxKindName(kind)}.`),
        this,
      );
    }

    getHeritageClauseByKind(kind: SyntaxKind.ExtendsKeyword | SyntaxKind.ImplementsKeyword) {
      const heritageClauses = this.compilerNode.heritageClauses;
      if (heritageClauses != null) {
        for (let i = 0; i < heritageClauses.length; i++) {
          if (heritageClauses[i].token === kind)
            return this._getNodeFromCompilerNode(heritageClauses[i]);
        }
      }
      return undefined;
    }
  };
}
