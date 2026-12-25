import { errors, ts } from "@ts-morph/common";
import { WriterFunction } from "../../../types";
import { JSDocableNode } from "../base";
import { ExpressionedNode } from "../expression";
import { addElseIfStatement, removeIfStatementBlock, setIfElseStatement, setIfThenStatement } from "./helpers/ifStatementHelpers";
import { Statement } from "./Statement";

const createBase = <T extends typeof Statement>(ctor: T) => ExpressionedNode(JSDocableNode(ctor));
export const IfStatementBase = createBase(Statement);
export class IfStatement extends IfStatementBase<ts.IfStatement> {
  /**
   * Gets this if statement's then statement.
   */
  getThenStatement(): Statement {
    return this._getNodeFromCompilerNode(this.compilerNode.thenStatement);
  }

  /**
   * Gets this if statement's else statement.
   */
  getElseStatement(): Statement | undefined {
    return this._getNodeFromCompilerNodeIfExists(this.compilerNode.elseStatement);
  }

  /**
   * Gets this if statement's else statement or throws if none exists.
   */
  getElseStatementOrThrow(message?: string | (() => string)): Statement {
    return errors.throwIfNullOrUndefined(this.getElseStatement(), message ?? "Expected to find an else statement.", this);
  }

  /**
   * Gets whether this if statement is an else-if clause of a parent if statement.
   */
  isElseIf(): boolean {
    const parent = this.compilerNode.parent;
    return parent != null && ts.isIfStatement(parent) && parent.elseStatement === this.compilerNode;
  }

  /**
   * Gets the chained else-if statements following this if statement.
   */
  getElseIfStatements(): IfStatement[] {
    const result: IfStatement[] = [];
    let current = this.compilerNode.elseStatement;
    while (current != null && ts.isIfStatement(current)) {
      result.push(this._getNodeFromCompilerNode(current));
      current = current.elseStatement;
    }
    return result;
  }

  /**
   * Sets this if statement's then statement.
   * @param textOrWriterFunction - Text or writer function to set the then statement with.
   * @throws InvalidOperationError when the new statement would capture this if statement's else clause or is not a single statement.
   */
  setThenStatement(textOrWriterFunction: string | WriterFunction): this {
    setIfThenStatement(this, textOrWriterFunction);
    return this;
  }

  /**
   * Sets or adds this if statement's else statement.
   * @param textOrWriterFunction - Text or writer function to set the else statement with.
   * @throws InvalidOperationError when the new statement would capture an outer else clause, adding an else clause
   * would belong to an inner if statement, or the input is not a single statement.
   */
  setElseStatement(textOrWriterFunction: string | WriterFunction): this {
    setIfElseStatement(this, textOrWriterFunction);
    return this;
  }

  /**
   * Removes this if statement's else statement if it exists.
   * @throws InvalidOperationError when removing the else statement would cause an outer else to belong to this if statement.
   */
  removeElseStatement(): this {
    this.getElseStatement()?.remove();
    return this;
  }

  /**
   * Adds an else-if statement to the end of the else-if chain (before any trailing else clause).
   * @param expression - Condition expression text or writer function.
   * @param thenStatement - Then statement text or writer function.
   * @throws InvalidOperationError when the new then statement would capture the trailing else clause, adding an else-if
   * clause would belong to an inner if statement, or the inputs are invalid.
   */
  addElseIf(expression: string | WriterFunction, thenStatement: string | WriterFunction): IfStatement {
    return addElseIfStatement(this, expression, thenStatement);
  }

  /**
   * Removes only this if or else-if branch while preserving any chained else-if or else clause.
   * @returns The promoted else-if or else statement, or undefined if there was no else clause.
   * @throws InvalidOperationError when there is no else clause and removing this statement is invalid (for example,
   * when it is the then statement of an outer if statement or removing it would bind an outer else to its parent if statement).
   * @skipOrThrowCheck
   */
  removeIfBlock(): Statement | undefined {
    return removeIfStatementBlock(this);
  }
}
