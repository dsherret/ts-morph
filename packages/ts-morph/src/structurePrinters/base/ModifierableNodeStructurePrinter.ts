import { CodeBlockWriter } from "../../codeBlockWriter";
import {
  AbstractableNodeStructure,
  AmbientableNodeStructure,
  AsyncableNodeStructure,
  ExportableNodeStructure,
  OverrideableNodeStructure,
  PropertyDeclarationStructure,
  ReadonlyableNodeStructure,
  ScopeableNodeStructure,
  ScopedNodeStructure,
  StaticableNodeStructure,
} from "../../structures";
import { getModifierPrefix } from "../helpers";
import { Printer } from "../Printer";

export type ModifierableNodeStructures =
  | AbstractableNodeStructure
  | AmbientableNodeStructure
  | AsyncableNodeStructure
  | ExportableNodeStructure
  | OverrideableNodeStructure
  | ReadonlyableNodeStructure
  | ScopeableNodeStructure
  | ScopedNodeStructure
  | StaticableNodeStructure
  | PropertyDeclarationStructure;

export class ModifierableNodeStructurePrinter extends Printer<ModifierableNodeStructures> {
  printText(writer: CodeBlockWriter, structure: ModifierableNodeStructures) {
    const prefix = getModifierPrefix(structure);
    if (prefix.length > 0)
      writer.write(prefix);
  }
}
