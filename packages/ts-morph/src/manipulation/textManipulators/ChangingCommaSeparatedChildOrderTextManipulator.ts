import { SyntaxKind, ts } from "@ts-morph/common";
import { SyntaxList } from "../../compiler";
import { isComment } from "../../compiler/ast/utils";
import { CharCodes } from "../../utils";
import { getFastChildIndentationText, getFastIndentationText, hasPotentialTrailingComment } from "../helpers";
import { TextManipulator } from "./TextManipulator";

export interface ChangingCommaSeparatedChildOrderTextManipulatorOptions {
  parent: SyntaxList;
  oldIndex: number;
  newIndex: number;
}

export class ChangingCommaSeparatedChildOrderTextManipulator implements TextManipulator {
  readonly #opts: ChangingCommaSeparatedChildOrderTextManipulatorOptions;

  constructor(opts: ChangingCommaSeparatedChildOrderTextManipulatorOptions) {
    this.#opts = opts;
  }

  getNewText(inputText: string) {
    const { parent, oldIndex, newIndex } = this.#opts;
    const sourceFile = parent._sourceFile.compilerNode;
    const fullText = sourceFile.text;
    const newLineKind = parent._context.manipulationSettings.getNewLineKindAsString();
    const compilerChildren = parent._getCompilerChildren();

    const entries: ItemEntry[] = [];
    let orphanedTrailingComma: ts.Node | undefined;
    for (const child of compilerChildren) {
      if (child.kind === SyntaxKind.CommaToken) {
        if (entries.length > 0 && !entries[entries.length - 1].isComment && entries[entries.length - 1].comma == null)
          entries[entries.length - 1].comma = child;
        else
          orphanedTrailingComma = child;
        continue;
      }

      entries.push({
        node: child,
        comma: undefined,
        isComment: isComment(child),
        isOmitted: child.kind === SyntaxKind.OmittedExpression || (ts.isBindingElement(child) && child.name == null),
      });
    }

    const lastRealEntry = findLastRealEntry(entries);
    const hasTrailingComma = orphanedTrailingComma != null
      || (lastRealEntry != null && !lastRealEntry.isOmitted && lastRealEntry.comma != null);

    const rangeStartIndex = Math.min(oldIndex, newIndex);
    // extend to the end if a trailing comma sits after a trailing comment so it isn't duplicated
    const rangeEndIndex = orphanedTrailingComma != null
      ? entries.length - 1
      : Math.max(oldIndex, newIndex);

    const beforeRangeBoundary = rangeStartIndex === 0
      ? getTrailingCommentEnd(fullText, parent.getPos(), getEntryTokenStart(entries[0])).end
      : getEntryBoundaryEnd(rangeStartIndex - 1).end;

    const spans: ItemSpan[] = [];
    let prevBoundary = beforeRangeBoundary;
    for (let i = rangeStartIndex; i <= rangeEndIndex; i++) {
      const entry = entries[i];
      const start = getItemStart(entry, prevBoundary);
      const boundaryInfo = getEntryBoundaryEnd(i);
      const end = boundaryInfo.end;

      let beforeComma: string;
      let beforeCommaWithoutTrailingWhitespace: string;
      let afterComma: string;
      let beforeCommaEndsWithLineComment = false;

      if (entry.isComment) {
        beforeComma = fullText.substring(start, end);
        beforeCommaWithoutTrailingWhitespace = beforeComma;
        afterComma = "";
      } else if (entry.comma != null) {
        const commaStart = entry.comma.getStart(sourceFile);
        beforeComma = fullText.substring(start, commaStart);
        beforeCommaWithoutTrailingWhitespace = entry.isOmitted ? beforeComma : beforeComma.trimEnd();
        afterComma = fullText.substring(entry.comma.end, end);
        beforeCommaEndsWithLineComment = endsWithLineCommentInRange(fullText, entry.node.end, commaStart);
      } else {
        beforeComma = fullText.substring(start, entry.node.end);
        beforeCommaWithoutTrailingWhitespace = beforeComma;
        afterComma = fullText.substring(entry.node.end, end);
      }

      const endsWithLineComment = boundaryInfo.endsWithLineComment
        || (entry.isComment && entry.node.kind === SyntaxKind.SingleLineCommentTrivia && end === entry.node.end);

      spans.push({
        entry,
        start,
        end,
        beforeComma,
        beforeCommaWithoutTrailingWhitespace,
        afterComma,
        endsWithLineComment,
        beforeCommaEndsWithLineComment,
      });

      prevBoundary = end;
    }

    const gaps: string[] = [];
    for (let k = 0; k < spans.length - 1; k++)
      gaps.push(fullText.substring(spans[k].end, spans[k + 1].start));

    const relativeOldIndex = oldIndex - rangeStartIndex;
    const relativeNewIndex = newIndex - rangeStartIndex;
    const reorderedSpans = [...spans];
    const [movingSpan] = reorderedSpans.splice(relativeOldIndex, 1);
    reorderedSpans.splice(relativeNewIndex, 0, movingSpan);

    const hasRealEntryAfterRange = hasRealEntryAfter(entries, rangeEndIndex);
    const lastRealInRange = findLastRealSpanIndex(reorderedSpans);

    let cachedParentIndent: string | undefined;
    let cachedParentChildIndent: string | undefined;
    const parentOwner = parent.getParent();
    const getParentIndent = () => cachedParentIndent ?? (cachedParentIndent = getFastIndentationText(parentOwner ?? parent.getParentOrThrow()));
    const getParentChildIndent = () =>
      cachedParentChildIndent ?? (cachedParentChildIndent = getFastChildIndentationText(parentOwner ?? parent.getParentOrThrow()));

    let prefix = fullText.substring(0, spans[0].start);
    if (reorderedSpans[0].entry.isComment && !endsWithNewLineIgnoringHorizontalWhitespace(prefix))
      prefix = trimTrailingHorizontalWhitespace(prefix) + newLineKind + getParentChildIndent();

    const suffixStart = orphanedTrailingComma != null
      ? orphanedTrailingComma.end
      : spans[spans.length - 1].end;
    let suffix = fullText.substring(suffixStart);
    const nextEntryAfterRange = entries[rangeEndIndex + 1];

    const parts: string[] = [prefix];

    for (let k = 0; k < reorderedSpans.length; k++) {
      const span = reorderedSpans[k];
      const needsComma = getNeedsComma(span, k);
      const rendered = renderSpan(span, needsComma);
      if (k === 0 && endsWithIdentifierPart(prefix) && startsWithIdentifierPart(rendered))
        parts.push(" ");
      parts.push(rendered);

      const itemEndsWithLineComment = getRenderedEndsWithLineComment(span, needsComma);

      if (k < gaps.length) {
        let gap = gaps[k];
        const nextSpan = reorderedSpans[k + 1];
        // comment nodes must sit on their own line to remain comment nodes after reparsing
        const requiresNewLine = itemEndsWithLineComment || span.entry.isComment || nextSpan.entry.isComment;
        if (requiresNewLine && !hasNewLine(gap))
          gap = newLineKind + getParentChildIndent();
        parts.push(gap);
      } else {
        const requiresNewLine = itemEndsWithLineComment
          || (span.entry.isComment && nextEntryAfterRange != null)
          || (nextEntryAfterRange?.isComment ?? false);
        if (requiresNewLine && !startsWithNewLineIgnoringHorizontalWhitespace(suffix)) {
          const trimmedSuffix = trimLeadingHorizontalWhitespace(suffix);
          const isCommentSuffix = trimmedSuffix.startsWith("//") || trimmedSuffix.startsWith("/*");
          const indent = nextEntryAfterRange != null || isCommentSuffix
            ? getParentChildIndent()
            : getParentIndent();
          suffix = newLineKind + indent + trimmedSuffix;
        }
      }
    }

    parts.push(suffix);
    return parts.join("");

    function getEntryTokenStart(entry: ItemEntry) {
      if (entry.isOmitted)
        return entry.comma != null ? entry.comma.getStart(sourceFile) : entry.node.end;
      return entry.node.getStart(sourceFile, true);
    }

    function getEntryBoundaryEnd(index: number) {
      const entry = entries[index];
      const basePos = entry.comma != null ? entry.comma.end : entry.node.end;
      const nextEntry = entries[index + 1];
      const nextStart = nextEntry != null ? getEntryTokenStart(nextEntry) : undefined;
      return getTrailingCommentEnd(fullText, basePos, nextStart);
    }

    function getItemStart(entry: ItemEntry, boundaryPos: number) {
      if (entry.isOmitted)
        return skipWhitespace(fullText, boundaryPos, getEntryTokenStart(entry));

      const nodeStart = entry.node.getStart(sourceFile, true);
      if (entry.isComment)
        return nodeStart;

      return getFirstCommentPosInRange(fullText, boundaryPos, nodeStart) ?? nodeStart;
    }

    function getNeedsComma(span: ItemSpan, slotIndex: number) {
      if (span.entry.isComment)
        return false;
      if (span.entry.isOmitted)
        return true;
      if (hasRealEntryAfterRange || slotIndex < lastRealInRange)
        return true;
      return hasTrailingComma;
    }
  }

  getTextForError(newText: string) {
    return newText;
  }
}

interface ItemEntry {
  node: ts.Node;
  comma: ts.Node | undefined;
  isComment: boolean;
  isOmitted: boolean;
}

interface ItemSpan {
  entry: ItemEntry;
  start: number;
  end: number;
  beforeComma: string;
  beforeCommaWithoutTrailingWhitespace: string;
  afterComma: string;
  endsWithLineComment: boolean;
  beforeCommaEndsWithLineComment: boolean;
}

function renderSpan(span: ItemSpan, needsComma: boolean) {
  if (span.entry.isComment)
    return span.beforeComma;
  if (needsComma)
    return span.beforeComma + "," + span.afterComma;
  // keep the line break from beforeComma so afterComma is not swallowed by a line comment
  if (span.beforeCommaEndsWithLineComment && span.afterComma.length > 0)
    return span.beforeComma + trimLeadingHorizontalWhitespace(span.afterComma);
  return span.beforeCommaWithoutTrailingWhitespace + span.afterComma;
}

function getRenderedEndsWithLineComment(span: ItemSpan, needsComma: boolean) {
  if (span.entry.isComment)
    return span.endsWithLineComment;
  if (needsComma || span.afterComma.length > 0)
    return span.endsWithLineComment;
  return span.beforeCommaEndsWithLineComment;
}

function getFirstCommentPosInRange(fullText: string, start: number, end: number) {
  if (start >= end)
    return undefined;
  const trailing = hasPotentialTrailingComment(fullText, start) ? ts.getTrailingCommentRanges(fullText, start) : undefined;
  if (trailing != null) {
    for (let i = 0; i < trailing.length; i++) {
      const comment = trailing[i];
      if (comment.pos >= start && comment.end <= end)
        return comment.pos;
    }
  }
  const leading = ts.getLeadingCommentRanges(fullText, start);
  if (leading != null) {
    for (let i = 0; i < leading.length; i++) {
      const comment = leading[i];
      if (comment.pos >= start && comment.end <= end)
        return comment.pos;
    }
  }
  return undefined;
}

function getTrailingCommentEnd(fullText: string, basePos: number, nextItemStart: number | undefined) {
  if (!hasPotentialTrailingComment(fullText, basePos))
    return { end: basePos, endsWithLineComment: false };
  const trailingComments = ts.getTrailingCommentRanges(fullText, basePos);
  if (trailingComments == null || trailingComments.length === 0)
    return { end: basePos, endsWithLineComment: false };

  let end = basePos;
  let endsWithLineComment = false;
  for (let i = 0; i < trailingComments.length; i++) {
    const comment = trailingComments[i];
    // exclude comments owned by the next item (ex. JSDoc)
    if (nextItemStart != null && comment.end > nextItemStart)
      break;
    // a comment on the same line as the next item belongs to the next item
    if (nextItemStart != null && !hasNewLineBetween(fullText, comment.end, nextItemStart))
      break;
    end = comment.end;
    endsWithLineComment = comment.kind === SyntaxKind.SingleLineCommentTrivia;
  }
  return { end, endsWithLineComment };
}

function endsWithLineCommentInRange(fullText: string, start: number, end: number) {
  if (start >= end)
    return false;
  let lastComment: ts.CommentRange | undefined;
  const trailing = hasPotentialTrailingComment(fullText, start) ? ts.getTrailingCommentRanges(fullText, start) : undefined;
  if (trailing != null) {
    for (let i = 0; i < trailing.length; i++) {
      const c = trailing[i];
      if (c.end <= end && (lastComment == null || c.end > lastComment.end))
        lastComment = c;
    }
  }
  const leading = ts.getLeadingCommentRanges(fullText, start);
  if (leading != null) {
    for (let i = 0; i < leading.length; i++) {
      const c = leading[i];
      if (c.pos >= start && c.end <= end && (lastComment == null || c.end > lastComment.end))
        lastComment = c;
    }
  }
  return lastComment?.kind === SyntaxKind.SingleLineCommentTrivia;
}

function findLastRealEntry(entries: ItemEntry[]) {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (!entries[i].isComment)
      return entries[i];
  }
  return undefined;
}

function hasRealEntryAfter(entries: ItemEntry[], index: number) {
  for (let i = index + 1; i < entries.length; i++) {
    if (!entries[i].isComment)
      return true;
  }
  return false;
}

function findLastRealSpanIndex(spans: ItemSpan[]) {
  for (let i = spans.length - 1; i >= 0; i--) {
    if (!spans[i].entry.isComment)
      return i;
  }
  return -1;
}

function skipWhitespace(text: string, start: number, limit: number) {
  let pos = start;
  while (pos < limit && isWhitespaceCharCode(text.charCodeAt(pos)))
    pos++;
  return pos;
}

function isWhitespaceCharCode(ch: number) {
  return ch === CharCodes.SPACE || ch === CharCodes.TAB || ch === CharCodes.NEWLINE || ch === CharCodes.CARRIAGE_RETURN;
}

function hasNewLine(text: string) {
  return text.includes("\n") || text.includes("\r");
}

function hasNewLineBetween(text: string, start: number, end: number) {
  for (let i = start; i < end; i++) {
    const ch = text.charCodeAt(i);
    if (ch === CharCodes.NEWLINE || ch === CharCodes.CARRIAGE_RETURN)
      return true;
  }
  return false;
}

function endsWithNewLineIgnoringHorizontalWhitespace(text: string) {
  let i = text.length - 1;
  while (i >= 0) {
    const ch = text.charCodeAt(i);
    if (ch !== CharCodes.SPACE && ch !== CharCodes.TAB)
      return ch === CharCodes.NEWLINE || ch === CharCodes.CARRIAGE_RETURN;
    i--;
  }
  return false;
}

function startsWithNewLineIgnoringHorizontalWhitespace(text: string) {
  let i = 0;
  const len = text.length;
  while (i < len) {
    const ch = text.charCodeAt(i);
    if (ch !== CharCodes.SPACE && ch !== CharCodes.TAB)
      return ch === CharCodes.NEWLINE || ch === CharCodes.CARRIAGE_RETURN;
    i++;
  }
  return false;
}

function trimLeadingHorizontalWhitespace(text: string) {
  let i = 0;
  const len = text.length;
  while (i < len) {
    const ch = text.charCodeAt(i);
    if (ch !== CharCodes.SPACE && ch !== CharCodes.TAB)
      break;
    i++;
  }
  return i === 0 ? text : text.substring(i);
}

function trimTrailingHorizontalWhitespace(text: string) {
  let i = text.length - 1;
  while (i >= 0) {
    const ch = text.charCodeAt(i);
    if (ch !== CharCodes.SPACE && ch !== CharCodes.TAB)
      break;
    i--;
  }
  return i === text.length - 1 ? text : text.substring(0, i + 1);
}

function endsWithIdentifierPart(text: string) {
  if (text.length === 0)
    return false;
  const lastCodeUnit = text.charCodeAt(text.length - 1);
  const codePoint = lastCodeUnit >= 0xDC00 && lastCodeUnit <= 0xDFFF && text.length >= 2
    ? text.codePointAt(text.length - 2)!
    : lastCodeUnit;
  return ts.isIdentifierPart(codePoint, ts.ScriptTarget.Latest);
}

function startsWithIdentifierPart(text: string) {
  if (text.length === 0)
    return false;
  return ts.isIdentifierPart(text.codePointAt(0)!, ts.ScriptTarget.Latest);
}
