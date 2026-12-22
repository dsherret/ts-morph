import { StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { getPreviousMatchingPos, insertIntoParentTextRange } from "../../../manipulation";
import { JSDocTagSpecificStructure, JSDocTagStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { CharCodes } from "../../../utils";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { getCompilerJSDocPropertyTags } from "./JSDocTypeLiteral";
import { getTextWithQueuedIndentation } from "../general/helpers/writerHelpers";
import { Identifier } from "../name";
import { getJSDocComment } from "./utils/getJSDocComment";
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
    return this.compilerNode.tagName.text;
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
    return getJSDocComment(this, n => this._getNodeFromCompilerNode(n));
  }

  /** Gets the text of the JS doc tag comment (ex. `"Some description."` for `&#64;param value Some description.`). */
  getCommentText() {
    const comment = this.compilerNode.comment;
    if (comment == null || (typeof comment !== "string" && comment.length === 0))
      return undefined;
    if (typeof comment === "string")
      return comment;
    return ts.getTextOfJSDocComment(comment);
  }

  /** Removes the JS doc comment. */
  remove() {
    const enclosingJsDoc = getEnclosingJsDoc(this);
    const jsDocBodyStart = enclosingJsDoc.getStart() + 3; // +3 for slash star star
    const nextJsDocTag = getNextCompilerJsDocTag(this.compilerNode);
    const isLastJsDoc = nextJsDocTag == null;
    const removalStart = Math.max(jsDocBodyStart, getPreviousNonWhiteSpacePos(this, this.getStart()));
    const removalEnd = nextJsDocTag != null
      ? nextJsDocTag.getStart(this._sourceFile.compilerNode)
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
    const newText = getTextWithQueuedIndentation(enclosingJsDoc, textOrWriterFunction);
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
  const text = jsDocTag._sourceFile.getFullText();
  const nameEnd = jsDocTag.compilerNode.tagName.end;
  const tagEnd = getTagEnd(jsDocTag);
  const startPos = Math.min(text.charCodeAt(nameEnd) === CharCodes.SPACE ? nameEnd + 1 : nameEnd, tagEnd);
  return getTextWithoutStars(text, startPos, tagEnd);
}

function getTagEnd(jsDocTag: JSDocTag) {
  return getPreviousNonWhiteSpacePos(jsDocTag, getNextTagStartOrDocEnd(jsDocTag));
}

function getNextTagStartOrDocEnd(jsDocTag: JSDocTag) {
  // JSDocTag#getEnd() is inconsistent (TS issue #35455)
  const nextJsDocTag = getNextCompilerJsDocTag(jsDocTag.compilerNode);

  if (nextJsDocTag != null)
    return nextJsDocTag.getStart(jsDocTag._sourceFile.compilerNode);

  const enclosingJsDoc = getEnclosingCompilerJsDoc(jsDocTag);
  return enclosingJsDoc.end - 2; // -2 for star slash
}

function getNextCompilerJsDocTag(jsDocTag: ts.JSDocTag): ts.JSDocTag | undefined {
  let current: ts.Node = jsDocTag;
  while (true) {
    const parent = current.parent;
    if (parent == null)
      return undefined;

    const nextTag = getNextDirectChildCompilerJsDocTag(parent, current);
    if (nextTag != null)
      return nextTag;

    if (ts.isJSDoc(parent))
      return undefined;

    current = parent;
  }
}

function getNextDirectChildCompilerJsDocTag(parent: ts.Node, current: ts.Node): ts.JSDocTag | undefined {
  if (ts.isJSDoc(parent)) {
    const tags = parent.tags;
    if (tags != null) {
      const idx = tags.indexOf(current as ts.JSDocTag);
      if (idx !== -1 && idx + 1 < tags.length)
        return tags[idx + 1];
    }
    return undefined;
  }
  if (ts.isJSDocTypeLiteral(parent)) {
    const tags = getCompilerJSDocPropertyTags(parent);
    if (tags != null) {
      const idx = tags.indexOf(current as ts.JSDocPropertyTag | ts.JSDocParameterTag);
      if (idx !== -1 && idx + 1 < tags.length)
        return tags[idx + 1];
    }
    return undefined;
  }
  if (ts.isJSDocSignature(parent)) {
    const typeParams = parent.typeParameters;
    const params = parent.parameters;
    const returnTag = parent.type;
    if (typeParams != null) {
      const idx = typeParams.indexOf(current as ts.JSDocTemplateTag);
      if (idx !== -1) {
        if (idx + 1 < typeParams.length)
          return typeParams[idx + 1];
        if (params.length > 0)
          return params[0];
        return returnTag;
      }
    }
    const paramIdx = params.indexOf(current as ts.JSDocParameterTag);
    if (paramIdx !== -1) {
      if (paramIdx + 1 < params.length)
        return params[paramIdx + 1];
      return returnTag;
    }
    return undefined;
  }
  return undefined;
}

function getEnclosingCompilerJsDoc(jsDocTag: JSDocTag): ts.JSDoc {
  let current: ts.Node | undefined = jsDocTag.compilerNode.parent;
  while (current != null) {
    if (ts.isJSDoc(current))
      return current;
    current = current.parent;
  }
  return jsDocTag.getFirstAncestorByKindOrThrow(SyntaxKind.JSDoc).compilerNode;
}

function getEnclosingJsDoc(jsDocTag: JSDocTag) {
  return jsDocTag.getFirstAncestorByKindOrThrow(SyntaxKind.JSDoc);
}

function getAncestorsUpToJsDoc(jsDocTag: JSDocTag, enclosingJsDoc: Node): ReadonlySet<ts.Node> | undefined {
  const enclosingCompilerNode = enclosingJsDoc.compilerNode;
  let ancestor: ts.Node | undefined = jsDocTag.compilerNode.parent;
  if (ancestor == null || ancestor === enclosingCompilerNode)
    return undefined;

  const ancestors = new Set<ts.Node>();
  while (ancestor != null && ancestor !== enclosingCompilerNode) {
    ancestors.add(ancestor);
    ancestor = ancestor.parent;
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
