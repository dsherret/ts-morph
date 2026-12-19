import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ObjectBindingPattern } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { BindingElementStructure, OptionalKind, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfoFromTextWithBindingPattern(text: string) {
  const info = getInfoFromTextWithDescendant<ObjectBindingPattern>(text, SyntaxKind.ObjectBindingPattern);
  return { ...info, bindingPattern: info.descendant };
}

describe("ObjectBindingPattern", () => {
  describe(nameof<ObjectBindingPattern>("getElements"), () => {
    function doTest(text: string, expectedTexts: string[]) {
      const { bindingPattern } = getInfoFromTextWithBindingPattern(text);
      expect(bindingPattern.getElements().map(e => e.getText())).to.deep.equal(expectedTexts);
    }

    it("should get the elements when empty", () => {
      doTest("const {} = obj;", []);
    });

    it("should get the elements", () => {
      doTest("const { t, u, ...v } = { t: 1, u: 2 };", ["t", "u", "...v"]);
    });
  });

  describe(nameof<ObjectBindingPattern>("getElement"), () => {
    it("should get an element by name", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a, b = 1, c: d, ...rest } = obj;");
      expect(bindingPattern.getElement("a")?.getText()).to.equal("a");
      expect(bindingPattern.getElement("b")?.getText()).to.equal("b = 1");
      expect(bindingPattern.getElement("d")?.getText()).to.equal("c: d");
      expect(bindingPattern.getElement("c")).to.be.undefined;
      expect(bindingPattern.getElement("rest")?.getText()).to.equal("...rest");
    });

    it("should get a nested element by its binding name", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a: { b }, c: [d] } = obj;");
      expect(bindingPattern.getElement("b")?.getText()).to.equal("a: { b }");
      expect(bindingPattern.getElement("d")?.getText()).to.equal("c: [d]");
      expect(bindingPattern.getElement("a")).to.be.undefined;
    });

    it("should get an element by a find function", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a, prop: alias = 1, ...rest } = obj;");
      expect(bindingPattern.getElement(e => e.getPropertyNameNode()?.getText() === "prop")?.getText()).to.equal("prop: alias = 1");
      expect(bindingPattern.getElement(e => e.isRest())?.getText()).to.equal("...rest");
      expect(bindingPattern.getElement(e => e.hasInitializer())?.getText()).to.equal("prop: alias = 1");
      expect(bindingPattern.getElement(e => e.getName() === "missing")).to.be.undefined;
    });

    it("should return undefined when not found or empty", () => {
      expect(getInfoFromTextWithBindingPattern("const { a } = obj;").bindingPattern.getElement("b")).to.be.undefined;
      expect(getInfoFromTextWithBindingPattern("const {} = obj;").bindingPattern.getElement("a")).to.be.undefined;
    });
  });

  describe(nameof<ObjectBindingPattern>("getElementOrThrow"), () => {
    it("should get an element by name", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a, b: c } = obj;");
      expect(bindingPattern.getElementOrThrow("a").getText()).to.equal("a");
      expect(bindingPattern.getElementOrThrow("c").getText()).to.equal("b: c");
    });

    it("should get an element by a find function", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a, b: c } = obj;");
      expect(bindingPattern.getElementOrThrow(e => e.getPropertyNameNode()?.getText() === "b").getText()).to.equal("b: c");
    });

    it("should throw with the default error message when not found", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a } = obj;");
      expect(() => bindingPattern.getElementOrThrow("missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find binding element named 'missing'.");
      expect(() => bindingPattern.getElementOrThrow(e => e.getName() === "missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find binding element that matched the provided condition.");
    });

    it("should throw with a custom error message when provided", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a } = obj;");
      expect(() => bindingPattern.getElementOrThrow("missing", "Custom message"))
        .to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => bindingPattern.getElementOrThrow("missing", () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy message");
      expect(() => bindingPattern.getElementOrThrow(e => e.getName() === "missing", "Custom predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom predicate message");
      expect(() => bindingPattern.getElementOrThrow(e => e.getName() === "missing", () => "Custom lazy predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy predicate message");
    });
  });

  describe(nameof<ObjectBindingPattern>("addElement"), () => {
    interface TestOptions {
      useNewLines?: boolean;
      useTrailingCommas?: boolean;
      insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces?: boolean;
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
      if (options.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces != null) {
        project.manipulationSettings.set({
          insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: options.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
        });
      }
      const existingElements = bindingPattern.getElements();
      const added = bindingPattern.addElement(structureOrText, options.useNewLines == null ? undefined : { useNewLines: options.useNewLines });
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(added.getText()).to.equal(expectedElementText);
      for (const existing of existingElements)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should add to an empty object binding pattern", () => {
      doTest("const {} = obj;", "a", "const { a } = obj;", "a");
    });

    it("should add to an empty object binding pattern with inner spaces", () => {
      doTest("const { } = obj;", { name: "a" }, "const { a } = obj;", "a");
    });

    it("should respect insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces when false", () => {
      doTest("const {} = obj;", "a", "const {a} = obj;", "a", { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false });
      doTest("const {a} = obj;", "b", "const {a, b} = obj;", "b", { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false });
    });

    it("should add to an empty multi-line object binding pattern", () => {
      doTest("const {\n} = obj;", { name: "a" }, "const {\n    a\n} = obj;", "a");
    });

    it("should add to a single-line object binding pattern", () => {
      doTest("const { a } = obj;", "b", "const { a, b } = obj;", "b");
    });

    it("should add to a single-line object binding pattern with a trailing comma", () => {
      doTest("const { a, } = obj;", "b", "const { a, b } = obj;", "b");
    });

    it("should add to a multi-line object binding pattern", () => {
      doTest("const {\n    a\n} = obj;", "b", "const {\n    a,\n    b\n} = obj;", "b");
    });

    it("should add with structure options", () => {
      doTest(
        "const { a } = obj;",
        { kind: StructureKind.BindingElement, propertyName: "prop", name: "alias", initializer: "1" },
        "const { a, prop: alias = 1 } = obj;",
        "prop: alias = 1",
      );
      doTest(
        "const { a } = obj;",
        { propertyName: "\"foo-bar\"", name: "fooBar" },
        "const { a, \"foo-bar\": fooBar } = obj;",
        "\"foo-bar\": fooBar",
      );
      doTest(
        "const { a } = obj;",
        { propertyName: "[key]", name: "val", initializer: writer => writer.write("42") },
        "const { a, [key]: val = 42 } = obj;",
        "[key]: val = 42",
      );
      doTest(
        "const { a } = obj;",
        { propertyName: "nested", name: "{ b, c }" },
        "const { a, nested: { b, c } } = obj;",
        "nested: { b, c }",
      );
      doTest(
        "const { a } = obj;",
        { name: "rest", isRest: true },
        "const { a, ...rest } = obj;",
        "...rest",
      );
    });

    it("should add with a writer function", () => {
      doTest("const { a } = obj;", writer => writer.write("b = 1"), "const { a, b = 1 } = obj;", "b = 1");
      doTest("const {} = obj;", writer => writer.newLine().writeLine("a"), "const {\n    a\n} = obj;", "a");
    });

    it("should respect useTrailingCommas for multi-line and skip for single-line", () => {
      doTest("const { a } = obj;", "b", "const { a, b } = obj;", "b", { useTrailingCommas: true });
      doTest("const {\n    a\n} = obj;", "b", "const {\n    a,\n    b,\n} = obj;", "b", { useTrailingCommas: true });
    });

    it("should not add a trailing comma after a rest element even when useTrailingCommas is true", () => {
      doTest(
        "const {\n    a,\n} = obj;",
        { name: "rest", isRest: true },
        "const {\n    a,\n    ...rest\n} = obj;",
        "...rest",
        { useTrailingCommas: true },
      );
      doTest(
        "const {\n    a,\n} = obj;",
        "...rest",
        "const {\n    a,\n    ...rest\n} = obj;",
        "...rest",
        { useTrailingCommas: true },
      );
      doTest(
        "const {\n    a,\n} = obj;",
        "...rest // rest",
        "const {\n    a,\n    ...rest // rest\n} = obj;",
        "...rest",
        { useTrailingCommas: true },
      );
    });

    it("should still add a trailing comma when '...' appears inside an initializer or nested pattern", () => {
      doTest(
        "const {\n    a,\n} = obj;",
        { name: "b", initializer: `", ..."` },
        `const {\n    a,\n    b = ", ...",\n} = obj;`,
        `b = ", ..."`,
        { useTrailingCommas: true },
      );
      doTest(
        "const {\n    a,\n} = obj;",
        { propertyName: "nested", name: "{ ...inner }" },
        "const {\n    a,\n    nested: { ...inner },\n} = obj;",
        "nested: { ...inner }",
        { useTrailingCommas: true },
      );
    });

    it("should respect explicit useNewLines option", () => {
      doTest("const { a } = obj;", "b", "const { a,\n    b\n} = obj;", "b", { useNewLines: true });
      doTest("const {\n    a\n} = obj;", "b", "const {\n    a, b } = obj;", "b", { useNewLines: false });
    });

    it("should preserve single-line style when a single element has a multi-line initializer", () => {
      doTest(
        "const { a = {\n    x: 1\n} } = obj;",
        "b",
        "const { a = {\n    x: 1\n}, b } = obj;",
        "b",
      );
    });

    it("should preserve indentation inside a function", () => {
      doTest(
        "function f() {\n    const {\n        a\n    } = obj;\n}",
        "b",
        "function f() {\n    const {\n        a,\n        b\n    } = obj;\n}",
        "b",
      );
    });

    it("should preserve indentation with two-space and tab settings", () => {
      {
        const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("function f() {\n  const {\n    a\n  } = obj;\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
        bindingPattern.addElement("b");
        expect(sourceFile.getFullText()).to.equal("function f() {\n  const {\n    a,\n    b\n  } = obj;\n}");
      }
      {
        const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("function f() {\n\tconst {\n\t\ta\n\t} = obj;\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.Tab });
        bindingPattern.addElement("b");
        expect(sourceFile.getFullText()).to.equal("function f() {\n\tconst {\n\t\ta,\n\t\tb\n\t} = obj;\n}");
      }
    });

    it("should preserve indentation inside a multi-line nested object binding pattern", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const {\n    a: {\n        b\n    }\n} = obj;");
      const nested = bindingPattern.getElements()[0].getNameNode() as ObjectBindingPattern;
      nested.addElement("c");
      expect(sourceFile.getFullText()).to.equal("const {\n    a: {\n        b,\n        c\n    }\n} = obj;");
    });

    it("should work inside a multi-line parameter declaration", () => {
      doTest(
        "function f({\n    a\n}: { a: number; b: string }) {}",
        "b",
        "function f({\n    a,\n    b\n}: { a: number; b: string }) {}",
        "b",
      );
    });

    it("should work inside a parameter declaration", () => {
      doTest(
        "function f({ a }: { a: number; b: string }) {}",
        "b",
        "function f({ a, b }: { a: number; b: string }) {}",
        "b",
      );
      doTest(
        "function f({} = {}) {}",
        { name: "a", initializer: "1" },
        "function f({ a = 1 } = {}) {}",
        "a = 1",
      );
    });

    it("should work inside a for-of statement", () => {
      doTest(
        "for (const { a } of items) {}",
        "b",
        "for (const { a, b } of items) {}",
        "b",
      );
    });

    it("should work inside an array binding pattern", () => {
      doTest(
        "const [{ a }] = arr;",
        "b",
        "const [{ a, b }] = arr;",
        "b",
      );
    });

    it("should work inside a nested binding element", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a: { b }, c } = obj;");
      const nested = bindingPattern.getElements()[0].getNameNode() as ObjectBindingPattern;
      const added = nested.addElement("d");
      expect(added.getText()).to.equal("d");
      expect(sourceFile.getFullText()).to.equal("const { a: { b, d }, c } = obj;");
    });

    it("should work inside a variable declaration with a type annotation", () => {
      doTest(
        "const { a }: { a: number; b: string } = obj;",
        "b",
        "const { a, b }: { a: number; b: string } = obj;",
        "b",
      );
    });

    it("should work after removing all existing elements", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a } = obj;");
      bindingPattern.getElementOrThrow("a").remove();
      expect(sourceFile.getFullText()).to.equal("const { } = obj;");
      bindingPattern.addElement({ propertyName: "x", name: "y" });
      expect(sourceFile.getFullText()).to.equal("const { x: y } = obj;");
    });

    it("should throw without modifying the file when adding an invalid rest structure", () => {
      const text = "const { a } = obj;";
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
        expect(() => bindingPattern.addElement({ name: "rest", isRest: true, propertyName: "prop" })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(text);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
        expect(() => bindingPattern.addElement({ name: "rest", isRest: true, initializer: "1" })).to.throw(errors.InvalidOperationError);
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });

    it("should work inside an empty nested binding element", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a: {} } = obj;");
      const nested = bindingPattern.getElements()[0].getNameNode() as ObjectBindingPattern;
      nested.addElement({ name: "b", initializer: "1" });
      expect(sourceFile.getFullText()).to.equal("const { a: { b = 1 } } = obj;");
    });
  });

  describe(nameof<ObjectBindingPattern>("addElements"), () => {
    it("should add multiple mixed elements into an empty binding pattern", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const {} = obj;");
      const added = bindingPattern.addElements([
        "a",
        { propertyName: "prop", name: "b", initializer: "1" },
        writer => writer.write("...rest"),
      ]);
      expect(sourceFile.getFullText()).to.equal("const { a, prop: b = 1, ...rest } = obj;");
      expect(added.map(e => e.getText())).to.deep.equal(["a", "prop: b = 1", "...rest"]);
    });

    it("should add multiple elements onto a multi-line binding pattern", () => {
      const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("const {\n    a\n} = obj;");
      project.manipulationSettings.set({ useTrailingCommas: true });
      const added = bindingPattern.addElements([{ name: "b" }, { propertyName: "c", name: "d" }]);
      expect(sourceFile.getFullText()).to.equal("const {\n    a,\n    b,\n    c: d,\n} = obj;");
      expect(added.map(e => e.getText())).to.deep.equal(["b", "c: d"]);
    });

    it("should not add a trailing comma when adding multiple elements ending in a rest element", () => {
      const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("const {\n} = obj;");
      project.manipulationSettings.set({ useTrailingCommas: true });
      const added = bindingPattern.addElements([{ name: "a" }, { name: "rest", isRest: true }]);
      expect(sourceFile.getFullText()).to.equal("const {\n    a,\n    ...rest\n} = obj;");
      expect(added.map(e => e.getText())).to.deep.equal(["a", "...rest"]);
    });

    it("should add multiple elements from a single string or writer function", () => {
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a } = obj;");
        const added = bindingPattern.addElements("b, c: d = 1");
        expect(sourceFile.getFullText()).to.equal("const { a, b, c: d = 1 } = obj;");
        expect(added.map(e => e.getText())).to.deep.equal(["b", "c: d = 1"]);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a } = obj;");
        const added = bindingPattern.addElements(writer => writer.write("b, c"));
        expect(sourceFile.getFullText()).to.equal("const { a, b, c } = obj;");
        expect(added.map(e => e.getText())).to.deep.equal(["b", "c"]);
      }
    });

    it("should do nothing when given empty inputs", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a } = obj;");
      expect(bindingPattern.addElements([])).to.deep.equal([]);
      expect(bindingPattern.addElements("")).to.deep.equal([]);
      expect(bindingPattern.addElements("   ")).to.deep.equal([]);
      expect(bindingPattern.addElements(() => {})).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("const { a } = obj;");
    });
  });

  describe(nameof<ObjectBindingPattern>("insertElement"), () => {
    function doTest(
      text: string,
      index: number,
      structureOrText: OptionalKind<BindingElementStructure> | string | WriterFunction,
      expectedText: string,
      expectedElementText: string,
      options?: { useNewLines?: boolean },
    ) {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern(text);
      const existingElements = bindingPattern.getElements();
      const inserted = bindingPattern.insertElement(index, structureOrText, options);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(inserted.getText()).to.equal(expectedElementText);
      for (const existing of existingElements)
        expect(existing.wasForgotten()).to.be.false;
    }

    it("should insert at the start", () => {
      doTest("const { b, c } = obj;", 0, "a", "const { a, b, c } = obj;", "a");
      doTest("const {\n    b,\n    c\n} = obj;", 0, { name: "a" }, "const {\n    a,\n    b,\n    c\n} = obj;", "a");
    });

    it("should insert in the middle", () => {
      doTest("const { a, c } = obj;", 1, "b", "const { a, b, c } = obj;", "b");
      doTest("const {\n    a,\n    c\n} = obj;", 1, { propertyName: "x", name: "b" }, "const {\n    a,\n    x: b,\n    c\n} = obj;", "x: b");
    });

    it("should insert at the end", () => {
      doTest("const { a, b } = obj;", 2, "c", "const { a, b, c } = obj;", "c");
    });

    it("should insert before a rest element", () => {
      doTest("const { a, ...rest } = obj;", 1, "b", "const { a, b, ...rest } = obj;", "b");
    });

    it("should insert before a rest element in a multi-line pattern when useTrailingCommas is true", () => {
      const { sourceFile, project, bindingPattern } = getInfoFromTextWithBindingPattern("const {\n    ...rest\n} = obj;");
      project.manipulationSettings.set({ useTrailingCommas: true });
      const inserted = bindingPattern.insertElement(0, "a");
      expect(inserted.getText()).to.equal("a");
      expect(sourceFile.getFullText()).to.equal("const {\n    a,\n    ...rest\n} = obj;");
    });

    it("should support negative indices", () => {
      doTest("const { a, c } = obj;", -1, "b", "const { a, b, c } = obj;", "b");
      doTest("const { b, c } = obj;", -2, "a", "const { a, b, c } = obj;", "a");
    });

    it("should throw for an out-of-range index", () => {
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const { a, b } = obj;");
      expect(() => bindingPattern.insertElement(3, "c")).to.throw(errors.InvalidOperationError);
      expect(() => bindingPattern.insertElement(-3, "c")).to.throw(errors.InvalidOperationError);
    });

    it("should preserve comments around elements", () => {
      doTest(
        "const {\n    a // one\n} = obj;",
        1,
        "b",
        "const {\n    a, // one\n    b\n} = obj;",
        "b",
      );
      doTest(
        "const {\n    a, // one\n    c\n} = obj;",
        1,
        "b",
        "const {\n    a, // one\n    b,\n    c\n} = obj;",
        "b",
      );
      doTest(
        "const { a /* comment */ } = obj;",
        1,
        "b",
        "const { a, /* comment */ b } = obj;",
        "b",
      );
    });

    it("should insert at start on new line when specifying useNewLines", () => {
      doTest("const { b, c } = obj;", 0, "a", "const {\n    a,\n    b, c } = obj;", "a", { useNewLines: true });
    });
  });

  describe(nameof<ObjectBindingPattern>("insertElements"), () => {
    it("should insert multiple elements at start, middle, and end", () => {
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { c, d } = obj;");
        const existing = bindingPattern.getElements();
        const inserted = bindingPattern.insertElements(0, ["a", { name: "b", initializer: "2" }]);
        expect(sourceFile.getFullText()).to.equal("const { a, b = 2, c, d } = obj;");
        expect(inserted.map(e => e.getText())).to.deep.equal(["a", "b = 2"]);
        expect(existing.every(e => !e.wasForgotten())).to.be.true;
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a, d } = obj;");
        const inserted = bindingPattern.insertElements(1, ["b", "c"]);
        expect(sourceFile.getFullText()).to.equal("const { a, b, c, d } = obj;");
        expect(inserted.map(e => e.getText())).to.deep.equal(["b", "c"]);
      }
      {
        const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const {\n    a,\n    d\n} = obj;");
        const inserted = bindingPattern.insertElements(-1, [{ name: "b" }, { propertyName: "x", name: "c" }]);
        expect(sourceFile.getFullText()).to.equal("const {\n    a,\n    b,\n    x: c,\n    d\n} = obj;");
        expect(inserted.map(e => e.getText())).to.deep.equal(["b", "x: c"]);
      }
    });

    it("should stay single-line when multiple elements share a line", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a, d,\n    e, f\n} = obj;");
      const inserted = bindingPattern.insertElements(1, ["b", "c"]);
      expect(sourceFile.getFullText()).to.equal("const { a, b, c, d,\n    e, f\n} = obj;");
      expect(inserted.map(e => e.getText())).to.deep.equal(["b", "c"]);
    });

    it("should return empty array when given an empty array", () => {
      const { sourceFile, bindingPattern } = getInfoFromTextWithBindingPattern("const { a } = obj;");
      expect(bindingPattern.insertElements(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("const { a } = obj;");
    });
  });

  describe(nameof<ObjectBindingPattern>("getIndentationLevel"), () => {
    it("should get the indentation level of the line the pattern starts on", () => {
      expect(getInfoFromTextWithBindingPattern("const {\n    a\n} = obj;").bindingPattern.getIndentationLevel()).to.equal(0);
      expect(getInfoFromTextWithBindingPattern("function f() {\n    const {\n        a\n    } = obj;\n}").bindingPattern.getIndentationLevel()).to.equal(1);
      const { bindingPattern } = getInfoFromTextWithBindingPattern("const {\n    a: {\n        b\n    }\n} = obj;");
      expect(bindingPattern.getIndentationLevel()).to.equal(0);
      expect((bindingPattern.getElements()[0].getNameNode() as ObjectBindingPattern).getIndentationLevel()).to.equal(1);
    });
  });
});
