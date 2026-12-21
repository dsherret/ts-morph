import { WriterFunction } from "../../types";
import { JsxChildStructure } from "../aliases";
import { KindedStructure, Structure } from "../Structure.generated";
import { StructureKind } from "../StructureKind";
import { OptionalKind } from "../types";
import { JsxAttributeStructure } from "./JsxAttributeStructure";
import { JsxSpreadAttributeStructure } from "./JsxSpreadAttributeStructure";

export interface JsxElementStructure extends Structure, JsxElementSpecificStructure {
}

export interface JsxElementSpecificStructure extends KindedStructure<StructureKind.JsxElement> {
  name: string;
  typeArguments?: string[];
  attributes?: (OptionalKind<JsxAttributeStructure> | JsxSpreadAttributeStructure)[];
  children?: JsxChildStructure[];
  bodyText?: string | WriterFunction;
}
