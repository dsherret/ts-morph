import { ArrayUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { TypeElementMemberedNodeStructure } from "../../structures";
import { GetAndSetAccessorStructurePrinter } from "../class/GetAndSetAccessorStructurePrinter";
import { Printer } from "../Printer";

const AMBIENT_NO_PRIVATE_ID_OPTIONS = { isAmbient: true, allowPrivateIdentifier: false } as const;

export class TypeElementMemberedNodeStructurePrinter extends Printer<TypeElementMemberedNodeStructure> {
  readonly #factory: StructurePrinterFactory;
  #callSignaturePrinter: ReturnType<StructurePrinterFactory["forCallSignatureDeclaration"]> | undefined;
  #constructSignaturePrinter: ReturnType<StructurePrinterFactory["forConstructSignatureDeclaration"]> | undefined;
  #indexSignaturePrinter: ReturnType<StructurePrinterFactory["forIndexSignatureDeclaration"]> | undefined;
  #propertySignaturePrinter: ReturnType<StructurePrinterFactory["forPropertySignature"]> | undefined;
  #methodSignaturePrinter: ReturnType<StructurePrinterFactory["forMethodSignature"]> | undefined;
  #getAndSetPrinter: GetAndSetAccessorStructurePrinter | undefined;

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
    if (!ArrayUtils.isNullOrEmpty(structure.callSignatures))
      (this.#callSignaturePrinter ??= this.#factory.forCallSignatureDeclaration()).printTexts(writer, structure.callSignatures);

    if (!ArrayUtils.isNullOrEmpty(structure.constructSignatures)) {
      this.#conditionalSeparator(writer);
      (this.#constructSignaturePrinter ??= this.#factory.forConstructSignatureDeclaration()).printTexts(writer, structure.constructSignatures);
    }

    if (!ArrayUtils.isNullOrEmpty(structure.indexSignatures)) {
      this.#conditionalSeparator(writer);
      (this.#indexSignaturePrinter ??= this.#factory.forIndexSignatureDeclaration()).printTexts(writer, structure.indexSignatures);
    }

    this.#printGetAndSet(writer, structure);

    if (!ArrayUtils.isNullOrEmpty(structure.properties)) {
      this.#conditionalSeparator(writer);
      (this.#propertySignaturePrinter ??= this.#factory.forPropertySignature()).printTexts(writer, structure.properties);
    }

    if (!ArrayUtils.isNullOrEmpty(structure.methods)) {
      this.#conditionalSeparator(writer);
      (this.#methodSignaturePrinter ??= this.#factory.forMethodSignature()).printTexts(writer, structure.methods);
    }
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
    const printItems = <T>(printer: Printer<T>, structures: ReadonlyArray<T>) => {
      for (let i = 0; i < structures.length; i++) {
        writeSeparator();
        printer.printText(writer, structures[i]);
      }
    };

    if (!ArrayUtils.isNullOrEmpty(structure.callSignatures))
      printItems(this.#callSignaturePrinter ??= this.#factory.forCallSignatureDeclaration(), structure.callSignatures);
    if (!ArrayUtils.isNullOrEmpty(structure.constructSignatures))
      printItems(this.#constructSignaturePrinter ??= this.#factory.forConstructSignatureDeclaration(), structure.constructSignatures);
    if (!ArrayUtils.isNullOrEmpty(structure.indexSignatures))
      printItems(this.#indexSignaturePrinter ??= this.#factory.forIndexSignatureDeclaration(), structure.indexSignatures);
    this.#printGetAndSet(writer, structure, writeSeparator);
    if (!ArrayUtils.isNullOrEmpty(structure.properties))
      printItems(this.#propertySignaturePrinter ??= this.#factory.forPropertySignature(), structure.properties);
    if (!ArrayUtils.isNullOrEmpty(structure.methods))
      printItems(this.#methodSignaturePrinter ??= this.#factory.forMethodSignature(), structure.methods);
  }

  #printGetAndSet(writer: CodeBlockWriter, structure: TypeElementMemberedNodeStructure, separator?: () => void) {
    if (ArrayUtils.isNullOrEmpty(structure.getAccessors) && ArrayUtils.isNullOrEmpty(structure.setAccessors))
      return;

    const combinedPrinter = this.#getAndSetPrinter ??= new GetAndSetAccessorStructurePrinter(
      this.#factory.forGetAccessorDeclaration(AMBIENT_NO_PRIVATE_ID_OPTIONS),
      this.#factory.forSetAccessorDeclaration(AMBIENT_NO_PRIVATE_ID_OPTIONS),
    );
    combinedPrinter.printGetAndSet(writer, structure.getAccessors, structure.setAccessors, /* isAmbient */ true, separator);
  }

  #conditionalSeparator(writer: CodeBlockWriter) {
    if (!writer.isAtStartOfFirstLineOfBlock())
      writer.newLine();
  }
}
