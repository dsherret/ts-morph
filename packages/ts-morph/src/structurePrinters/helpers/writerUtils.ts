import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { CharCodes } from "../../utils";

export function isLastNonWhitespaceCharCloseBrace(writer: CodeBlockWriter) {
  return writer.iterateLastCharCodes(checkLastNonWhitespaceCharCloseBrace) || false;
}

function checkLastNonWhitespaceCharCloseBrace(charCode: number) {
  if (charCode === CharCodes.CLOSE_BRACE)
    return true;
  else if (StringUtils.isWhitespaceCharCode(charCode))
    return undefined;
  else
    return false;
}
