import { ArrayUtils, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ClassDeclarationStructure, OptionalKind } from "../../structures";
import { BlankLineFormattingStructuresPrinter } from "../formatting";
import { NodePrinter } from "../NodePrinter";
import { GetAndSetAccessorStructurePrinter } from "./GetAndSetAccessorStructurePrinter";

const AMBIENT_OPTIONS = { isAmbient: true } as const;
const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;

export class ClassDeclarationStructurePrinter extends NodePrinter<OptionalKind<ClassDeclarationStructure>> {
  readonly #options: { isAmbient: boolean };
  readonly #multipleWriter = new BlankLineFormattingStructuresPrinter(this);
  #ambientGetAndSetPrinter: GetAndSetAccessorStructurePrinter | undefined;
  #nonAmbientGetAndSetPrinter: GetAndSetAccessorStructurePrinter | undefined;

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean }) {
    super(factory);
    this.#options = options;
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<ClassDeclarationStructure>> | undefined) {
    this.#multipleWriter.printText(writer, structures);
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<ClassDeclarationStructure>) {
    const isAmbient = Boolean(structure.hasDeclareKeyword || this.#options.isAmbient);
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    if (structure.decorators != null && structure.decorators.length > 0)
      this.factory.forDecorator().printTexts(writer, structure.decorators);
    this.#printHeader(writer, structure);

    writer.inlineBlock(() => {
      if (!ArrayUtils.isNullOrEmpty(structure.indexSignatures))
        this.factory.forIndexSignatureDeclaration().printTexts(writer, structure.indexSignatures);
      if (!ArrayUtils.isNullOrEmpty(structure.properties)) {
        if (!writer.isAtStartOfFirstLineOfBlock())
          writer.newLine();
        this.factory.forPropertyDeclaration().printTexts(writer, structure.properties);
      }
      this.#printStaticBlocks(writer, structure);
      this.#printCtors(writer, structure, isAmbient);
      this.#printGetAndSet(writer, structure, isAmbient);

      if (!ArrayUtils.isNullOrEmpty(structure.methods)) {
        this.#conditionalSeparator(writer, isAmbient);
        this.factory.forMethodDeclaration(isAmbient ? AMBIENT_OPTIONS : NON_AMBIENT_OPTIONS).printTexts(writer, structure.methods);
      }
    });
  }

  #printHeader(writer: CodeBlockWriter, structure: OptionalKind<ClassDeclarationStructure>) {
    this.factory.forModifierableNode().printText(writer, structure);
    writer.write("class");
    // can be null, ex. `export default class { ... }`
    if (!StringUtils.isNullOrWhitespace(structure.name))
      writer.space().write(structure.name);
    if (structure.typeParameters != null && structure.typeParameters.length > 0)
      this.factory.forTypeParameterDeclaration().printTextsWithBrackets(writer, structure.typeParameters);
    writer.space();

    if (structure.extends != null || structure.implements != null) {
      writer.hangingIndent(() => {
        if (structure.extends != null) {
          const extendsText = this.getText(writer, structure.extends);
          if (!StringUtils.isNullOrWhitespace(extendsText))
            writer.write(`extends ${extendsText} `);
        }

        if (structure.implements != null) {
          const implementsText = this.#getImplementsText(writer, structure.implements);
          if (!StringUtils.isNullOrWhitespace(implementsText))
            writer.write(`implements ${implementsText} `);
        }
      });
    }
  }

  #getImplementsText(writer: CodeBlockWriter, implementsClause: NonNullable<ClassDeclarationStructure["implements"]>): string {
    if (!(implementsClause instanceof Array))
      return this.getText(writer, implementsClause);
    if (implementsClause.length === 0)
      return "";
    if (implementsClause.length === 1)
      return this.getText(writer, implementsClause[0]);

    let result = this.getText(writer, implementsClause[0]);
    for (let i = 1; i < implementsClause.length; i++)
      result += `, ${this.getText(writer, implementsClause[i])}`;
    return result;
  }

  #printCtors(writer: CodeBlockWriter, structure: OptionalKind<ClassDeclarationStructure>, isAmbient: boolean) {
    if (ArrayUtils.isNullOrEmpty(structure.ctors))
      return;

    const ctorPrinter = this.factory.forConstructorDeclaration(isAmbient ? AMBIENT_OPTIONS : NON_AMBIENT_OPTIONS);
    for (const ctor of structure.ctors) {
      this.#conditionalSeparator(writer, isAmbient);
      ctorPrinter.printText(writer, ctor);
    }
  }

  #printStaticBlocks(writer: CodeBlockWriter, structure: OptionalKind<ClassDeclarationStructure>) {
    if (ArrayUtils.isNullOrEmpty(structure.staticBlocks))
      return;

    const staticBlockPrinter = this.factory.forClassStaticBlockDeclaration();
    for (const block of structure.staticBlocks) {
      this.#conditionalSeparator(writer, /* is ambient */ false);
      staticBlockPrinter.printText(writer, block);
    }
  }

  #printGetAndSet(writer: CodeBlockWriter, structure: OptionalKind<ClassDeclarationStructure>, isAmbient: boolean) {
    if (ArrayUtils.isNullOrEmpty(structure.getAccessors) && ArrayUtils.isNullOrEmpty(structure.setAccessors))
      return;

    const combinedPrinter = this.#getOrCreateGetAndSetPrinter(isAmbient);
    combinedPrinter.printGetAndSet(writer, structure.getAccessors, structure.setAccessors, isAmbient);
  }

  #getOrCreateGetAndSetPrinter(isAmbient: boolean) {
    if (isAmbient) {
      return this.#ambientGetAndSetPrinter ??= new GetAndSetAccessorStructurePrinter(
        this.factory.forGetAccessorDeclaration(AMBIENT_OPTIONS),
        this.factory.forSetAccessorDeclaration(AMBIENT_OPTIONS),
      );
    }
    return this.#nonAmbientGetAndSetPrinter ??= new GetAndSetAccessorStructurePrinter(
      this.factory.forGetAccessorDeclaration(NON_AMBIENT_OPTIONS),
      this.factory.forSetAccessorDeclaration(NON_AMBIENT_OPTIONS),
    );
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
