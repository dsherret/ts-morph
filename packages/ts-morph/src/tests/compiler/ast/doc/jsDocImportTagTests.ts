import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ImportAttributes, ImportClause, JSDocImportTag, StringLiteral } from "../../../../compiler";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocImportTag", () => {
  function getInfo(text: string) {
    return getInfoFromTextWithDescendant<JSDocImportTag>(text, SyntaxKind.JSDocImportTag, { filePath: "test.js" });
  }

  describe(nameof<JSDocImportTag>("getImportClause"), () => {
    it("should get import clause with default and named imports", () => {
      const { descendant } = getInfo(`/** @import Foo, { Bar } from "./mod" */\nlet x;`);
      const clause = descendant.getImportClause();
      expect(clause).to.be.instanceOf(ImportClause);
      expect(clause!.getDefaultImportOrThrow().getText()).to.equal("Foo");
      expect(clause!.getNamedImports().map(i => i.getName())).to.deep.equal(["Bar"]);
      expect(descendant.getImportClauseOrThrow()).to.equal(clause);
    });

    it("should get import clause with namespace import", () => {
      const { descendant } = getInfo(`/** @import * as ns from "./mod" */\nlet x;`);
      const clause = descendant.getImportClauseOrThrow();
      expect(clause.getNamespaceImportOrThrow().getText()).to.equal("ns");
    });

    it("should return undefined when no import clause exists", () => {
      const { descendant } = getInfo(`/** @import */\nlet x;`);
      expect(descendant.getImportClause()).to.be.undefined;
      expect(() => descendant.getImportClauseOrThrow()).to.throw();
    });
  });

  describe(nameof<JSDocImportTag>("getModuleSpecifier"), () => {
    it("should get the module specifier string literal", () => {
      const { descendant } = getInfo(`/** @import { Foo } from "./mod" */\nlet x;`);
      const specifier = descendant.getModuleSpecifier();
      expect(specifier).to.be.instanceOf(StringLiteral);
      expect(specifier.getText()).to.equal(`"./mod"`);
    });

    it("should throw InvalidOperationError when module specifier is not a string literal", () => {
      const { descendant } = getInfo(`/** @import */\nlet x;`);
      expect(() => descendant.getModuleSpecifier()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<JSDocImportTag>("getModuleSpecifierValue"), () => {
    it("should get the unquoted module specifier value", () => {
      const { descendant } = getInfo(`/** @import { Foo } from './mod' */\nlet x;`);
      expect(descendant.getModuleSpecifierValue()).to.equal("./mod");
    });
  });

  describe(nameof<JSDocImportTag>("getAttributes"), () => {
    it("should get import attributes when present", () => {
      const { descendant } = getInfo(`/** @import Foo from "./data.json" with { type: "json" } */\nlet x;`);
      const attributes = descendant.getAttributes();
      expect(attributes).to.be.instanceOf(ImportAttributes);
      expect(attributes!.getElements().map(e => [e.getName(), e.getValue().getText()])).to.deep.equal([["type", `"json"`]]);
      expect(descendant.getAttributesOrThrow()).to.equal(attributes);
    });

    it("should return undefined when no import attributes exist", () => {
      const { descendant } = getInfo(`/** @import { Foo } from "./mod" */\nlet x;`);
      expect(descendant.getAttributes()).to.be.undefined;
      expect(() => descendant.getAttributesOrThrow()).to.throw();
    });
  });
});
