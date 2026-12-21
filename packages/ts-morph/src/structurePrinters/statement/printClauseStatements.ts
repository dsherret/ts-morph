import { ArrayUtils, StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { StatementedNodeStructure } from "../../structures";

const NON_AMBIENT_OPTIONS = { isAmbient: false } as const;

export function printClauseStatements(writer: CodeBlockWriter, factory: StructurePrinterFactory, structure: StatementedNodeStructure) {
  if (structure.statements == null || (ArrayUtils.isReadonlyArray(structure.statements) && structure.statements.length === 0))
    return;

  // render into a fresh writer so block-start checks treat the first statement as starting at the top of the clause
  const statementWriter = new CodeBlockWriter(writer.getOptions());
  factory.forStatementedNode(NON_AMBIENT_OPTIONS).printText(statementWriter, structure);
  const statementsText = statementWriter.toString().replace(/\r?\n$/, "");
  if (!StringUtils.isNullOrWhitespace(statementsText)) {
    writer.newLine().withIndentationLevel(writer.getIndentationLevel() + 1, () => {
      writer.write(statementsText);
    });
  }
}
