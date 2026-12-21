import { CodeBlockWriter } from "../../codeBlockWriter";
import { endsWithSingleLineComment, getAppendCommaPos } from "../../manipulation/helpers/appendCommaToText";
import { WriterFunction } from "../../types";
import { WriterUtils } from "../../utils";
import { Printer } from "../Printer";

export class CommaSeparatedStructuresPrinter<T> extends Printer<ReadonlyArray<T | WriterFunction | string> | WriterFunction | string> {
  readonly #printer: Printer<T | WriterFunction>;

  constructor(printer: Printer<T | WriterFunction>) {
    super();
    this.#printer = printer;
  }

  printText(writer: CodeBlockWriter, structures: ReadonlyArray<T | WriterFunction | string> | WriterFunction | string | undefined) {
    printTextWithSeparator(this.#printer, writer, structures, writeSpaceSeparator);
  }
}

export function printTextWithSeparator<T>(
  printer: Printer<T | WriterFunction | string>,
  writer: CodeBlockWriter,
  structures: ReadonlyArray<T | WriterFunction | string> | WriterFunction | string | undefined,
  separator: (writer: CodeBlockWriter) => void,
) {
  if (structures == null)
    return;

  if (structures instanceof Function || typeof structures === "string") {
    printer.printText(writer, structures);
    return;
  }

  const length = structures.length;
  if (length === 0)
    return;
  if (length === 1) {
    printer.printText(writer, structures[0]);
    return;
  }

  // insert all the texts first
  const commaAppendPositions: number[] = new Array(length);
  let previousEndedWithLineComment = false;
  for (let i = 0; i < length; i++) {
    if (i > 0) {
      if (previousEndedWithLineComment)
        writer.newLineIfLastNot();
      else
        separator(writer);
    }
    const startPos = writer.getLength();
    printer.printText(writer, structures[i]);
    const endPos = writer.getLength();

    if (endPos === startPos) {
      commaAppendPositions[i] = -1;
      previousEndedWithLineComment = false;
    } else if (canAppendCommaDirectlyAtEnd(writer, startPos, endPos)) {
      commaAppendPositions[i] = endPos;
      previousEndedWithLineComment = false;
    } else {
      // collect the comma append position for this text
      const itemText = WriterUtils.getLastCharactersToPos(writer, startPos);
      const pos = getAppendCommaPos(itemText);
      commaAppendPositions[i] = pos === -1 ? -1 : pos + startPos;
      previousEndedWithLineComment = i < length - 1 && endsWithSingleLineComment(itemText);
    }
  }

  // insert the commas as necessary
  let foundFirst = false;
  for (let i = commaAppendPositions.length - 1; i >= 0; i--) {
    const pos = commaAppendPositions[i];
    if (pos === -1)
      continue;
    else if (!foundFirst)
      foundFirst = true;
    else
      writer.unsafeInsert(pos, ",");
  }
}

function writeSpaceSeparator(writer: CodeBlockWriter) {
  writer.spaceIfLastNot();
}

let scanStartPos = 0;
let scanLastPos = 0;
let scanNextChar = 0;

function canAppendCommaDirectlyAtEnd(writer: CodeBlockWriter, startPos: number, endPos: number): boolean {
  scanStartPos = startPos;
  scanLastPos = endPos - 1;
  scanNextChar = 0;
  return writer.iterateLastCharCodes(checkSimpleCommaItemChar) === true;
}

function checkSimpleCommaItemChar(charCode: number, index: number): boolean | undefined {
  if (index < scanStartPos)
    return true;
  if (index === scanLastPos) {
    // require a printable non-whitespace ASCII character other than ',' or '/'
    if (charCode <= 32 || charCode > 126 || charCode === 44 || charCode === 47)
      return false;
  } else if (charCode === 47) {
    // '/' can start a line or block comment
    return false;
  }
  if (index === scanStartPos)
    return !(charCode === 35 && scanNextChar === 33); // reject '#!' shebang
  scanNextChar = charCode;
  return undefined;
}
