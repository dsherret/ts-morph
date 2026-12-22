import { errors, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren, replaceModuleDeclarationName } from "../../../manipulation";
import { ModuleDeclarationSpecificStructure, ModuleDeclarationStructure, StructureKind } from "../../../structures";
import { Constructor } from "../../../types";
import { RenameOptions } from "../../tools";
import {
  AmbientableNode,
  BodyableNode,
  ExportableNode,
  JSDocableNode,
  ModifierableNode,
  ModuledNode,
  ModuleNamedNode,
  TextInsertableNode,
  UnwrappableNode,
} from "../base";
import { renameNode } from "../base/helpers";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { StringLiteral } from "../literal";
import { Identifier } from "../name";
import { getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { Statement, StatementedNode } from "../statement";
import { ModuleChildableNode } from "./ModuleChildableNode";
import { ModuleDeclarationKind } from "./ModuleDeclarationKind";

const createBase = <T extends typeof Statement>(ctor: T) =>
  ModuledNode(UnwrappableNode(
    TextInsertableNode(BodyableNode(ModuleChildableNode(StatementedNode(JSDocableNode(AmbientableNode(
      ExportableNode(ModifierableNode(ModuleNamedNode(ctor))),
    )))))),
  ));
export const ModuleDeclarationBase:
  & Constructor<ModuledNode>
  & Constructor<UnwrappableNode>
  & Constructor<TextInsertableNode>
  & Constructor<BodyableNode>
  & Constructor<ModuleChildableNode>
  & Constructor<StatementedNode>
  & Constructor<JSDocableNode>
  & Constructor<AmbientableNode>
  & Constructor<ExportableNode>
  & Constructor<ModifierableNode>
  & Constructor<ModuleNamedNode>
  & typeof Statement = createBase(Statement);
export class ModuleDeclaration extends ModuleDeclarationBase<ts.ModuleDeclaration> {
  /**
   * Gets the full name of the namespace.
   */
  getName() {
    const sourceFile = this._sourceFile.compilerNode;
    const firstName = this.compilerNode.name;
    if (firstName.kind === SyntaxKind.StringLiteral || this.compilerNode.body?.kind !== SyntaxKind.ModuleDeclaration)
      return getCompilerNodeText(firstName, sourceFile);

    let result = getCompilerNodeText(firstName, sourceFile);
    let current: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = this.compilerNode.body;
    while (current != null && current.kind === SyntaxKind.ModuleDeclaration) {
      result += "." + getCompilerNodeText(current.name, sourceFile);
      current = current.body;
    }
    return result;
  }

  /**
   * Sets the name without renaming references.
   * @param newName - New full namespace name.
   */
  setName(newName: string) {
    errors.throwIfWhitespaceOrNotString(newName, "newName");
    newName = newName.trim();

    const isQuoted = StringUtils.isQuoted(newName);
    const initialNameNodes = this.getNameNodes();
    if (initialNameNodes instanceof Array) {
      if (newName !== "global")
        addNamespaceKeywordIfNecessary(this);
      if (isQuoted)
        changeToAmbientModuleIfNecessary(this);
    }

    const moduleName = this.getNameNodes();
    const start = moduleName instanceof Array ? moduleName[0].getStart() : moduleName.getStart();
    const end = moduleName instanceof Array ? moduleName[moduleName.length - 1].getEnd() : moduleName.getEnd();

    if (end - start === newName.length && this._sourceFile.getFullText().startsWith(newName, start))
      return this;

    const usesDotNotation = (moduleName instanceof Array && moduleName.length > 1) || (!isQuoted && newName.includes("."));
    if (usesDotNotation && this.compilerNode.body != null) {
      replaceModuleDeclarationName({
        moduleDeclaration: this,
        start,
        end,
        newName,
      });
    } else if (moduleName instanceof Array)
      moduleName[0].replaceWithText(newName);
    else
      moduleName.replaceWithText(newName);
    return this;
  }

  /**
   * Renames the module name.
   *
   * Note: The TS compiler does not update module declarations for string literal module names unfortunately.
   * @param newName - New name.
   * @param options - Options for renaming.
   */
  rename(newName: string, options?: RenameOptions) {
    if (newName.indexOf(".") >= 0)
      throw new errors.NotSupportedError(`Cannot rename a namespace name to a name containing a period.`);

    const nameNodes = this.getNameNodes();
    if (nameNodes instanceof Array) {
      if (nameNodes.length > 1) {
        throw new errors.NotSupportedError(
          `Cannot rename a namespace name that uses dot notation. Rename the individual nodes via .${nameof(this, "getNameNodes")}()`,
        );
      }
      if (newName !== "global")
        addNamespaceKeywordIfNecessary(this);
      nameNodes[0].rename(newName, options);
    } else {
      renameNode(
        nameNodes,
        StringUtils.stripQuotes(newName),
        options,
      );
    }
    return this;
  }

  /**
   * Gets the name nodes or the string literal.
   */
  getNameNodes(): Identifier[] | StringLiteral {
    if (this.compilerNode.name.kind === SyntaxKind.StringLiteral)
      return this._getNodeFromCompilerNode(this.compilerNode.name);

    const nodes: Identifier[] = [this._getNodeFromCompilerNode(this.compilerNode.name as ts.Identifier)];
    let current: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = this.compilerNode.body;
    while (current != null && current.kind === SyntaxKind.ModuleDeclaration) {
      nodes.push(this._getNodeFromCompilerNode(current.name as ts.Identifier));
      current = current.body;
    }
    return nodes;
  }

  /**
   * Gets if this namespace has a namespace keyword.
   */
  hasNamespaceKeyword() {
    return this.getDeclarationKind() === ModuleDeclarationKind.Namespace;
  }

  /**
   * Gets if this namespace has a namespace keyword.
   */
  hasModuleKeyword() {
    return this.getDeclarationKind() === ModuleDeclarationKind.Module;
  }

  /**
   * Sets the namespace declaration kind.
   * @param kind - Kind to set.
   */
  setDeclarationKind(kind: ModuleDeclarationKind) {
    if (this.getDeclarationKind() === kind)
      return this;

    if (kind === ModuleDeclarationKind.Global) {
      const declarationKindKeyword = this.getDeclarationKindKeyword();

      this.setName("global");

      if (declarationKindKeyword != null) {
        removeChildren({
          children: [declarationKindKeyword],
          removeFollowingNewLines: true,
          removeFollowingSpaces: true,
        });
      }
    } else {
      const declarationKindKeyword = this.getDeclarationKindKeyword();

      if (declarationKindKeyword != null)
        declarationKindKeyword.replaceWithText(kind);
      else {
        insertIntoParentTextRange({
          parent: this,
          insertPos: this.getNameNode().getStart(),
          newText: kind + " ",
        });
      }
    }

    return this;
  }

  /**
   * Gets the namesapce declaration kind.
   */
  getDeclarationKind(): ModuleDeclarationKind {
    // tsgo does not flag the declaration kind on the node, so read the keyword.
    const keyword = this.getDeclarationKindKeyword();
    if (keyword != null)
      return keyword.getKind() === SyntaxKind.NamespaceKeyword ? ModuleDeclarationKind.Namespace : ModuleDeclarationKind.Module;

    // A dotted name (`namespace A.B { }`) nests a keyword-less declaration for
    // every segment after the first; those take their kind from the outer one.
    const parentModule = this.getParentIfKind(SyntaxKind.ModuleDeclaration);
    if (parentModule != null)
      return parentModule.getDeclarationKind();

    // Only a global augmentation (`declare global { }`) has no keyword at all.
    return ModuleDeclarationKind.Global;
  }

  /**
   * Gets the namespace or module keyword or returns undefined if it's global.
   */
  getDeclarationKindKeyword() {
    return this.getFirstChild(child =>
      child.getKind() === SyntaxKind.NamespaceKeyword
      || child.getKind() === SyntaxKind.ModuleKeyword
    );
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<ModuleDeclarationStructure>) {
    if (!this.hasBody() && structure.statements != null)
      this.addBody();

    if (structure.name != null && structure.declarationKind !== ModuleDeclarationKind.Global)
      this.setName(structure.name);

    callBaseSet(ModuleDeclarationBase.prototype, this, structure.name != null ? { ...structure, name: undefined } : structure);

    if (structure.declarationKind != null)
      this.setDeclarationKind(structure.declarationKind);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ModuleDeclarationStructure {
    return callBaseGetStructure<ModuleDeclarationSpecificStructure>(ModuleDeclarationBase.prototype, this, {
      kind: StructureKind.Module,
      declarationKind: this.getDeclarationKind(),
    });
  }

  /** @internal */
  _getInnerBody() {
    let body: ts.ModuleBody | ts.JSDocNamespaceDeclaration | undefined = this.compilerNode.body;
    while (body != null && body.kind === SyntaxKind.ModuleDeclaration)
      body = body.body;
    return this._getNodeFromCompilerNodeIfExists(body);
  }
}

function addNamespaceKeywordIfNecessary(namespaceDec: ModuleDeclaration) {
  if (namespaceDec.getDeclarationKind() === ModuleDeclarationKind.Global)
    namespaceDec.setDeclarationKind(ModuleDeclarationKind.Namespace);
}

function changeToAmbientModuleIfNecessary(namespaceDec: ModuleDeclaration) {
  if (namespaceDec.hasNamespaceKeyword())
    namespaceDec.setDeclarationKind(ModuleDeclarationKind.Module);
  if (!namespaceDec.hasDeclareKeyword())
    namespaceDec.setHasDeclareKeyword(true);
}
