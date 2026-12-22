import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ImportTypeNode, QuoteKind } from "../../../../compiler";
import { ImportAttributeStructure, OptionalKind, StructureKind } from "../../../../structures";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("ImportTypeNode", () => {
  function getNode(text: string) {
    return getInfoFromTextWithDescendant<ImportTypeNode>(text, SyntaxKind.ImportType);
  }

  describe(nameof<ImportTypeNode>("isTypeOf"), () => {
    function doTest(text: string, expected: boolean) {
      const { descendant } = getNode(text);
      expect(descendant.isTypeOf()).to.equal(expected);
    }

    it("should be false when typeof is not present", () => {
      doTest("var t: import('testing');", false);
    });

    it("should be true when typeof is present", () => {
      doTest("var t: typeof import('testing');", true);
    });

    it("should be true when typeof is present with attributes, qualifier, and type arguments", () => {
      doTest(`var t: typeof import("foo", { with: { type: "json" } }).Bar<string>;`, true);
    });
  });

  describe(nameof<ImportTypeNode>("setIsTypeOf"), () => {
    function doTest(text: string, value: boolean, expected: string) {
      const { descendant, sourceFile, project } = getNode(text);
      expect(descendant.setIsTypeOf(value)).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expected);
      expect(descendant.isTypeOf()).to.equal(value);
      expect(project.getProgram().getSyntacticDiagnostics(sourceFile)).to.deep.equal([]);
    }

    it("should add typeof when not present", () => {
      doTest("var t: import('testing');", true, "var t: typeof import('testing');");
    });

    it("should do nothing when already typeof", () => {
      doTest("var t: typeof import('testing');", true, "var t: typeof import('testing');");
    });

    it("should remove typeof when present", () => {
      doTest("var t: typeof import('testing');", false, "var t: import('testing');");
    });

    it("should do nothing when already not typeof", () => {
      doTest("var t: import('testing');", false, "var t: import('testing');");
    });

    it("should keep leading comments outside when enabling", () => {
      doTest("var t: /* comment */ import('testing');", true, "var t: /* comment */ typeof import('testing');");
      doTest("var t: /** doc */ import('testing');", true, "var t: /** doc */ typeof import('testing');");
    });

    it("should keep leading comments when disabling", () => {
      doTest("var t: /* comment */ typeof import('testing');", false, "var t: /* comment */ import('testing');");
      doTest("var t: /** doc */ typeof import('testing');", false, "var t: /** doc */ import('testing');");
    });

    it("should remove extra spaces and newlines after typeof when disabling", () => {
      doTest("var t: typeof   import('testing');", false, "var t: import('testing');");
      doTest("var t: typeof\n  import('testing');", false, "var t: import('testing');");
    });

    it("should preserve comments between typeof and import when disabling", () => {
      doTest("var t: typeof /* comment */ import('testing');", false, "var t: /* comment */ import('testing');");
      doTest("var t: typeof // comment\n  import('testing');", false, "var t: // comment\n  import('testing');");
    });

    it("should work when there is no preceding whitespace", () => {
      doTest("var t:import('testing');", true, "var t:typeof import('testing');");
    });

    it("should preserve child nodes when toggling typeof", () => {
      const { descendant, sourceFile } = getNode(`var t: import("foo", { with: { type: "json" } }).Bar<string>;`);
      const arg = descendant.getArgument();
      const attrs = descendant.getAttributesOrThrow();
      const qualifier = descendant.getQualifierOrThrow();
      const [typeArg] = descendant.getTypeArguments();

      descendant.setIsTypeOf(true);
      expect(sourceFile.getFullText()).to.equal(`var t: typeof import("foo", { with: { type: "json" } }).Bar<string>;`);
      expect(descendant.wasForgotten()).to.be.false;
      expect(arg.wasForgotten()).to.be.false;
      expect(attrs.wasForgotten()).to.be.false;
      expect(qualifier.wasForgotten()).to.be.false;
      expect(typeArg.wasForgotten()).to.be.false;

      const typeOfKeyword = descendant.getFirstChildByKindOrThrow(SyntaxKind.TypeOfKeyword);
      descendant.setIsTypeOf(false);
      expect(sourceFile.getFullText()).to.equal(`var t: import("foo", { with: { type: "json" } }).Bar<string>;`);
      expect(descendant.wasForgotten()).to.be.false;
      expect(typeOfKeyword.wasForgotten()).to.be.true;
      expect(arg.wasForgotten()).to.be.false;
      expect(attrs.wasForgotten()).to.be.false;
      expect(qualifier.wasForgotten()).to.be.false;
      expect(typeArg.wasForgotten()).to.be.false;
    });

    it("should work inside a JSDoc type tag", () => {
      const { sourceFile, project } = getInfoFromText("/** @type {import('testing')} */\nconst x = 1;", { filePath: "testFile.js" });
      const importType = sourceFile.getVariableStatements()[0].getJsDocs()[0].getFirstDescendantByKindOrThrow(SyntaxKind.ImportType);
      importType.setIsTypeOf(true);
      expect(sourceFile.getFullText()).to.equal("/** @type {typeof import('testing')} */\nconst x = 1;");
      expect(importType.isTypeOf()).to.be.true;
      importType.setIsTypeOf(false);
      expect(sourceFile.getFullText()).to.equal("/** @type {import('testing')} */\nconst x = 1;");
      expect(importType.isTypeOf()).to.be.false;
      expect(project.getProgram().getSyntacticDiagnostics(sourceFile)).to.deep.equal([]);
    });
  });

  describe(nameof<ImportTypeNode>("getArgument"), () => {
    function doTest(text: string, expected: string) {
      const { descendant } = getNode(text);
      expect(descendant.getArgument().getText()).to.equal(expected);
    }

    it("should get the argument", () => {
      doTest("var t: import('testing');", "'testing'");
    });
  });

  describe(nameof<ImportTypeNode>("setArgument"), () => {
    function doTest(text: string, newValue: string, expected: string) {
      const { descendant } = getNode(text);
      descendant.setArgument(newValue);
      expect(descendant.getText()).to.equal(expected);
    }

    it("should set the argument using the quotes currently existing", () => {
      doTest("var t: import('testing');", "newVal", "import('newVal')");
    });

    it("should set the argument when no arg exists", () => {
      doTest("var t: import();", "newVal", `import("newVal")`);
    });
  });

  describe(nameof<ImportTypeNode>("getQualifier"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getNode(text);
      expect(descendant.getQualifier()?.getText()).to.equal(expected);
    }

    it("should get the qualifier when it exists", () => {
      doTest("var t: import('testing').Test;", "Test");
    });

    it("should be undefined when it doesn't exist", () => {
      doTest("var t: import('testing');", undefined);
    });
  });

  describe(nameof<ImportTypeNode>("getQualifierOrThrow"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getNode(text);
      if (expected == null)
        expect(() => descendant.getQualifierOrThrow()).to.throw();
      else
        expect(descendant.getQualifierOrThrow().getText()).to.equal(expected);
    }

    it("should get the qualifier when it exists", () => {
      doTest("var t: import('testing').Test;", "Test");
    });

    it("should throw when it doesn't exist", () => {
      doTest("var t: import('testing');", undefined);
    });
  });

  describe(nameof<ImportTypeNode>("setQualifier"), () => {
    function doTest(text: string, newValue: string, expected: string) {
      const { descendant } = getNode(text);
      descendant.setQualifier(newValue);
      expect(descendant.getText()).to.equal(expected);
    }

    it("should set to an identifier when there is none", () => {
      doTest("var t: import('testing');", "newVal", "import('testing').newVal");
    });

    it("should set to a qualified name when there is none", () => {
      doTest("var t: import('testing');", "newVal.OtherProp", "import('testing').newVal.OtherProp");
    });

    it("should set to an identifier when it's an identifier", () => {
      doTest("var t: import('testing').otherVal;", "newVal", "import('testing').newVal");
    });

    it("should set to an identifier when it's a qualified name", () => {
      doTest("var t: import('testing').otherVal.Other;", "newVal", "import('testing').newVal");
    });

    it("should set to a qualified name when it's an identifier", () => {
      doTest("var t: import('testing').identifier;", "newVal.OtherProp", "import('testing').newVal.OtherProp");
    });

    it("should set to a qualified name when it's a qualified name", () => {
      doTest("var t: import('testing').qualified.name;", "newVal.OtherProp", "import('testing').newVal.OtherProp");
    });

    it("should set when there's a type arg on an identifier", () => {
      doTest("var t: import('testing').some<string>;", "newVal", `import('testing').newVal<string>`);
    });

    it("should set when there's a type arg on a qualified name", () => {
      doTest("var t: import('testing').some.qualified.name<string>;", "newVal", `import('testing').newVal<string>`);
    });
  });

  describe(nameof<ImportTypeNode>("removeQualifier"), () => {
    function doTest(text: string, expected: string) {
      const { descendant, sourceFile, project } = getNode(text);
      expect(descendant.removeQualifier()).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expected);
      expect(descendant.getQualifier()).to.be.undefined;
      expect(project.getProgram().getSyntacticDiagnostics(sourceFile)).to.deep.equal([]);
    }

    it("should do nothing when there is no qualifier", () => {
      doTest("var t: import('testing');", "var t: import('testing');");
      doTest("var t: import('testing')<string>;", "var t: import('testing')<string>;");
    });

    it("should remove an identifier qualifier", () => {
      doTest("var t: import('testing').Test;", "var t: import('testing');");
    });

    it("should remove a multi-part qualified name", () => {
      doTest("var t: import('testing').A.B.C;", "var t: import('testing');");
    });

    it("should preserve typeof, attributes, and type arguments", () => {
      const { descendant, sourceFile } = getNode(`var t: typeof import("foo", { with: { type: "json" } }).Bar<string>;`);
      const arg = descendant.getArgument();
      const attrs = descendant.getAttributesOrThrow();
      const qualifier = descendant.getQualifierOrThrow();
      const [typeArg] = descendant.getTypeArguments();

      descendant.removeQualifier();

      expect(sourceFile.getFullText()).to.equal(`var t: typeof import("foo", { with: { type: "json" } })<string>;`);
      expect(descendant.isTypeOf()).to.be.true;
      expect(descendant.getQualifier()).to.be.undefined;
      expect(descendant.getAttributesOrThrow().getText()).to.equal(`{ type: "json" }`);
      expect(descendant.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);
      expect(qualifier.wasForgotten()).to.be.true;
      expect(arg.wasForgotten()).to.be.false;
      expect(attrs.wasForgotten()).to.be.false;
      expect(typeArg.wasForgotten()).to.be.false;
    });

    it("should remove preceding whitespace and newlines before the dot", () => {
      doTest("var t: import('testing') .Test;", "var t: import('testing');");
      doTest("var t: import('testing')\n  .Test;", "var t: import('testing');");
      doTest("var t: import('testing')\n  .Test<string>;", "var t: import('testing')<string>;");
    });

    it("should preserve comments around the dot and before type arguments", () => {
      doTest("var t: import('testing') /* c */ .Test;", "var t: import('testing') /* c */;");
      doTest("var t: import('testing') /* c */ .Test<string>;", "var t: import('testing') /* c */<string>;");
      doTest("var t: import('testing') /* c */\n  .Test<string>;", "var t: import('testing') /* c */<string>;");
      doTest("var t: import('testing') /* // fake */\n  .Test<string>;", "var t: import('testing') /* // fake */<string>;");
      doTest("var t: import('testing') // c\n  .Test;", "var t: import('testing') // c\n;");
      doTest("var t: import('testing').Test /* c */ <string>;", "var t: import('testing') /* c */ <string>;");
    });

    it("should drop comments that require a line break when type arguments are present", () => {
      for (
        const text of [
          `var t: import("foo") // c\n  .Bar<string>;`,
          `var t: import("foo")\n  /* c */ .Bar<string>;`,
          `var t: import("foo") /* a\nb */ .Bar<string>;`,
          `var t: import("foo") /* c */ // d\n  .Bar<string>;`,
        ]
      ) {
        const { descendant, sourceFile, project } = getNode(text);
        const arg = descendant.getArgument();
        const qualifier = descendant.getQualifierOrThrow();
        const [typeArg] = descendant.getTypeArguments();

        descendant.removeQualifier();

        expect(sourceFile.getFullText()).to.equal(`var t: import("foo")<string>;`);
        expect(descendant.getQualifier()).to.be.undefined;
        expect(qualifier.wasForgotten()).to.be.true;
        expect(arg.wasForgotten()).to.be.false;
        expect(typeArg.wasForgotten()).to.be.false;
        expect(project.getProgram().getSyntacticDiagnostics(sourceFile)).to.deep.equal([]);
      }
    });

    it("should round-trip with setQualifier when type arguments are present", () => {
      const { descendant, sourceFile } = getNode(`var t: import("foo").Bar<string>;`);
      descendant.removeQualifier();
      expect(sourceFile.getFullText()).to.equal(`var t: import("foo")<string>;`);
      descendant.setQualifier("Baz.Qux");
      expect(sourceFile.getFullText()).to.equal(`var t: import("foo").Baz.Qux<string>;`);
    });
  });

  describe(nameof<ImportTypeNode>("setAttributes"), () => {
    function doTest(
      text: string,
      elements: ReadonlyArray<OptionalKind<ImportAttributeStructure>> | undefined,
      expected: string,
      options?: { quoteKind?: QuoteKind; insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces?: boolean; expectedDiagnosticCodes?: number[] },
    ) {
      const { descendant, sourceFile, project } = getNode(text);
      if (options?.quoteKind != null)
        project.manipulationSettings.set({ quoteKind: options.quoteKind });
      if (options?.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces != null) {
        project.manipulationSettings.set({
          insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: options.insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces,
        });
      }
      expect(descendant.setAttributes(elements)).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expected);
      expect(project.getProgram().getSyntacticDiagnostics(sourceFile).map(d => d.getCode())).to.deep.equal(options?.expectedDiagnosticCodes ?? []);
    }

    it("should add attributes when none exist", () => {
      doTest(
        `var t: import("foo");`,
        [{ name: "type", value: `"json"` }],
        `var t: import("foo", { with: { type: "json" } });`,
      );
    });

    it("should add multiple attributes and auto-quote non-identifier names", () => {
      doTest(
        `var t: import("foo");`,
        [{ name: "type", value: `"json"` }, { name: "resolution-mode", value: `"import"` }],
        `var t: import("foo", { with: { type: "json", "resolution-mode": "import" } });`,
      );
    });

    it("should add empty attributes when given an empty array", () => {
      doTest(
        `var t: import("foo");`,
        [],
        `var t: import("foo", { with: {} });`,
      );
    });

    it("should respect quoteKind setting when quoting attribute names", () => {
      doTest(
        `var t: import("foo");`,
        [{ name: "resolution-mode", value: `'import'` }],
        `var t: import("foo", { with: { 'resolution-mode': 'import' } });`,
        { quoteKind: QuoteKind.Single },
      );
    });

    it("should respect insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces when false", () => {
      doTest(
        `var t: import("foo");`,
        [{ name: "type", value: `"json"` }],
        `var t: import("foo", {with: {type: "json"}});`,
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
      doTest(
        `var t: import("foo");`,
        [],
        `var t: import("foo", {with: {}});`,
        { insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false },
      );
    });

    it("should preserve typeof, qualifier, type arguments, and existing child wrappers when adding", () => {
      const { descendant, sourceFile } = getNode(`var t: typeof import("foo").Bar.Baz<string>;`);
      const arg = descendant.getArgument();
      const qualifier = descendant.getQualifierOrThrow();
      const [typeArg] = descendant.getTypeArguments();

      descendant.setAttributes([{ name: "type", value: `"json"` }]);

      expect(sourceFile.getFullText()).to.equal(`var t: typeof import("foo", { with: { type: "json" } }).Bar.Baz<string>;`);
      expect(descendant.getAttributesOrThrow().getElements().map(e => e.getText())).to.deep.equal([`type: "json"`]);
      expect(arg.wasForgotten()).to.be.false;
      expect(qualifier.wasForgotten()).to.be.false;
      expect(typeArg.wasForgotten()).to.be.false;
    });

    it("should update existing with attributes and preserve the attributes wrapper", () => {
      const { descendant, sourceFile } = getNode(`var t: import("foo", { with: { type: "json" } }).Bar<string>;`);
      const attrs = descendant.getAttributesOrThrow();

      descendant.setAttributes([
        { kind: StructureKind.ImportAttribute, name: "resolution-mode", value: `"import"` },
        { name: "type", value: `"css"` },
      ]);

      expect(sourceFile.getFullText()).to.equal(`var t: import("foo", { with: { "resolution-mode": "import", type: "css" } }).Bar<string>;`);
      expect(attrs.wasForgotten()).to.be.false;
      expect(attrs.getElements().map(e => e.getText())).to.deep.equal([`"resolution-mode": "import"`, `type: "css"`]);
    });

    it("should update existing empty attributes and clear existing attributes with empty array", () => {
      doTest(
        `var t: import("foo", { with: {} });`,
        [{ name: "type", value: `"json"` }],
        `var t: import("foo", { with: { type: "json" } });`,
      );
      doTest(
        `var t: import("foo", { with: { type: "json" } });`,
        [],
        `var t: import("foo", { with: {} });`,
      );
    });

    it("should update existing legacy assert attributes", () => {
      doTest(
        `var t: import("foo", { assert: { type: "json" } });`,
        [{ name: "type", value: `"css"` }],
        `var t: import("foo", { assert: { type: "css" } });`,
        { expectedDiagnosticCodes: [2880] },
      );
    });

    it("should update existing attributes with an outer trailing comma", () => {
      doTest(
        `var t: import("foo", { with: { type: "json" }, });`,
        [{ name: "type", value: `"css"` }],
        `var t: import("foo", { with: { type: "css" }, });`,
      );
    });

    it("should preserve comments between the comma and inner attributes when updating", () => {
      doTest(
        `var t: import("foo", /* c1 */ { /* c2 */ with: /* c3 */ { type: "json" } });`,
        [{ name: "type", value: `"css"` }],
        `var t: import("foo", /* c1 */ { /* c2 */ with: /* c3 */ { type: "css" } });`,
      );
    });

    it("should replace incomplete attributes when a zero-width attributes node is parsed", () => {
      doTest(`var t: import("foo",);`, [{ name: "type", value: `"json"` }], `var t: import("foo", { with: { type: "json" } });`);
      doTest(`var t: import("foo", );`, [{ name: "type", value: `"json"` }], `var t: import("foo", { with: { type: "json" } });`);
      doTest(`var t: import("foo", /* c */);`, [{ name: "type", value: `"json"` }], `var t: import("foo", { with: { type: "json" } } /* c */);`);
      doTest(
        `var t: import("foo" /* a */, /* c */);`,
        [{ name: "type", value: `"json"` }],
        `var t: import("foo" /* a */, { with: { type: "json" } } /* c */);`,
      );
      doTest(`var t: import("foo", {});`, [{ name: "type", value: `"json"` }], `var t: import("foo", { with: { type: "json" } });`);
      doTest(`var t: import("foo", { with });`, [{ name: "type", value: `"json"` }], `var t: import("foo", { with: { type: "json" } });`);
      doTest(`var t: import("foo", { with: });`, [{ name: "type", value: `"json"` }], `var t: import("foo", { with: { type: "json" } });`);
      doTest(`var t: import("foo", { assert: });`, [{ name: "type", value: `"json"` }], `var t: import("foo", { with: { type: "json" } });`);

      for (const text of [`var t: import("foo",).Bar<string>;`, `var t: import("foo", { with: }).Bar<string>;`]) {
        const { descendant, sourceFile, project } = getNode(text);
        const arg = descendant.getArgument();
        const attrs = descendant.getAttributesOrThrow();
        const qualifier = descendant.getQualifierOrThrow();
        const [typeArg] = descendant.getTypeArguments();

        descendant.setAttributes([{ name: "type", value: `"json"` }]);

        expect(sourceFile.getFullText()).to.equal(`var t: import("foo", { with: { type: "json" } }).Bar<string>;`);
        expect(arg.wasForgotten()).to.be.false;
        expect(attrs.wasForgotten()).to.be.false;
        expect(attrs.getText()).to.equal(`{ type: "json" }`);
        expect(qualifier.wasForgotten()).to.be.false;
        expect(typeArg.wasForgotten()).to.be.false;
        expect(project.getProgram().getSyntacticDiagnostics(sourceFile)).to.deep.equal([]);
      }
    });

    it("should remove attributes when given undefined", () => {
      doTest(`var t: import("foo", { with: { type: "json" } });`, undefined, `var t: import("foo");`);
      doTest(`var t: import("foo");`, undefined, `var t: import("foo");`);
    });

    it("should preserve indentation when indented with trivia", () => {
      doTest(
        `class C {\n    prop: import("foo");\n}`,
        [{ name: "type", value: `"json"`, trailingTrivia: " // note" }],
        `class C {\n    prop: import("foo", { with: { type: "json" // note\n    } });\n}`,
      );
    });

    it("should round-trip structures from existing import attributes", () => {
      const { descendant: source } = getNode(`var t: import("foo", { with: { type: "json", "resolution-mode": "import" } });`);
      const structures = source.getAttributesOrThrow().getElements().map(e => e.getStructure());
      doTest(
        `var t: import("bar");`,
        structures,
        `var t: import("bar", { with: { type: "json", "resolution-mode": "import" } });`,
      );
    });

    it("should work inside a JSDoc type tag", () => {
      const { sourceFile, project } = getInfoFromText(`/** @type {import("foo")} */\nconst x = 1;`, { filePath: "testFile.js" });
      const importType = sourceFile.getVariableStatements()[0].getJsDocs()[0].getFirstDescendantByKindOrThrow(SyntaxKind.ImportType);
      importType.setAttributes([{ name: "type", value: `"json"` }]);
      expect(sourceFile.getFullText()).to.equal(`/** @type {import("foo", { with: { type: "json" } })} */\nconst x = 1;`);
      expect(project.getProgram().getSyntacticDiagnostics(sourceFile)).to.deep.equal([]);
    });
  });

  describe(nameof<ImportTypeNode>("removeAttributes"), () => {
    function doTest(text: string, expected: string) {
      const { descendant, sourceFile, project } = getNode(text);
      expect(descendant.removeAttributes()).to.equal(descendant);
      expect(sourceFile.getFullText()).to.equal(expected);
      expect(descendant.getAttributes()).to.be.undefined;
      expect(project.getProgram().getSyntacticDiagnostics(sourceFile)).to.deep.equal([]);
    }

    it("should do nothing when no attributes exist", () => {
      doTest(`var t: import("foo");`, `var t: import("foo");`);
    });

    it("should remove with attributes", () => {
      doTest(`var t: import("foo", { with: { type: "json" } });`, `var t: import("foo");`);
    });

    it("should remove legacy assert attributes", () => {
      doTest(`var t: import("foo", { assert: { type: "json" } });`, `var t: import("foo");`);
    });

    it("should remove empty attributes", () => {
      doTest(`var t: import("foo", { with: {} });`, `var t: import("foo");`);
    });

    it("should remove attributes with an outer trailing comma", () => {
      doTest(`var t: import("foo", { with: { type: "json" }, });`, `var t: import("foo");`);
    });

    it("should preserve typeof, argument, qualifier, and type arguments", () => {
      const { descendant, sourceFile } = getNode(`var t: typeof import("foo", { with: { type: "json" } }).Bar<string>;`);
      const arg = descendant.getArgument();
      const attrs = descendant.getAttributesOrThrow();
      const qualifier = descendant.getQualifierOrThrow();
      const [typeArg] = descendant.getTypeArguments();

      descendant.removeAttributes();

      expect(sourceFile.getFullText()).to.equal(`var t: typeof import("foo").Bar<string>;`);
      expect(attrs.wasForgotten()).to.be.true;
      expect(arg.wasForgotten()).to.be.false;
      expect(qualifier.wasForgotten()).to.be.false;
      expect(typeArg.wasForgotten()).to.be.false;
    });

    it("should handle multi-line attributes and whitespace before the comma", () => {
      doTest(
        `var t: import(\n  "foo",\n  {\n    with: {\n      type: "json",\n    },\n  }\n);`,
        `var t: import(\n  "foo"\n);`,
      );
      doTest(`var t: import("foo" , { with: {} });`, `var t: import("foo");`);
      doTest(`var t: import(\n  "foo"\n  , { with: {} }\n);`, `var t: import(\n  "foo"\n);`);
    });

    it("should remove attributes with comments between comma and braces or inside braces", () => {
      doTest(`var t: import("foo", /* c */ { with: { type: "json" } });`, `var t: import("foo");`);
      doTest(`var t: import("foo", { /* c */ with: { type: "json" } });`, `var t: import("foo");`);
    });

    it("should remove incomplete attributes", () => {
      doTest(`var t: import("foo",);`, `var t: import("foo");`);
      doTest(`var t: import("foo", {});`, `var t: import("foo");`);
      doTest(`var t: import("foo", { with: });`, `var t: import("foo");`);
    });

    it("should preserve comments before the comma and after the closing brace", () => {
      doTest(
        `var t: import("foo" /* a */, { with: { type: "json" } } /* b */);`,
        `var t: import("foo" /* a */ /* b */);`,
      );
      doTest(
        `var t: import(\n  "foo" // comment\n  , { with: { type: "json" } }\n);`,
        `var t: import(\n  "foo" // comment\n);`,
      );
      doTest(
        `var t: import(\r\n  "foo" // comment\r\n  , { with: { type: "json" } }\r\n);`,
        `var t: import(\r\n  "foo" // comment\r\n);`,
      );
      doTest(
        `class C {\n    prop: import(\n        "foo" // comment\n        , { with: { type: "json" } }\n    );\n}`,
        `class C {\n    prop: import(\n        "foo" // comment\n    );\n}`,
      );
      doTest(
        `var t: import(\n  "foo" // comment\n  , { with: { type: "json" } } /* keep */\n);`,
        `var t: import(\n  "foo" // comment\n /* keep */\n);`,
      );
    });

    it("should support chaining with other mutation methods", () => {
      const { descendant, sourceFile } = getNode(`var t: import("foo");`);
      descendant
        .setIsTypeOf(true)
        .setAttributes([{ name: "type", value: `"json"` }])
        .setQualifier("Bar.Baz")
        .removeQualifier()
        .removeAttributes()
        .setIsTypeOf(false);
      expect(sourceFile.getFullText()).to.equal(`var t: import("foo");`);
    });
  });

  describe(nameof<ImportTypeNode>("getAttributes"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getNode(text);
      expect(descendant.getAttributes()?.getText()).to.equal(expected);
    }

    it("should get when it exists", () => {
      doTest("var t: import('testing', { with: {} });", "{}");
    });

    it("should be undefined when it doesn't exist", () => {
      doTest("var t: import('testing');", undefined);
    });
  });

  describe(nameof<ImportTypeNode>("getAttributesOrThrow"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { descendant } = getNode(text);
      if (expected == null)
        expect(() => descendant.getAttributesOrThrow()).to.throw();
      else
        expect(descendant.getAttributesOrThrow().getText()).to.equal(expected);
    }

    it("should get when it exists", () => {
      doTest("var t: import('testing', { with: {} }).Test;", "{}");
    });

    it("should throw when it doesn't exist", () => {
      doTest("var t: import('testing');", undefined);
    });
  });
});
