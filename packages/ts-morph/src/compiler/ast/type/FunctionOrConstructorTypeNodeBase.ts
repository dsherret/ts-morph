import { ts } from "@ts-morph/common";
import { SignaturedDeclaration, TypeParameteredNode } from "../base";
import { TypeNode } from "./TypeNode";

const createBase = <T extends typeof TypeNode>(ctor: T) => TypeParameteredNode(SignaturedDeclaration(ctor));
export const FunctionOrConstructorTypeNodeBaseBase = createBase(TypeNode);
export class FunctionOrConstructorTypeNodeBase<T extends ts.FunctionOrConstructorTypeNode = ts.FunctionOrConstructorTypeNode>
  extends FunctionOrConstructorTypeNodeBaseBase<T>
{
}
