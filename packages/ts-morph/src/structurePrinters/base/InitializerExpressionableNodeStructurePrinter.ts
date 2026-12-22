import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { InitializerExpressionableNodeStructure } from "../../structures";
import { isSingleLineText } from "../helpers";
import { Printer } from "../Printer";

export class InitializerExpressionableNodeStructurePrinter extends Printer<InitializerExpressionableNodeStructure> {
  printText(writer: CodeBlockWriter, structure: InitializerExpressionableNodeStructure) {
    const { initializer } = structure;
    if (initializer == null)
      return;

    const initializerText = this.getText(writer, initializer);
    if (!StringUtils.isNullOrWhitespace(initializerText)) {
      if (isSingleLineText(initializerText)) {
        if (!writer.isLastSpace())
          writer.write(` = ${initializerText}`);
        else {
          writer.spaceIfLastNot();
          writer.write(`= ${initializerText}`);
        }
      } else {
        writer.hangingIndent(() => {
          writer.spaceIfLastNot();
          writer.write(`= ${initializerText}`);
        });
      }
    }
  }
}
