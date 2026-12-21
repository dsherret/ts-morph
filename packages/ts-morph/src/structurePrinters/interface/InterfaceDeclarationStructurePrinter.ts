import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { InterfaceDeclarationStructure, OptionalKind } from "../../structures";
import { BlankLineFormattingStructuresPrinter } from "../formatting";
import { getModifierPrefix, isSingleLineText } from "../helpers";
import { NodePrinter } from "../NodePrinter";

export class InterfaceDeclarationStructurePrinter extends NodePrinter<OptionalKind<InterfaceDeclarationStructure>> {
  readonly #multipleWriter = new BlankLineFormattingStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #typeParameterPrinter: ReturnType<StructurePrinterFactory["forTypeParameterDeclaration"]> | undefined;
  #typeElementMemberedPrinter: ReturnType<StructurePrinterFactory["forTypeElementMemberedNode"]> | undefined;

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<InterfaceDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<InterfaceDeclarationStructure>) {
    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);

    const prefix = getModifierPrefix(structure);
    if (structure.typeParameters != null && structure.typeParameters.length > 0) {
      writer.write(`${prefix}interface ${structure.name}`);
      (this.#typeParameterPrinter ??= this.factory.forTypeParameterDeclaration()).printTextsWithBrackets(writer, structure.typeParameters);
      writer.space();
    } else {
      writer.write(`${prefix}interface ${structure.name} `);
    }

    if (structure.extends != null) {
      const extendsText = this.#getExtendsText(writer, structure.extends);
      if (!StringUtils.isNullOrWhitespace(extendsText)) {
        if (isSingleLineText(extendsText))
          writer.write(`extends ${extendsText} `);
        else
          writer.hangingIndent(() => writer.write(`extends ${extendsText} `));
      }
    }

    writer.inlineBlock(() => {
      (this.#typeElementMemberedPrinter ??= this.factory.forTypeElementMemberedNode()).printText(writer, structure);
    });
  }

  #getExtendsText(writer: CodeBlockWriter, extendsClause: NonNullable<InterfaceDeclarationStructure["extends"]>): string {
    if (!(extendsClause instanceof Array))
      return this.getText(writer, extendsClause);
    if (extendsClause.length === 0)
      return "";
    if (extendsClause.length === 1)
      return this.getText(writer, extendsClause[0]);

    let result = this.getText(writer, extendsClause[0]);
    for (let i = 1; i < extendsClause.length; i++)
      result += `, ${this.getText(writer, extendsClause[i])}`;
    return result;
  }
}
