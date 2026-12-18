import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { insertIntoParentTextRange } from "../../../manipulation";
import { Constructor, WriterFunction } from "../../../types";
import { Node } from "../common/Node";
import { getBodyTextWithoutLeadingIndentation, setBodyTextForNode } from "./helpers";

export type BodyableNodeExtensionType = Node<ts.Node & { body?: ts.Node }>;

export interface BodyableNode {
  /**
   * Gets the body or throws an error if it doesn't exist.
   */
  getBodyOrThrow(message?: string | (() => string)): Node;
  /**
   * Gets the body if it exists.
   */
  getBody(): Node | undefined;
  /**
   * Gets the body text without leading whitespace, leading indentation, or trailing whitespace. Returns undefined if there is no body.
   */
  getBodyText(): string | undefined;
  /**
   * Gets if the node has a body.
   */
  hasBody(): boolean;
  /**
   * Sets the body text. A body is required to do this operation.
   * @param textOrWriterFunction - Text or writer function to set as the body.
   */
  setBodyText(textOrWriterFunction: string | WriterFunction): this;
  /**
   * Adds a body if it doesn't exists.
   */
  addBody(): this;
  /**
   * Removes the body if it exists.
   */
  removeBody(): this;
}

export function BodyableNode<T extends Constructor<BodyableNodeExtensionType>>(Base: T): Constructor<BodyableNode> & T {
  return class extends Base implements BodyableNode {
    getBodyOrThrow(message?: string | (() => string)) {
      return errors.throwIfNullOrUndefined(this.getBody(), message ?? "Expected to find the node's body.", this);
    }

    getBody() {
      return this._getNodeFromCompilerNodeIfExists(this.compilerNode.body);
    }

    getBodyText() {
      const body = this.getBody();
      return body == null ? undefined : getBodyTextWithoutLeadingIndentation(body);
    }

    setBodyText(textOrWriterFunction: string | WriterFunction) {
      this.addBody();
      setBodyTextForNode(this.getBodyOrThrow(), textOrWriterFunction);
      return this;
    }

    hasBody() {
      return this.compilerNode.body != null;
    }

    addBody() {
      if (this.hasBody())
        return this;

      const semiColon = this.getLastChildByKind(SyntaxKind.SemicolonToken);
      const insertPos = semiColon == null ? this.getEnd() : semiColon.getStart();
      const writer = this._getWriterWithQueuedIndentation();
      if (!/\s/.test(this._sourceFile.getFullText()[insertPos - 1]))
        writer.space();
      writer.block();

      insertIntoParentTextRange({
        parent: this,
        insertPos,
        newText: writer.toString(),
        replacing: {
          textLength: semiColon?.getWidth() ?? 0,
        },
      });

      return this;
    }

    removeBody() {
      const body = this.getBody();
      if (body == null)
        return this;

      insertIntoParentTextRange({
        parent: this,
        insertPos: body.getPos(),
        newText: ";",
        replacing: {
          textLength: body.getFullWidth(),
        },
      });

      return this;
    }
  };
}
