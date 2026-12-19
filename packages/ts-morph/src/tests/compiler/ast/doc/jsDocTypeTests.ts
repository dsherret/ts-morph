import { SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import {
  JSDocAllType,
  JSDocNamepathType,
  JSDocNameReference,
  JSDocNonNullableType,
  JSDocNullableType,
  JSDocOptionalType,
  JSDocUnknownType,
  JSDocVariadicType,
} from "../../../../compiler";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocType subclasses", () => {
  it("should inspect JSDocAllType", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocAllType>("/** @type {*} */\nlet x;", SyntaxKind.JSDocAllType);
    expect(descendant).to.be.instanceOf(JSDocAllType);
    expect(descendant.getText()).to.equal("*");
  });

  it("should inspect JSDocUnknownType", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocUnknownType>("/** @type {?} */\nlet x;", SyntaxKind.JSDocUnknownType);
    expect(descendant).to.be.instanceOf(JSDocUnknownType);
    expect(descendant.getText()).to.equal("?");
  });

  it("should inspect JSDocNullableType", () => {
    const prefix = getInfoFromTextWithDescendant<JSDocNullableType>("/** @type {?string} */\nlet x;", SyntaxKind.JSDocNullableType).descendant;
    expect(prefix.getTypeNode().getText()).to.equal("string");
    expect(prefix.isPostfix()).to.be.false;

    const postfix = getInfoFromTextWithDescendant<JSDocNullableType>("/** @type {string?} */\nlet x;", SyntaxKind.JSDocNullableType).descendant;
    expect(postfix.getTypeNode().getText()).to.equal("string");
    expect(postfix.isPostfix()).to.be.true;
  });

  it("should inspect JSDocNonNullableType", () => {
    const prefix = getInfoFromTextWithDescendant<JSDocNonNullableType>("/** @type {!string} */\nlet x;", SyntaxKind.JSDocNonNullableType).descendant;
    expect(prefix.getTypeNode().getText()).to.equal("string");
    expect(prefix.isPostfix()).to.be.false;

    const postfix = getInfoFromTextWithDescendant<JSDocNonNullableType>("/** @type {string!} */\nlet x;", SyntaxKind.JSDocNonNullableType).descendant;
    expect(postfix.getTypeNode().getText()).to.equal("string");
    expect(postfix.isPostfix()).to.be.true;
  });

  it("should inspect JSDocOptionalType", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocOptionalType>(
      "/** @param {string=} a */\nfunction f(a: unknown) {}",
      SyntaxKind.JSDocOptionalType,
    );
    expect(descendant.getTypeNode().getText()).to.equal("string");
  });

  it("should inspect JSDocVariadicType", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocVariadicType>(
      "/** @param {...string} a */\nfunction f(...a: unknown[]) {}",
      SyntaxKind.JSDocVariadicType,
    );
    expect(descendant.getTypeNode().getText()).to.equal("string");
  });

  it("should inspect JSDocNamepathType", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocNamepathType>("/** @type {module:foo} */\nlet x;", SyntaxKind.JSDocNamepathType);
    expect(descendant).to.be.instanceOf(JSDocNamepathType);
    expect(descendant.getText()).to.equal("module:foo");

    const { sourceFile } = getInfoFromText("let x: string;");
    const typeNode = sourceFile.getVariableDeclarations()[0].getTypeNodeOrThrow();
    const wrapped = createWrappedNode(ts.factory.createJSDocNamepathType(typeNode.compilerNode), { sourceFile: sourceFile.compilerNode }) as JSDocNamepathType;
    expect(wrapped.getTypeNode().getText()).to.equal("string");
  });

  it("should inspect JSDocNameReference", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocNameReference>("/** @see {Foo} */\nlet x;", SyntaxKind.JSDocNameReference);
    expect(descendant.getName().getText()).to.equal("Foo");
  });
});
