import { SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import {
  JSDocAllType,
  JSDocNameReference,
  JSDocNonNullableType,
  JSDocNullableType,
  JSDocOptionalType,
  JSDocVariadicType,
} from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocType subclasses", () => {
  it("should inspect JSDocAllType", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocAllType>("/** @type {*} */\nlet x;", SyntaxKind.JSDocAllType);
    expect(descendant).to.be.instanceOf(JSDocAllType);
    expect(descendant.getText()).to.equal("*");
  });

  it("should inspect JSDocNullableType", () => {
    const prefix = getInfoFromTextWithDescendant<JSDocNullableType>("/** @type {?string} */\nlet x;", SyntaxKind.JSDocNullableType).descendant;
    expect(prefix.getTypeNode().getText()).to.equal("string");

    const postfix = getInfoFromTextWithDescendant<JSDocNullableType>("/** @type {string?} */\nlet x;", SyntaxKind.JSDocNullableType).descendant;
    expect(postfix.getTypeNode().getText()).to.equal("string");
  });

  it("should inspect JSDocNonNullableType", () => {
    const prefix = getInfoFromTextWithDescendant<JSDocNonNullableType>("/** @type {!string} */\nlet x;", SyntaxKind.JSDocNonNullableType).descendant;
    expect(prefix.getTypeNode().getText()).to.equal("string");

    const postfix = getInfoFromTextWithDescendant<JSDocNonNullableType>("/** @type {string!} */\nlet x;", SyntaxKind.JSDocNonNullableType).descendant;
    expect(postfix.getTypeNode().getText()).to.equal("string");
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

  it("should inspect JSDocNameReference", () => {
    const { descendant } = getInfoFromTextWithDescendant<JSDocNameReference>("/** @see {Foo} */\nlet x;", SyntaxKind.JSDocNameReference);
    expect(descendant.getName().getText()).to.equal("Foo");
  });
});
