import { errors } from "@ts-morph/common";
import { CodeBlockWriter } from "../../codeBlockWriter";
import { StructurePrinterFactory } from "../../factories";
import { JsxChildStructure, JsxElementStructure, OptionalKind, StructureKind } from "../../structures";
import { WriterFunction } from "../../types";
import { Printer } from "../Printer";

export class JsxChildDeciderStructurePrinter extends Printer<JsxChildStructure> {
  readonly #factory: StructurePrinterFactory;

  constructor(factory: StructurePrinterFactory) {
    super();
    this.#factory = factory;
  }

  printText(writer: CodeBlockWriter, structure: JsxChildStructure) {
    if (typeof structure === "string") {
      if (structure.length > 0)
        writer.write(structure);
      return;
    }
    if (structure instanceof Function) {
      structure(writer);
      return;
    }

    if (isJsxElement(structure))
      this.#factory.forJsxElement().printText(writer, structure);
    else if (structure.kind === StructureKind.JsxSelfClosingElement)
      this.#factory.forJsxSelfClosingElement().printText(writer, structure);
    else if (structure.kind === StructureKind.JsxFragment)
      this.#factory.forJsxFragment().printText(writer, structure);
    else
      errors.throwNotImplementedForNeverValueError(structure);

    // need to help out the typescript compiler with this function for some reason
    function isJsxElement(struct: Exclude<JsxChildStructure, string | WriterFunction>): struct is OptionalKind<JsxElementStructure> {
      return struct.kind == null || struct.kind === StructureKind.JsxElement;
    }
  }
}
