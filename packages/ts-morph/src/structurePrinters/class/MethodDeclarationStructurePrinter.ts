import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { MethodDeclarationOverloadStructure, MethodDeclarationStructure, OptionalKind } from "../../structures";
import { withStructureDefaults, WriterUtils } from "../../utils";
import { NodePrinter } from "../NodePrinter";

const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;
const ALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: true } as const;
const DISALLOW_PRIVATE_IDENTIFIER_OPTIONS = { allowPrivateIdentifier: false } as const;

export class MethodDeclarationStructurePrinter extends NodePrinter<OptionalKind<MethodDeclarationStructure>> {
  readonly #options: { isAmbient: boolean; allowPrivateIdentifier?: boolean };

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
    this.#printHeader(writer, name, structure);

    if (this.#options.isAmbient || structure.isAbstract)
      writer.write(";");
    else {
      const statements = structure.statements;
      if (statements == null || (Array.isArray(statements) && statements.length === 0))
        writer.spaceIfLastNot().inlineBlock();
      else {
        writer.spaceIfLastNot().inlineBlock(() => {
          this.factory.forStatementedNode(NON_AMBIENT_OPTIONS).printText(writer, structure);
        });
      }
    }
  }

  printOverload(writer: CodeBlockWriter, name: string, structure: OptionalKind<MethodDeclarationOverloadStructure>) {
    this.printLeadingTrivia(writer, structure);
    this.#printHeader(writer, name, structure);
    writer.write(";");
    this.printTrailingTrivia(writer, structure);
  }

  #printHeader(
    writer: CodeBlockWriter,
    name: string,
    structure: OptionalKind<MethodDeclarationOverloadStructure> | OptionalKind<MethodDeclarationStructure>,
  ) {
    if (structure.docs != null && structure.docs.length > 0)
      this.factory.forJSDoc().printDocs(writer, structure.docs);
    const decorators = (structure as MethodDeclarationStructure).decorators;
    if (decorators != null && decorators.length > 0)
      this.factory.forDecorator().printTexts(writer, decorators);

    this.factory.forModifierableNode().printText(writer, structure);
    writer.conditionalWrite(structure.isGenerator, "*");
    WriterUtils.writePropertyName(
      writer,
      name,
      (this.#options.allowPrivateIdentifier ?? true) ? ALLOW_PRIVATE_IDENTIFIER_OPTIONS : DISALLOW_PRIVATE_IDENTIFIER_OPTIONS,
    );
    writer.conditionalWrite(structure.hasQuestionToken, "?");
    if (structure.typeParameters != null && structure.typeParameters.length > 0)
      this.factory.forTypeParameterDeclaration().printTextsWithBrackets(writer, structure.typeParameters);
    this.factory.forParameterDeclaration().printTextsWithParenthesis(writer, structure.parameters);
    if (structure.returnType != null)
      this.factory.forReturnTypedNode().printText(writer, structure);
  }
}
