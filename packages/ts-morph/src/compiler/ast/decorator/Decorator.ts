import { errors, SyntaxKind, ts } from "@ts-morph/common";
import { FormattingKind, insertIntoParentTextRange, removeChildren, removeChildrenWithFormattingFromCollapsibleSyntaxList } from "../../../manipulation";
import { DecoratorSpecificStructure, DecoratorStructure, StructureKind } from "../../../structures";
import { WriterFunction } from "../../../types";
import { callBaseGetStructure } from "../callBaseGetStructure";
import { callBaseSet } from "../callBaseSet";
import { Node } from "../common/Node";
import { CallExpression, Expression, LeftHandSideExpressionedNode } from "../expression";
import { getCompilerNodeText } from "../name/helpers/compilerNodeNameHelpers";
import { TypeNode } from "../type";

export const DecoratorBase = LeftHandSideExpressionedNode(Node);
export class Decorator extends DecoratorBase<ts.Decorator> {
  /**
   * Gets the decorator name.
   */
  getName() {
    const innerExpr = this.#getInnerCompilerExpression();
    const targetExpr = ts.isCallExpression(innerExpr) ? innerExpr.expression : innerExpr;
    const nameExpr = ts.isPropertyAccessExpression(targetExpr) ? targetExpr.name : targetExpr;
    if (!ts.isIdentifier(nameExpr)) {
      throw new errors.NotImplementedError(
        `Expected the decorator expression '${getCompilerNodeText(nameExpr, this._sourceFile.compilerNode)}' to be an identifier. `
          + `Please deal directly with 'getExpression()' on the decorator to handle more complex scenarios.`,
      );
    }
    return nameExpr.text;
  }

  /**
   * Gets the name node of the decorator.
   */
  getNameNode() {
    const innerExpr = this.#getInnerCompilerExpression();
    const targetExpr = ts.isCallExpression(innerExpr) ? innerExpr.expression : innerExpr;
    const nameExpr = ts.isPropertyAccessExpression(targetExpr) ? targetExpr.name : targetExpr;
    if (!ts.isIdentifier(nameExpr)) {
      throw new errors.NotImplementedError(
        `Expected the decorator expression '${getCompilerNodeText(nameExpr, this._sourceFile.compilerNode)}' to be an identifier. `
          + `Please deal directly with 'getExpression()' on the decorator to handle more complex scenarios.`,
      );
    }
    return this._getNodeFromCompilerNode(nameExpr);
  }

  /**
   * Gets the full decorator name.
   */
  getFullName() {
    const sourceFile = this._sourceFile.compilerNode;
    const innerExpr = this.#getInnerCompilerExpression();
    if (ts.isCallExpression(innerExpr))
      return getCompilerNodeText(innerExpr.expression, sourceFile);

    return getCompilerNodeText(this.compilerNode.expression, sourceFile);
  }

  /**
   * Gets if the decorator is a decorator factory.
   */
  isDecoratorFactory() {
    return ts.isCallExpression(this.#getInnerCompilerExpression());
  }

  /**
   * Set if this decorator is a decorator factory.
   * @param isDecoratorFactory - If it should be a decorator factory or not.
   */
  setIsDecoratorFactory(isDecoratorFactory: boolean) {
    if (this.isDecoratorFactory() === isDecoratorFactory)
      return this;

    if (isDecoratorFactory) {
      const expression = this._getInnerExpression();
      const expressionText = expression.getText();
      insertIntoParentTextRange({
        parent: this,
        insertPos: expression.getStart(),
        newText: `${expressionText}()`,
        replacing: {
          textLength: expressionText.length,
        },
        customMappings: newParent => {
          // the expression will move into the call expression
          return [{ currentNode: expression, newNode: ((newParent as ts.Decorator).expression as ts.CallExpression).expression }];
        },
      });
    } else {
      const callExpression = this.getCallExpressionOrThrow();
      const expression = callExpression.getExpression();
      const expressionText = expression.getText();

      insertIntoParentTextRange({
        parent: this,
        insertPos: callExpression.getStart(),
        newText: `${expressionText}`,
        replacing: {
          textLength: callExpression.getWidth(),
        },
        customMappings: newParent => {
          // the expression will move out of the call expression
          return [{ currentNode: expression, newNode: (newParent as ts.Decorator).expression }];
        },
      });
    }

    return this;
  }

  /**
   * Gets the call expression if a decorator factory, or throws.
   */
  getCallExpressionOrThrow(message?: string | (() => string)): CallExpression {
    return errors.throwIfNullOrUndefined(this.getCallExpression(), message ?? "Expected to find a call expression.", this);
  }

  /**
   * Gets the call expression if a decorator factory.
   */
  getCallExpression(): CallExpression | undefined {
    const expression = this.#getInnerCompilerExpression();
    return ts.isCallExpression(expression) ? this._getNodeFromCompilerNode(expression) : undefined;
  }

  /**
   * Gets the decorator's arguments from its call expression.
   */
  getArguments(): Node[] {
    const expression = this.#getInnerCompilerExpression();
    return ts.isCallExpression(expression) ? expression.arguments.map(a => this._getNodeFromCompilerNode(a)) : [];
  }

  /**
   * Gets the decorator's type arguments from its call expression.
   */
  getTypeArguments(): TypeNode[] {
    const expression = this.#getInnerCompilerExpression();
    return ts.isCallExpression(expression) && expression.typeArguments != null
      ? expression.typeArguments.map(a => this._getNodeFromCompilerNode(a))
      : [];
  }

  /**
   * Adds a type argument.
   * @param argumentTexts - Argument text.
   */
  addTypeArgument(argumentText: string) {
    return this.getCallExpressionOrThrow().addTypeArgument(argumentText);
  }

  /**
   * Adds type arguments.
   * @param argumentTexts - Argument texts.
   */
  addTypeArguments(argumentTexts: ReadonlyArray<string>) {
    return this.getCallExpressionOrThrow().addTypeArguments(argumentTexts);
  }

  /**
   * Inserts a type argument.
   * @param index - Child index to insert at.
   * @param argumentTexts - Argument text.
   */
  insertTypeArgument(index: number, argumentText: string) {
    return this.getCallExpressionOrThrow().insertTypeArgument(index, argumentText);
  }

  /**
   * Inserts type arguments.
   * @param index - Child index to insert at.
   * @param argumentTexts - Argument texts.
   */
  insertTypeArguments(index: number, argumentTexts: ReadonlyArray<string>) {
    return this.getCallExpressionOrThrow().insertTypeArguments(index, argumentTexts);
  }

  /**
   * Removes a type argument.
   * @param typeArg - Type argument to remove.
   */
  removeTypeArgument(typeArg: Node): this;
  /**
   * Removes a type argument.
   * @param index - Index to remove.
   */
  removeTypeArgument(index: number): this;
  removeTypeArgument(typeArgOrIndex: Node | number) {
    const callExpression = this.getCallExpression();
    if (callExpression == null)
      throw new errors.InvalidOperationError("Cannot remove a type argument from a decorator that has no type arguments.");

    callExpression.removeTypeArgument(typeArgOrIndex);
    return this;
  }

  /**
   * Adds an argument.
   * @param argumentTexts - Argument text.
   */
  addArgument(argumentText: string | WriterFunction) {
    return this.addArguments([argumentText])[0];
  }

  /**
   * Adds arguments.
   * @param argumentTexts - Argument texts.
   */
  addArguments(argumentTexts: ReadonlyArray<string | WriterFunction> | WriterFunction) {
    const innerExpr = this.#getInnerCompilerExpression();
    const count = ts.isCallExpression(innerExpr) ? innerExpr.arguments.length : 0;
    return this.insertArguments(count, argumentTexts);
  }

  /**
   * Inserts an argument.
   * @param index - Child index to insert at.
   * @param argumentTexts - Argument text.
   */
  insertArgument(index: number, argumentText: string | WriterFunction) {
    return this.insertArguments(index, [argumentText])[0];
  }

  /**
   * Inserts arguments.
   * @param index - Child index to insert at.
   * @param argumentTexts - Argument texts.
   */
  insertArguments(index: number, argumentTexts: ReadonlyArray<string | WriterFunction> | WriterFunction) {
    this.setIsDecoratorFactory(true);
    return this.getCallExpressionOrThrow().insertArguments(index, argumentTexts);
  }

  /**
   * Removes an argument based on the node.
   * @param node - Argument's node to remove.
   */
  removeArgument(node: Node): this;
  /**
   * Removes an argument based on the specified index.
   * @param index - Index to remove.
   */
  removeArgument(index: number): this;
  removeArgument(argOrIndex: Node | number): this {
    const callExpression = this.getCallExpression();
    if (callExpression == null)
      throw new errors.InvalidOperationError("Cannot remove an argument from a decorator that has no arguments.");

    callExpression.removeArgument(argOrIndex);
    return this;
  }

  /**
   * Removes this decorator.
   */
  remove() {
    const thisStartLinePos = this.getStartLinePos();
    const previousDecorator = this.getPreviousSiblingIfKind(SyntaxKind.Decorator);

    if (previousDecorator != null && previousDecorator.getStartLinePos() === thisStartLinePos) {
      removeChildren({
        children: [this],
        removePrecedingSpaces: true,
      });
    } else {
      removeChildrenWithFormattingFromCollapsibleSyntaxList({
        children: [this],
        getSiblingFormatting: (parent, sibling) => sibling.getStartLinePos() === thisStartLinePos ? FormattingKind.Space : FormattingKind.Newline,
      });
    }
  }

  /**
   * Sets the node from a structure.
   * @param structure - Structure to set the node with.
   */
  set(structure: Partial<DecoratorStructure>) {
    callBaseSet(DecoratorBase.prototype, this, structure);

    if (structure.name != null)
      this.getNameNode().replaceWithText(structure.name);
    if (structure.arguments != null) {
      this.setIsDecoratorFactory(true);
      const args = this.getArguments();
      if (args.length === 1)
        this.removeArgument(args[0]);
      else if (args.length > 1) {
        const compilerSourceFile = this._sourceFile.compilerNode;
        const firstStart = args[0].getStart();
        const lastEnd = args[args.length - 1].getEnd();
        const slashIdx = compilerSourceFile.text.indexOf("/", firstStart);
        if (slashIdx !== -1 && slashIdx < lastEnd) {
          for (const arg of args)
            this.removeArgument(arg);
        } else {
          const syntaxList = args[0].getParentSyntaxListOrThrow();
          const children = syntaxList.getChildren();
          removeChildren({
            children,
            removePrecedingSpaces: children[0].isFirstNodeOnLine(),
            removeFollowingSpaces: true,
            removeFollowingNewLines: true,
          });
        }
      }
      this.addArguments(structure.arguments);
    }
    if (structure.typeArguments != null && structure.typeArguments.length > 0) {
      this.setIsDecoratorFactory(true);
      const typeArgs = this.getTypeArguments();
      if (typeArgs.length > 0) {
        const childSyntaxList = typeArgs[0].getParentSyntaxListOrThrow();
        removeChildren({
          children: [
            childSyntaxList.getPreviousSiblingIfKindOrThrow(SyntaxKind.LessThanToken),
            childSyntaxList,
            childSyntaxList.getNextSiblingIfKindOrThrow(SyntaxKind.GreaterThanToken),
          ],
        });
      }
      this.addTypeArguments(structure.typeArguments);
    }

    return this;
  }

  /**
   * Gets the structure equivalent to this node.
   */
  getStructure(): DecoratorStructure {
    const innerExpr = this.#getInnerCompilerExpression();
    const isDecoratorFactory = ts.isCallExpression(innerExpr);
    const sourceFile = this._sourceFile.compilerNode;
    return callBaseGetStructure<DecoratorSpecificStructure>(DecoratorBase.prototype, this, {
      kind: StructureKind.Decorator,
      name: this.getName(),
      arguments: isDecoratorFactory ? innerExpr.arguments.map(arg => getCompilerNodeText(arg, sourceFile)) : undefined,
      typeArguments: isDecoratorFactory ? (innerExpr.typeArguments?.map(arg => getCompilerNodeText(arg, sourceFile)) ?? []) : undefined,
    }) as DecoratorStructure;
  }

  #getInnerCompilerExpression() {
    let expr: ts.Expression = this.compilerNode.expression;
    while (ts.isParenthesizedExpression(expr))
      expr = expr.expression;
    return expr;
  }

  private _getInnerExpression(): Expression {
    return this._getNodeFromCompilerNode(this.#getInnerCompilerExpression());
  }
}
