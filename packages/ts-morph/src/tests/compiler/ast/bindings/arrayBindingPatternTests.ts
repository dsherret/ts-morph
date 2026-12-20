import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ArrayBindingPattern, Node, OmittedExpression } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { BindingElementStructure, OptionalKind, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfoFromTextWithBindingPattern(text: string) {
  const info = getInfoFromTextWithDescendant<ArrayBindingPattern>(text, SyntaxKind.ArrayBindingPattern);
  return { ...info, bindingPattern: info.descendant };
}

describe("ArrayBindingPattern", () => {
  describe(nameof<ArrayBindingPattern>("getElements"), () => {
    function doTest(text: string, expectedTexts: string[]) {
      const { bindingPattern } = getInfoFromTextWithBindingPattern(text);
      expect(bindingPattern.getElements().map(e => e.getText())).to.deep.equal(expectedTexts);
    }

    it("should get the elements when empty", () => {
      doTest("const [] = arr;", []);
    });

    it("should get the elements", () => {
      doTest("const [t, u, ...v] = [1, 2, 3];", ["t", "u", "...v"]);
    });

    it("should get omitted expressions", () => {
      doTest("const [, a, , b] = arr;", ["", "a", "", "b"]);
      doTest("const [,] = arr;", [""]);
    });
  });

  describe(nameof<ArrayBindingPattern>("addElement"), () => {
    interface TestOptions {
      useNewLines?: boolean;
      useTrailingCommas?: boolean;
    }

    function doTest(
      text: string,
      structureOrText: OptionalKind<BindingElementStructure> | string | WriterFunction,
      expectedText: string,
      expectedElementText: string,
      options: TestOptions = {},
    ) {
      const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern(text);
      if (options.useTrailingCommas != null)
        project.manipulationSettings.set({ useTrailingCommas: options.useTrailingCommas });
      const existingBindingElements = bindingPattern.getElements().filter(e => !Node.isOmittedExpression(e));
      const added = bindingPattern.addElement(structureOrText, options.useNewLines == null ? undefined : { useNewLines: options.useNewLines });
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(added.getText()).to.equal(expectedElementText);
      for (const existing of existingBindingElements)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should add to an empty array binding pattern", () => {
      doTest("const [] = arr;", "a", "const [a] = arr;", "a");
    });

    it("should add to an empty array binding pattern with inner spaces", () => {
      doTest("const [ ] = arr;", { name: "a" }, "const [a] = arr;", "a");
    });

    it("should add to an empty multi-line array binding pattern", () => {
      doTest("const [\n] = arr;", { name: "a" }, "const [\n    a\n] = arr;", "a");
    });

    it("should add to a single-line array binding pattern", () => {
      doTest("const [a] = arr;", "b", "const [a, b] = arr;", "b");
    });

    it("should add to a single-line array binding pattern with a trailing comma", () => {
      doTest("const [a,] = arr;", "b", "const [a, b] = arr;", "b");
    });

    it("should add to a multi-line array binding pattern", () => {
      doTest("const [\n    a\n] = arr;", "b", "const [\n    a,\n    b\n] = arr;", "b");
    });

    it("should add with structure options", () => {
      doTest(
        "const [a] = arr;",
        { kind: StructureKind.BindingElement, name: "b", initializer: "1" },
        "const [a, b = 1] = arr;",
        "b = 1",
      );
      doTest(
        "const [a] = arr;",
        { name: "val", initializer: writer => writer.write("42") },
        "const [a, val = 42] = arr;",
        "val = 42",
      );
      doTest(
        "const [a] = arr;",
        { name: "[b, c]" },
        "const [a, [b, c]] = arr;",
        "[b, c]",
      );
      doTest(
        "const [a] = arr;",
        { name: "{ x }" },
        "const [a, { x }] = arr;",
        "{ x }",
      );
      doTest(
        "const [a] = arr;",
        { name: "rest", isRest: true },
        "const [a, ...rest] = arr;",
        "...rest",
      );
    });

    it("should add with a writer function", () => {
      doTest("const [a] = arr;", writer => writer.write("b = 1"), "const [a, b = 1] = arr;", "b = 1");
      doTest("const [] = arr;", writer => writer.newLine().writeLine("a"), "const [\n    a\n] = arr;", "a");
    });

    it("should add an omitted element when given empty or whitespace text", () => {
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [] = arr;");
        const added = bindingPattern.addElement("");
        expect(Node.isOmittedExpression(added)).to.be.true;
        expect(sourceFile.getFullText()).to.equal("const [,] = arr;");
        expect(bindingPattern.getElements().length).to.equal(1);
      }
      doTest("const [a] = arr;", "", "const [a, ,] = arr;", "");
      doTest("const [a] = arr;", "   ", "const [a, ,] = arr;", "");
      doTest("const [a,] = arr;", "", "const [a, ,] = arr;", "");
      doTest("const [,] = arr;", "", "const [, ,] = arr;", "");
      doTest("const [\n    a\n] = arr;", "", "const [\n    a,\n    ,\n] = arr;", "");
      doTest("const [\n] = arr;", "", "const [\n    ,\n] = arr;", "", { useTrailingCommas: true });
    });

    it("should add a regular element after an existing omitted element", () => {
      doTest("const [,] = arr;", "b", "const [, b] = arr;", "b");
      doTest("const [a, ,] = arr;", "b", "const [a, , b] = arr;", "b");
      doTest("const [\n    ,\n] = arr;", "b", "const [\n    ,\n    b\n] = arr;", "b");
      doTest("const [\n    ,\n] = arr;", "b", "const [\n    ,\n    b,\n] = arr;", "b", { useTrailingCommas: true });
      doTest("const [\n    ,\n] = arr;", "...rest", "const [\n    ,\n    ...rest\n] = arr;", "...rest", { useTrailingCommas: true });
      doTest("const [, /* c */] = arr;", "b", "const [, /* c */ b] = arr;", "b");
      doTest("const [\n    ,\n    /* c */\n] = arr;", "b", "const [\n    ,\n    b\n    /* c */\n] = arr;", "b");
    });

    it("should respect useTrailingCommas for multi-line and skip for single-line", () => {
      doTest("const [a] = arr;", "b", "const [a, b] = arr;", "b", { useTrailingCommas: true });
      doTest("const [\n    a\n] = arr;", "b", "const [\n    a,\n    b,\n] = arr;", "b", { useTrailingCommas: true });
    });

    it("should not add a trailing comma after a rest element even when useTrailingCommas is true", () => {
      doTest(
        "const [\n    a,\n] = arr;",
        { name: "rest", isRest: true },
        "const [\n    a,\n    ...rest\n] = arr;",
        "...rest",
        { useTrailingCommas: true },
      );
      doTest(
        "const [\n    a,\n] = arr;",
        "...rest",
        "const [\n    a,\n    ...rest\n] = arr;",
        "...rest",
        { useTrailingCommas: true },
      );
      doTest(
        "const [\n    a,\n] = arr;",
        "...rest // rest",
        "const [\n    a,\n    ...rest // rest\n] = arr;",
        "...rest",
        { useTrailingCommas: true },
      );
    });

    it("should still add a trailing comma when '...' appears inside an initializer or nested pattern", () => {
      doTest(
        "const [\n    a,\n] = arr;",
        { name: "b", initializer: `", ..."` },
        `const [\n    a,\n    b = ", ...",\n] = arr;`,
        `b = ", ..."`,
        { useTrailingCommas: true },
      );
      doTest(
        "const [\n    a,\n] = arr;",
        "[...inner]",
        "const [\n    a,\n    [...inner],\n] = arr;",
        "[...inner]",
        { useTrailingCommas: true },
      );
    });

    it("should respect explicit useNewLines option", () => {
      doTest("const [a] = arr;", "b", "const [a,\n    b\n] = arr;", "b", { useNewLines: true });
      doTest("const [\n    a\n] = arr;", "b", "const [\n    a, b] = arr;", "b", { useNewLines: false });
    });

    it("should preserve single-line style when a single element has a multi-line initializer", () => {
      doTest(
        "const [a = {\n    x: 1\n}] = arr;",
        "b",
        "const [a = {\n    x: 1\n}, b] = arr;",
        "b",
      );
    });

    it("should preserve indentation inside a function and with custom indentation settings", () => {
      doTest(
        "function f() {\n    const [\n        a\n    ] = arr;\n}",
        "b",
        "function f() {\n    const [\n        a,\n        b\n    ] = arr;\n}",
        "b",
      );
      {
        const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("function f() {\n  const [\n    a\n  ] = arr;\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
        bindingPattern.addElement("b");
        expect(sourceFile.getFullText()).to.equal("function f() {\n  const [\n    a,\n    b\n  ] = arr;\n}");
      }
      {
        const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("function f() {\n\tconst [\n\t\ta\n\t] = arr;\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.Tab });
        bindingPattern.addElement("b");
        expect(sourceFile.getFullText()).to.equal("function f() {\n\tconst [\n\t\ta,\n\t\tb\n\t] = arr;\n}");
      }
    });

    it("should preserve indentation inside nested patterns, parameters, and for-of statements", () => {
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [\n    [\n        a\n    ]\n] = arr;");
        const nested = bindingPattern.getElements()[0].asKindOrThrow(SyntaxKind.BindingElement).getNameNode() as ArrayBindingPattern;
        nested.addElement("b");
        expect(sourceFile.getFullText()).to.equal("const [\n    [\n        a,\n        b\n    ]\n] = arr;");
      }
      doTest(
        "function f([\n    a\n]: number[]) {}",
        "b",
        "function f([\n    a,\n    b\n]: number[]) {}",
        "b",
      );
      doTest(
        "for (const [a] of items) {}",
        "b",
        "for (const [a, b] of items) {}",
        "b",
      );
      doTest(
        "const { items: [a] } = obj;",
        "b",
        "const { items: [a, b] } = obj;",
        "b",
      );
    });

    it("should throw without modifying the file when adding an invalid structure", () => {
      const text = "const [a] = arr;";
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
        expect(() => bindingPattern.addElement({ propertyName: "prop", name: "b" })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(text);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
        expect(() => bindingPattern.addElement({ name: "rest", isRest: true, initializer: "1" })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(text);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
        expect(() => bindingPattern.addElement({ name: "" })).to.throw(errors.InvalidOperationError);
        expect(() => bindingPattern.addElement({ name: "   " })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });
  });

  describe(nameof<ArrayBindingPattern>("addElements"), () => {
    it("should add multiple mixed elements including omitted slots into an empty binding pattern", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [] = arr;");
      const added = bindingPattern.addElements([
        "a",
        "",
        { name: "b", initializer: "1" },
        writer => writer.write("...rest"),
      ]);
      expect(sourceFile.getFullText()).to.equal("const [a, , b = 1, ...rest] = arr;");
      expect(added.map(e => e.getText())).to.deep.equal(["a", "", "b = 1", "...rest"]);
      expect(Node.isOmittedExpression(added[1])).to.be.true;
    });

    it("should handle leading, trailing, and consecutive omitted slots", () => {
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [] = arr;");
        const added = bindingPattern.addElements(["", "a"]);
        expect(sourceFile.getFullText()).to.equal("const [, a] = arr;");
        expect(added.map(e => e.getText())).to.deep.equal(["", "a"]);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [] = arr;");
        const added = bindingPattern.addElements(["a", ""]);
        expect(sourceFile.getFullText()).to.equal("const [a, ,] = arr;");
        expect(added.map(e => e.getText())).to.deep.equal(["a", ""]);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [] = arr;");
        const added = bindingPattern.addElements(["", ""]);
        expect(sourceFile.getFullText()).to.equal("const [, ,] = arr;");
        expect(added.map(e => e.getText())).to.deep.equal(["", ""]);
      }
    });

    it("should add multiple elements onto a multi-line binding pattern", () => {
      const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("const [\n    a\n] = arr;");
      project.manipulationSettings.set({ useTrailingCommas: true });
      const added = bindingPattern.addElements([{ name: "b" }, "", { name: "c" }]);
      expect(sourceFile.getFullText()).to.equal("const [\n    a,\n    b,\n    ,\n    c,\n] = arr;");
      expect(added.map(e => e.getText())).to.deep.equal(["b", "", "c"]);
    });

    it("should not add a trailing comma when adding multiple elements ending in a rest element", () => {
      const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("const [\n] = arr;");
      project.manipulationSettings.set({ useTrailingCommas: true });
      const added = bindingPattern.addElements([{ name: "a" }, { name: "rest", isRest: true }]);
      expect(sourceFile.getFullText()).to.equal("const [\n    a,\n    ...rest\n] = arr;");
      expect(added.map(e => e.getText())).to.deep.equal(["a", "...rest"]);
    });

    it("should add multiple elements from a writer function", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a] = arr;");
      const added = bindingPattern.addElements(writer => writer.write("b, c"));
      expect(sourceFile.getFullText()).to.equal("const [a, b, c] = arr;");
      expect(added.map(e => e.getText())).to.deep.equal(["b", "c"]);
    });

    it("should do nothing when given empty inputs", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a] = arr;");
      expect(bindingPattern.addElements([])).to.deep.equal([]);
      expect(bindingPattern.addElements(() => {})).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("const [a] = arr;");
    });
  });

  describe(nameof<ArrayBindingPattern>("insertElement"), () => {
    function doTest(
      text: string,
      index: number,
      structureOrText: OptionalKind<BindingElementStructure> | string | WriterFunction,
      expectedText: string,
      expectedElementText: string,
      options?: { useNewLines?: boolean },
    ) {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
      const existingBindingElements = bindingPattern.getElements().filter(e => !Node.isOmittedExpression(e));
      const inserted = bindingPattern.insertElement(index, structureOrText, options);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(inserted.getText()).to.equal(expectedElementText);
      for (const existing of existingBindingElements)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should insert at the start, middle, and end", () => {
      doTest("const [b, c] = arr;", 0, "a", "const [a, b, c] = arr;", "a");
      doTest("const [a, c] = arr;", 1, "b", "const [a, b, c] = arr;", "b");
      doTest("const [a, b] = arr;", 2, "c", "const [a, b, c] = arr;", "c");
      doTest("const [\n    b,\n    c\n] = arr;", 0, { name: "a" }, "const [\n    a,\n    b,\n    c\n] = arr;", "a");
      doTest("const [\n    a,\n    c\n] = arr;", 1, { name: "b" }, "const [\n    a,\n    b,\n    c\n] = arr;", "b");
    });

    it("should insert before a rest element", () => {
      doTest("const [a, ...rest] = arr;", 1, "b", "const [a, b, ...rest] = arr;", "b");
    });

    it("should insert omitted elements at start, middle, and end", () => {
      doTest("const [a] = arr;", 0, "", "const [, a] = arr;", "");
      doTest("const [a, b] = arr;", 1, "", "const [a, , b] = arr;", "");
      doTest("const [a, b] = arr;", 2, "", "const [a, b, ,] = arr;", "");
      doTest("const [\n    a,\n    b\n] = arr;", 1, "", "const [\n    a,\n    ,\n    b\n] = arr;", "");
    });

    it("should insert elements around existing omitted elements", () => {
      doTest("const [,] = arr;", 0, "a", "const [a, ,] = arr;", "a");
      doTest("const [,] = arr;", 0, "", "const [, ,] = arr;", "");
      doTest("const [, b] = arr;", 1, "a", "const [, a, b] = arr;", "a");
      doTest("const [a, ,] = arr;", 1, "b", "const [a, b, ,] = arr;", "b");
      doTest("const [, ,] = arr;", 1, "a", "const [, a, ,] = arr;", "a");
      doTest("const [a, , b] = arr;", 2, "x", "const [a, , x, b] = arr;", "x");
      doTest("const [\n    ,\n] = arr;", 0, "a", "const [\n    a,\n    ,\n] = arr;", "a");
      doTest("const [\n    a,\n    ,\n    b\n] = arr;", 1, "x", "const [\n    a,\n    x,\n    ,\n    b\n] = arr;", "x");
      doTest("const [\n    a,\n    ,\n    b\n] = arr;", 2, "x", "const [\n    a,\n    ,\n    x,\n    b\n] = arr;", "x");
      doTest("const [\n    ,\n    ,\n] = arr;", 1, "a", "const [\n    ,\n    a,\n    ,\n] = arr;", "a");
    });

    it("should support negative indices", () => {
      doTest("const [a, c] = arr;", -1, "b", "const [a, b, c] = arr;", "b");
      doTest("const [b, c] = arr;", -2, "a", "const [a, b, c] = arr;", "a");
    });

    it("should throw for an out-of-range index", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const [a, b] = arr;");
      expect(() => bindingPattern.insertElement(3, "c")).to.throw(errors.InvalidOperationError);
      expect(() => bindingPattern.insertElement(-3, "c")).to.throw(errors.InvalidOperationError);
    });

    it("should preserve comments around elements", () => {
      doTest(
        "const [\n    a // one\n] = arr;",
        1,
        "b",
        "const [\n    a, // one\n    b\n] = arr;",
        "b",
      );
      doTest(
        "const [\n    a, // one\n    ,\n    c\n] = arr;",
        1,
        "b",
        "const [\n    a, // one\n    b,\n    ,\n    c\n] = arr;",
        "b",
      );
      doTest(
        "const [\n    a,\n    /* hole */\n    ,\n] = arr;",
        1,
        "b",
        "const [\n    a,\n    b,\n    /* hole */\n    ,\n] = arr;",
        "b",
      );
    });
  });

  describe(nameof<ArrayBindingPattern>("insertElements"), () => {
    it("should insert multiple elements at start, middle, and end", () => {
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [c, d] = arr;");
        const existing = bindingPattern.getElements();
        const inserted = bindingPattern.insertElements(0, ["a", { name: "b", initializer: "2" }]);
        expect(sourceFile.getFullText()).to.equal("const [a, b = 2, c, d] = arr;");
        expect(inserted.map(e => e.getText())).to.deep.equal(["a", "b = 2"]);
        expect(existing.every(e => !e.wasForgotten())).to.be.true;
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a, d] = arr;");
        const inserted = bindingPattern.insertElements(1, ["", "b", ""]);
        expect(sourceFile.getFullText()).to.equal("const [a, , b, , d] = arr;");
        expect(inserted.map(e => e.getText())).to.deep.equal(["", "b", ""]);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [\n    a,\n    d\n] = arr;");
        const inserted = bindingPattern.insertElements(-1, ["b", "c"]);
        expect(sourceFile.getFullText()).to.equal("const [\n    a,\n    b,\n    c,\n    d\n] = arr;");
        expect(inserted.map(e => e.getText())).to.deep.equal(["b", "c"]);
      }
    });

    it("should stay single-line when multiple elements share a line", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a, d,\n    e, f\n] = arr;");
      const inserted = bindingPattern.insertElements(1, ["b", "c"]);
      expect(sourceFile.getFullText()).to.equal("const [a, b, c, d,\n    e, f\n] = arr;");
      expect(inserted.map(e => e.getText())).to.deep.equal(["b", "c"]);
    });

    it("should return empty array when given an empty array", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a] = arr;");
      expect(bindingPattern.insertElements(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("const [a] = arr;");
    });
  });

  describe(nameof<ArrayBindingPattern>("removeElement"), () => {
    it("should throw when none exist", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const [] = arr;");
      expect(() => bindingPattern.removeElement(0)).to.throw(errors.InvalidOperationError);
    });

    it("should throw for an out-of-range index", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const [a] = arr;");
      expect(() => bindingPattern.removeElement(1)).to.throw(errors.InvalidOperationError);
      expect(() => bindingPattern.removeElement(-2)).to.throw(errors.InvalidOperationError);
    });

    it("should throw when given an element from another binding pattern or a forgotten element", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a, c] = x; const [b] = y;");
      const otherPattern = sourceFile.getDescendantsOfKind(SyntaxKind.ArrayBindingPattern)[1];
      expect(() => bindingPattern.removeElement(otherPattern.getElements()[0])).to.throw(errors.InvalidOperationError);
      const removed = bindingPattern.getElements()[0];
      bindingPattern.removeElement(removed);
      expect(() => bindingPattern.removeElement(removed)).to.throw(errors.InvalidOperationError);
    });

    it("should support a full add and remove lifecycle with omitted slots", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [] = arr;");
      bindingPattern.addElement("");
      expect(sourceFile.getFullText()).to.equal("const [,] = arr;");
      bindingPattern.addElement("a");
      expect(sourceFile.getFullText()).to.equal("const [, a] = arr;");
      bindingPattern.insertElements(1, ["", ""]);
      expect(sourceFile.getFullText()).to.equal("const [, , , a] = arr;");
      expect(bindingPattern.getElements().length).to.equal(4);
      bindingPattern.removeElement(3).removeElement(0).removeElement(0).removeElement(0);
      expect(sourceFile.getFullText()).to.equal("const [] = arr;");
      expect(bindingPattern.getElements().length).to.equal(0);
    });

    describe("index", () => {
      function doTest(text: string, index: number, expectedText: string) {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
        const elements = bindingPattern.getElements();
        const target = elements[index < 0 ? elements.length + index : index];
        const remaining = elements.filter(e => e !== target);
        const result = bindingPattern.removeElement(index);
        expect(result).to.equal(bindingPattern);
        expect(sourceFile.getFullText()).to.equal(expectedText);
        expect(target.wasForgotten()).to.be.true;
        expect(remaining.every(e => !e.wasForgotten())).to.be.true;
      }

      it("should remove at the start, middle, end, and with negative index", () => {
        doTest("const [a, b, c] = arr;", 0, "const [b, c] = arr;");
        doTest("const [a, b, c] = arr;", 1, "const [a, c] = arr;");
        doTest("const [a, b, c] = arr;", 2, "const [a, b] = arr;");
        doTest("const [a, b, c] = arr;", -1, "const [a, b] = arr;");
      });

      it("should remove the sole element", () => {
        doTest("const [a] = arr;", 0, "const [] = arr;");
        doTest("const [\n    a\n] = arr;", 0, "const [\n] = arr;");
        doTest("const [,] = arr;", 0, "const [] = arr;");
        doTest("const [\n    ,\n] = arr;", 0, "const [\n] = arr;");
      });

      it("should remove with trailing comma", () => {
        doTest("const [a, b,] = arr;", 1, "const [a] = arr;");
      });

      it("should handle omitted expressions cleanly", () => {
        doTest("const [, a] = arr;", 0, "const [a] = arr;");
        doTest("const [, a] = arr;", 1, "const [,] = arr;");
        doTest("const [a, ,] = arr;", 0, "const [,] = arr;");
        doTest("const [a, ,] = arr;", 1, "const [a] = arr;");
        doTest("const [a, , b] = arr;", 1, "const [a, b] = arr;");
        doTest("const [a, , b] = arr;", 2, "const [a, ,] = arr;");
        doTest("const [, ,] = arr;", 0, "const [,] = arr;");
        doTest("const [, ,] = arr;", 1, "const [,] = arr;");
        doTest("const [\n    ,\n    b\n] = arr;", 0, "const [\n    b\n] = arr;");
        doTest("const [\n    a,\n    ,\n    b\n] = arr;", 1, "const [\n    a,\n    b\n] = arr;");
        doTest("const [\n    a, // keep me\n    ,\n    b\n] = arr;", 1, "const [\n    a, // keep me\n    b\n] = arr;");
        doTest("const [\n    a, /* keep me */\n    ,\n    b\n] = arr;", 1, "const [\n    a, /* keep me */\n    b\n] = arr;");
        doTest("const [a /* keep me */, , b] = arr;", 1, "const [a /* keep me */, b] = arr;");
        doTest("const [\n    a,\n    ,\n] = arr;", 1, "const [\n    a\n] = arr;");
      });

      it("should remove from a multi-line array binding pattern", () => {
        doTest("const [\n    a,\n    b,\n    c\n] = arr;", 0, "const [\n    b,\n    c\n] = arr;");
        doTest("const [\n    a,\n    b,\n    c\n] = arr;", 1, "const [\n    a,\n    c\n] = arr;");
        doTest("const [\n    a,\n    b,\n    c\n] = arr;", 2, "const [\n    a,\n    b\n] = arr;");
      });
    });

    describe("element", () => {
      it("should remove by BindingElement and OmittedExpression", () => {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a, , b, ...rest] = arr;");
        const [, omitted, b] = bindingPattern.getElements();
        bindingPattern.removeElement(omitted).removeElement(b);
        expect(sourceFile.getFullText()).to.equal("const [a, ...rest] = arr;");
        expect(omitted.wasForgotten()).to.be.true;
        expect(b.wasForgotten()).to.be.true;
      });

      it("should support calling remove() directly on an OmittedExpression", () => {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const [a, , b] = arr;");
        const omitted = bindingPattern.getElements()[1] as OmittedExpression;
        omitted.remove();
        expect(sourceFile.getFullText()).to.equal("const [a, b] = arr;");
        expect(omitted.wasForgotten()).to.be.true;
      });
    });
  });

  describe(nameof<ArrayBindingPattern>("getIndentationLevel"), () => {
    it("should get the indentation level of the line the pattern starts on", () => {
      expect(getInfoFromTextWithBindingPattern("const [\n    a\n] = arr;").bindingPattern.getIndentationLevel()).to.equal(0);
      expect(getInfoFromTextWithBindingPattern("function f() {\n    const [\n        a\n    ] = arr;\n}").bindingPattern.getIndentationLevel()).to.equal(1);
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const [\n    [\n        a\n    ]\n] = arr;");
      expect(bindingPattern.getIndentationLevel()).to.equal(0);
      expect((bindingPattern.getElements()[0].asKindOrThrow(SyntaxKind.BindingElement).getNameNode() as ArrayBindingPattern).getIndentationLevel()).to.equal(1);
    });
  });
});
