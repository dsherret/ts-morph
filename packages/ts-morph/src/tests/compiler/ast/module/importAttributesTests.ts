import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { ImportAttributes, JSDocImportTag, QuoteKind } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { Project } from "../../../../Project";
import { ImportAttributeStructure, OptionalKind, StructureKind } from "../../../../structures";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("ImportAttributes", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<ImportAttributes>(text, SyntaxKind.ImportAttributes);
  }

  function getJsDocImportAttributes(text: string) {
    const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
    const sourceFile = project.createSourceFile("/main.js", text);
    const tag = sourceFile.getVariableStatements()[0].getJsDocs()[0].getTags()[0] as JSDocImportTag;
    return { project, sourceFile, tag, attributes: tag.getAttributesOrThrow() };
  }

  describe(nameof<ImportAttributes>("getToken"), () => {
    function doTest(text: string, expected: SyntaxKind.WithKeyword | SyntaxKind.AssertKeyword) {
      const { descendant } = getNode(text);
      const token = descendant.getToken();
      assert<IsExact<typeof token, SyntaxKind.WithKeyword | SyntaxKind.AssertKeyword>>(true);
      expect(token).to.equal(expected);
    }

    it("should get WithKeyword for import and export declarations", () => {
      doTest(`import a from "foo" with { type: "json" };`, SyntaxKind.WithKeyword);
      doTest(`export * from "foo" with { type: "json" };`, SyntaxKind.WithKeyword);
    });

    it("should get AssertKeyword for import and export declarations", () => {
      doTest(`import a from "foo" assert { type: "json" };`, SyntaxKind.AssertKeyword);
      doTest(`export * from "foo" assert { type: "json" };`, SyntaxKind.AssertKeyword);
    });

    it("should get the token inside an ImportTypeNode", () => {
      doTest(`type T = import("foo", { with: { type: "json" } });`, SyntaxKind.WithKeyword);
      doTest(`type T = import("foo", { assert: { type: "json" } });`, SyntaxKind.AssertKeyword);
    });

    it("should get the token inside a JSDocImportTag", () => {
      expect(getJsDocImportAttributes(`/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`).attributes.getToken())
        .to.equal(SyntaxKind.WithKeyword);
      expect(getJsDocImportAttributes(`/** @import Foo from "./data.json" assert { type: "json" } */\nlet x;`).attributes.getToken())
        .to.equal(SyntaxKind.AssertKeyword);
    });
  });

  describe(nameof<ImportAttributes>("getKeyword"), () => {
    function doTest(text: string, expectedKind: SyntaxKind, expectedText: string) {
      const { descendant } = getNode(text);
      const keyword = descendant.getKeyword();
      expect(keyword.getKind()).to.equal(expectedKind);
      expect(keyword.getText()).to.equal(expectedText);
    }

    it("should get the keyword for import and export declarations", () => {
      doTest(`import a from "foo" with { type: "json" };`, SyntaxKind.WithKeyword, "with");
      doTest(`import a from "foo" assert { type: "json" };`, SyntaxKind.AssertKeyword, "assert");
      doTest(`export * from "foo" with { type: "json" };`, SyntaxKind.WithKeyword, "with");
      doTest(`export * from "foo" assert { type: "json" };`, SyntaxKind.AssertKeyword, "assert");
    });

    it("should get the keyword inside an ImportTypeNode", () => {
      doTest(`type T = import("foo", { with: { type: "json" } });`, SyntaxKind.WithKeyword, "with");
      doTest(`type T = import("foo", { assert: { type: "json" } });`, SyntaxKind.AssertKeyword, "assert");
      doTest(`type T = import("foo", { /* a */ with /* b */ : /* c */ { type: "json" } });`, SyntaxKind.WithKeyword, "with");
    });

    it("should get the keyword inside a JSDocImportTag", () => {
      {
        const { attributes } = getJsDocImportAttributes(`/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`);
        expect(attributes.getKeyword().getKind()).to.equal(SyntaxKind.WithKeyword);
        expect(attributes.getKeyword().getText()).to.equal("with");
      }
      {
        const { attributes } = getJsDocImportAttributes(`/** @import Foo from "./data.json" assert { type: "json" } */\nlet x;`);
        expect(attributes.getKeyword().getKind()).to.equal(SyntaxKind.AssertKeyword);
        expect(attributes.getKeyword().getText()).to.equal("assert");
      }
    });

    it("should allow replacing assert with with", () => {
      {
        const { descendant, sourceFile } = getNode(`import a from "foo" assert { type: "json" };`);
        descendant.getKeyword().replaceWithText("with");
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" with { type: "json" };`);
      }
      {
        const { descendant, sourceFile } = getNode(`type T = import("foo", { assert: { type: "json" } });`);
        descendant.getKeyword().replaceWithText("with");
        expect(sourceFile.getFullText()).to.equal(`type T = import("foo", { with: { type: "json" } });`);
      }
    });
  });

  describe(nameof<ImportAttributes>("getElements"), () => {
    it("should get an empty array when empty", () => {
      const { descendant } = getNode(`import a from "foo" with {};`);
      expect(descendant.getElements()).to.deep.equal([]);
    });

    it("should get the elements in import declarations and import types", () => {
      const { descendant: importAttrs } = getNode(`import a from "foo" with { type: "json", resolution: "bundled" };`);
      expect(importAttrs.getElements().map(e => e.getText())).to.deep.equal([`type: "json"`, `resolution: "bundled"`]);

      const { descendant: importTypeAttrs } = getNode("var t: import('testing', { assert: { type: 'json' } });");
      expect(importTypeAttrs.getElements().find(e => e.getName() === "type")!.getText()).to.equal("type: 'json'");
    });
  });

  describe(nameof<ImportAttributes>("getElement"), () => {
    it("should get an element by name", () => {
      const { descendant } = getNode(`import a from "foo" with { type: "json", "my-attr": "val" };`);
      expect(descendant.getElement("type")?.getText()).to.equal(`type: "json"`);
      expect(descendant.getElement(`"my-attr"`)?.getText()).to.equal(`"my-attr": "val"`);
      expect(descendant.getElement("missing")).to.be.undefined;
    });

    it("should get an element by find function", () => {
      const { descendant } = getNode(`import a from "foo" with { type: "json", resolution: "bundled" };`);
      expect(descendant.getElement(e => e.getValue().getText() === `"bundled"`)?.getText()).to.equal(`resolution: "bundled"`);
      expect(descendant.getElement(e => e.getName() === "missing")).to.be.undefined;
    });

    it("should return undefined when empty and work inside ImportTypeNode", () => {
      expect(getNode(`import a from "foo" with {};`).descendant.getElement("type")).to.be.undefined;
      expect(getNode(`type T = import("foo", { with: { type: "json" } });`).descendant.getElement("type")?.getText())
        .to.equal(`type: "json"`);
    });
  });

  describe(nameof<ImportAttributes>("getElementOrThrow"), () => {
    it("should get an element by name or find function", () => {
      const { descendant } = getNode(`import a from "foo" with { type: "json", resolution: "bundled" };`);
      expect(descendant.getElementOrThrow("type").getText()).to.equal(`type: "json"`);
      expect(descendant.getElementOrThrow(e => e.getValue().getText() === `"bundled"`).getText()).to.equal(`resolution: "bundled"`);
    });

    it("should throw with the default error message when not found", () => {
      const { descendant } = getNode(`import a from "foo" with { type: "json" };`);
      expect(() => descendant.getElementOrThrow("missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find import attribute named 'missing'.");
      expect(() => descendant.getElementOrThrow(e => e.getName() === "missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find import attribute that matched the provided condition.");
    });

    it("should throw with a custom error message when provided", () => {
      const { descendant } = getNode(`import a from "foo" with { type: "json" };`);
      expect(() => descendant.getElementOrThrow("missing", "Custom message"))
        .to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => descendant.getElementOrThrow("missing", () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy message");
      expect(() => descendant.getElementOrThrow(e => e.getName() === "missing", "Custom predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom predicate message");
      expect(() => descendant.getElementOrThrow(e => e.getName() === "missing", () => "Custom lazy predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy predicate message");
    });
  });

  describe(nameof<ImportAttributes>("addElement"), () => {
    interface TestOptions {
      useNewLines?: boolean;
      useTrailingCommas?: boolean;
      insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces?: boolean;
      indentationText?: IndentationText;
      quoteKind?: QuoteKind;
    }

    function doTest(
      text: string,
      structure: OptionalKind<ImportAttributeStructure>,
      expectedText: string,
      expectedElementText: string,
      options: TestOptions = {},
    ) {
      const { sourceFile, project, descendant } = getNode(text);
      if (options.useTrailingCommas != null)
        project.manipulationSettings.set({ useTrailingCommas: options.useTrailingCommas });
      if (options.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces != null) {
        project.manipulationSettings.set({
          insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: options.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
        });
      }
      if (options.indentationText != null)
        project.manipulationSettings.set({ indentationText: options.indentationText });
      if (options.quoteKind != null)
        project.manipulationSettings.set({ quoteKind: options.quoteKind });

      const existing = descendant.getElements();
      const added = descendant.addElement(structure, options.useNewLines == null ? undefined : { useNewLines: options.useNewLines });
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(added.getText()).to.equal(expectedElementText);
      for (const el of existing)
        expect(el.wasForgotten()).to.be.false;
    }

    it("should add to empty import attributes", () => {
      doTest(`import a from "foo" with {};`, { name: "type", value: `"json"` }, `import a from "foo" with { type: "json" };`, `type: "json"`);
      doTest(`import a from "foo" with { };`, { name: "type", value: `"json"` }, `import a from "foo" with { type: "json" };`, `type: "json"`);
    });

    it("should respect insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces when false", () => {
      doTest(
        `import a from "foo" with {};`,
        { name: "type", value: `"json"` },
        `import a from "foo" with {type: "json"};`,
        `type: "json"`,
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
      doTest(
        `import a from "foo" with {type: "json"};`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with {type: "json", resolution: "bundled"};`,
        `resolution: "bundled"`,
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
    });

    it("should add to empty multi-line import attributes", () => {
      doTest(
        `import a from "foo" with {\n};`,
        { name: "type", value: `"json"` },
        `import a from "foo" with {\n    type: "json"\n};`,
        `type: "json"`,
      );
    });

    it("should add to single-line import attributes with and without trailing comma", () => {
      doTest(
        `import a from "foo" with { type: "json" };`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with { type: "json", resolution: "bundled" };`,
        `resolution: "bundled"`,
      );
      doTest(
        `import a from "foo" with { type: "json", };`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with { type: "json", resolution: "bundled" };`,
        `resolution: "bundled"`,
      );
    });

    it("should add to multi-line import attributes with and without trailing commas", () => {
      doTest(
        `import a from "foo" with {\n    type: "json"\n};`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with {\n    type: "json",\n    resolution: "bundled"\n};`,
        `resolution: "bundled"`,
      );
      doTest(
        `import a from "foo" with {\n  type: "json",\n};`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with {\n  type: "json",\n  resolution: "bundled"\n};`,
        `resolution: "bundled"`,
        { indentationText: IndentationText.TwoSpaces },
      );
      doTest(
        `import a from "foo" with {\n  type: "json",\n};`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with {\n  type: "json",\n  resolution: "bundled",\n};`,
        `resolution: "bundled"`,
        { indentationText: IndentationText.TwoSpaces, useTrailingCommas: true },
      );
    });

    it("should respect useTrailingCommas for multi-line and skip for single-line", () => {
      doTest(
        `import a from "foo" with { type: "json" };`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with { type: "json", resolution: "bundled" };`,
        `resolution: "bundled"`,
        { useTrailingCommas: true },
      );
      doTest(
        `import a from "foo" with {\n    type: "json"\n};`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with {\n    type: "json",\n    resolution: "bundled",\n};`,
        `resolution: "bundled"`,
        { useTrailingCommas: true },
      );
    });

    it("should respect explicit useNewLines option", () => {
      doTest(
        `import a from "foo" with {};`,
        { name: "type", value: `"json"` },
        `import a from "foo" with {\n    type: "json"\n};`,
        `type: "json"`,
        { useNewLines: true },
      );
      doTest(
        `import a from "foo" with {\n    type: "json"\n};`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with {\n    type: "json", resolution: "bundled" };`,
        `resolution: "bundled"`,
        { useNewLines: false },
      );
    });

    it("should auto-quote non-identifier names and respect quoteKind", () => {
      doTest(
        `import a from "foo" with { type: "json" };`,
        { kind: StructureKind.ImportAttribute, name: "my-attr", value: `"val"` },
        `import a from "foo" with { type: "json", "my-attr": "val" };`,
        `"my-attr": "val"`,
      );
      doTest(
        `import a from "foo" with { type: "json" };`,
        { name: "123", value: `"num"` },
        `import a from "foo" with { type: "json", "123": "num" };`,
        `"123": "num"`,
      );
      doTest(
        `import a from "foo" with { type: "json" };`,
        { name: "default", value: `"kw"` },
        `import a from "foo" with { type: "json", default: "kw" };`,
        `default: "kw"`,
      );
      doTest(
        `import a from "foo" with { type: "json" };`,
        { name: "my-attr", value: `'val'` },
        `import a from "foo" with { type: "json", 'my-attr': 'val' };`,
        `'my-attr': 'val'`,
        { quoteKind: QuoteKind.Single },
      );
    });

    it("should work with assert clauses and export declarations", () => {
      doTest(
        `import a from "foo" assert { type: "json" };`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" assert { type: "json", resolution: "bundled" };`,
        `resolution: "bundled"`,
      );
      doTest(
        `export * from "foo" with { type: "json" };`,
        { name: "resolution", value: `"bundled"` },
        `export * from "foo" with { type: "json", resolution: "bundled" };`,
        `resolution: "bundled"`,
      );
    });

    it("should work inside ImportTypeNode for empty, single-line, and multi-line forms", () => {
      doTest(
        `type T = import("a", { with: {} });`,
        { name: "type", value: `"json"` },
        `type T = import("a", { with: { type: "json" } });`,
        `type: "json"`,
      );
      doTest(
        `type T = import("a", { with: { type: "json" } });`,
        { name: "resolution", value: `"bundled"` },
        `type T = import("a", { with: { type: "json", resolution: "bundled" } });`,
        `resolution: "bundled"`,
      );
      doTest(
        `type T = import("a", {\n    with: {\n        type: "json",\n    },\n});`,
        { name: "resolution", value: `"bundled"` },
        `type T = import("a", {\n    with: {\n        type: "json",\n        resolution: "bundled",\n    },\n});`,
        `resolution: "bundled"`,
        { useTrailingCommas: true },
      );
      doTest(
        `function f() {\n  type T = import("a", {\n    with: {\n      type: "json",\n    },\n  });\n}`,
        { name: "resolution", value: `"bundled"` },
        `function f() {\n  type T = import("a", {\n    with: {\n      type: "json",\n      resolution: "bundled"\n    },\n  });\n}`,
        `resolution: "bundled"`,
        { indentationText: IndentationText.TwoSpaces },
      );
      doTest(
        `function f() {\n\ttype T = import("a", {\n\t\twith: {\n\t\t\ttype: "json",\n\t\t},\n\t});\n}`,
        { name: "resolution", value: `"bundled"` },
        `function f() {\n\ttype T = import("a", {\n\t\twith: {\n\t\t\ttype: "json",\n\t\t\tresolution: "bundled"\n\t\t},\n\t});\n}`,
        `resolution: "bundled"`,
        { indentationText: IndentationText.Tab },
      );
    });

    it("should work inside a JSDocImportTag", () => {
      const { sourceFile, attributes } = getJsDocImportAttributes(`/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`);
      const added = attributes.addElement({ name: "resolution", value: `"bundled"` });
      expect(added.getText()).to.equal(`resolution: "bundled"`);
      expect(sourceFile.getFullText()).to.equal(`/** @import Foo from "./data.json" with { type: "json", resolution: "bundled" } */\nlet x;`);
    });

    it("should preserve comments around elements", () => {
      doTest(
        `import a from "foo" with {\n    type: "json", // comment\n};`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with {\n    type: "json", // comment\n    resolution: "bundled"\n};`,
        `resolution: "bundled"`,
      );
      doTest(
        `import a from "foo" with { type: "json" /* comment */ };`,
        { name: "resolution", value: `"bundled"` },
        `import a from "foo" with { type: "json", /* comment */ resolution: "bundled" };`,
        `resolution: "bundled"`,
      );
    });

    it("should work after removing all existing elements", () => {
      const { sourceFile, descendant } = getNode(`import a from "foo" with { type: "json" };`);
      descendant.getElementOrThrow("type").remove();
      expect(sourceFile.getFullText()).to.equal(`import a from "foo" with { };`);
      descendant.addElement({ name: "type", value: `"css"` });
      expect(sourceFile.getFullText()).to.equal(`import a from "foo" with { type: "css" };`);
    });
  });

  describe(nameof<ImportAttributes>("addElements"), () => {
    it("should add multiple elements into empty, single-line, and multi-line import attributes", () => {
      {
        const { sourceFile, descendant } = getNode(`import a from "foo" with {};`);
        const added = descendant.addElements([
          { name: "type", value: `"json"` },
          { name: "my-attr", value: `"val"` },
        ]);
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" with { type: "json", "my-attr": "val" };`);
        expect(added.map(e => e.getText())).to.deep.equal([`type: "json"`, `"my-attr": "val"`]);
      }
      {
        const { sourceFile, project, descendant } = getNode(`import a from "foo" with {\n    type: "json"\n};`);
        project.manipulationSettings.set({ useTrailingCommas: true });
        const existing = descendant.getElements();
        const added = descendant.addElements([
          { name: "a", value: `"1"` },
          { name: "b", value: `"2"` },
        ]);
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" with {\n    type: "json",\n    a: "1",\n    b: "2",\n};`);
        expect(added.map(e => e.getText())).to.deep.equal([`a: "1"`, `b: "2"`]);
        expect(existing.every(e => !e.wasForgotten())).to.be.true;
      }
    });

    it("should return an empty array and leave source file unchanged when given an empty array", () => {
      const { sourceFile, descendant } = getNode(`import a from "foo" with { type: "json" };`);
      expect(descendant.addElements([])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal(`import a from "foo" with { type: "json" };`);
    });
  });

  describe(nameof<ImportAttributes>("insertElement"), () => {
    function doTest(
      text: string,
      index: number,
      structure: OptionalKind<ImportAttributeStructure>,
      expectedText: string,
      expectedElementText: string,
    ) {
      const { sourceFile, descendant } = getNode(text);
      const existing = descendant.getElements();
      const inserted = descendant.insertElement(index, structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(inserted.getText()).to.equal(expectedElementText);
      for (const el of existing)
        expect(el.wasForgotten()).to.be.false;
    }

    it("should insert at start, middle, end, and with negative indices on single line", () => {
      doTest(
        `import a from "foo" with { b: "2", c: "3" };`,
        0,
        { name: "a", value: `"1"` },
        `import a from "foo" with { a: "1", b: "2", c: "3" };`,
        `a: "1"`,
      );
      doTest(
        `import a from "foo" with { a: "1", c: "3" };`,
        1,
        { name: "b", value: `"2"` },
        `import a from "foo" with { a: "1", b: "2", c: "3" };`,
        `b: "2"`,
      );
      doTest(
        `import a from "foo" with { a: "1", b: "2" };`,
        2,
        { name: "c", value: `"3"` },
        `import a from "foo" with { a: "1", b: "2", c: "3" };`,
        `c: "3"`,
      );
      doTest(
        `import a from "foo" with { a: "1", c: "3" };`,
        -1,
        { name: "b", value: `"2"` },
        `import a from "foo" with { a: "1", b: "2", c: "3" };`,
        `b: "2"`,
      );
    });

    it("should insert at start and middle on multi-line preserving existing trailing commas", () => {
      doTest(
        `import a from "foo" with {\n    type: "json",\n};`,
        0,
        { name: "a", value: `"1"` },
        `import a from "foo" with {\n    a: "1",\n    type: "json",\n};`,
        `a: "1"`,
      );
      doTest(
        `import a from "foo" with {\n    a: "1",\n    c: "3",\n};`,
        1,
        { name: "b", value: `"2"` },
        `import a from "foo" with {\n    a: "1",\n    b: "2",\n    c: "3",\n};`,
        `b: "2"`,
      );
    });

    it("should insert inside ImportTypeNode", () => {
      doTest(
        `type T = import("a", { with: { b: "2" } });`,
        0,
        { name: "a", value: `"1"` },
        `type T = import("a", { with: { a: "1", b: "2" } });`,
        `a: "1"`,
      );
      doTest(
        `type T = import("a", {\n    with: {\n        a: "1",\n        c: "3",\n    },\n});`,
        1,
        { name: "b", value: `"2"` },
        `type T = import("a", {\n    with: {\n        a: "1",\n        b: "2",\n        c: "3",\n    },\n});`,
        `b: "2"`,
      );
    });

    it("should throw for an out-of-range index", () => {
      const { descendant } = getNode(`import a from "foo" with { type: "json" };`);
      expect(() => descendant.insertElement(2, { name: "b", value: `"2"` })).to.throw(errors.InvalidOperationError);
      expect(() => descendant.insertElement(-2, { name: "b", value: `"2"` })).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<ImportAttributes>("insertElements"), () => {
    it("should insert multiple elements at start, middle, and negative index", () => {
      {
        const { sourceFile, descendant } = getNode(`import a from "foo" with { c: "3" };`);
        const inserted = descendant.insertElements(0, [{ name: "a", value: `"1"` }, { name: "b", value: `"2"` }]);
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" with { a: "1", b: "2", c: "3" };`);
        expect(inserted.map(e => e.getText())).to.deep.equal([`a: "1"`, `b: "2"`]);
      }
      {
        const { sourceFile, descendant } = getNode(`type T = import("a", {\n    with: {\n        a: "1",\n        d: "4",\n    },\n});`);
        const inserted = descendant.insertElements(-1, [{ name: "b", value: `"2"` }, { name: "c-d", value: `"3"` }]);
        expect(sourceFile.getFullText()).to.equal(
          `type T = import("a", {\n    with: {\n        a: "1",\n        b: "2",\n        "c-d": "3",\n        d: "4",\n    },\n});`,
        );
        expect(inserted.map(e => e.getText())).to.deep.equal([`b: "2"`, `"c-d": "3"`]);
      }
    });

    it("should return an empty array when given an empty array", () => {
      const { sourceFile, descendant } = getNode(`import a from "foo" with { type: "json" };`);
      expect(descendant.insertElements(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal(`import a from "foo" with { type: "json" };`);
    });
  });

  describe(nameof<ImportAttributes>("setElements"), () => {
    it("should set elements and preserve the with or assert keyword", () => {
      {
        const { sourceFile, descendant } = getNode(`import a from "foo" with { old: "1" };`);
        const keyword = descendant.getKeyword();
        const oldAttr = descendant.getElements()[0];
        const result = descendant.setElements([{ name: "type", value: `"json"` }, { name: "my-attr", value: `"val"` }]);
        expect(result).to.equal(descendant);
        expect(descendant.wasForgotten()).to.be.false;
        expect(keyword.wasForgotten()).to.be.false;
        expect(oldAttr.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" with {\n    type: "json",\n    "my-attr": "val"\n};`);
      }
      {
        const { sourceFile, descendant } = getNode(`import a from "foo" assert { old: "1" };`);
        descendant.setElements([{ name: "type", value: `"json"` }]);
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" assert {\n    type: "json"\n};`);
      }
      {
        const { sourceFile, descendant } = getNode(`export * from "foo" assert { old: "1" };`);
        descendant.setElements([{ name: "type", value: `"json"` }]);
        expect(sourceFile.getFullText()).to.equal(`export * from "foo" assert {\n    type: "json"\n};`);
      }
    });

    it("should set elements cleanly inside ImportTypeNode without corrupting outer braces or keyword", () => {
      {
        const { sourceFile, descendant } = getNode(`type T = import("a", { with: { type: "json" } });`);
        const keyword = descendant.getKeyword();
        descendant.setElements([{ name: "type", value: `"css"` }]);
        expect(descendant.wasForgotten()).to.be.false;
        expect(keyword.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(`type T = import("a", { with: { type: "css" } });`);
      }
      {
        const { sourceFile, descendant } = getNode(`type T = import("a", { assert: { type: "json" } });`);
        descendant.setElements([{ name: "type", value: `"css"` }]);
        expect(sourceFile.getFullText()).to.equal(`type T = import("a", { assert: { type: "css" } });`);
      }
      {
        for (const text of [`var t: import("testing",);`, `var t: import("testing", { with: });`]) {
          const { descendant, sourceFile } = getNode(text);
          expect(descendant.setElements([{ name: "type", value: `"json"` }])).to.equal(descendant);
          expect(descendant.wasForgotten()).to.be.false;
          expect(sourceFile.getFullText()).to.equal(`var t: import("testing", { with: { type: "json" } });`);
          expect(descendant.getText()).to.equal(`{ type: "json" }`);
        }
      }
      {
        const { sourceFile, descendant } = getNode(`type T = import("a", {\n    with: {\n        type: "json",\n    },\n});`);
        descendant.setElements([{ name: "type", value: `"css"` }, { name: "other", value: `"val"` }]);
        expect(sourceFile.getFullText()).to.equal(
          `type T = import("a", {\n    with: {\n        type: "css",\n        other: "val"\n    },\n});`,
        );
      }
    });

    it("should write empty braces when given an empty array", () => {
      {
        const { sourceFile, descendant } = getNode(`import a from "foo" with { type: "json" };`);
        descendant.setElements([]);
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" with {};`);
      }
      {
        const { sourceFile, descendant } = getNode(`import a from "foo" assert { type: "json" };`);
        descendant.setElements([]);
        expect(sourceFile.getFullText()).to.equal(`import a from "foo" assert {};`);
      }
      {
        const { sourceFile, descendant } = getNode(`type T = import("a", { with: { type: "json" } });`);
        descendant.setElements([]);
        expect(sourceFile.getFullText()).to.equal(`type T = import("a", { with: {} });`);
      }
    });

    it("should set elements inside a JSDocImportTag", () => {
      {
        const { sourceFile, attributes } = getJsDocImportAttributes(`/** @import Foo from "./data.json" with { old: "1" } */\nlet x;`);
        const oldAttr = attributes.getElements()[0];
        const oldValue = oldAttr.getValue();
        attributes.setElements([{ name: "type", value: `"json"` }]);
        expect(attributes.wasForgotten()).to.be.false;
        expect(oldAttr.wasForgotten()).to.be.true;
        expect(oldValue.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(`/** @import Foo from "./data.json" with {\n    type: "json"\n} */\nlet x;`);
      }
      {
        const { sourceFile, attributes } = getJsDocImportAttributes(`/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`);
        attributes.setElements([]);
        expect(attributes.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(`/** @import Foo from "./data.json" with {} */\nlet x;`);
      }
    });

    it("should forget previously wrapped elements and their descendants when the syntax list has not been wrapped", () => {
      const replacementCases: OptionalKind<ImportAttributeStructure>[][] = [
        [],
        [{ name: "type", value: `"json"` }],
        [{ name: "type", value: `"json"` }, { name: "other", value: `"val"` }],
      ];

      for (const replacement of replacementCases) {
        {
          const { sourceFile } = getInfoFromText(`import a from "foo" with { old: "1" };`);
          const attributes = sourceFile.getImportDeclarations()[0].getAttributesOrThrow();
          const oldAttr = attributes.getElements()[0];
          const oldName = oldAttr.getNameNode();
          const oldValue = oldAttr.getValue();
          attributes.setElements(replacement);
          expect(attributes.wasForgotten()).to.be.false;
          expect(oldAttr.wasForgotten()).to.be.true;
          expect(oldName.wasForgotten()).to.be.true;
          expect(oldValue.wasForgotten()).to.be.true;
          expect(attributes.getElements().length).to.equal(replacement.length);
        }
        {
          const { sourceFile } = getInfoFromText(`type T = import("a", { with: { old: "1" } });`);
          const attributes = sourceFile.getTypeAliases()[0].getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.ImportType).getAttributesOrThrow();
          const oldAttr = attributes.getElements()[0];
          const oldName = oldAttr.getNameNode();
          const oldValue = oldAttr.getValue();
          attributes.setElements(replacement);
          expect(attributes.wasForgotten()).to.be.false;
          expect(oldAttr.wasForgotten()).to.be.true;
          expect(oldName.wasForgotten()).to.be.true;
          expect(oldValue.wasForgotten()).to.be.true;
          expect(attributes.getElements().length).to.equal(replacement.length);
        }
      }
    });
  });

  describe(nameof<ImportAttributes>("remove"), () => {
    it("should remove import attributes from import and export declarations", () => {
      {
        const { sourceFile, descendant } = getNode(`import a from "foo" with { type: "json" };`);
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(`import a from "foo";`);
      }
      {
        const { sourceFile, descendant } = getNode(`export * from "foo" assert { type: "json" };`);
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(`export * from "foo";`);
      }
    });

    it("should remove import attributes cleanly from ImportTypeNode", () => {
      {
        const { sourceFile, descendant } = getNode(`type T = import("foo", { with: { type: "json" } });`);
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(`type T = import("foo");`);
      }
      {
        const { sourceFile, descendant } = getNode(`type T = import("foo", { assert: { type: "json" }, }).Bar<Baz>;`);
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(`type T = import("foo").Bar<Baz>;`);
      }
      {
        const { sourceFile, descendant } = getNode(`type T = typeof import("foo", {\n    with: {\n        type: "json",\n    },\n});`);
        descendant.remove();
        expect(descendant.wasForgotten()).to.be.true;
        expect(sourceFile.getFullText()).to.equal(`type T = typeof import("foo");`);
      }
    });

    it("should remove import attributes from a JSDocImportTag", () => {
      const { sourceFile, attributes } = getJsDocImportAttributes(`/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`);
      attributes.remove();
      expect(attributes.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal(`/** @import Foo from "./data.json" */\nlet x;`);
    });
  });

  describe(nameof<ImportAttributes>("getIndentationLevel"), () => {
    it("should get the indentation level for declarations and multi-line import types", () => {
      expect(getNode(`import a from "x" with {\n    type: "json"\n};`).descendant.getIndentationLevel()).to.equal(0);
      expect(getNode(`declare module "foo" {\n    import a from "x" with {\n        type: "json"\n    };\n}`).descendant.getIndentationLevel()).to.equal(1);
      expect(getNode(`type T = import("x", {\n    with: {\n        type: "json",\n    },\n});`).descendant.getIndentationLevel()).to.equal(1);
      expect(
        getNode(`function f() {\n    type T = import("x", {\n        with: {\n            type: "json",\n        },\n    });\n}`).descendant
          .getIndentationLevel(),
      )
        .to.equal(2);
    });
  });
});
