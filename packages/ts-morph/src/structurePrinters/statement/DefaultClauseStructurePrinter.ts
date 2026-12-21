import { CodeBlockWriter } from "../../codeBlockWriter";
import { DefaultClauseStructure, OptionalKind } from "../../structures";
import { NodePrinter } from "../NodePrinter";
import { printClauseStatements } from "./printClauseStatements";

export class DefaultClauseStructurePrinter extends NodePrinter<OptionalKind<DefaultClauseStructure>> {
  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<DefaultClauseStructure>> | undefined) {
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      if (i > 0)
        writer.newLineIfLastNot();
      this.printText(writer, structures[i]);
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<DefaultClauseStructure>) {
    writer.write("default:");
    printClauseStatements(writer, this.factory, structure);
  }
}
