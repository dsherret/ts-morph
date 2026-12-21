import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import {
  AbstractableNodeStructure,
  AmbientableNodeStructure,
  AsyncableNodeStructure,
  ExportableNodeStructure,
  OptionalKind,
  OverrideableNodeStructure,
  ParameterDeclarationStructure,
  PropertyDeclarationStructure,
  ReadonlyableNodeStructure,
  ScopeableNodeStructure,
  ScopedNodeStructure,
  StaticableNodeStructure,
} from "../../structures";
import { CharCodes, isAsciiIdentifier } from "../../utils";

export type ModifierableNodeStructureLike =
  | AbstractableNodeStructure
  | AmbientableNodeStructure
  | AsyncableNodeStructure
  | ExportableNodeStructure
  | OverrideableNodeStructure
  | ReadonlyableNodeStructure
  | ScopeableNodeStructure
  | ScopedNodeStructure
  | StaticableNodeStructure
  | PropertyDeclarationStructure;

export function isLastNonWhitespaceCharCloseBrace(writer: CodeBlockWriter) {
  return writer.iterateLastCharCodes(checkLastNonWhitespaceCharCloseBrace) || false;
}

export function isSingleLineText(text: string): boolean {
  return !text.includes("\n") && !text.includes("\r");
}

export function getModifierPrefix(structure: ModifierableNodeStructureLike): string {
  let prefix = "";
  const scope = (structure as ScopeableNodeStructure).scope;
  if ((structure as ExportableNodeStructure).isDefaultExport)
    prefix += "export default ";
  else if ((structure as ExportableNodeStructure).isExported)
    prefix += "export ";
  if ((structure as AmbientableNodeStructure).hasDeclareKeyword)
    prefix += "declare ";
  if (scope != null)
    prefix += `${scope} `;
  if ((structure as StaticableNodeStructure).isStatic)
    prefix += "static ";
  if ((structure as AbstractableNodeStructure).isAbstract)
    prefix += "abstract ";
  if ((structure as OverrideableNodeStructure).hasOverrideKeyword)
    prefix += "override ";
  if ((structure as AsyncableNodeStructure).isAsync)
    prefix += "async ";
  if ((structure as ReadonlyableNodeStructure).isReadonly)
    prefix += "readonly ";
  if ((structure as PropertyDeclarationStructure).hasAccessorKeyword)
    prefix += "accessor ";
  return prefix;
}

export function tryFormatSimpleParameters(
  structures: ReadonlyArray<OptionalKind<ParameterDeclarationStructure>>,
): string | undefined {
  let result = "";
  for (let i = 0; i < structures.length; i++) {
    const structure = structures[i];
    if (
      structure.name == null
      || structure.leadingTrivia != null
      || structure.trailingTrivia != null
      || (structure.docs != null && structure.docs.length > 0)
      || (structure.decorators != null && structure.decorators.length > 0)
      || !isAsciiIdentifier(structure.name)
    ) {
      return undefined;
    }

    const type = structure.type;
    let typeText: string | undefined;
    if (type != null) {
      if (typeof type !== "string")
        return undefined;
      if (!StringUtils.isNullOrWhitespace(type)) {
        if (!isSimpleCommaSafeText(type))
          return undefined;
        typeText = type;
      }
    } else if (structure.hasQuestionToken) {
      typeText = "any";
    }

    const initializer = structure.initializer;
    let initializerText: string | undefined;
    if (initializer != null) {
      if (typeof initializer !== "string")
        return undefined;
      if (!StringUtils.isNullOrWhitespace(initializer)) {
        if (!isSimpleCommaSafeText(initializer))
          return undefined;
        initializerText = initializer;
      }
    }

    if (i > 0)
      result += ", ";
    result += getModifierPrefix(structure);
    if (structure.isRestParameter)
      result += "...";
    result += structure.name;
    if (structure.hasQuestionToken)
      result += "?";
    if (typeText != null)
      result += `: ${typeText}`;
    if (initializerText != null)
      result += ` = ${initializerText}`;
  }
  return result;
}

function isSimpleCommaSafeText(text: string): boolean {
  const len = text.length;
  if (len === 0)
    return false;
  const lastCode = text.charCodeAt(len - 1);
  // require a printable non-whitespace ASCII character other than ',' or '/' so commas can follow directly
  if (lastCode <= 32 || lastCode > 126 || lastCode === 44 || lastCode === 47)
    return false;
  if (text.charCodeAt(0) === 35 && len > 1 && text.charCodeAt(1) === 33)
    return false; // reject '#!' shebang
  return !text.includes("\n") && !text.includes("\r") && !text.includes("/");
}

function checkLastNonWhitespaceCharCloseBrace(charCode: number) {
  if (charCode === CharCodes.CLOSE_BRACE)
    return true;
  else if (StringUtils.isWhitespaceCharCode(charCode))
    return undefined;
  else
    return false;
}
