import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { NumericLiteral } from "../../../../compiler";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("NumericLiteral", () => {
  describe(nameof<NumericLiteral>("getLiteralValue"), () => {
    function doTest(text: string, expectedValue: number) {
      const { descendant } = getInfoFromTextWithDescendant<NumericLiteral>(text, SyntaxKind.NumericLiteral);
      expect(descendant.getLiteralValue()).to.equal(expectedValue);
    }

    it("should get the correct literal value", () => {
      doTest("interface MyInterface { 5: string; }", 5);
    });

    it("should get the correct literal value when a decimal value", () => {
      doTest("interface MyInterface { 5.5: string; }", 5.5);
    });

    it("should get the correct literal value when in exponent notation", () => {
      doTest("const t = 1.23e-8;", 1.23e-8);
    });

    it("should get the correct literal value when in exponent notation without a decimal point", () => {
      doTest("const t = 1e-7;", 1e-7);
      doTest("const t = 5e25;", 5e25);
    });

    it("should get the correct literal value for small decimals normalized to exponent notation", () => {
      doTest("const t = 0.0000001;", 0.0000001);
    });

    it("should get the correct literal value for hex, binary, octal, and numeric separator literals", () => {
      doTest("const t = 0xff;", 255);
      doTest("const t = 0b101;", 5);
      doTest("const t = 0o77;", 63);
      doTest("const t = 1_000.5;", 1000.5);
    });

    it("should get Infinity for overflowing numeric literals", () => {
      doTest("const t = 1e309;", Infinity);
    });

    it("should get the correct literal value for synthetic prefixed numeric literals", () => {
      const sourceFile = ts.createSourceFile("test.ts", "", ts.ScriptTarget.Latest);
      expect((createWrappedNode(ts.factory.createNumericLiteral("0xff"), { sourceFile }) as NumericLiteral).getLiteralValue()).to.equal(255);
      expect((createWrappedNode(ts.factory.createNumericLiteral("0b101"), { sourceFile }) as NumericLiteral).getLiteralValue()).to.equal(5);
      expect((createWrappedNode(ts.factory.createNumericLiteral("0o77"), { sourceFile }) as NumericLiteral).getLiteralValue()).to.equal(63);
    });
  });

  describe(nameof<NumericLiteral>("setLiteralValue"), () => {
    function doTest(text: string, value: number, expectedText: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<NumericLiteral>(text, SyntaxKind.NumericLiteral);
      descendant.setLiteralValue(value);
      expect(sourceFile.getText()).to.equal(expectedText);
    }

    it("should set the literal value for an integer", () => {
      doTest("const t = 5;", 4, "const t = 4;");
    });

    it("should set the correct literal value to a decimal value", () => {
      doTest("const t = 5;", 4.9878, "const t = 4.9878;");
    });

    it("should set the correct literal value to a value in decimal notation", () => {
      doTest("const t = 5;", 1.23e-8, "const t = 1.23e-8;");
    });
  });
});
