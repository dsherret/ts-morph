import { ArrayUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { TypeElementMemberedNodeStructure } from "../../structures";
import { GetAndSetAccessorStructurePrinter } from "../class/GetAndSetAccessorStructurePrinter";
import { Printer } from "../Printer";

export class TypeElementMemberedNodeStructurePrinter extends Printer<TypeElementMemberedNodeStructure> {
  readonly #factory: StructurePrinterFactory;

  constructor(factory: StructurePrinterFactory) {
    super();
    this.#factory = factory;
  }

  printText(writer: CodeBlockWriter, structure: TypeElementMemberedNodeStructure, options?: { useNewLines?: boolean }) {
    if (options?.useNewLines ?? true)
      this.#printMultiLine(writer, structure);
    else
      this.#printSingleLine(writer, structure);
  }

  #printMultiLine(writer: CodeBlockWriter, structure: TypeElementMemberedNodeStructure) {
    this.#factory.forCallSignatureDeclaration().printTexts(writer, structure.callSignatures);

    this.#conditionalSeparator(writer, structure.constructSignatures);
    this.#factory.forConstructSignatureDeclaration().printTexts(writer, structure.constructSignatures);

    this.#conditionalSeparator(writer, structure.indexSignatures);
    this.#factory.forIndexSignatureDeclaration().printTexts(writer, structure.indexSignatures);

    this.#printGetAndSet(writer, structure);

    this.#conditionalSeparator(writer, structure.properties);
    this.#factory.forPropertySignature().printTexts(writer, structure.properties);

    this.#conditionalSeparator(writer, structure.methods);
    this.#factory.forMethodSignature().printTexts(writer, structure.methods);
  }

  #printSingleLine(writer: CodeBlockWriter, structure: TypeElementMemberedNodeStructure) {
    let hasWritten = false;
    const writeSeparator = () => {
      if (!hasWritten) {
        hasWritten = true;
        return;
      }

      writer.closeComment();
      if (!writer.isLastNewLine())
        writer.spaceIfLastNot();
    };
    const printItems = <T>(printer: Printer<T>, structures: ReadonlyArray<T> | undefined) => {
      if (structures == null)
        return;

      for (const item of structures) {
        writeSeparator();
        printer.printText(writer, item);
      }
    };

    printItems(this.#factory.forCallSignatureDeclaration(), structure.callSignatures);
    printItems(this.#factory.forConstructSignatureDeclaration(), structure.constructSignatures);
    printItems(this.#factory.forIndexSignatureDeclaration(), structure.indexSignatures);
    this.#printGetAndSet(writer, structure, writeSeparator);
    printItems(this.#factory.forPropertySignature(), structure.properties);
    printItems(this.#factory.forMethodSignature(), structure.methods);
  }

  #printGetAndSet(writer: CodeBlockWriter, structure: TypeElementMemberedNodeStructure, separator?: () => void) {
    if (structure.getAccessors == null && structure.setAccessors == null)
      return;

    const getAccessorWriter = this.#factory.forGetAccessorDeclaration({ isAmbient: true, allowPrivateIdentifier: false });
    const setAccessorWriter = this.#factory.forSetAccessorDeclaration({ isAmbient: true, allowPrivateIdentifier: false });

    const combinedPrinter = new GetAndSetAccessorStructurePrinter(getAccessorWriter, setAccessorWriter);
    combinedPrinter.printGetAndSet(writer, structure.getAccessors, structure.setAccessors, /* isAmbient */ true, separator);
  }

  #conditionalSeparator(writer: CodeBlockWriter, structures: ReadonlyArray<any> | undefined) {
    if (!ArrayUtils.isNullOrEmpty(structures) && !writer.isAtStartOfFirstLineOfBlock())
      writer.newLine();
  }
}
