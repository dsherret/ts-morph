import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ClassStaticBlockDeclarationStructure, OptionalKind } from "../../structures";
import { NodePrinter } from "../NodePrinter";

const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;

export class ClassStaticBlockDeclarationStructurePrinter extends NodePrinter<OptionalKind<ClassStaticBlockDeclarationStructure>> {
  constructor(factory: StructurePrinterFactory) {
    super(factory);
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ClassStaticBlockDeclarationStructure>> | undefined) {
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      if (i > 0)
        writer.blankLine();
      this.printText(writer, structures[i]);
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ClassStaticBlockDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    writer.write("static");
    const statements = structure.statements;
    if (statements == null || (Array.isArray(statements) && statements.length === 0))
      writer.space().inlineBlock();
    else {
      writer.space().inlineBlock(() => {
        this.factory.forStatementedNode(NON_AMBIENT_OPTIONS).printText(writer, structure);
      });
    }
  }
}
