import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { GetAccessorDeclarationStructure, OptionalKind } from "../../structures";
import { WriterUtils } from "../../utils";
import { BlankLineFormattingStructuresPrinter, NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";
import { Printer } from "../Printer";

export class GetAccessorDeclarationStructurePrinter extends NodePrinter<OptionalKind<GetAccessorDeclarationStructure>> {
  readonly #options: { isAmbient: boolean; allowPrivateIdentifier?: boolean };
  readonly #multipleWriter: Printer<ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>>>;

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean; allowPrivateIdentifier?: boolean }) {
    super(factory);
    this.#options = options;
    this.#multipleWriter = this.#options.isAmbient ? new NewLineFormattingStructuresPrinter(this) : new BlankLineFormattingStructuresPrinter(this);
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<GetAccessorDeclarationStructure>> | undefined) {
    if (structures != null)
      this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<GetAccessorDeclarationStructure>) {
    this.factory.forJSDoc().printDocs(writer, structure.docs);
    this.factory.forDecorator().printTexts(writer, structure.decorators);
    this.factory.forModifierableNode().printText(writer, structure);
    writer.write("get ");
    WriterUtils.writePropertyName(writer, structure.name, {
      allowPrivateIdentifier: this.#options.allowPrivateIdentifier ?? true,
    });
    this.factory.forTypeParameterDeclaration().printTextsWithBrackets(writer, structure.typeParameters);
    this.factory.forParameterDeclaration().printTextsWithParenthesis(writer, structure.parameters);
    this.factory.forReturnTypedNode().printText(writer, structure);

    if (this.#options.isAmbient || structure.isAbstract)
      writer.write(";");
    else {
      writer.spaceIfLastNot().inlineBlock(() => {
        this.factory.forStatementedNode({ isAmbient: this.#options.isAmbient }).printText(writer, structure);
      });
    }
  }
}
