import { errors, ts } from "@ts-morph/common";
import { insertIntoParentTextRange, removeChildren } from "../../../manipulation";
import { ImportEqualsDeclarationSpecificStructure, ImportEqualsDeclarationStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { ModuleUtils } from "../../../utils";
import { ModuleReference } from "../aliases";
import { ExportableNode, JSDocableNode, ModifierableNode, NamedNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { getWriterWithQueuedChildIndentationIfNeeded } from "../general/helpers/writerHelpers";
import { Statement } from "../statement";
import { SourceFile } from "./SourceFile";

const createBase = <T extends typeof Statement>(ctor: T) => ExportableNode(ModifierableNode(JSDocableNode(NamedNode(ctor))));
export const ImportEqualsDeclarationBase = createBase(Statement);
export class ImportEqualsDeclaration extends ImportEqualsDeclarationBase<ts.ImportEqualsDeclaration> {
  /** Gets if this import equals declaration is type only. */
  isTypeOnly() {
    return this.compilerNode.isTypeOnly ?? false;
  }

  /** Sets if this import equals declaration is type only. */
  setIsTypeOnly(value: boolean) {
    if (this.isTypeOnly() === value)
      return this;

    if (value) {
      insertIntoParentTextRange({
        parent: this,
        insertPos: this.getNameNode().getStart(),
        newText: "type ",
      });
    } else {
      const typeKeyword = this.getFirstChildByKindOrThrow(ts.SyntaxKind.TypeKeyword);
      removeChildren({
        children: [typeKeyword],
        removeFollowingSpaces: true,
      });
    }

    return this;
  }

  /**
   * Gets the module reference of the import equals declaration.
   */
  getModuleReference(): ModuleReference {
    return this._getNodeFromCompilerNode(this.compilerNode.moduleReference);
  }

  /**
   * Sets the module reference.
   * @param textOrWriterFunction - Text or writer function to set the module reference with.
   */
  setModuleReference(textOrWriterFunction: string | WriterFunction) {
    this.getModuleReference().replaceWithText(textOrWriterFunction, getWriterWithQueuedChildIndentationIfNeeded(this, textOrWriterFunction));
    return this;
  }

  /**
   * Gets if the external module reference is relative.
   */
  isExternalModuleReferenceRelative() {
    const moduleReference = this.compilerNode.moduleReference;
    if (!ts.isExternalModuleReference(moduleReference))
      return false;

    const expression = moduleReference.expression;
    if (expression == null || !ts.isStringLiteral(expression))
      return false;

    return ModuleUtils.isModuleSpecifierRelative(expression.text);
  }

  /**
   * Sets the external module reference.
   * @param externalModuleReference - External module reference as a string.
   */
  setExternalModuleReference(externalModuleReference: string): this;
  /**
   * Sets the external module reference.
   * @param sourceFile - Source file to set the external module reference to.
   */
  setExternalModuleReference(sourceFile: SourceFile): this;
  setExternalModuleReference(textOrSourceFile: string | SourceFile) {
    const text = typeof textOrSourceFile === "string" ? textOrSourceFile : this._sourceFile.getRelativePathAsModuleSpecifierTo(textOrSourceFile);
    const moduleReference = this.getModuleReference();
    if (Node.isExternalModuleReference(moduleReference) && moduleReference.getExpression() != null)
      moduleReference.getExpressionOrThrow().replaceWithText(writer => writer.quote(text));
    else
      moduleReference.replaceWithText(writer => writer.write("require(").quote(text).write(")"));
    return this;
  }

  /**
   * Gets the source file referenced in the external module reference or throws if it doesn't exist.
   */
  getExternalModuleReferenceSourceFileOrThrow(message?: string | (() => string)) {
    return errors.throwIfNullOrUndefined(
      this.getExternalModuleReferenceSourceFile(),
      message ?? "Expected to find an external module reference's referenced source file.",
      this,
    );
  }

  /**
   * Gets the source file referenced in the external module reference or returns undefined if it doesn't exist.
   */
  getExternalModuleReferenceSourceFile() {
    const moduleReference = this.compilerNode.moduleReference;
    if (!ts.isExternalModuleReference(moduleReference))
      return undefined;
    return this._getNodeFromCompilerNode(moduleReference).getReferencedSourceFile();
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<ImportEqualsDeclarationStructure>) {
    callBaseSet(ImportEqualsDeclarationBase.prototype, this, structure);

    if (structure.isTypeOnly != null)
      this.setIsTypeOnly(structure.isTypeOnly);
    if (structure.moduleReference != null)
      this.setModuleReference(structure.moduleReference);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): ImportEqualsDeclarationStructure {
    return callBaseGetStructure<ImportEqualsDeclarationSpecificStructure>(ImportEqualsDeclarationBase.prototype, this, {
      kind: StructureKind.ImportEquals,
      isTypeOnly: this.isTypeOnly(),
      moduleReference: this.getModuleReference().getText({ trimLeadingIndentation: true }),
    });
  }
}
