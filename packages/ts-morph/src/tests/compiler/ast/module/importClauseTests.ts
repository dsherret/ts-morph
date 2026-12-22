import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ImportClause, JSDocImportTag } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("ImportClause", () => {
  function getImportClause(text: string) {
    return getInfoFromTextWithDescendant<ImportClause>(text, SyntaxKind.ImportClause);
  }

  function getJSDocImportClause(text: string) {
    const { descendant, sourceFile } = getInfoFromTextWithDescendant<JSDocImportTag>(text, SyntaxKind.JSDocImportTag, { filePath: "test.js" });
    return { descendant: descendant.getImportClauseOrThrow(), sourceFile };
  }

  describe(nameof<ImportClause>("getPhaseModifier"), () => {
    it("should get undefined when there is no phase modifier", () => {
      const { descendant } = getImportClause(`import * as ns from "./test";`);
      expect(descendant.getPhaseModifier()).to.be.undefined;
    });

    it("should get TypeKeyword when type-only", () => {
      const { descendant } = getImportClause(`import type * as ns from "./test";`);
      expect(descendant.getPhaseModifier()).to.equal(SyntaxKind.TypeKeyword);
    });

    it("should get DeferKeyword when deferred", () => {
      const { descendant } = getImportClause(`import defer * as ns from "./test";`);
      expect(descendant.getPhaseModifier()).to.equal(SyntaxKind.DeferKeyword);
    });
  });

  describe(nameof<ImportClause>("setIsTypeOnly"), () => {
    function doTest(text: string, value: boolean, expectedText: string) {
      const { descendant, sourceFile } = getImportClause(text);
      descendant.setIsTypeOnly(value);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.isTypeOnly()).to.equal(value);
      if (value)
        expect(descendant.isDeferred()).to.be.false;
    }

    it("should add and remove the type keyword", () => {
      doTest(`import { Test } from "./test";`, true, `import type { Test } from "./test";`);
      doTest(`import type { Test } from "./test";`, false, `import { Test } from "./test";`);
      doTest(`import type * as ns from "./test";`, true, `import type * as ns from "./test";`);
      doTest(`import * as ns from "./test";`, false, `import * as ns from "./test";`);
    });

    it("should prepend a leading space on compact imports without whitespace after import", () => {
      doTest(`import* as ns from "./m";`, true, `import type * as ns from "./m";`);
      doTest(`import{ a } from "./m";`, true, `import type { a } from "./m";`);
    });

    it("should replace defer with type cleanly", () => {
      const { descendant, sourceFile } = getImportClause(`import defer * as ns from "./test";`);
      const namespaceImport = descendant.getNamespaceImportOrThrow();
      descendant.setIsTypeOnly(true);
      expect(sourceFile.getFullText()).to.equal(`import type * as ns from "./test";`);
      expect(descendant.wasForgotten()).to.be.false;
      expect(namespaceImport.wasForgotten()).to.be.false;
      expect(descendant.isTypeOnly()).to.be.true;
      expect(descendant.isDeferred()).to.be.false;
      expect(descendant.getPhaseModifier()).to.equal(SyntaxKind.TypeKeyword);
    });

    it("should preserve comments and spacing when replacing defer with type", () => {
      doTest(`import defer/*c*/ * as ns from "./test";`, true, `import type/*c*/ * as ns from "./test";`);
      doTest(`import defer\n  * as ns from "./test";`, true, `import type\n  * as ns from "./test";`);
    });

    it("should leave defer intact when setting isTypeOnly to false", () => {
      const { descendant, sourceFile } = getImportClause(`import defer * as ns from "./test";`);
      descendant.setIsTypeOnly(false);
      expect(sourceFile.getFullText()).to.equal(`import defer * as ns from "./test";`);
      expect(descendant.isDeferred()).to.be.true;
      expect(descendant.isTypeOnly()).to.be.false;
    });

    it("should allow true as no-op and throw on false for a JSDoc import tag", () => {
      const text = `/** @import * as ns from "./mod" */\nlet x;`;
      const { descendant, sourceFile } = getJSDocImportClause(text);
      descendant.setIsTypeOnly(true);
      expect(sourceFile.getFullText()).to.equal(text);
      expect(() => descendant.setIsTypeOnly(false))
        .to.throw(errors.InvalidOperationError, "Cannot remove the type-only modifier from a JSDoc import tag.");
      expect(sourceFile.getFullText()).to.equal(text);
    });
  });

  describe(nameof<ImportClause>("setIsDeferred"), () => {
    function doTest(text: string, value: boolean, expectedText: string) {
      const { descendant, sourceFile } = getImportClause(text);
      descendant.setIsDeferred(value);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(descendant.isDeferred()).to.equal(value);
      if (value)
        expect(descendant.isTypeOnly()).to.be.false;
    }

    it("should add and remove the defer keyword", () => {
      doTest(`import * as ns from "./test";`, true, `import defer * as ns from "./test";`);
      doTest(`import defer * as ns from "./test";`, false, `import * as ns from "./test";`);
      doTest(`import defer * as ns from "./test";`, true, `import defer * as ns from "./test";`);
      doTest(`import * as ns from "./test";`, false, `import * as ns from "./test";`);
    });

    it("should prepend a leading space on compact imports without whitespace after import", () => {
      const { descendant, sourceFile } = getImportClause(`import* as ns from "./m";`);
      const namespaceImport = descendant.getNamespaceImportOrThrow();
      descendant.setIsDeferred(true);
      expect(sourceFile.getFullText()).to.equal(`import defer * as ns from "./m";`);
      expect(descendant.wasForgotten()).to.be.false;
      expect(namespaceImport.wasForgotten()).to.be.false;
      expect(descendant.isDeferred()).to.be.true;
    });

    it("should replace type with defer cleanly", () => {
      const { descendant, sourceFile } = getImportClause(`import type * as ns from "./test";`);
      const namespaceImport = descendant.getNamespaceImportOrThrow();
      descendant.setIsDeferred(true);
      expect(sourceFile.getFullText()).to.equal(`import defer * as ns from "./test";`);
      expect(descendant.wasForgotten()).to.be.false;
      expect(namespaceImport.wasForgotten()).to.be.false;
      expect(descendant.isDeferred()).to.be.true;
      expect(descendant.isTypeOnly()).to.be.false;
      expect(descendant.getPhaseModifier()).to.equal(SyntaxKind.DeferKeyword);
    });

    it("should preserve comments and spacing when replacing type with defer", () => {
      doTest(`import type/*c*/ * as ns from "./test";`, true, `import defer/*c*/ * as ns from "./test";`);
      doTest(`import type\n  * as ns from "./test";`, true, `import defer\n  * as ns from "./test";`);
    });

    it("should leave type intact when setting isDeferred to false", () => {
      const { descendant, sourceFile } = getImportClause(`import type * as ns from "./test";`);
      descendant.setIsDeferred(false);
      expect(sourceFile.getFullText()).to.equal(`import type * as ns from "./test";`);
      expect(descendant.isTypeOnly()).to.be.true;
      expect(descendant.isDeferred()).to.be.false;
    });

    it("should allow false as no-op and throw on true for a JSDoc import tag", () => {
      for (
        const text of [
          `/** @import * as ns from "./mod" */\nlet x;`,
          `/** @import { Foo } from "./mod" */\nlet x;`,
        ]
      ) {
        const { descendant, sourceFile } = getJSDocImportClause(text);
        descendant.setIsDeferred(false);
        expect(sourceFile.getFullText()).to.equal(text);
        expect(() => descendant.setIsDeferred(true))
          .to.throw(errors.InvalidOperationError, "Cannot set a JSDoc import tag as deferred.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });

    it("should throw InvalidOperationError when not a namespace import", () => {
      for (
        const text of [
          `import foo from "./test";`,
          `import { foo } from "./test";`,
          `import {} from "./test";`,
          `import type foo from "./test";`,
          `import type { foo } from "./test";`,
        ]
      ) {
        const { descendant, sourceFile } = getImportClause(text);
        expect(() => descendant.setIsDeferred(true))
          .to.throw(errors.InvalidOperationError, "Cannot set an import as deferred when not a namespace import.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });

    it("should throw InvalidOperationError when a default import exists", () => {
      for (
        const text of [
          `import foo, * as ns from "./test";`,
          `import type foo, * as ns from "./test";`,
        ]
      ) {
        const { descendant, sourceFile } = getImportClause(text);
        expect(() => descendant.setIsDeferred(true))
          .to.throw(errors.InvalidOperationError, "Cannot set an import as deferred when a default import exists.");
        expect(sourceFile.getFullText()).to.equal(text);
      }
    });
  });
});
