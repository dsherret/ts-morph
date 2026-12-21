import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { NamespaceExport, QuoteKind } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("NamespaceExport", () => {
  function getNamespaceExport(text: string) {
    return getInfoFromTextWithDescendant<NamespaceExport>(text, SyntaxKind.NamespaceExport, { filePath: "main.ts" });
  }

  describe(nameof<NamespaceExport>("setName"), () => {
    it("should only change what's imported", () => {
      const { descendant, sourceFile, project } = getNamespaceExport("export * as ts from './file';");
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}\nexport class newName {}");
      const importSourceFile = project.createSourceFile("file2.ts", "import { ts } from './main'; const t = ts;");
      descendant.setName("tsNew");
      expect(sourceFile.getText()).to.equal("export * as tsNew from './file';");
      expect(otherSourceFile.getText()).to.equal("export class name {}\nexport class newName {}");
      expect(importSourceFile.getText()).to.equal("import { ts } from './main'; const t = ts;");
    });

    it("should allow keywords unquoted, quote invalid names, avoid double-quoting, and respect quoteKind", () => {
      const { descendant, sourceFile, project } = getNamespaceExport("export * as ns from './file';");
      descendant.setName("default");
      expect(sourceFile.getText()).to.equal("export * as default from './file';");
      descendant.setName("a-b");
      expect(sourceFile.getText()).to.equal(`export * as "a-b" from './file';`);
      descendant.setName("123");
      expect(sourceFile.getText()).to.equal(`export * as "123" from './file';`);
      descendant.setName("#foo");
      expect(sourceFile.getText()).to.equal(`export * as "#foo" from './file';`);
      descendant.setName("[x]");
      expect(sourceFile.getText()).to.equal(`export * as "[x]" from './file';`);
      descendant.setName(`"a-b"`);
      expect(sourceFile.getText()).to.equal(`export * as "a-b" from './file';`);

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      descendant.setName("c-d");
      expect(sourceFile.getText()).to.equal(`export * as 'c-d' from './file';`);
    });
  });

  describe(nameof<NamespaceExport>("rename"), () => {
    it("should rename what's imported", () => {
      const { descendant, sourceFile, project } = getNamespaceExport("export * as ts from './file';");
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}\nexport class newName {}");
      const importSourceFile = project.createSourceFile("file2.ts", "import { ts } from './main'; const t = ts;");
      descendant.rename("tsNew");
      expect(sourceFile.getText()).to.equal("export * as tsNew from './file';");
      expect(otherSourceFile.getText()).to.equal("export class name {}\nexport class newName {}");
      expect(importSourceFile.getText()).to.equal("import { tsNew } from './main'; const t = tsNew;");
    });
  });

  describe(nameof<NamespaceExport>("getNameNode"), () => {
    function doTest(text: string, name: string) {
      const { descendant } = getNamespaceExport(text);
      expect(descendant.getNameNode().getText()).to.equal(name);
    }

    it("should get the name", () => {
      doTest(`export * as name from "./test";`, "name");
    });

    it("should get the string literal node when the name is a string literal", () => {
      doTest(`export * as "a-b" from "./test";`, `"a-b"`);
    });
  });

  describe(nameof<NamespaceExport>("getName"), () => {
    function doTest(text: string, name: string) {
      const { descendant } = getNamespaceExport(text);
      expect(descendant.getName()).to.equal(name);
    }

    it("should get the name", () => {
      doTest(`export * as name from "./test";`, "name");
    });

    it("should get the unquoted literal text when the name is a string literal", () => {
      doTest(`export * as "a-b" from "./test";`, "a-b");
    });
  });
});
