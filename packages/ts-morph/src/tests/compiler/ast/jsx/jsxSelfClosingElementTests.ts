import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { JsxSelfClosingElement, Node } from "../../../../compiler";
import { JsxAttributeStructure, JsxSelfClosingElementStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

function getInfo(text: string) {
  return getInfoFromTextWithDescendant<JsxSelfClosingElement>(text, SyntaxKind.JsxSelfClosingElement, { isJsx: true });
}

describe("JsxSelfClosingElement", () => {
  describe(nameof<JsxSelfClosingElement>("getTagNameNode"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getInfo(text);
      expect(descendant.getTagNameNode().getText()).to.equal(expected);
    }

    it("should get the tag name", () => {
      doTest(`var t = (<jsx />);`, "jsx");
    });
  });

  describe(nameof<JsxSelfClosingElement>("getAttributes"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(descendant.getAttributes().map(c => c.getText())).to.deep.equal(expected);
    }

    it("should get the attributes", () => {
      doTest(`var t = (<jsx attrib1 attrib2={5} {...attribs} />);`, ["attrib1", "attrib2={5}", "{...attribs}"]);
    });
  });

  describe(nameof<JsxSelfClosingElement>("set"), () => {
    function doTest(text: string, structure: Partial<JsxSelfClosingElementStructure>, expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should not change when empty", () => {
      const code = "const v = <div attr />";
      doTest(code, {}, code);
    });

    it("should change when all set", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<JsxSelfClosingElementStructure>> = {
        attributes: [{ name: "attr" }],
        name: "newName",
      };
      doTest("const v = <div a1 a2 />", structure, "const v = <newName attr />");
    });

    it("should preserve type arguments when updating name and attributes", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<JsxSelfClosingElementStructure>> = {
        attributes: [{ name: "attr" }],
        name: "NewSelect",
      };
      doTest("const v = <Select<string> a1 a2 />", structure, "const v = <NewSelect<string> attr />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<JsxSelfClosingElementStructure>>) {
      const { descendant } = getInfo(text);
      const structure = descendant.getStructure();
      structure.attributes = structure.attributes!.map(a => ({ name: (a as JsxAttributeStructure).name }));
      expect(structure).to.deep.equal(expectedStructure);
    }

    it("should get the structure", () => {
      doTest(`var t = (<jsx attrib1 />);`, {
        kind: StructureKind.JsxSelfClosingElement,
        attributes: [{ name: "attrib1" }],
        name: "jsx",
      });
    });
  });

  describe(nameof<JsxSelfClosingElement>("addAttribute"), () => {
    it("should add the attribute", () => {
      const { descendant } = getInfo(`<jsx />`);
      descendant.addAttribute({
        name: "attribute",
      });

      expect(descendant.getFullText()).to.equal("<jsx attribute />");
    });

    it("should add attribute with initializer", () => {
      const { descendant } = getInfo(`<jsx />`);
      descendant.addAttribute({
        name: "attribute",
        initializer: `"value"`,
      });

      expect(descendant.getFullText()).to.equal(`<jsx attribute="value" />`);
    });

    it("should add attribute with leadingTrivia", () => {
      const { descendant } = getInfo(`<jsx />`);
      descendant.addAttribute({
        name: "attribute",
        initializer: `"value"`,
        leadingTrivia: "// comment",
      });

      expect(descendant.getFullText()).to.equal(`<jsx // comment\n    attribute="value" />`);
    });

    it("should add spread attribute with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttribute({
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props",
        leadingTrivia: "// comment",
      });

      expect(descendant.getFullText()).to.equal(`<jsx // comment\n    {...props} />`);
    });
  });

  describe(nameof<JsxSelfClosingElement>("addAttributes"), () => {
    it("should add the attributes", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        name: "attribute1",
      }, {
        name: "attribute2",
      }]);

      expect(descendant.getFullText()).to.equal("<jsx attribute1 attribute2 />");
    });

    it("should add attributes with initializers", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        name: "attribute1",
        initializer: `"value1"`,
      }, {
        name: "attribute2",
        initializer: `"value2"`,
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx attribute1="value1" attribute2="value2" />`);
    });

    it("should add attributes with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        name: "attribute1",
        initializer: `"value1"`,
        leadingTrivia: "// comment1",
      }, {
        name: "attribute2",
        initializer: `"value2"`,
        leadingTrivia: "// comment2",
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx // comment1\n    attribute1="value1" // comment2\n    attribute2="value2" />`);
    });

    it("should add spread attributes with leadingTrivia", () => {
      const { descendant } = getInfo("<jsx />");
      descendant.addAttributes([{
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props1",
        leadingTrivia: "// comment1",
      }, {
        kind: StructureKind.JsxSpreadAttribute,
        expression: "props2",
        leadingTrivia: "// comment2",
      }]);

      expect(descendant.getFullText()).to.equal(`<jsx // comment1\n    {...props1} // comment2\n    {...props2} />`);
    });
  });

  describe(nameof<JsxSelfClosingElement>("getTypeArguments"), () => {
    function doTest(text: string, expected: string[]) {
      const { descendant } = getInfo(text);
      expect(Node.isTypeArgumented(descendant)).to.be.true;
      expect(descendant.getTypeArguments().map(t => t.getText())).to.deep.equal(expected);
    }

    it("should get empty array when none exist", () => {
      doTest("<Select />", []);
    });

    it("should get the type arguments when they exist", () => {
      doTest("<Select<string, number> foo={1} />", ["string", "number"]);
    });
  });

  describe(nameof<JsxSelfClosingElement>("insertTypeArguments"), () => {
    function doTest(text: string, index: number, typeArgs: string[], expected: string) {
      const { descendant, sourceFile } = getInfo(text);
      const result = descendant.insertTypeArguments(index, typeArgs);
      expect(result.map(t => t.getText())).to.deep.equal(typeArgs);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should insert when none exist without attributes", () => {
      doTest("<Select />", 0, ["string", "number"], "<Select<string, number> />");
    });

    it("should insert when none exist without space before closing", () => {
      doTest("<Select/>", 0, ["string"], "<Select<string>/>");
    });

    it("should insert when none exist with attributes", () => {
      doTest("<Select foo={1} />", 0, ["string", "number"], "<Select<string, number> foo={1} />");
    });

    it("should insert at the beginning when type arguments exist", () => {
      doTest("<Select<boolean> />", 0, ["string", "number"], "<Select<string, number, boolean> />");
    });

    it("should insert in the middle when type arguments exist", () => {
      doTest("<Select<string, boolean> foo={1} />", 1, ["number"], "<Select<string, number, boolean> foo={1} />");
    });

    it("should insert at the end when type arguments exist", () => {
      doTest("<Select<string> />", 1, ["number", "boolean"], "<Select<string, number, boolean> />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("insertTypeArgument"), () => {
    it("should insert a type argument", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, boolean> foo={1} />");
      const result = descendant.insertTypeArgument(1, "number");
      expect(result.getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal("<Select<string, number, boolean> foo={1} />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("addTypeArguments"), () => {
    it("should add type arguments when none exist", () => {
      const { descendant, sourceFile } = getInfo("<ns.Select foo={1} />");
      const result = descendant.addTypeArguments(["string", "number"]);
      expect(result.map(t => t.getText())).to.deep.equal(["string", "number"]);
      expect(sourceFile.getFullText()).to.equal("<ns.Select<string, number> foo={1} />");
    });

    it("should add type arguments when some exist", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> />");
      const result = descendant.addTypeArguments(["number", "boolean"]);
      expect(result.map(t => t.getText())).to.deep.equal(["number", "boolean"]);
      expect(sourceFile.getFullText()).to.equal("<Select<string, number, boolean> />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("addTypeArgument"), () => {
    it("should add a type argument when none exist", () => {
      const { descendant, sourceFile } = getInfo("<Select />");
      const result = descendant.addTypeArgument("string");
      expect(result.getText()).to.equal("string");
      expect(sourceFile.getFullText()).to.equal("<Select<string> />");
    });

    it("should add a type argument when one exists", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> foo={1} />");
      const result = descendant.addTypeArgument("number");
      expect(result.getText()).to.equal("number");
      expect(sourceFile.getFullText()).to.equal("<Select<string, number> foo={1} />");
    });
  });

  describe(nameof<JsxSelfClosingElement>("removeTypeArgument"), () => {
    it("should throw when there are no type arguments", () => {
      const { descendant } = getInfo("<Select />");
      expect(() => descendant.removeTypeArgument(0)).to.throw();
    });

    it("should remove the only type argument without attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> />");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select />");
    });

    it("should remove the only nested generic type argument", () => {
      const { descendant, sourceFile } = getInfo("<Select<Array<string>> />");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select />");
    });

    it("should remove the only type argument with attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string> foo={1} />");
      descendant.removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("<Select foo={1} />");
    });

    it("should remove one of multiple type arguments by index", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, number, boolean> foo={1} />");
      descendant.removeTypeArgument(1);
      expect(sourceFile.getFullText()).to.equal("<Select<string, boolean> foo={1} />");
    });

    it("should remove all type arguments by node and add a new one while preserving attributes", () => {
      const { descendant, sourceFile } = getInfo("<Select<string, boolean> foo={1} />");
      const attr = descendant.getAttributeOrThrow("foo");
      descendant.getTypeArguments().forEach(a => descendant.removeTypeArgument(a));
      descendant.addTypeArgument("number");
      expect(sourceFile.getFullText()).to.equal("<Select<number> foo={1} />");
      expect(attr.wasForgotten()).to.be.false;
      expect(attr.getText()).to.equal("foo={1}");
    });
  });
});
