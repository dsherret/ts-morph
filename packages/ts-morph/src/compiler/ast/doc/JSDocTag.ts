import { StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getPreviousMatchingPos, insertIntoParentTextRange } from "../../../manipulation";
import { JSDocTagSpecificStructure, JSDocTagStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CharCodes, getTextFromStringOrWriter } from "../../../utils";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { Identifier } from "../name";
import { getTextWithoutStars } from "./utils/getTextWithoutStars";

export const JSDocTagBase = Node;
/**
 * JS doc tag node.
 */
export class JSDocTag<NodeType extends ts.JSDocTag = ts.JSDocTag> extends JSDocTagBase<NodeType> {
  /**
   * Gets the tag's name as a string (ex. returns `"param"` for `&#64;param`).
   */
  getTagName() {
    return this.getTagNameNode().getText();
  }

  /**
   * Gets the tag name node (ex. Returns the `param` identifier for `&#64;param`).
   */
  getTagNameNode(): Identifier {
    return this._getNodeFromCompilerNode(this.compilerNode.tagName);
  }

  /**
   * Sets the tag name.
   * @param tagName - The new name to use.
   * @returns The current node or new node if the node kind changed.
   * @remarks This will forget the current node if the JSDocTag kind changes. Use the return value if you're changing the kind.
   */
  setTagName(tagName: string) {
    return this.set({ tagName });
  }

  /** Gets the tag's comment property. Use `#getCommentText()` to get the text of the JS doc tag comment if necessary. */
  getComment() {
    if (this.compilerNode.comment == null)
      return undefined;
    else if (typeof this.compilerNode.comment === "string")
      return this.compilerNode.comment;
    else
      return this.compilerNode.comment.map(n => this._getNodeFromCompilerNode(n));
  }

  /** Gets the text of the JS doc tag comment (ex. `"Some description."` for `&#64;param value Some description.`). */
  getCommentText() {
    if (typeof this.compilerNode.comment === "string")
      return this.compilerNode.comment;
    else
      return ts.getTextOfJSDocComment(this.compilerNode.comment);
  }

  /** Removes the JS doc comment. */
  remove() {
    const enclosingJsDoc = getEnclosingJsDoc(this);
    const jsDocBodyStart = enclosingJsDoc.getStart() + 3; // +3 for slash star star
    const nextJsDocTag = getNextJsDocTag(this);
    const isLastJsDoc = nextJsDocTag == null;
    const removalStart = Math.max(jsDocBodyStart, getPreviousNonWhiteSpacePos(this, this.getStart()));
    const removalEnd = nextJsDocTag != null
      ? nextJsDocTag.getStart()
      : enclosingJsDoc.getEnd() - 2; // -2 for star slash

    insertIntoParentTextRange({
      parent: enclosingJsDoc,
      insertPos: removalStart,
      newText: getReplaceTrivia.call(this),
      replacing: {
        textLength: removalEnd - removalStart,
        nodes: [this],
      },
      recurseAncestors: getAncestorsUpToJsDoc(this, enclosingJsDoc),
    });

    function getReplaceTrivia(this: JSDocTag) {
      if (removalStart === jsDocBodyStart && isLastJsDoc)
        return "";

      const newLineKind = this._context.manipulationSettings.getNewLineKindAsString();
      const indentationText = enclosingJsDoc.getIndentationText();
      return `${newLineKind}${indentationText} ` + (isLastJsDoc ? "" : "* ");
    }
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   * @returns The node or the node that replaced the existing node (ex. when changing from a JSDocParameterTag to something else).
   */
  set(structure: Partial<JSDocTagStructure>) {
    callBaseSet(JSDocTagBase.prototype, this, structure);

    if (structure.text != null || structure.tagName != null) {
      // replace everything as changing the tag name or text may change the type
      return this.replaceWithText(writer => {
        this._context.structurePrinterFactory.forJSDocTag({ printStarsOnNewLine: true }).printText(writer, {
          tagName: structure.tagName ?? this.getTagName(),
          text: structure.text != null ? structure.text : getText(this),
        });
      });
    }

    return this;
  }

  /** @inheritdoc */
  replaceWithText(textOrWriterFunction: string | WriterFunction): Node {
    // this needs to be custom implemented because of TS issue #35455 where JSDoc start and end widths are wrong
    const enclosingJsDoc = getEnclosingJsDoc(this);
    const newText = getTextFromStringOrWriter(enclosingJsDoc._getWriterWithQueuedIndentation(), textOrWriterFunction);
    const parent = this.getParentOrThrow();
    const childIndex = this.getChildIndex();

    const start = this.getStart();
    insertIntoParentTextRange({
      parent: enclosingJsDoc,
      insertPos: start,
      newText,
      replacing: {
        textLength: getTagEnd(this) - start,
      },
      recurseAncestors: getAncestorsUpToJsDoc(this, enclosingJsDoc),
    });

    if (!this.wasForgotten())
      return this;

    const replacementTag = findFirstJsDocTagInRange(enclosingJsDoc, start, start + newText.length);
    if (replacementTag != null)
      return replacementTag;

    return !parent.wasForgotten() ? parent.getChildren()[childIndex] : enclosingJsDoc;
  }

  /**
   * Gets a structure that represents this JS doc tag node.
   */
  getStructure(): JSDocTagStructure {
    const text = getText(this);
    return callBaseGetStructure<JSDocTagSpecificStructure>(JSDocTagBase.prototype, this, {
      kind: StructureKind.JSDocTag,
      tagName: this.getTagName(),
      text: text.length === 0 ? undefined : text,
    });
  }
}

function getText(jsDocTag: JSDocTag) {
  const text = jsDocTag.getSourceFile().getFullText();
  const nameEnd = jsDocTag.getTagNameNode().getEnd();
  const tagEnd = getTagEnd(jsDocTag);
  const startPos = Math.min(text.charCodeAt(nameEnd) === CharCodes.SPACE ? nameEnd + 1 : nameEnd, tagEnd);
  return getTextWithoutStars(text.substring(startPos, tagEnd));
}

function getTagEnd(jsDocTag: JSDocTag) {
  return getPreviousNonWhiteSpacePos(jsDocTag, getNextTagStartOrDocEnd(jsDocTag));
}

function getNextTagStartOrDocEnd(jsDocTag: JSDocTag) {
  // JSDocTag#getEnd() is inconsistent (TS issue #35455)
  const nextJsDocTag = getNextJsDocTag(jsDocTag);

  return nextJsDocTag != null
    ? nextJsDocTag.getStart()
    : getEnclosingJsDoc(jsDocTag).getEnd() - 2; // -2 for star slash
}

function getNextJsDocTag(jsDocTag: JSDocTag): JSDocTag | undefined {
  let current: Node = jsDocTag;
  while (true) {
    const parent = current.getParent();
    if (parent == null)
      return undefined;

    const siblingTags = getDirectChildJsDocTags(parent);
    if (siblingTags != null) {
      const thisIndex = siblingTags.indexOf(current as JSDocTag);
      if (thisIndex !== -1 && thisIndex + 1 < siblingTags.length)
        return siblingTags[thisIndex + 1];
    }

    if (Node.isJSDoc(parent))
      return undefined;

    current = parent;
  }
}

function getDirectChildJsDocTags(node: Node): JSDocTag[] | undefined {
  if (Node.isJSDoc(node))
    return node.getTags();
  if (Node.isJSDocTypeLiteral(node))
    return node.getPropertyTags();
  if (Node.isJSDocSignature(node)) {
    const returnTag = node.getReturnTag();
    const tags: JSDocTag[] = [...node.getTypeParameters(), ...node.getParameters()];
    if (returnTag != null)
      tags.push(returnTag);
    return tags;
  }
  return undefined;
}

function getEnclosingJsDoc(jsDocTag: JSDocTag) {
  return jsDocTag.getFirstAncestorByKindOrThrow(SyntaxKind.JSDoc);
}

function getAncestorsUpToJsDoc(jsDocTag: JSDocTag, enclosingJsDoc: Node): ReadonlySet<ts.Node> | undefined {
  let ancestor = jsDocTag.getParent();
  if (ancestor == null || ancestor === enclosingJsDoc)
    return undefined;

  const ancestors = new Set<ts.Node>();
  while (ancestor != null && ancestor !== enclosingJsDoc) {
    ancestors.add(ancestor.compilerNode);
    ancestor = ancestor.getParent();
  }
  return ancestors;
}

function findFirstJsDocTagInRange(jsDoc: Node, start: number, end: number): JSDocTag | undefined {
  for (const descendant of jsDoc._getDescendantsIterator()) {
    if (Node.isJSDocTag(descendant)) {
      const descendantStart = descendant.getStart();
      if (descendantStart >= start && descendantStart < end)
        return descendant;
    }
  }
  return undefined;
}

function getPreviousNonWhiteSpacePos(jsDocTag: JSDocTag, pos: number) {
  const sourceFileText = jsDocTag.getSourceFile().getFullText();

  return getPreviousMatchingPos(sourceFileText, pos, charCode => charCode !== CharCodes.ASTERISK && !StringUtils.isWhitespaceCharCode(charCode));
}
