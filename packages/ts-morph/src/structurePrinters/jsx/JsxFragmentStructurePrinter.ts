import { CodeBlockWriter } from "../../codeBlockWriter";
import { JsxFragmentStructure, OptionalKind } from "../../structures";
import { NodePrinter } from "../NodePrinter";
import { printJsxBody } from "./printJsxBody";

export class JsxFragmentStructurePrinter extends NodePrinter<OptionalKind<JsxFragmentStructure>> {
  protected printTextInternal(writer: CodeBlockWriter, structure: OptionalKind<JsxFragmentStructure>) {
    writer.write("<>");
    printJsxBody(writer, this.factory, structure);
    writer.write("</>");
  }
}
