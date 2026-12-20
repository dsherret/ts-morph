import { CodeBlockWriter } from "../../codeBlockWriter";
import { GetAccessorDeclarationStructure, OptionalKind, SetAccessorDeclarationStructure } from "../../structures";
import { GetAccessorDeclarationStructurePrinter } from "./GetAccessorDeclarationStructurePrinter";
import { SetAccessorDeclarationStructurePrinter } from "./SetAccessorDeclarationStructurePrinter";

export class GetAndSetAccessorStructurePrinter {
  #getAccessorPrinter: GetAccessorDeclarationStructurePrinter;
  #setAccessorPrinter: SetAccessorDeclarationStructurePrinter;

  constructor(getAccessorPrinter: GetAccessorDeclarationStructurePrinter, setAccessorPrinter: SetAccessorDeclarationStructurePrinter) {
    this.#getAccessorPrinter = getAccessorPrinter;
    this.#setAccessorPrinter = setAccessorPrinter;
  }

  printGetAndSet(
    writer: CodeBlockWriter,
    getAccessors: OptionalKind<GetAccessorDeclarationStructure>[] | undefined,
    setAccessors: OptionalKind<SetAccessorDeclarationStructure>[] | undefined,
    isAmbient: boolean,
    separator?: () => void,
  ) {
    getAccessors = [...getAccessors ?? []];
    setAccessors = [...setAccessors ?? []];
    const writeSeparator = separator ?? (() => this.#conditionalSeparator(writer, isAmbient));

    for (const getAccessor of getAccessors) {
      writeSeparator();
      this.#getAccessorPrinter.printText(writer, getAccessor);

      // write the corresponding set accessor beside the get accessor
      const setAccessorIndex = setAccessors.findIndex(item => item.name === getAccessor.name);
      if (setAccessorIndex >= 0) {
        writeSeparator();
        this.#setAccessorPrinter.printText(writer, setAccessors[setAccessorIndex]);
        setAccessors.splice(setAccessorIndex, 1);
      }
    }

    for (const setAccessor of setAccessors) {
      writeSeparator();
      this.#setAccessorPrinter.printText(writer, setAccessor);
    }
  }

  #conditionalSeparator(writer: CodeBlockWriter, isAmbient: boolean) {
    if (writer.isAtStartOfFirstLineOfBlock())
      return;

    if (isAmbient)
      writer.newLine();
    else
      writer.blankLine();
  }
}
