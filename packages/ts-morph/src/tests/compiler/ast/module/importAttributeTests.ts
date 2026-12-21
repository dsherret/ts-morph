import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ImportAttribute, ImportAttributes, JSDocImportTag, QuoteKind } from "../../../../compiler";
import { Project } from "../../../../Project";
import { ImportAttributeStructure, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia } from "../../testHelpers";

describe("ImportAttribute", () => {
  function getImportAttribute(text: string) {
    return getInfoFromTextWithDescendant<ImportAttribute>(text, SyntaxKind.ImportAttribute);
  }

  function getImportAttributes(text: string) {
    return getInfoFromTextWithDescendant<ImportAttributes>(text, SyntaxKind.ImportAttributes);
  }

  describe(nameof<ImportAttribute>("getValue"), () => {
    it("should get the value expression", () => {
      expect(getImportAttribute(`import a from "foo" with { type: "json" };`).descendant.getValue().getText()).to.equal(`"json"`);
      expect(getImportAttribute(`type T = import("foo", { with: { type: 'json' } });`).descendant.getValue().getText()).to.equal(`'json'`);
    });
  });

  describe(nameof<ImportAttribute>("setValue"), () => {
    function doTest(text: string, value: string | WriterFunction, expectedText: string, quoteKind?: QuoteKind) {
      const { descendant, sourceFile, project } = getImportAttribute(text);
      if (quoteKind != null)
        project.manipulationSettings.set({ quoteKind });
      const result = descendant.setValue(value);
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should set the value with a string", () => {
      doTest(
        `import a from "foo" with { type: "json" };`,
        `"css"`,
        `import a from "foo" with { type: "css" };`,
      );
      doTest(
        `import a from "foo" with { type: "json" };`,
        `'css'`,
        `import a from "foo" with { type: 'css' };`,
      );
    });

    it("should set the value with a writer function respecting quoteKind", () => {
      doTest(
        `import a from "foo" with { type: "json" };`,
        writer => writer.quote("css"),
        `import a from "foo" with { type: "css" };`,
      );
      doTest(
        `import a from "foo" with { type: "json" };`,
        writer => writer.quote("css"),
        `import a from "foo" with { type: 'css' };`,
        QuoteKind.Single,
      );
    });

    it("should preserve leading comments before the value", () => {
      doTest(
        `import a from "foo" with { type: /* keep */ "json" };`,
        `"css"`,
        `import a from "foo" with { type: /* keep */ "css" };`,
      );
    });

    it("should work inside ImportTypeNode and JSDocImportTag", () => {
      doTest(
        `type T = import("foo", { with: { type: "json" } });`,
        `"css"`,
        `type T = import("foo", { with: { type: "css" } });`,
      );

      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/main.js", `/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`);
      const tag = sourceFile.getVariableStatements()[0].getJsDocs()[0].getTags()[0] as JSDocImportTag;
      tag.getAttributesOrThrow().getElementOrThrow("type").setValue(`"css"`);
      expect(sourceFile.getFullText()).to.equal(`/** @import Foo from "./data.json" with { type: "css" } */\nlet x;`);
    });

    it("should throw when given empty or whitespace text", () => {
      const text = `import a from "foo" with { type: "json" };`;
      const { descendant, sourceFile } = getImportAttribute(text);
      expect(() => descendant.setValue("")).to.throw(errors.ArgumentError);
      expect(() => descendant.setValue("   ")).to.throw(errors.ArgumentError);
      expect(() => descendant.setValue(() => {})).to.throw(errors.ArgumentError);
      expect(() => descendant.setValue(writer => writer.write("  "))).to.throw(errors.ArgumentError);
      expect(sourceFile.getFullText()).to.equal(text);
    });
  });

  describe(nameof<ImportAttribute>("remove"), () => {
    function doTest(text: string, index: number, expectedText: string) {
      const { sourceFile, descendant } = getImportAttributes(text);
      const elements = descendant.getElements();
      const target = elements[index];
      const siblings = elements.filter((_, i) => i !== index);
      target.remove();
      expect(target.wasForgotten()).to.be.true;
      expect(descendant.wasForgotten()).to.be.false;
      for (const sibling of siblings)
        expect(sibling.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove when it is the only element", () => {
      doTest(`import a from "foo" with {type: "json"};`, 0, `import a from "foo" with {};`);
      doTest(`import a from "foo" with { type: "json" };`, 0, `import a from "foo" with { };`);
      doTest(`import a from "foo" with { type: "json", };`, 0, `import a from "foo" with { };`);
      doTest(`import a from "foo" with {\n    type: "json"\n};`, 0, `import a from "foo" with {\n};`);
      doTest(`import a from "foo" with {\n    type: "json",\n};`, 0, `import a from "foo" with {\n};`);
    });

    it("should remove first, middle, and last elements on a single line", () => {
      doTest(`import a from "foo" with { a: "1", b: "2" };`, 0, `import a from "foo" with { b: "2" };`);
      doTest(`import a from "foo" with { a: "1", b: "2", c: "3" };`, 1, `import a from "foo" with { a: "1", c: "3" };`);
      doTest(`import a from "foo" with { a: "1", b: "2" };`, 1, `import a from "foo" with { a: "1" };`);
      doTest(`import a from "foo" with { a: "1", b: "2", };`, 1, `import a from "foo" with { a: "1" };`);
    });

    it("should remove first, middle, and last elements on separate lines", () => {
      doTest(
        `import a from "foo" with {\n    a: "1",\n    b: "2",\n    c: "3",\n};`,
        0,
        `import a from "foo" with {\n    b: "2",\n    c: "3",\n};`,
      );
      doTest(
        `import a from "foo" with {\n    a: "1",\n    b: "2",\n    c: "3",\n};`,
        1,
        `import a from "foo" with {\n    a: "1",\n    c: "3",\n};`,
      );
      doTest(
        `import a from "foo" with {\n    a: "1",\n    b: "2",\n    c: "3",\n};`,
        2,
        `import a from "foo" with {\n    a: "1",\n    b: "2"\n};`,
      );
      doTest(
        `import a from "foo" with {\n    a: "1",\n    b: "2"\n};`,
        1,
        `import a from "foo" with {\n    a: "1"\n};`,
      );
    });

    it("should remove inside ImportTypeNode and JSDocImportTag", () => {
      doTest(`type T = import("foo", { with: {type: "json"} });`, 0, `type T = import("foo", { with: {} });`);
      doTest(`type T = import("foo", { with: { a: "1", b: "2" } });`, 0, `type T = import("foo", { with: { b: "2" } });`);
      doTest(`type T = import("foo", { with: { a: "1", b: "2" } });`, 1, `type T = import("foo", { with: { a: "1" } });`);

      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/main.js", `/** @import Foo from "./data.json" with { type: "json", resolution: "bundled" } */\nlet x;`);
      const tag = sourceFile.getVariableStatements()[0].getJsDocs()[0].getTags()[0] as JSDocImportTag;
      tag.getAttributesOrThrow().getElementOrThrow("resolution").remove();
      expect(sourceFile.getFullText()).to.equal(`/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`);
    });
  });

  describe(nameof<ImportAttribute>("set"), () => {
    function doTest(text: string, structure: Partial<ImportAttributeStructure>, expectedText: string) {
      const { descendant, sourceFile } = getImportAttribute(text);
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should set everything when specified", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ImportAttributeStructure>> = {
        name: "test",
        value: "'asdf'",
      };
      doTest(
        "import * as a from 'test' with { name: 'value' };",
        structure,
        "import * as a from 'test' with { test: 'asdf' };",
      );
    });

    it("should not change anything when nothing is specified", () => {
      doTest("import * as a from 'test' with { name: 'value' };", {}, "import * as a from 'test' with { name: 'value' };");
      doTest("import * as a from 'test' with { name: 'value' };", { value: undefined }, "import * as a from 'test' with { name: 'value' };");
    });

    it("should throw without modifying the node when value is empty or whitespace", () => {
      const text = "import * as a from 'test' with { name: 'value' };";
      const { descendant, sourceFile } = getImportAttribute(text);
      expect(() => descendant.set({ value: "" })).to.throw(errors.ArgumentError);
      expect(() => descendant.set({ value: "   " })).to.throw(errors.ArgumentError);
      expect(() => descendant.set({ name: "other", value: "" })).to.throw(errors.ArgumentError);
      expect(sourceFile.getFullText()).to.equal(text);
    });

    it("should auto-quote invalid attribute names, preserve keywords and string literals, and respect quoteKind", () => {
      doTest(
        "import * as a from 'test' with { name: 'value' };",
        { name: "my-attr" },
        `import * as a from 'test' with { "my-attr": 'value' };`,
      );
      doTest(
        "import * as a from 'test' with { name: 'value' };",
        { name: "123" },
        `import * as a from 'test' with { "123": 'value' };`,
      );
      doTest(
        "import * as a from 'test' with { name: 'value' };",
        { name: "#foo" },
        `import * as a from 'test' with { "#foo": 'value' };`,
      );
      doTest(
        "import * as a from 'test' with { name: 'value' };",
        { name: "[x]" },
        `import * as a from 'test' with { "[x]": 'value' };`,
      );
      doTest(
        "import * as a from 'test' with { name: 'value' };",
        { name: "default" },
        "import * as a from 'test' with { default: 'value' };",
      );
      doTest(
        `import * as a from 'test' with { "my-attr": 'value' };`,
        { name: `"my-attr"` },
        `import * as a from 'test' with { "my-attr": 'value' };`,
      );

      const { descendant, sourceFile, project } = getImportAttribute(`import * as a from 'test' with { "my-attr": 'value' };`);
      descendant.set(descendant.getStructure());
      expect(sourceFile.getFullText()).to.equal(`import * as a from 'test' with { "my-attr": 'value' };`);

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      descendant.set({ name: "other-attr" });
      expect(sourceFile.getFullText()).to.equal(`import * as a from 'test' with { 'other-attr': 'value' };`);
    });
  });

  describe(nameof<ImportAttribute>("getStructure"), () => {
    it("should get the structure", () => {
      expect(getImportAttribute(`import a from "foo" with { type: "json" };`).descendant.getStructure()).to.deep.equal({
        kind: StructureKind.ImportAttribute,
        name: "type",
        value: `"json"`,
      });
      expect(getImportAttribute(`import a from "foo" with { "my-attr": 'val' };`).descendant.getStructure()).to.deep.equal({
        kind: StructureKind.ImportAttribute,
        name: `"my-attr"`,
        value: `'val'`,
      });
    });
  });
});
