import { WriterFunction } from "../../types";
import { JsxChildStructure } from "../aliases";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";

export interface JsxFragmentStructure extends Structure, JsxFragmentSpecificStructure {
}

export interface JsxFragmentSpecificStructure extends KindedStructure<StructureKind.JsxFragment> {
  children?: JsxChildStructure[];
  bodyText?: string | WriterFunction;
}
