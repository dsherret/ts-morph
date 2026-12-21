import { StringUtils } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { TypedNodeStructure } from "../../structures";
import { isSingleLineText } from "../helpers";
import { Printer } from "../Printer";

export class TypedNodeStructurePrinter extends Printer<TypedNodeStructure> {
  readonly #separatorPrefix: string;
  readonly #alwaysWrite: boolean;

  constructor(separator: string, alwaysWrite = false) {
    super();
    this.#alwaysWrite = alwaysWrite;
    this.#separatorPrefix = `${separator} `;
  }

  printText(writer: CodeBlockWriter, structure: TypedNodeStructure) {
    let { type } = structure;
    if (type == null && this.#alwaysWrite === false)
      return;

    type = type ?? "any";

    const typeText = this.getText(writer, type);
    if (!StringUtils.isNullOrWhitespace(typeText)) {
      if (isSingleLineText(typeText))
        writer.write(this.#separatorPrefix + typeText);
      else {
        writer.hangingIndent(() => {
          writer.write(this.#separatorPrefix + typeText);
        });
      }
    }
  }
}
