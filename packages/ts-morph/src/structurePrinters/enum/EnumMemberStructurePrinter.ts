import { CodeBlockWriter } from "../../codeBlockWriter";
import { EnumMemberStructure, OptionalKind } from "../../structures";
import { WriterFunction } from "../../types";
import { WriterUtils } from "../../utils";
import { CommaNewLineSeparatedStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

export class EnumMemberStructurePrinter extends NodePrinter<OptionalKind<EnumMemberStructure> | WriterFunction | string> {
  readonly #multipleWriter = new CommaNewLineSeparatedStructuresPrinter(this);

  printTexts(
    writer: CodeBlockWriter,
    structures: ReadonlyArray<OptionalKind<EnumMemberStructure> | WriterFunction | string> | WriterFunction | string | undefined,
  ) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<EnumMemberStructure> | WriterFunction | string) {
    if (structure instanceof Function) {
      structure(writer);
      return;
    } else if (typeof structure === "string") {
      writer.write(structure);
      return;
    }

    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    WriterUtils.writeEnumMemberName(writer, structure.name);

    if (typeof structure.value === "string") {
      const { value } = structure;
      writer.hangingIndent(() => writer.write(" = ").quote(value));
    } else if (typeof structure.value === "number")
      writer.write(` = ${structure.value}`);
    else if (structure.initializer != null)
      this.factory.forInitializerExpressionableNode().printText(writer, structure);
  }
}
