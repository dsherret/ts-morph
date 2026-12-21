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

  describe(nameof<ImportAttributes>("setElements"), () => {
    it("should set elements inline when inside an import type node", () => {
      const { descendant, sourceFile } = getNode(`var t: import("testing", { with: { type: "json" } });`);
      expect(descendant.setElements([{ name: "resolution-mode", value: `"import"` }])).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(`var t: import("testing", { with: { "resolution-mode": "import" } });`);
      expect(descendant.getElements().map(e => e.getText())).to.deep.equal([`"resolution-mode": "import"`]);
    });

    it("should set empty elements when inside an import type node", () => {
      const { descendant, sourceFile } = getNode(`var t: import("testing", { with: { type: "json" } });`);
      expect(descendant.setElements([])).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(`var t: import("testing", { with: {} });`);
      expect(descendant.getElements()).to.deep.equal([]);
    });

    it("should set elements on legacy assert import type attributes", () => {
      const { descendant, sourceFile } = getNode(`var t: import("testing", { assert: { type: "json" } });`);
      expect(descendant.setElements([{ name: "type", value: `"css"` }])).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(`var t: import("testing", { assert: { type: "css" } });`);
    });

    it("should replace incomplete zero-width attributes on an import type node", () => {
      for (const text of [`var t: import("testing",);`, `var t: import("testing", { with: });`]) {
        const { descendant, sourceFile } = getNode(text);
        expect(descendant.setElements([{ name: "type", value: `"json"` }])).to.equal(descendant);
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(`var t: import("testing", { with: { type: "json" } });`);
        expect(descendant.getText()).to.equal(`{ type: "json" }`);
      }
    });

    it("should set elements on import and export declarations", () => {
      const { descendant: importAttrs, sourceFile: importSf } = getNode(`import {} from "./test" with { type: "json" };`);
      expect(importAttrs.setElements([{ name: "type", value: `"css"` }])).to.equal(importAttrs);
      expect(importAttrs.wasForgotten()).to.be.false;
      expect(importSf.getFullText()).to.equal(`import {} from "./test" with {\n    type: "css"\n};`);

      const { descendant: exportAttrs, sourceFile: exportSf } = getNode(`export {} from "./test" with { type: "json" };`);
      expect(exportAttrs.setElements([{ name: "type", value: `"css"` }])).to.equal(exportAttrs);
      expect(exportAttrs.wasForgotten()).to.be.false;
      expect(exportSf.getFullText()).to.equal(`export {} from "./test" with {\n    type: "css"\n};`);
    });
  });

  describe(nameof<ImportAttributes>("remove"), () => {
    it("should remove the attributes argument when inside an import type node", () => {
      const { descendant, sourceFile } = getNode(`var t: import("testing", { with: { type: "json" } }).Bar;`);
      descendant.remove();
      expect(descendant.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal(`var t: import("testing").Bar;`);
    });

    it("should remove legacy assert attributes when inside an import type node", () => {
      const { descendant, sourceFile } = getNode(`var t: import("testing", { assert: { type: "json" } }).Bar;`);
      descendant.remove();
      expect(descendant.wasForgotten()).to.be.true;
      expect(sourceFile.getFullText()).to.equal(`var t: import("testing").Bar;`);
    });

    it("should remove attributes from import and export declarations", () => {
      const { descendant: importAttrs, sourceFile: importSf } = getNode(`import {} from "./test" with { type: "json" };`);
      importAttrs.remove();
      expect(importAttrs.wasForgotten()).to.be.true;
      expect(importSf.getFullText()).to.equal(`import {} from "./test";`);

      const { descendant: exportAttrs, sourceFile: exportSf } = getNode(`export {} from "./test" with { type: "json" };`);
      exportAttrs.remove();
      expect(exportAttrs.wasForgotten()).to.be.true;
      expect(exportSf.getFullText()).to.equal(`export {} from "./test";`);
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
