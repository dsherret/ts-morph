import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { MethodDeclarationOverloadStructure, MethodDeclarationStructure, OptionalKind } from "../../structures";
import { isAsciiIdentifier, withStructureDefaults, WriterUtils } from "../../utils";
import { getModifierPrefix, isSingleLineText, tryFormatSimpleParameters } from "../helpers";
import { NodePrinter } from "../NodePrinter";

const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;
const ALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: true } as const;
const DISALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: false } as const;

export class MethodDeclarationStructurePrinter extends NodePrinter<OptionalKind<MethodDeclarationStructure>> {
  readonly #options: { isAmbient: boolean; allowPrivateIdentifier?: boolean };
  #jsDocPrinter: ReturnType<StructurePrinterFactory["forJSDoc"]> | undefined;
  #decoratorPrinter: ReturnType<StructurePrinterFactory["forDecorator"]> | undefined;
  #modifierPrinter: ReturnType<StructurePrinterFactory["forModifierableNode"]> | undefined;
  #typeParameterPrinter: ReturnType<StructurePrinterFactory["forTypeParameterDeclaration"]> | undefined;
  #parameterPrinter: ReturnType<StructurePrinterFactory["forParameterDeclaration"]> | undefined;
  #returnTypedPrinter: ReturnType<StructurePrinterFactory["forReturnTypedNode"]> | undefined;
  #statementedPrinter: ReturnType<StructurePrinterFactory["forStatementedNode"]> | undefined;

  constructor(factory: StructurePrinterFactory, options: { isAmbient: boolean; allowPrivateIdentifier?: boolean }) {
    super(factory);
    this.#options = options;
  }

  printTexts(writer: CodeBlockWriter, structures: ReadonlyArray<OptionalKind<MethodDeclarationStructure>> | undefined) {
    if (structures == null)
      return;

    for (let i = 0; i < structures.length; i++) {
      if (i > 0) {
        if (this.#options.isAmbient)
          writer.newLine();
        else
          writer.blankLine();
      }
      this.printText(writer, structures[i]);
    }
  }

  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<MethodDeclarationStructure>) {
    // read once because the name may be a getter that returns different values
    const name = structure.name;
    const overloads = structure.overloads;
    if (overloads != null && overloads.length > 0) {
      // all the overloads need to have the same scope as the implementation
      const defaults = {
        scope: structure.scope,
        isStatic: structure.isStatic, // allow people to do stupid things
        isAbstract: structure.isAbstract,
        hasQuestionToken: structure.hasQuestionToken,
      };
      for (let i = 0; i < overloads.length; i++) {
        this.printOverload(writer, name, withStructureDefaults(overloads[i], defaults));
        writer.newLine();
      }
    }
    const isAmbientOrAbstract = this.#options.isAmbient || structure.isAbstract;
    const headerSuffix = isAmbientOrAbstract ? ";" : " ";
    const wroteSuffix = this.#printHeader(writer, name, structure, headerSuffix);

    if (isAmbientOrAbstract) {
      if (!wroteSuffix)
        writer.write(";");
    } else {
      const statements = structure.statements;
      if (statements == null || (Array.isArray(statements) && statements.length === 0)) {
        if (!wroteSuffix)
          writer.spaceIfLastNot();
        writer.inlineBlock();
      } else if (typeof statements === "string") {
        if (!wroteSuffix)
          writer.spaceIfLastNot();
        writer.inlineBlock(() => {
          writer.write(statements);
        });
      } else {
        if (!wroteSuffix)
          writer.spaceIfLastNot();
        writer.inlineBlock(() => {
          (this.#statementedPrinter ??= this.factory.forStatementedNode(NON_AMBIENT_OPTIONS)).printText(writer, structure);
        });
      }
    }
  }

  printOverload(writer: CodeBlockWriter, name: string, structure: OptionalKind<MethodDeclarationOverloadStructure>) {
    this.printLeadingTrivia(writer, structure);
    if (!this.#printHeader(writer, name, structure, ";"))
      writer.write(";");
    this.printTrailingTrivia(writer, structure);
  }

  #printHeader(
    writer: CodeBlockWriter,
    name: string,
    structure: OptionalKind<MethodDeclarationOverloadStructure> | OptionalKind<MethodDeclarationStructure>,
    suffix: string,
  ): boolean {
    if (structure.docs != null && structure.docs.length > 0)
      (this.#jsDocPrinter ??= this.factory.forJSDoc()).printDocs(writer, structure.docs);
    const decorators = (structure as MethodDeclarationStructure).decorators;
    if (decorators != null && decorators.length > 0)
      (this.#decoratorPrinter ??= this.factory.forDecorator()).printTexts(writer, decorators);

    const hasTypeParameters = structure.typeParameters != null && structure.typeParameters.length > 0;
    const returnType = structure.returnType;
    if (
      !hasTypeParameters
      && !writer.isInComment()
      && isAsciiIdentifier(name)
      && (returnType == null || (typeof returnType === "string" && isSingleLineText(returnType)))
    ) {
      const paramsText = structure.parameters == null || structure.parameters.length === 0
        ? ""
        : tryFormatSimpleParameters(structure.parameters);
      if (paramsText != null) {
        let header = getModifierPrefix(structure);
        if (structure.isGenerator)
          header += "*";
        header += name;
        if (structure.hasQuestionToken)
          header += "?";
        header += `(${paramsText})`;
        if (returnType != null && !StringUtils.isNullOrWhitespace(returnType))
          header += `: ${returnType}`;
        writer.write(suffix === " " && header.charCodeAt(header.length - 1) === 32 ? header : header + suffix);
        return true;
      }
    }

    (this.#modifierPrinter ??= this.factory.forModifierableNode()).printText(writer, structure);
    if (structure.isGenerator)
      writer.write("*");
    WriterUtils.writePropertyName(
      writer,
      name,
      (this.#options.allowPrivateIdentifier ?? true) ? ALLOW_PRIVATE_IDENTIFIER_OPTIONS : DISALLOW_PRIVATE_IDENTIFIER_OPTIONS,
    );
    if (structure.hasQuestionToken)
      writer.write("?");
    if (hasTypeParameters)
      (this.#typeParameterPrinter ??= this.factory.forTypeParameterDeclaration()).printTextsWithBrackets(writer, structure.typeParameters);
    (this.#parameterPrinter ??= this.factory.forParameterDeclaration()).printTextsWithParenthesis(writer, structure.parameters);
    if (returnType != null)
      (this.#returnTypedPrinter ??= this.factory.forReturnTypedNode()).printText(writer, structure);
    return false;
  }
}
