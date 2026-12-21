import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxOpeningElement, Node } from "../../../../compiler";
import { StructureKind } from "../../../../structures";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxOpeningElement>(text, SyntaxKind.JsxOpeningElement, { isJsx: true });
}

describe("JsxOpeningElement", () => {
  describe(nameof<JsxOpeningElement>("getTagName"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagName()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest(`var t = (<jsx></jsx>);`, "jsx");
      doTest(`var t = (<Foo.Bar></Foo.Bar>);`, "Foo.Bar");
    });
  });

  describe(nameof<JsxOpeningElement>("setTagName"), () => {
    it("should set the tag name", () => {
      const { descendant } = getInfo(`var t = (<jsx a={1}></jsx>);`);
      expect(descendant.setTagName("div")).to.equal(descendant);
      expect(descendant.getTagName()).to.equal("div");
      expect(descendant.getText()).to.equal("<div a={1}>");
    });

    it("should throw for empty or whitespace tag name", () => {
      const { descendant } = getInfo(`var t = (<jsx></jsx>);`);
      expect(() => descendant.setTagName("")).to.throw(errors.ArgumentError);
      expect(() => descendant.setTagName(" ")).to.throw(errors.ArgumentError);
    });
  });

  describe(nameof<JsxOpeningElement>("getTagNameNode"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagNameNode().getText()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest(`var t = (<jsx></jsx>);`, "jsx");
    });
  });

  describe(nameof<JsxOpeningElement>("addAttribute"), () => {
    it("should add the attribute", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttribute({
        name: "attribute",
      });

      expect(descendant.getFullText()).to.equal("<jsx attribute>");
    });

    it("should add attribute with initializer", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttribute({
        name: "attribute",
        initializer: `"value"`,
      });

      expect(descendant.getFullText()).to.equal(`<jsx attribute="value">`);
    });

    it("should add attribute with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttribute({
        name: "attribute",
        initializer: `"value"`,
        leadingTrivia: "// comment",
      });

      expect(descendant.getFullText()).to.equal(`<jsx // comment\n    attribute="value">`);
    });

    it("should add spread attribute with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttribute({
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props",
        leadingTrivia: "// comment",
      });

      expect(descendant.getFullText()).to.equal(`<jsx // comment\n    {...props}>`);
    });
  });

  describe(nameof<JsxOpeningElement>("addAttributes"), () => {
    it("should add the attributes", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttributes([{
        name: "attribute1",
      }, {
        name: "attribute2",
      }]);

      expect(descendant.getFullText()).to.equal("<jsx attribute1 attribute2>");
    });

    it("should add attributes with initializers", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttributes([{
        name: "attribute1",
        initializer: `"value1"`,
      }, {
        name: "attribute2",
        initializer: `"value2"`,
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx attribute1="value1" attribute2="value2">`);
    });

    it("should add attributes with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttributes([{
        name: "attribute1",
        initializer: `"value1"`,
        leadingTrivia: "// comment1",
      }, {
        name: "attribute2",
        initializer: `"value2"`,
        leadingTrivia: "// comment2",
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx // comment1\n    attribute1="value1" // comment2\n    attribute2="value2">`);
    });

    it("should add spread attributes with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx></jsx>");
      descendant.addAttributes([{
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props1",
        leadingTrivia: "// comment1",
      }, {
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props2",
        leadingTrivia: "// comment2",
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx // comment1\n    {...props1} // comment2\n    {...props2}>`);
    });
  });

  describe(nameof<JsxOpeningElement>("getTypeArguments"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(Node.isTypeArgumented(descendant)).to.be.true;
      expect(descendant.getTypeArguments().map(t => t.getText())).to.deep.equal(expected);
    }

    it("should get empty array when none exist", () => {
      doTest("<Select></Select>", []);
    });

    it("should get the type arguments when they exist", () => {
      doTest("<Select<string, number> foo={1}></Select>", ["string", "number"]);
    });
  });

  describe(nameof<JsxOpeningElement>("insertTypeArguments"), () => {
    function doTest(text: string, index: number, typeArgs: string[], expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.insertTypeArguments(index, typeArgs);
      expect(result.map(t => t.getText())).to.deep.equal(typeArgs);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should insert when none exist without attributes", () => {
      doTest("<Select></Select>", 0, ["string", "number"], "<Select<string, number>></Select>");
    });

    it("should insert when none exist with attributes", () => {
      doTest("<Select foo={1}></Select>", 0, ["string", "number"], "<Select<string, number> foo={1}></Select>");
    });

    it("should insert at the beginning when type arguments exist", () => {
      doTest("<Select<boolean>></Select>", 0, ["string", "number"], "<Select<string, number, boolean>></Select>");
    });

    it("should insert in the middle when type arguments exist", () => {
      doTest("<Select<string, boolean> foo={1}></Select>", 1, ["number"], "<Select<string, number, boolean> foo={1}></Select>");
    });

    it("should insert at the end when type arguments exist", () => {
      doTest("<Select<string>></Select>", 1, ["number", "boolean"], "<Select<string, number, boolean>></Select>");
    });
  });

  describe(nameof<JsxOpeningElement>("insertTypeArgument"), () => {
    it("should insert a type argument", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, boolean> foo={1}></Select>");
      const result = descendant.insertTypeArgument(1, "number");
      expect(result.getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal("<Select<string, number, boolean> foo={1}></Select>");
    });
  });

  describe(nameof<JsxOpeningElement>("addTypeArguments"), () => {
    it("should add type arguments when none exist", () => {
      const { descendant, sourceFile } = getInfo("<ns.Select foo={1}></ns.Select>");
      const result = descendant.addTypeArguments(["string", "number"]);
      expect(result.map(t => t.getText())).to.deep.equal(["string", "number"]);
      expect(sourceFile.getFullText()).to.equal("<ns.Select<string, number> foo={1}></ns.Select>");
    });

    it("should add type arguments when some exist", () => {
      const { descendant, sourceFile } = getInfo("<Select<string>></Select>");
      const result = descendant.addTypeArguments(["number", "boolean"]);
      expect(result.map(t => t.getText())).to.deep.equal(["number", "boolean"]);
      expect(sourceFile.getFullText()).to.equal("<Select<string, number, boolean>></Select>");
    });
  });

  describe(nameof<JsxOpeningElement>("addTypeArgument"), () => {
    it("should add a type argument when none exist", () => {
      const { descendant, sourceFile } = getInfo("<Select></Select>");
      const result = descendant.addTypeArgument("string");
      expect(result.getText()).to.equal("string");
      expect(sourceFile.getFullText()).to.equal("<Select<string>></Select>");
    });

    it("should add a type argument when one exists", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> foo={1}></Select>");
      const result = descendant.addTypeArgument("number");
      expect(result.getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal("<Select<string, number> foo={1}></Select>");
    });
  });

  describe(nameof<JsxOpeningElement>("removeTypeArgument"), () => {
    it("should throw when there are no type arguments", () => {
      const { descendant } = getInfo("<Select></Select>");
      expect(() => descendant.removeTypeArgument(0)).to.throw();
    });

    it("should remove the only type argument without attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string>></Select>");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select></Select>");
    });

    it("should remove the only nested generic type argument", () => {
      const { descendant, sourceFile } = getInfo("<Select<Array<string>>></Select>");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select></Select>");
    });

    it("should remove the only type argument with attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> foo={1}></Select>");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select foo={1}></Select>");
    });

    it("should remove one of multiple type arguments by index", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, number, boolean> foo={1}></Select>");
      descendant.removeTypeArgument(1);
      expect(sourceFile.getFullText()).to.equal("<Select<string, boolean> foo={1}></Select>");
    });

    it("should remove all type arguments by node and add a new one while preserving attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, boolean> foo={1}></Select>");
      const attr = descendant.getAttributeOrThrow("foo");
      descendant.getTypeArguments().forEach(a => descendant.removeTypeArgument(a));
      descendant.addTypeArgument("number");
      expect(sourceFile.getFullText()).to.equal("<Select<number> foo={1}></Select>");
      expect(attr.wasForgotten()).to.be.false;
      expect(attr.getText()).to.equal("foo={1}");
    });
  });
});
