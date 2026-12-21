import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { MethodSignatureStructure, OptionalKind } from "../../structures";
import { isAsciiIdentifier, WriterUtils } from "../../utils";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { isSingleLineText, tryFormatSimpleParameters } from "../helpers";
import { NodePrinter } from "../NodePrinter";

export class MethodSignatureStructurePrinter extends NodePrinter<OptionalKind<MethodSignatureStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #typeParameterPrinter: ReturnType<StructurePrinterFactory["forTypeParameterDeclaration"]> | undefined;
  #parameterPrinter: ReturnType<StructurePrinterFactory["forParameterDeclaration"]> | undefined;
  #returnTypedPrinter: ReturnType<StructurePrinterFactory["forReturnTypedNode"]> | undefined;

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<MethodSignatureStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<MethodSignatureStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);

    const hasTypeParameters = structure.typeParameters != null && structure.typeParameters.length > 0;
    const returnType = structure.returnType;
    if (
      !hasTypeParameters
      && !writer.isInComment()
      && isAsciiIdentifier(structure.name)
      && (returnType == null || (typeof returnType === "string" && isSingleLineText(returnType)))
    ) {
      const paramsText = structure.parameters == null || structure.parameters.length === 0
        ? ""
        : tryFormatSimpleParameters(structure.parameters);
      if (paramsText != null) {
        let text = structure.name;
        if (structure.hasQuestionToken)
          text += "?";
        text += `(${paramsText})`;
        if (returnType != null && !StringUtils.isNullOrWhitespace(returnType))
          text += `: ${returnType}`;
        writer.write(text + ";");
        return;
      }
    }

    WriterUtils.writePropertyName(writer, structure.name);
    if (structure.hasQuestionToken)
      writer.write("?");
    if (hasTypeParameters)
      (this.#typeParameterPrinter ??= this.factory.forTypeParameterDeclaration()).printTextsWithBrackets(writer, structure.typeParameters);
    (this.#parameterPrinter ??= this.factory.forParameterDeclaration()).printTextsWithParenthesis(writer, structure.parameters);
    if (returnType != null)
      (this.#returnTypedPrinter ??= this.factory.forReturnTypedNode()).printText(writer, structure);
    writer.write(";");
  }
}
