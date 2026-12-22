import { ArrayUtils, errors, SyntaxKind, ts } from "@ts-morph/common";
import { FormattingKind, getNewInsertCode, getNodesToReturn, insertIntoParentTextRange, verifyAndGetIndex } from "../../../manipulation";
import { DecoratableNodeStructure, DecoratorStructure, OptionalKind } from "../../../structures";
import { Constructor } from "../../../types";
import { getNotFoundErrorMessageForNameOrFindFunction } from "../../../utils";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common";
import { Decorator } from "../decorator/Decorator";
import { ModifierableNode } from "./ModifierableNode";

export type DecoratableNodeExtensionType = Node<ts.Node> & ModifierableNode;

export interface DecoratableNode {
  /**
   * Gets a decorator or undefined if it doesn't exist.
   * @param name - Name of the parameter.
   */
  getDecorator(name: string): Decorator | undefined;
  /**
   * Gets a decorator or undefined if it doesn't exist.
   * @param findFunction - Function to use to find the parameter.
   */
  getDecorator(findFunction: (declaration: Decorator) => boolean): Decorator | undefined;
  /**
   * Gets a decorator or throws if it doesn't exist.
   * @param name - Name of the parameter.
   */
  getDecoratorOrThrow(name: string): Decorator;
  /**
   * Gets a decorator or throws if it doesn't exist.
   * @param findFunction - Function to use to find the parameter.
   */
  getDecoratorOrThrow(findFunction: (declaration: Decorator) => boolean): Decorator;
  /**
   * Gets all the decorators of the node.
   */
  getDecorators(): Decorator[];
  /**
   * Adds a decorator.
   * @param structure - Structure of the decorator.
   */
  addDecorator(structure: OptionalKind<DecoratorStructure>): Decorator;
  /**
   * Adds decorators.
   * @param structures - Structures of the decorators.
   */
  addDecorators(structures: ReadonlyArray<OptionalKind<DecoratorStructure>>): Decorator[];
  /**
   * Inserts a decorator.
   * @param index - Child index to insert at. Specify a negative index to insert from the reverse.
   * @param structure - Structure of the decorator.
   */
  insertDecorator(index: number, structure: OptionalKind<DecoratorStructure>): Decorator;
  /**
   * Insert decorators.
   * @param index - Child index to insert at.
   * @param structures - Structures to insert.
   */
  insertDecorators(index: number, structures: ReadonlyArray<OptionalKind<DecoratorStructure>>): Decorator[];
}

export function DecoratableNode<T extends Constructor<DecoratableNodeExtensionType>>(Base: T): Constructor<DecoratableNode> & T {
  return class extends Base implements DecoratableNode {
    getDecorator(nameOrFindFunction: string | ((declaration: Decorator) => boolean)): Decorator | undefined {
      const decorators = getCompilerNodeDecorators(this.compilerNode);
      if (decorators == null || decorators.length === 0)
        return undefined;

      if (typeof nameOrFindFunction === "string") {
        const sourceFile = this._sourceFile.compilerNode;
        for (let i = 0; i < decorators.length; i++) {
          if (getDecoratorName(decorators[i], sourceFile) === nameOrFindFunction)
            return this._getNodeFromCompilerNode(decorators[i]);
        }
        return undefined;
      }

      for (let i = 0; i < decorators.length; i++) {
        const decorator = this._getNodeFromCompilerNode(decorators[i]);
        if (nameOrFindFunction(decorator))
          return decorator;
      }
      return undefined;
    }

    getDecoratorOrThrow(nameOrFindFunction: string | ((declaration: Decorator) => boolean), message?: string | (() => string)): Decorator {
      const decorator = this.getDecorator(nameOrFindFunction);
      if (decorator != null)
        return decorator;
      throw new errors.InvalidOperationError(
        typeof message === "function" ? message() : (message ?? getNotFoundErrorMessageForNameOrFindFunction("decorator", nameOrFindFunction)),
        this,
      );
    }

    getDecorators(): Decorator[] {
      const decorators = getCompilerNodeDecorators(this.compilerNode);
      if (decorators == null || decorators.length === 0)
        return [];
      const compilerFactory = this._context.compilerFactory;
      const sourceFile = this._sourceFile;
      const result = new Array<Decorator>(decorators.length);
      for (let i = 0; i < decorators.length; i++)
        result[i] = compilerFactory.getNodeFromCompilerNode(decorators[i], sourceFile);
      return result;
    }

    addDecorator(structure: OptionalKind<DecoratorStructure>) {
      return this.insertDecorator(getCompilerNodeDecorators(this.compilerNode)?.length ?? 0, structure);
    }

    addDecorators(structures: ReadonlyArray<OptionalKind<DecoratorStructure>>) {
      return this.insertDecorators(getCompilerNodeDecorators(this.compilerNode)?.length ?? 0, structures);
    }

    insertDecorator(index: number, structure: OptionalKind<DecoratorStructure>) {
      return this.insertDecorators(index, [structure])[0];
    }

    insertDecorators(index: number, structures: ReadonlyArray<OptionalKind<DecoratorStructure>>) {
      if (ArrayUtils.isNullOrEmpty(structures))
        return [];

      const decoratorLines = getDecoratorLines(this, structures);
      const decorators = this.getDecorators();
      index = verifyAndGetIndex(index, decorators.length);
      const formattingKind = getDecoratorFormattingKind(this, decorators);
      const previousDecorator = decorators[index - 1];
      const decoratorCode = getNewInsertCode({
        structures,
        newCodes: decoratorLines,
        parent: this,
        indentationText: this.getIndentationText(),
        getSeparator: () => formattingKind,
        previousFormattingKind: previousDecorator == null ? FormattingKind.None : formattingKind,
        nextFormattingKind: previousDecorator == null ? formattingKind : FormattingKind.None,
      });

      insertIntoParentTextRange({
        parent: decorators[0]?.getParentSyntaxListOrThrow() ?? this.getModifiers()[0]?.getParentSyntaxListOrThrow() ?? this,
        insertPos: index === 0 ? (decorators[0] ?? this).getStart() : decorators[index - 1].getEnd(),
        newText: decoratorCode,
      });

      return getNodesToReturn(decorators, this.getDecorators(), index, false);
    }

    set(structure: Partial<DecoratableNodeStructure>) {
      callBaseSet(Base.prototype, this, structure);

      if (structure.decorators != null) {
        const existingDecorators = this.getDecorators();
        for (let i = 0; i < existingDecorators.length; i++)
          existingDecorators[i].remove();
        this.addDecorators(structure.decorators);
      }

      return this;
    }

    getStructure() {
      const compilerDecorators = getCompilerNodeDecorators(this.compilerNode);
      const decorators: DecoratorStructure[] = compilerDecorators == null || compilerDecorators.length === 0
        ? []
        : new Array(compilerDecorators.length);
      if (compilerDecorators != null) {
        for (let i = 0; i < compilerDecorators.length; i++)
          decorators[i] = this._getNodeFromCompilerNode(compilerDecorators[i]).getStructure();
      }
      return callBaseGetStructure<DecoratableNodeStructure>(Base.prototype, this, {
        decorators,
      });
    }
  };
}

function getCompilerNodeDecorators(node: ts.Node): readonly ts.Decorator[] | undefined {
  return ts.canHaveDecorators(node) ? ts.getDecorators(node) : undefined;
}

function getDecoratorName(decorator: ts.Decorator, sourceFile: ts.SourceFile) {
  let expr: ts.Expression = decorator.expression;
  while (ts.isParenthesizedExpression(expr))
    expr = expr.expression;
  if (ts.isCallExpression(expr))
    expr = expr.expression;
  const identifier: ts.Node = ts.isPropertyAccessExpression(expr) ? expr.name : expr;
  if (!ts.isIdentifier(identifier)) {
    const text = ts.isPrivateIdentifier(identifier)
      ? identifier.text
      : sourceFile.text.substring(identifier.getStart(sourceFile), identifier.end);
    throw new errors.NotImplementedError(
      `Expected the decorator expression '${text}' to be an identifier. `
        + `Please deal directly with 'getExpression()' on the decorator to handle more complex scenarios.`,
    );
  }
  return identifier.text;
}

function getDecoratorLines(node: Node, structures: ReadonlyArray<OptionalKind<DecoratorStructure>>) {
  const lines: string[] = [];
  for (const structure of structures) {
    // todo: temporary code... refactor this later
    const writer = node._getWriter();
    const structurePrinter = node._context.structurePrinterFactory.forDecorator();
    structurePrinter.printText(writer, structure);
    lines.push(writer.toString());
  }
  return lines;
}

function getDecoratorFormattingKind(parent: DecoratableNode & Node, currentDecorators: Node[]) {
  const sameLine = areDecoratorsOnSameLine(parent, currentDecorators);
  return sameLine ? FormattingKind.Space : FormattingKind.Newline;
}

function areDecoratorsOnSameLine(parent: DecoratableNode & Node, currentDecorators: Node[]) {
  if (currentDecorators.length === 1) {
    const previousNode = currentDecorators[0].getPreviousSibling();
    if (previousNode != null && previousNode.getStartLinePos() === currentDecorators[0].getStartLinePos())
      return true;
  }
  if (currentDecorators.length <= 1)
    return parent.getKind() === SyntaxKind.Parameter;

  const startLinePos = currentDecorators[0].getStartLinePos();
  for (let i = 1; i < currentDecorators.length; i++) {
    if (currentDecorators[i].getStartLinePos() !== startLinePos)
      return false;
  }

  return true;
}
