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
    const hasGetters = getAccessors != null && getAccessors.length > 0;
    const hasSetters = setAccessors != null && setAccessors.length > 0;
    if (!hasGetters && !hasSetters)
      return;

    if (!hasGetters) {
      for (let i = 0; i < setAccessors!.length; i++) {
        if (separator != null)
          separator();
        else
          this.#conditionalSeparator(writer, isAmbient);
        this.#setAccessorPrinter.printText(writer, setAccessors![i]);
      }
      return;
    }

    if (!hasSetters) {
      for (let i = 0; i < getAccessors!.length; i++) {
        if (separator != null)
          separator();
        else
          this.#conditionalSeparator(writer, isAmbient);
        this.#getAccessorPrinter.printText(writer, getAccessors![i]);
      }
      return;
    }

    const remainingSetAccessors = setAccessors!.slice();
    for (let i = 0; i < getAccessors!.length; i++) {
      const getAccessor = getAccessors![i];
      if (separator != null)
        separator();
      else
        this.#conditionalSeparator(writer, isAmbient);
      this.#getAccessorPrinter.printText(writer, getAccessor);

      // write the corresponding set accessor beside the get accessor
      let setAccessorIndex = -1;
      for (let j = 0; j < remainingSetAccessors.length; j++) {
        if (remainingSetAccessors[j].name === getAccessor.name) {
          setAccessorIndex = j;
          break;
        }
      }
      if (setAccessorIndex >= 0) {
        if (separator != null)
          separator();
        else
          this.#conditionalSeparator(writer, isAmbient);
        this.#setAccessorPrinter.printText(writer, remainingSetAccessors[setAccessorIndex]);
        remainingSetAccessors.splice(setAccessorIndex, 1);
      }
    }

    for (let i = 0; i < remainingSetAccessors.length; i++) {
      if (separator != null)
        separator();
      else
        this.#conditionalSeparator(writer, isAmbient);
      this.#setAccessorPrinter.printText(writer, remainingSetAccessors[i]);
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
