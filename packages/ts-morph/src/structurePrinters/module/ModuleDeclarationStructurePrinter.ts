import { errors, nameof, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { ModuleDeclarationKind } from "../../compiler";
import { StructurePrinterFactory } from "../../factories";
import { ModuleDeclarationStructure, OptionalKind } from "../../structures";
import { BlankLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";

const AMBIENT_OPTIONS = { isAmbient: true } as const;
const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;

export class ModuleDeclarationStructurePrinter extends NodePrinter<OptionalKind<ModuleDeclarationStructure>> {
  readonly #options: { isAmbient: boolean };
  readonly #blankLineFormattingWriter = new BlankLineFormattingStructuresPrinter(this);

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean }) {
    super(factory);
    this.#options = options;
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ModuleDeclarationStructure>> | undefined) {
    this.#blankLineFormattingWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ModuleDeclarationStructure>) {
    const isQuoted = StringUtils.isQuoted(structure.name.trim());
    if (isQuoted && structure.declarationKind === ModuleDeclarationKind.Namespace) {
      throw new errors.InvalidOperationError(
        `Cannot print a namespace with quotes for namespace with name ${structure.name}. `
          + `Use ModuleDeclarationKind.Module instead.`,
      );
    }

    const hasDeclareKeyword = isQuoted ? (structure.hasDeclareKeyword ?? true) : structure.hasDeclareKeyword;
    const declarationKind = isQuoted ? (structure.declarationKind ?? ModuleDeclarationKind.Module) : structure.declarationKind;

    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    this.factory.forModifierableNode().printText(
      writer,
      hasDeclareKeyword === structure.hasDeclareKeyword ? structure : { ...structure, hasDeclareKeyword },
    );
    if (declarationKind == null || declarationKind !== ModuleDeclarationKind.Global)
      writer.write(`${declarationKind || "namespace"} ${structure.name}`);
    else
      writer.write("global");

    if (
      hasDeclareKeyword && isQuoted
      && structure.hasOwnProperty(nameof(structure, "statements")) && structure.statements == null
    ) {
      writer.write(";");
    } else {
      writer.write(" ");
      const statements = structure.statements;
      if (statements == null || (Array.isArray(statements) && statements.length === 0))
        writer.inlineBlock();
      else {
        const statementedNodeOptions = (hasDeclareKeyword || this.#options.isAmbient) ? AMBIENT_OPTIONS : NON_AMBIENT_OPTIONS;
        writer.inlineBlock(() => {
          this.factory.forStatementedNode(statementedNodeOptions).printText(writer, structure);
        });
      }
    }
  }
}
