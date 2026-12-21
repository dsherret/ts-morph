import { errors } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { OptionalKind, ParameterDeclarationStructure } from "../../structures";
import { CommaSeparatedStructuresPrinter } from "../formatting";
import { tryFormatSimpleParameters } from "../helpers";
import { NodePrinter } from "../NodePrinter";

export class ParameterDeclarationStructurePrinter extends NodePrinter<OptionalKind<ParameterDeclarationStructure>> {
  readonly #multipleWriter = new CommaSeparatedStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #decoratorPrinter: ReturnType<StructurePrinterFactory["forDecorator"]> | undefined;
  #modifierPrinter: ReturnType<StructurePrinterFactory["forModifierableNode"]> | undefined;
  #typedPrinter: ReturnType<StructurePrinterFactory["forTypedNode"]> | undefined;
  #alwaysTypedPrinter: ReturnType<StructurePrinterFactory["forTypedNode"]> | undefined;
  #initializerPrinter: ReturnType<StructurePrinterFactory["forInitializerExpressionableNode"]> | undefined;

  printTextsWithParenthesis(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ParameterDeclarationStructure>> | undefined) {
    if (structures == null || structures.length === 0) {
      writer.write("()");
      return;
    }
    if (!writer.isInComment()) {
      const simpleText = tryFormatSimpleParameters(structures);
      if (simpleText != null) {
        writer.write(`(${simpleText})`);
        return;
      }
    }
    writer.write("(");
    this.printTexts(writer, structures);
    writer.write(")");
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ParameterDeclarationStructure>> | undefined) {
    if (structures == null || structures.length === 0)
      return;
    if (!writer.isInComment()) {
      const simpleText = tryFormatSimpleParameters(structures);
      if (simpleText != null) {
        writer.write(simpleText);
        return;
      }
    }
    writer.hangingIndent(() => {
      this.#multipleWriter.printText(writer, structures);
    });
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ParameterDeclarationStructure>) {
    if (structure.name == null) {
      throw new errors
        .NotImplementedError(
        "Not implemented scenario where parameter declaration structure doesn't have a name. Please open an issue if you need this.",
      );
    }

    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);
    if (structure.decorators != null && structure.decorators.length > 0)
      (this.#decoratorPrinter ??= this.factory.forDecorator()).printTextsInline(writer, structure.decorators);
    (this.#modifierPrinter ??= this.factory.forModifierableNode()).printText(writer, structure);
    if (structure.isRestParameter)
      writer.write("...");
    writer.write(structure.name);
    if (structure.hasQuestionToken)
      writer.write("?");
    if (structure.type != null || structure.hasQuestionToken) {
      const typedPrinter = structure.hasQuestionToken
        ? (this.#alwaysTypedPrinter ??= this.factory.forTypedNode(":", true))
        : (this.#typedPrinter ??= this.factory.forTypedNode(":", false));
      typedPrinter.printText(writer, structure);
    }
    if (structure.initializer != null)
      (this.#initializerPrinter ??= this.factory.forInitializerExpressionableNode()).printText(writer, structure);
  }
}
