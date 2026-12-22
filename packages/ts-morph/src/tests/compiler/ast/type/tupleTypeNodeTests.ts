import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Node, TupleTypeNode } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("TupleTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<TupleTypeNode>(text, SyntaxKind.TupleType);
  }

  describe(nameof<TupleTypeNode>("getElements"), () => {
    it("should get the element type nodes of the tuple type node", () => {
      const { descendant } = getNode("var t: [string, number];");
      expect(descendant.getElements().map(t => t.getText())).to.deep.equal(["string", "number"]);
    });

    it("should get elements for empty and named/optional/rest tuples", () => {
      expect(getNode("type T = [];").descendant.getElements()).to.deep.equal([]);
      expect(getNode("type T = [a: string, b?: number, ...c: boolean[]];").descendant.getElements().map(t => t.getText()))
        .to.deep.equal(["a: string", "b?: number", "...c: boolean[]"]);
    });
  });

  describe(nameof<TupleTypeNode>("addElement"), () => {
    interface TestOptions {
      useNewLines?: boolean;
      useTrailingCommas?: boolean;
    }

    function doTest(
      text: string,
      elementText: string | WriterFunction,
      expectedText: string,
      expectedAddedText: string,
      options: TestOptions = {},
    ) {
      const { sourceFile, project, descendant } = getNode(text);
      if (options.useTrailingCommas != null)
        project.manipulationSettings.set({ useTrailingCommas: options.useTrailingCommas });
      const existingElements = descendant.getElements();
      const added = descendant.addElement(elementText, options.useNewLines == null ? undefined : { useNewLines: options.useNewLines });
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(added.getText()).to.equal(expectedAddedText);
      expect(descendant.wasForgotten()).to.be.false;
      for (const existing of existingElements)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should add to an empty tuple", () => {
      doTest("type T = [];", "string", "type T = [string];", "string");
      doTest("type T = [ ];", "string", "type T = [string];", "string");
      doTest("type T = [\n];", "string", "type T = [\n    string\n];", "string");
      doTest("type T = [\n];", "string", "type T = [\n    string,\n];", "string", { useTrailingCommas: true });
    });

    it("should add to a single-line tuple", () => {
      doTest("type T = [string];", "number", "type T = [string, number];", "number");
      doTest("type T = [string, ];", "number", "type T = [string, number];", "number");
      doTest("type T = [string];", "number", "type T = [string, number];", "number", { useTrailingCommas: true });
    });

    it("should add named, optional, and rest tuple elements", () => {
      {
        const { sourceFile, descendant } = getNode("type T = [a: string];");
        const added = descendant.addElement("b?: number");
        expect(Node.isNamedTupleMember(added)).to.be.true;
        expect(sourceFile.getFullText()).to.equal("type T = [a: string, b?: number];");
      }
      {
        const { sourceFile, descendant } = getNode("type T = [string];");
        const added = descendant.addElement("number?");
        expect(Node.isOptionalTypeNode(added)).to.be.true;
        expect(sourceFile.getFullText()).to.equal("type T = [string, number?];");
      }
      {
        const { sourceFile, descendant } = getNode("type T = [string];");
        const added = descendant.addElement("...boolean[]");
        expect(Node.isRestTypeNode(added)).to.be.true;
        expect(sourceFile.getFullText()).to.equal("type T = [string, ...boolean[]];");
      }
      doTest("type T = [a: string];", "...rest: number[]", "type T = [a: string, ...rest: number[]];", "...rest: number[]");
      doTest("type T = readonly [string];", "number", "type T = readonly [string, number];", "number");
    });

    it("should add to a multi-line tuple and respect useTrailingCommas", () => {
      doTest("type T = [\n    string\n];", "number", "type T = [\n    string,\n    number\n];", "number");
      doTest("type T = [\n    string\n];", "number", "type T = [\n    string,\n    number,\n];", "number", { useTrailingCommas: true });
      doTest("type T = [\n    string,\n];", "...number[]", "type T = [\n    string,\n    ...number[],\n];", "...number[]", { useTrailingCommas: true });
    });

    it("should support writer functions including multi-line object types", () => {
      doTest("type T = [string];", writer => writer.write("number"), "type T = [string, number];", "number");
      doTest(
        "type T = [\n    string\n];",
        writer => writer.block(() => writer.writeLine("a: number;")),
        "type T = [\n    string,\n    {\n        a: number;\n    }\n];",
        "{\n        a: number;\n    }",
      );
    });

    it("should support explicit useNewLines option and preserve single-line style for multi-line element", () => {
      doTest("type T = [string];", "number", "type T = [string,\n    number\n];", "number", { useNewLines: true });
      doTest("type T = [\n    string\n];", "number", "type T = [\n    string, number];", "number", { useNewLines: false });
      doTest("type T = [{\n    a: string;\n}];", "number", "type T = [{\n    a: string;\n}, number];", "number");
    });

    it("should preserve indentation inside a function and with custom indent settings", () => {
      doTest(
        "function f() {\n    type T = [\n        string\n    ];\n}",
        "number",
        "function f() {\n    type T = [\n        string,\n        number\n    ];\n}",
        "number",
      );
      const { sourceFile, project, descendant } = getNode("function f() {\n  type T = [\n    string\n  ];\n}");
      project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
      descendant.addElement("number");
      expect(sourceFile.getFullText()).to.equal("function f() {\n  type T = [\n    string,\n    number\n  ];\n}");
    });

    it("should throw when given empty or whitespace text", () => {
      const { descendant } = getNode("type T = [string];");
      expect(() => descendant.addElement("")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.addElement("   ")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.addElement(() => {})).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<TupleTypeNode>("addElements"), () => {
    it("should add multiple elements", () => {
      const { sourceFile, descendant } = getNode("type T = [];");
      const added = descendant.addElements(["a: string", writer => writer.write("b?: number"), "...boolean[]"]);
      expect(sourceFile.getFullText()).to.equal("type T = [a: string, b?: number, ...boolean[]];");
      expect(added.map(e => e.getText())).to.deep.equal(["a: string", "b?: number", "...boolean[]"]);
    });

    it("should add elements from a writer function", () => {
      const { sourceFile, descendant } = getNode("type T = [string];");
      const added = descendant.addElements(writer => writer.write("number, boolean"));
      expect(sourceFile.getFullText()).to.equal("type T = [string, number, boolean];");
      expect(added.map(e => e.getText())).to.deep.equal(["number", "boolean"]);
    });

    it("should do nothing when given empty inputs", () => {
      const { sourceFile, descendant } = getNode("type T = [string];");
      expect(descendant.addElements([])).to.deep.equal([]);
      expect(descendant.addElements(() => {})).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("type T = [string];");
    });
  });

  describe(nameof<TupleTypeNode>("insertElement"), () => {
    function doTest(
      text: string,
      index: number,
      elementText: string | WriterFunction,
      expectedText: string,
      expectedInsertedText: string,
    ) {
      const { sourceFile, descendant } = getNode(text);
      const existing = descendant.getElements();
      const inserted = descendant.insertElement(index, elementText);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(inserted.getText()).to.equal(expectedInsertedText);
      for (const el of existing)
        expect(el.wasForgotten()).to.be.false;
    }

    it("should insert at the start, middle, and end", () => {
      doTest("type T = [number, boolean];", 0, "string", "type T = [string, number, boolean];", "string");
      doTest("type T = [string, boolean];", 1, "number", "type T = [string, number, boolean];", "number");
      doTest("type T = [a: string, b?: number];", 1, "...mid: boolean[]", "type T = [a: string, ...mid: boolean[], b?: number];", "...mid: boolean[]");
      doTest("type T = [string, number];", 2, "boolean", "type T = [string, number, boolean];", "boolean");
      doTest("type T = [\n    string,\n    boolean\n];", 1, "number", "type T = [\n    string,\n    number,\n    boolean\n];", "number");
    });

    it("should support negative indices and throw for out-of-range indices", () => {
      doTest("type T = [string, boolean];", -1, "number", "type T = [string, number, boolean];", "number");
      const { descendant } = getNode("type T = [string, number];");
      expect(() => descendant.insertElement(3, "boolean")).to.throw(errors.InvalidOperationError);
      expect(() => descendant.insertElement(-3, "boolean")).to.throw(errors.InvalidOperationError);
    });

    it("should preserve comments around elements", () => {
      doTest(
        "type T = [\n    string, // first\n    boolean\n];",
        1,
        "number",
        "type T = [\n    string, // first\n    number,\n    boolean\n];",
        "number",
      );
    });
  });

  describe(nameof<TupleTypeNode>("insertElements"), () => {
    it("should insert multiple elements at start, middle, and end", () => {
      const { sourceFile, descendant } = getNode("type T = [string, boolean];");
      const inserted = descendant.insertElements(1, ["number", "bigint"]);
      expect(sourceFile.getFullText()).to.equal("type T = [string, number, bigint, boolean];");
      expect(inserted.map(e => e.getText())).to.deep.equal(["number", "bigint"]);
    });

    it("should return empty array when given an empty array", () => {
      const { sourceFile, descendant } = getNode("type T = [string];");
      expect(descendant.insertElements(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("type T = [string];");
    });
  });

  describe(nameof<TupleTypeNode>("removeElement"), () => {
    it("should throw when none exist", () => {
      const { descendant } = getNode("type T = [];");
      expect(() => descendant.removeElement(0)).to.throw(errors.InvalidOperationError);
    });

    it("should throw for an out-of-range index", () => {
      const { descendant } = getNode("type T = [string];");
      expect(() => descendant.removeElement(1)).to.throw(errors.InvalidOperationError);
      expect(() => descendant.removeElement(-2)).to.throw(errors.InvalidOperationError);
    });

    it("should throw when given an element from another tuple or a forgotten element", () => {
      const { sourceFile, descendant } = getNode("type A = [string, boolean]; type B = [number];");
      const otherTuple = sourceFile.getDescendantsOfKind(SyntaxKind.TupleType)[1];
      expect(() => descendant.removeElement(otherTuple.getElements()[0])).to.throw(errors.InvalidOperationError);
      const removed = descendant.getElements()[0];
      descendant.removeElement(removed);
      expect(() => descendant.removeElement(removed)).to.throw(errors.InvalidOperationError);
    });

    describe("index", () => {
      function doTest(text: string, index: number, expectedText: string) {
        const { sourceFile, descendant } = getNode(text);
        const elements = descendant.getElements();
        const target = elements[index < 0 ? elements.length + index : index];
        const remaining = elements.filter(e => e !== target);
        const result = descendant.removeElement(index);
        expect(result).to.equal(descendant);
        expect(sourceFile.getFullText()).to.equal(expectedText);
        expect(target.wasForgotten()).to.be.true;
        expect(remaining.every(e => !e.wasForgotten())).to.be.true;
      }

      it("should remove at the start, middle, end, and with negative index", () => {
        doTest("type T = [string, number, boolean];", 0, "type T = [number, boolean];");
        doTest("type T = [string, number, boolean];", 1, "type T = [string, boolean];");
        doTest("type T = [string, number, boolean];", 2, "type T = [string, number];");
        doTest("type T = [string, number, boolean];", -1, "type T = [string, number];");
      });

      it("should remove the sole element and trailing commas", () => {
        doTest("type T = [string];", 0, "type T = [];");
        doTest("type T = [\n    string\n];", 0, "type T = [\n];");
        doTest("type T = [string, number,];", 1, "type T = [string];");
      });

      it("should remove from a multi-line tuple", () => {
        doTest("type T = [\n    string,\n    number,\n    boolean\n];", 0, "type T = [\n    number,\n    boolean\n];");
        doTest("type T = [\n    string,\n    number,\n    boolean\n];", 1, "type T = [\n    string,\n    boolean\n];");
        doTest("type T = [\n    string,\n    number,\n    boolean\n];", 2, "type T = [\n    string,\n    number\n];");
      });
    });

    describe("element", () => {
      it("should remove named, optional, and rest elements by node reference", () => {
        const { sourceFile, descendant } = getNode("type T = [a: string, b?: number, ...c: boolean[]];");
        const [, second, third] = descendant.getElements();
        descendant.removeElement(second).removeElement(third);
        expect(sourceFile.getFullText()).to.equal("type T = [a: string];");
        expect(second.wasForgotten()).to.be.true;
        expect(third.wasForgotten()).to.be.true;
      });
    });
  });
});
