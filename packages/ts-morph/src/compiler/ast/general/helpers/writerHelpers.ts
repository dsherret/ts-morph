import { CodeBlockWriter } from "../../../../codeBlockWriter";
import { WriterFunction } from "../../../../types";
import { getTextFromStringOrWriter } from "../../../../utils";
import type { Node } from "../../common";

/** @internal */
export function getTextWithQueuedIndentation(node: Node, textOrWriterFunction: string | WriterFunction): string {
  if (typeof textOrWriterFunction === "string" && !textOrWriterFunction.includes("\n"))
    return textOrWriterFunction;
  return getTextFromStringOrWriter(node._getWriterWithQueuedIndentation(), textOrWriterFunction);
}

/** @internal */
export function getTextWithQueuedChildIndentation(node: Node, textOrWriterFunction: string | WriterFunction): string {
  if (typeof textOrWriterFunction === "string" && !textOrWriterFunction.includes("\n"))
    return textOrWriterFunction;
  return getTextFromStringOrWriter(node._getWriterWithQueuedChildIndentation(), textOrWriterFunction);
}

/** @internal */
export function getWriterWithQueuedChildIndentationIfNeeded(node: Node, textOrWriterFunction: string | WriterFunction): CodeBlockWriter {
  if (typeof textOrWriterFunction === "string" && !textOrWriterFunction.includes("\n"))
    return node._getWriter();
  return node._getWriterWithQueuedChildIndentation();
}

/** @internal */
export function getWriterWithIndentationLevel(node: Node, indentationLevel: number): CodeBlockWriter {
  const writer = node._getWriter();
  writer.setIndentationLevel(indentationLevel);
  return writer;
}

/** @internal */
export function getWriterWithQueuedIndentationLevel(node: Node, indentationLevel: number): CodeBlockWriter {
  const writer = node._getWriter();
  writer.queueIndentationLevel(indentationLevel);
  return writer;
}
