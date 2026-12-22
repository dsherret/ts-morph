import { errors, getChildren, getSyntaxKindName, StringUtils, SyntaxKind, ts } from "@ts-morph/common";
import { CharCodes } from "../../../utils";
import {
  CommentNodeKind,
  CompilerCommentClassElement,
  CompilerCommentEnumMember,
  CompilerCommentNode,
  CompilerCommentObjectLiteralElement,
  CompilerCommentStatement,
  CompilerCommentTypeElement,
} from "../comment/CompilerComments";

enum CommentKind {
  SingleLine,
  MultiLine,
  JsDoc,
}

export type StatementContainerNodes =
  | ts.SourceFile
  | ts.Block
  | ts.ModuleBlock
  | ts.CaseClause
  | ts.DefaultClause;

export type ContainerNodes =
  | StatementContainerNodes
  | ts.ClassDeclaration
  | ts.InterfaceDeclaration
  | ts.EnumDeclaration
  | ts.ClassExpression
  | ts.TypeLiteralNode
  | ts.ObjectLiteralExpression;

type CommentSyntaxKinds = SyntaxKind.SingleLineCommentTrivia | SyntaxKind.MultiLineCommentTrivia;
type CommentNodeCtor = new(
  fullStart: number,
  pos: number,
  end: number,
  kind: CommentSyntaxKinds,
  sourceFile: ts.SourceFile,
  parent: ts.Node,
) => CompilerCommentNode;

const SLASH = "/".charCodeAt(0);
const COMMA = ",".charCodeAt(0);
const childrenSaver = new WeakMap<ContainerNodes, readonly (ts.Node | CompilerCommentNode)[]>();

export class CommentNodeParser {
  private constructor() {
  }

  static getOrParseChildren(container: ContainerNodes | ts.SyntaxList, sourceFile: ts.SourceFile): readonly (ts.Node | CompilerCommentNode)[] {
    // always store the syntax list result on the parent so that a second array isn't created
    if (isSyntaxList(container))
      container = container.parent as ContainerNodes;

    // cache the result
    let children = childrenSaver.get(container);
    if (children == null) {
      children = parseNodes(container, sourceFile);
      childrenSaver.set(container, children);
    }

    return children;
  }

  static shouldParseChildren(container: ts.Node): container is ContainerNodes {
    // Ignore zero length nodes... for some reason this might happen when parsing
    // jsx in non-jsx files.
    if (container.pos === container.end)
      return false;

    switch (container.kind) {
      case SyntaxKind.SourceFile:
      case SyntaxKind.Block:
      case SyntaxKind.ModuleBlock:
      case SyntaxKind.CaseClause:
      case SyntaxKind.DefaultClause:
      case SyntaxKind.ClassDeclaration:
      case SyntaxKind.InterfaceDeclaration:
      case SyntaxKind.EnumDeclaration:
      case SyntaxKind.ClassExpression:
      case SyntaxKind.TypeLiteral:
      case SyntaxKind.ObjectLiteralExpression:
        return true;
      default:
        return false;
    }
  }

  static hasParsedChildren(container: ContainerNodes | ts.SyntaxList) {
    if (isSyntaxList(container))
      container = container.parent as ContainerNodes;

    return childrenSaver.has(container);
  }

  static isCommentStatement(node: ts.Node): node is CompilerCommentStatement {
    return (node as CompilerCommentNode)._commentKind === CommentNodeKind.Statement;
  }

  static isCommentClassElement(node: ts.Node): node is CompilerCommentClassElement {
    return (node as CompilerCommentNode)._commentKind === CommentNodeKind.ClassElement;
  }

  static isCommentTypeElement(node: ts.Node): node is CompilerCommentTypeElement {
    return (node as CompilerCommentNode)._commentKind === CommentNodeKind.TypeElement;
  }

  static isCommentObjectLiteralElement(node: ts.Node): node is CompilerCommentObjectLiteralElement {
    return (node as CompilerCommentNode)._commentKind === CommentNodeKind.ObjectLiteralElement;
  }

  static isCommentEnumMember(node: ts.Node): node is CompilerCommentEnumMember {
    return (node as CompilerCommentNode)._commentKind === CommentNodeKind.EnumMember;
  }

  static getContainerChildren(container: ContainerNodes): ts.NodeArray<ts.Node> {
    if (ts.isSourceFile(container) || ts.isBlock(container) || ts.isModuleBlock(container) || ts.isCaseClause(container) || ts.isDefaultClause(container))
      return container.statements;

    if (
      ts.isClassDeclaration(container)
      || ts.isClassExpression(container)
      || ts.isEnumDeclaration(container)
      || ts.isInterfaceDeclaration(container)
      || ts.isTypeLiteralNode(container)
    ) {
      return container.members;
    }

    if (ts.isObjectLiteralExpression(container))
      return container.properties;

    return errors.throwNotImplementedForNeverValueError(container);
  }

  static getContainerBodyPos(container: ContainerNodes, sourceFile: ts.SourceFile) {
    if (ts.isSourceFile(container))
      return 0;

    if (
      ts.isClassDeclaration(container)
      || ts.isEnumDeclaration(container)
      || ts.isInterfaceDeclaration(container)
      || ts.isTypeLiteralNode(container)
      || ts.isClassExpression(container)
      || ts.isBlock(container)
      || ts.isModuleBlock(container)
      || ts.isObjectLiteralExpression(container)
    ) {
      return getTokenEnd(container, SyntaxKind.OpenBraceToken, sourceFile);
    }

    if (ts.isCaseClause(container) || ts.isDefaultClause(container))
      return getTokenEnd(container, SyntaxKind.ColonToken, sourceFile);

    return errors.throwNotImplementedForNeverValueError(container);
  }
}

function getTokenEnd(node: ts.Node, kind: SyntaxKind.OpenBraceToken | SyntaxKind.ColonToken, sourceFile: ts.SourceFile) {
  // @code-fence-allow(getChildren): Ok, not searching for comments.
  const children = getChildren(node, sourceFile);
  for (let i = 0; i < children.length; i++) {
    if (children[i].kind === kind)
      return children[i].end;
  }
  return undefined;
}

function parseNodes(container: ContainerNodes, sourceFile: ts.SourceFile): readonly (ts.Node | CompilerCommentNode)[] {
  const sourceFileText = sourceFile.text;
  const childNodes = CommentNodeParser.getContainerChildren(container);
  const stopAtJsDocForTrailing = shouldStopAtJsDocForTrailing(container);
  let commentCtor: CommentNodeCtor | undefined;
  let result: (ts.Node | CompilerCommentNode)[] | undefined;

  if (childNodes.length === 0) {
    // it might not have a position if the code has syntax errors, so just ignore
    const bodyStartPos = CommentNodeParser.getContainerBodyPos(container, sourceFile);
    if (bodyStartPos != null)
      collectCommentNodes(bodyStartPos, stopAtJsDocForTrailing, 0); // only skip js docs if attached to a following CaseClause
  } else {
    for (let i = 0; i < childNodes.length; i++) {
      const childNode = childNodes[i];
      collectCommentNodes(childNode.pos, true, i);
      if (result != null)
        result.push(childNode);
    }

    // get the comments on a newline after the last node
    const lastChild = childNodes[childNodes.length - 1];
    collectCommentNodes(lastChild.end, stopAtJsDocForTrailing, childNodes.length);
  }

  return result ?? childNodes;

  function collectCommentNodes(pos: number, stopAtJsDoc: boolean, copiedChildCount: number) {
    const fullStart = pos;
    pos = skipTrailingLine(sourceFileText, pos);

    const textLen = sourceFileText.length;
    let firstStart = -1;
    let firstEnd = -1;
    let firstKind: CommentSyntaxKinds = SyntaxKind.SingleLineCommentTrivia;
    let extraComments: CompilerCommentNode[] | undefined;

    while (pos < textLen) {
      const commentKind = getCommentKind(sourceFileText, pos);
      if (commentKind != null) {
        if (commentKind === CommentKind.JsDoc && stopAtJsDoc)
          break;

        const start = pos;
        pos = skipComment(sourceFileText, pos, commentKind);
        const end = pos;
        const syntaxKind: CommentSyntaxKinds = commentKind === CommentKind.SingleLine
          ? SyntaxKind.SingleLineCommentTrivia
          : SyntaxKind.MultiLineCommentTrivia;

        if (firstStart === -1) {
          firstStart = start;
          firstEnd = end;
          firstKind = syntaxKind;
        } else {
          if (commentCtor == null)
            commentCtor = getCommentNodeCtor(container);
          if (extraComments == null)
            extraComments = [];
          extraComments.push(new commentCtor(fullStart, start, end, syntaxKind, sourceFile, container));
        }

        // treat comments on same line as trailing
        pos = skipTrailingLine(sourceFileText, pos);
      } else if (!StringUtils.isWhitespaceCharCode(sourceFileText.charCodeAt(pos)))
        break;
      else
        pos++;
    }

    if (firstStart === -1)
      return;

    // `pos` is at the first significant token of the next node or at the source file length.
    // Allow comments that end at the end of the source file or on the same line as the close brace token.
    const maxEnd = textLen === pos || sourceFileText.charCodeAt(pos) === CharCodes.CLOSE_BRACE
      ? pos
      : StringUtils.getLineStartFromPos(sourceFileText, pos);

    if (firstEnd > maxEnd)
      return;

    if (result == null) {
      result = new Array<ts.Node | CompilerCommentNode>(copiedChildCount);
      for (let i = 0; i < copiedChildCount; i++)
        result[i] = childNodes[i];
    }

    if (commentCtor == null)
      commentCtor = getCommentNodeCtor(container);
    result.push(new commentCtor(fullStart, firstStart, firstEnd, firstKind, sourceFile, container));

    if (extraComments != null) {
      for (let i = 0; i < extraComments.length; i++) {
        const extraComment = extraComments[i];
        if (extraComment.end <= maxEnd)
          result.push(extraComment);
      }
    }
  }
}

function skipTrailingLine(sourceFileText: string, pos: number) {
  // skip first line of the block as the comment there is likely to describe the header
  if (pos === 0)
    return pos;

  let lineEnd = StringUtils.getLineEndFromPos(sourceFileText, pos);

  while (pos < lineEnd) {
    const commentKind = getCommentKind(sourceFileText, pos);
    if (commentKind != null) {
      pos = skipComment(sourceFileText, pos, commentKind);
      if (commentKind === CommentKind.SingleLine)
        return pos;
      lineEnd = StringUtils.getLineEndFromPos(sourceFileText, pos);
    } else {
      const charCode = sourceFileText.charCodeAt(pos);
      if (!StringUtils.isWhitespaceCharCode(charCode) && charCode !== COMMA)
        return pos;
      pos++;
    }
  }

  while (pos < sourceFileText.length && sourceFileText.charCodeAt(pos) === CharCodes.NEWLINE)
    pos++;

  return pos;
}

function getCommentKind(sourceFileText: string, pos: number) {
  if (sourceFileText.charCodeAt(pos) !== SLASH)
    return undefined;

  const nextChar = sourceFileText.charCodeAt(pos + 1);
  if (nextChar === SLASH)
    return CommentKind.SingleLine;

  if (nextChar !== CharCodes.ASTERISK)
    return undefined;

  return sourceFileText.charCodeAt(pos + 2) === CharCodes.ASTERISK ? CommentKind.JsDoc : CommentKind.MultiLine;
}

function skipComment(sourceFileText: string, pos: number, commentKind: CommentKind) {
  if (commentKind === CommentKind.SingleLine) {
    pos += 2; // skip the slash slash
    const textLen = sourceFileText.length;
    while (pos < textLen) {
      const charCode = sourceFileText.charCodeAt(pos);
      if (charCode === CharCodes.NEWLINE || charCode === CharCodes.CARRIAGE_RETURN)
        break;
      pos++;
    }
    return pos;
  }

  pos += commentKind === CommentKind.JsDoc ? 3 : 2; // skip slash star star or slash star
  const textLen = sourceFileText.length;
  while (pos < textLen) {
    if (sourceFileText.charCodeAt(pos) === CharCodes.ASTERISK && sourceFileText.charCodeAt(pos + 1) === SLASH)
      return pos + 2; // skip star slash
    pos++;
  }
  return pos;
}

function getCommentNodeCtor(container: ContainerNodes): CommentNodeCtor {
  if (isStatementContainerNode(container))
    return CompilerCommentStatement;
  if (ts.isClassLike(container))
    return CompilerCommentClassElement;
  if (ts.isInterfaceDeclaration(container) || ts.isTypeLiteralNode(container))
    return CompilerCommentTypeElement;
  if (ts.isObjectLiteralExpression(container))
    return CompilerCommentObjectLiteralElement;
  if (ts.isEnumDeclaration(container))
    return CompilerCommentEnumMember;

  throw new errors.NotImplementedError(`Not implemented comment node container type: ${getSyntaxKindName(container.kind)}`);
}

function shouldStopAtJsDocForTrailing(container: ContainerNodes) {
  if (!ts.isCaseClause(container) && !ts.isDefaultClause(container))
    return false;
  const parent = container.parent;
  if (parent == null || !ts.isCaseBlock(parent))
    return false;
  const clauses = parent.clauses;
  const index = clauses.indexOf(container);
  return index >= 0 && index + 1 < clauses.length && ts.isCaseClause(clauses[index + 1]);
}

function isSyntaxList(node: ts.Node): node is ts.SyntaxList {
  return node.kind === SyntaxKind.SyntaxList;
}

function isStatementContainerNode(node: ts.Node) {
  return getStatementContainerNode(node) != null;
}

function getStatementContainerNode(node: ts.Node): StatementContainerNodes | undefined {
  // this is a bit of a hack so the type checker ensures this is correct
  const container = node as any as StatementContainerNodes;
  if (
    ts.isSourceFile(container)
    || ts.isBlock(container)
    || ts.isModuleBlock(container)
    || ts.isCaseClause(container)
    || ts.isDefaultClause(container)
  ) {
    return container;
  }

  const assertNever: never = container;
  return undefined;
}
