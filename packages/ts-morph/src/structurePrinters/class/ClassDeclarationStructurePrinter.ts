import { ArrayUtils, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { ClassDeclarationStructure, OptionalKind } from "../../structures";
import { BlankLineFormattingStructuresPrinter } from "../formatting";
import { getModifierPrefix } from "../helpers";
import { NodePrinter } from "../NodePrinter";
import { GetAndSetAccessorStructurePrinter } from "./GetAndSetAccessorStructurePrinter";

const AMBIENT_OPTIONS = { isAmbient: true } as const;
const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;

export class ClassDeclarationStructurePrinter extends NodePrinter<OptionalKind<ClassDeclarationStructure>> {
  readonly #options: { isAmbient: boolean };
  readonly #multipleWriter = new BlankLineFormattingStructuresPrinter(this);
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #decoratorPrinter: ReturnType<StructurePrinterFactory["forDecorator"]> | undefined;
  #typeParameterPrinter: ReturnType<StructurePrinterFactory["forTypeParameterDeclaration"]> | undefined;
  #indexSignaturePrinter: ReturnType<StructurePrinterFactory["forIndexSignatureDeclaration"]> | undefined;
  #propertyPrinter: ReturnType<StructurePrinterFactory["forPropertyDeclaration"]> | undefined;
  #staticBlockPrinter: ReturnType<StructurePrinterFactory["forClassStaticBlockDeclaration"]> | undefined;
  #ambientCtorPrinter: ReturnType<StructurePrinterFactory["forConstructorDeclaration"]> | undefined;
  #nonAmbientCtorPrinter: ReturnType<StructurePrinterFactory["forConstructorDeclaration"]> | undefined;
  #ambientMethodPrinter: ReturnType<StructurePrinterFactory["forMethodDeclaration"]> | undefined;
  #nonAmbientMethodPrinter: ReturnType<StructurePrinterFactory["forMethodDeclaration"]> | undefined;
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
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);
    if (structure.decorators != null && structure.decorators.length > 0)
      (this.#decoratorPrinter ??= this.factory.forDecorator()).printTexts(writer, structure.decorators);
    this.#printHeader(writer, structure);

    writer.inlineBlock(() => {
      if (!ArrayUtils.isNullOrEmpty(structure.indexSignatures))
        (this.#indexSignaturePrinter ??= this.factory.forIndexSignatureDeclaration()).printTexts(writer, structure.indexSignatures);
      if (!ArrayUtils.isNullOrEmpty(structure.properties)) {
        if (!writer.isAtStartOfFirstLineOfBlock())
          writer.newLine();
        (this.#propertyPrinter ??= this.factory.forPropertyDeclaration()).printTexts(writer, structure.properties);
      }
      this.#printStaticBlocks(writer, structure);
      this.#printCtors(writer, structure, isAmbient);
      this.#printGetAndSet(writer, structure, isAmbient);

      if (!ArrayUtils.isNullOrEmpty(structure.methods)) {
        this.#conditionalSeparator(writer, isAmbient);
        const methodPrinter = isAmbient
          ? (this.#ambientMethodPrinter ??= this.factory.forMethodDeclaration(AMBIENT_OPTIONS))
          : (this.#nonAmbientMethodPrinter ??= this.factory.forMethodDeclaration(NON_AMBIENT_OPTIONS));
        methodPrinter.printTexts(writer, structure.methods);
      }
    });
  }

  #printHeader(writer: CodeBlockWriter, structure: OptionalKind<ClassDeclarationStructure>) {
    let header = `${getModifierPrefix(structure)}class`;
    // can be null, ex. `export default class { ... }`
    if (!StringUtils.isNullOrWhitespace(structure.name))
      header += ` ${structure.name}`;
    if (structure.typeParameters != null && structure.typeParameters.length > 0) {
      writer.write(header);
      (this.#typeParameterPrinter ??= this.factory.forTypeParameterDeclaration()).printTextsWithBrackets(writer, structure.typeParameters);
      writer.space();
    } else {
      writer.write(`${header} `);
    }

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

    const ctorPrinter = isAmbient
      ? (this.#ambientCtorPrinter ??= this.factory.forConstructorDeclaration(AMBIENT_OPTIONS))
      : (this.#nonAmbientCtorPrinter ??= this.factory.forConstructorDeclaration(NON_AMBIENT_OPTIONS));
    for (let i = 0; i < structure.ctors.length; i++) {
      this.#conditionalSeparator(writer, isAmbient);
      ctorPrinter.printText(writer, structure.ctors[i]);
    }
  }

  #printStaticBlocks(writer: CodeBlockWriter, structure: OptionalKind<ClassDeclarationStructure>) {
    if (ArrayUtils.isNullOrEmpty(structure.staticBlocks))
      return;

    const staticBlockPrinter = this.#staticBlockPrinter ??= this.factory.forClassStaticBlockDeclaration();
    for (let i = 0; i < structure.staticBlocks.length; i++) {
      this.#conditionalSeparator(writer, /* is ambient */ false);
      staticBlockPrinter.printText(writer, structure.staticBlocks[i]);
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
