import { CodeBlockWriter } from "../../codeBlockWriter";
import { MethodSignatureStructure, OptionalKind } from "../../structures";
import { WriterUtils } from "../../utils";
import { NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class MethodSignatureStructurePrinter extends NodePrinter<OptionalKind<MethodSignatureStructure>> {
  readonly #multipleWriter = new NewLineFormattingStructuresPrinter(this);

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<MethodSignatureStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<MethodSignatureStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    WriterUtils.writePropertyName(writer, structure.name);
    writer.conditionalWrite(structure.hasQuestionToken, "?");
    if (structure.typeParameters != null && structure.typeParameters.length > 0)
      this.factory.forTypeParameterDeclaration().printTextsWithBrackets(writer, structure.typeParameters);
    this.factory.forParameterDeclaration().printTextsWithParenthesis(writer, structure.parameters);
    if (structure.returnType != null)
      this.factory.forReturnTypedNode().printText(writer, structure);
    writer.write(";");
  }
}
