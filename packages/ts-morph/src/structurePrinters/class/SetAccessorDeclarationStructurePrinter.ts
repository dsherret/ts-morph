import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { OptionalKind, SetAccessorDeclarationStructure } from "../../structures";
import { WriterUtils } from "../../utils";
import { BlankLineFormattingStructuresPrinter, NewLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";
import { Printer } from "../Printer";

const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;
const ALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: true } as const;
const DISALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: false } as const;

export class SetAccessorDeclarationStructurePrinter extends NodePrinter<OptionalKind<SetAccessorDeclarationStructure>> {
  readonly #options: { isAmbient: boolean; allowPrivateIdentifier?: boolean };
  readonly #multipleWriter: Printer<ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>>>;

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean; allowPrivateIdentifier?: boolean }) {
    super(factory);
    this.#options = options;
    this.#multipleWriter = this.#options.isAmbient ? new NewLineFormattingStructuresPrinter(this) : new BlankLineFormattingStructuresPrinter(this);
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<SetAccessorDeclarationStructure>> | undefined) {
    if (structures != null)
      this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<SetAccessorDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    if (structure.decorators != null && structure.decorators.length > 0)
      this.factory.forDecorator().printTexts(writer, structure.decorators);

    this.factory.forModifierableNode().printText(writer, structure);
    writer.write("set ");
    WriterUtils.writePropertyName(
      writer,
      structure.name,
      (this.#options.allowPrivateIdentifier ?? true) ? ALLOW_PRIVATE_IDENTIFIER_OPTIONS : DISALLOW_PRIVATE_IDENTIFIER_OPTIONS,
    );
    if (structure.typeParameters != null && structure.typeParameters.length > 0)
      this.factory.forTypeParameterDeclaration().printTextsWithBrackets(writer, structure.typeParameters);
    this.factory.forParameterDeclaration().printTextsWithParenthesis(writer, structure.parameters);
    if (structure.returnType != null)
      this.factory.forReturnTypedNode().printText(writer, structure);

    if (this.#options.isAmbient || structure.isAbstract)
      writer.write(";");
    else {
      const statements = structure.statements;
      if (statements == null || (Array.isArray(statements) && statements.length === 0))
        writer.spaceIfLastNot().inlineBlock();
      else {
        writer.spaceIfLastNot().inlineBlock(() => {
          this.factory.forStatementedNode(NON_AMBIENT_OPTIONS).printText(writer, structure);
        });
      }
    }
  }
}
