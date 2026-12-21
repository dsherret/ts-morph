import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ImportAttribute, ImportAttributes, QuoteKind } from "../../../../compiler";
import { ImportAttributeStructure } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromTextWithDescendant, OptionalKindAndTrivia } from "../../testHelpers";

describe("importAttributes", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<ImportAttributes>(text, SyntaxKind.ImportAttributes);
  }

  describe(nameof<ImportAttributes>("getElements"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getNode(text);
      expect(descendant.getElements().find(e => e.getName() === "type")!.getText()).to.equal(expected);
    }

    it("should get the assert clause", () => {
      doTest("var t: import('testing', { assert: { type: 'json' } });", "type: 'json'");
    });
  });
});

describe("ImportAttribute", () => {
  function getImportAttribute(text: string) {
    return getInfoFromTextWithDescendant<ImportAttribute>(text, SyntaxKind.ImportAttribute);
  }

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
});
