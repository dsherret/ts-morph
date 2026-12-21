import { errors, nameof, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren } from "../../../../manipulation";
import { ImportSpecifierSpecificStructure } from "../../../../structures";
import { Constructor } from "../../../../types";
import { WriterUtils } from "../../../../utils";
import { callBaseGetStructure } from "../../callBaseGetStructure";
import { callBaseSet } from "../../callBaseSet";
import { Node } from "../../common";
import { CompilerNodeToWrappedType } from "../../CompilerNodeToWrappedType";
import { StringLiteral } from "../../literal";
import { Identifier } from "../../name";

export type ImportOrExportSpecifierBaseExtensionType<TAliasCompilerNode extends ts.ModuleExportName = ts.ModuleExportName> = Node<
  ts.Node & {
    readonly propertyName?: ts.ModuleExportName;
    readonly name: TAliasCompilerNode;
    readonly isTypeOnly: boolean;
  }
>;

export interface ImportOrExportSpecifierBase<TAliasNode extends Node = Identifier | StringLiteral> {
  /**
   * Sets the name of what's being imported or exported.
   * @param name - Name to set.
   */
  setName(name: string): this;
  /**
   * Gets the name of the specifier.
   */
  getName(): string;
  /**
   * Gets the name node of what's being imported or exported.
   */
  getNameNode(): Identifier | StringLiteral;
  /**
   * Sets the alias for the name and renames all the usages.
   * @param alias - Alias to set.
   */
  renameAlias(alias: string): this;
  /**
   * Sets the alias without renaming all the usages.
   * @param alias - Alias to set.
   */
  setAlias(alias: string): this;
  /**
   * Removes the alias without renaming.
   * @remarks Use removeAliasWithRename() if you want it to rename any usages to the name of the specifier.
   */
  removeAlias(): this;
  /**
   * Removes the alias and renames any usages to the name of the specifier.
   */
  removeAliasWithRename(): this;
  /**
   * Gets the alias, if it exists.
   */
  getAlias(): string | undefined;
  /**
   * Gets the alias, or throws if it doesn't exist.
   */
  getAliasOrThrow(message?: string | (() => string)): string;
  /**
   * Gets the alias node, if it exists.
   */
  getAliasNode(): TAliasNode | undefined;
  /**
   * Gets the alias node, or throws if it doesn't exist.
   */
  getAliasNodeOrThrow(message?: string | (() => string)): TAliasNode;
  /**
   * Gets if this is a type-only specifier.
   */
  isTypeOnly(): boolean;
  /**
   * Sets if this is a type-only specifier.
   * @param value - Whether the specifier is type-only.
   */
  setIsTypeOnly(value: boolean): this;
}

type ImportOrExportSpecifierCommonStructure = Pick<ImportSpecifierSpecificStructure, "name" | "alias" | "isTypeOnly">;

export function ImportOrExportSpecifierBase<
  TAliasCompilerNode extends ts.ModuleExportName,
  T extends Constructor<ImportOrExportSpecifierBaseExtensionType<TAliasCompilerNode>>,
>(Base: T): Constructor<ImportOrExportSpecifierBase<CompilerNodeToWrappedType<TAliasCompilerNode>>> & T {
  return class extends Base implements ImportOrExportSpecifierBase<CompilerNodeToWrappedType<TAliasCompilerNode>> {
    setName(name: string) {
      const nameNode = this.getNameNode();
      if (this.getName() === name)
        return this;

      const formattedName = formatModuleExportName(this, name);
      if (nameNode.getText() !== formattedName)
        nameNode.replaceWithText(formattedName);
      return this;
    }

    getName() {
      const nameNode = this.getNameNode();
      if (nameNode.getKind() === SyntaxKind.StringLiteral)
        return (nameNode as StringLiteral).getLiteralText();
      else
        return nameNode.getText();
    }

    getNameNode() {
      return this._getNodeFromCompilerNode(this.compilerNode.propertyName ?? this.compilerNode.name);
    }

    renameAlias(alias: string) {
      if (StringUtils.isNullOrWhitespace(alias)) {
        this.removeAliasWithRename();
        return this;
      }

      let aliasNode = this.getAliasNode();
      if (aliasNode == null) {
        // trick is to insert an alias with the same name, then rename the alias. TS compiler will take care of the rest.
        this.setAlias(this.getName());
        aliasNode = this.getAliasNode()!;
      }
      if (aliasNode.getKind() === SyntaxKind.Identifier)
        (aliasNode as Identifier).rename(alias);
      return this;
    }

    setAlias(alias: string) {
      if (StringUtils.isNullOrWhitespace(alias)) {
        this.removeAlias();
        return this;
      }

      // export specifiers allow string literal aliases, whereas import specifiers require an identifier
      const formattedAlias = this.getKind() === SyntaxKind.ExportSpecifier
        ? formatModuleExportName(this, alias)
        : alias;
      const aliasNode = this.getAliasNode();
      if (aliasNode == null) {
        insertIntoParentTextRange({
          insertPos: this.getNameNode().getEnd(),
          parent: this,
          newText: ` as ${formattedAlias}`,
        });
      } else if (this.getAlias() !== alias && aliasNode.getText() !== formattedAlias) {
        aliasNode.replaceWithText(formattedAlias);
      }

      return this;
    }

    removeAlias() {
      const aliasNode = this.getAliasNode();
      if (aliasNode == null)
        return this;

      removeChildren({
        children: [this.getFirstChildByKindOrThrow(SyntaxKind.AsKeyword), aliasNode],
        removePrecedingSpaces: true,
        removePrecedingNewLines: true,
      });

      return this;
    }

    removeAliasWithRename() {
      const aliasNode = this.getAliasNode();
      if (aliasNode == null)
        return this;

      if (aliasNode.getKind() === SyntaxKind.Identifier)
        (aliasNode as Identifier).rename(this.getName());
      this.removeAlias();

      return this;
    }

    getAlias() {
      const aliasNode = this.getAliasNode();
      if (aliasNode == null)
        return undefined;
      if (aliasNode.getKind() === SyntaxKind.StringLiteral)
        return (aliasNode as StringLiteral).getLiteralText();
      else
        return aliasNode.getText();
    }

    getAliasOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getAlias(), message ?? "Expected to find an alias.", this);
    }

    getAliasNode() {
      if (this.compilerNode.propertyName == null)
        return undefined;
      return this._getNodeFromCompilerNode(this.compilerNode.name);
    }

    getAliasNodeOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getAliasNode(), message ?? "Expected to find an alias node.", this);
    }

    isTypeOnly() {
      return this.compilerNode.isTypeOnly;
    }

    setIsTypeOnly(value: boolean) {
      if (this.isTypeOnly() === value)
        return this;
      if (value) {
        insertIntoParentTextRange({
          insertPos: this.getStart(),
          parent: this,
          newText: `type `,
        });
      } else {
        removeChildren({
          children: [this.getFirstChildByKindOrThrow(SyntaxKind.TypeKeyword)],
          removeFollowingSpaces: true,
        });
      }
      return this;
    }

    set(structure: Partial<ImportOrExportSpecifierCommonStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.isTypeOnly != null)
        this.setIsTypeOnly(structure.isTypeOnly);

      const settingAlias = structure.alias != null && !StringUtils.isNullOrWhitespace(structure.alias);
      const removingAlias = (structure.alias != null && StringUtils.isNullOrWhitespace(structure.alias))
        || (structure.alias == null && structure.hasOwnProperty(nameof(structure, "alias")));

      // set alias before changing name so setting a string literal or keyword name on an import specifier stays valid
      if (settingAlias)
        this.setAlias(structure.alias!);

      if (structure.name != null)
        this.setName(structure.name);

      // remove alias after changing name so switching from a string literal or keyword name to an identifier stays valid
      if (removingAlias)
        this.removeAlias();

      return this;
    }

    getStructure() {
      const alias = this.getAliasNode();
      return callBaseGetStructure<Pick<ImportOrExportSpecifierCommonStructure, "alias" | "isTypeOnly">>(Base.prototype, this, {
        alias: alias ? alias.getText() : undefined,
        isTypeOnly: this.isTypeOnly(),
      });
    }
  };
}

function formatModuleExportName(node: Node, name: string) {
  const writer = node._getWriter();
  WriterUtils.writeModuleExportName(writer, name);
  return writer.toString();
}
