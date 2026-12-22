import { errors, ts } from "@ts-morph/common";
import { removeClassMember } from "../../../manipulation";
import { IndexSignatureDeclarationSpecificStructure, IndexSignatureDeclarationStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { Type } from "../../types";
import { BindingName } from "../aliases";
import { ChildOrderableNode, JSDocableNode, ModifierableNode, ReadonlyableNode, ReturnTypedNode, StaticableNode } from "../base";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { getTextWithQueuedChildIndentation, getWriterWithQueuedChildIndentationIfNeeded } from "../general/helpers/writerHelpers";
import { TypeNode } from "../type";
import { TypeElement } from "./TypeElement";

const createBase = <T extends typeof TypeElement>(ctor: T) =>
  ReturnTypedNode(ChildOrderableNode(JSDocableNode(
    StaticableNode(ReadonlyableNode(ModifierableNode(ctor))),
  )));
export const IndexSignatureDeclarationBase = createBase(TypeElement);
export class IndexSignatureDeclaration extends IndexSignatureDeclarationBase<ts.IndexSignatureDeclaration> {
  /**
   * Gets the key name.
   */
  getKeyName() {
    return this.getKeyNameNode().getText();
  }

  /**
   * Sets the key name.
   * @param name - New name.
   */
  setKeyName(name: string) {
    errors.throwIfWhitespaceOrNotString(name, "name");
    if (this.getKeyName() === name)
      return;

    this.getKeyNameNode().replaceWithText(name, getWriterWithQueuedChildIndentationIfNeeded(this, name));
  }

  /**
   * Gets the key name node.
   */
  getKeyNameNode(): BindingName {
    const param = this.compilerNode.parameters[0];
    return this._getNodeFromCompilerNode(param.name);
  }

  /**
   * Gets the key type.
   */
  getKeyType(): Type {
    return this.getKeyNameNode().getType();
  }

  /**
   * Sets the key type.
   * @param type - Text or writer function to set the key type with.
   */
  setKeyType(type: string | WriterFunction) {
    const text = getTextWithQueuedChildIndentation(this, type);
    errors.throwIfWhitespaceOrNotString(text, "type");
    const keyTypeNode = this.getKeyTypeNode();
    if (keyTypeNode.getText() === text)
      return this;

    keyTypeNode.replaceWithText(text, this._getWriter());

    return this;
  }

  /**
   * Gets the key type node.
   */
  getKeyTypeNode(): TypeNode {
    // this node must exist for it to be an index signature (otherwise it's a property signature)
    const param = this.compilerNode.parameters[0];
    return this._getNodeFromCompilerNode(param.type!);
  }

  /**
   * Removes the index signature.
   */
  override remove() {
    const parent = this.getParentOrThrow();
    if (Node.isClassDeclaration(parent) || Node.isClassExpression(parent))
      removeClassMember(this);
    else
      super.remove();
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<IndexSignatureDeclarationStructure>) {
    callBaseSet(IndexSignatureDeclarationBase.prototype, this, structure);

    if (structure.keyName != null)
      this.setKeyName(structure.keyName);
    if (structure.keyType != null)
      this.setKeyType(structure.keyType);

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): IndexSignatureDeclarationStructure {
    const keyTypeNode = this.getKeyTypeNode();

    return callBaseGetStructure<IndexSignatureDeclarationSpecificStructure>(IndexSignatureDeclarationBase.prototype, this, {
      kind: StructureKind.IndexSignature,
      keyName: this.getKeyName(),
      keyType: keyTypeNode.getText({ trimLeadingIndentation: true }),
    });
  }
}
