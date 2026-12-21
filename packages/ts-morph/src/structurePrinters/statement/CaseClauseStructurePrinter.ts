import { CodeBlockWriter } from "../../codeBlockWriter";
import { CaseClauseStructure, OptionalKind } from "../../structures";
import { printTextFromStringOrWriter } from "../../utils";
import { NodePrinter } from "../NodePrinter";
import { printClauseStatements } from "./printClauseStatements";

export class CaseClauseStructurePrinter extends NodePrinter<OptionalKind<CaseClauseStructure>> {
  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<CaseClauseStructure>> | undefined) {
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      if (i > 0)
        writer.newLineIfLastNot();
      this.printText(writer, structures[i]);
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<CaseClauseStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.hangingIndent(() => {
      writer.write("case ");
      printTextFromStringOrWriter(writer, structure.expression);
      writer.write(":");
    });
    printClauseStatements(writer, this.factory, structure);
  }
}
