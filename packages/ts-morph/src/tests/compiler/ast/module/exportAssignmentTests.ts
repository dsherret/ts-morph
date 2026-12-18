import { ModuleKind, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ExportAssignment, Node } from "../../../../compiler";
import { ExportAssignmentStructure, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

describe("ExportAssignment", () => {
  describe(nameof<ExportAssignment>("isExportEquals"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ExportAssignment>(text);
      expect(firstChild.isExportEquals()).to.equal(expected);
    }

    it("should be an export equals when is one", () => {
      doTest("export = 5;", true);
    });

    it("should not be an export equals when not one", () => {
      doTest(`export default 5;`, false);
    });
  });

  describe(nameof<ExportAssignment>("setIsExportEquals"), () => {
    function doTest(text: string, value: boolean, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportAssignment>(text);
      firstChild.setIsExportEquals(value);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should do nothing when is one", () => {
      doTest("export = 5", true, "export = 5");
    });

    it("should change to export default", () => {
      doTest("export = 5", false, "export default 5");
    });

    it("should change to export equals", () => {
      doTest("export default 5", true, "export = 5");
    });
  });

  describe(nameof<ExportAssignment>("getExpression"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild } = getInfoFromText<ExportAssignment>(text);
      expect(firstChild.getExpression().getText()).to.equal(expected);
    }

    it("should get the expression for an export equals", () => {
      doTest("export = 5;", "5");
    });

    it("should get the expression for an export default", () => {
      doTest("export default 5;", "5");
    });
  });

  describe(nameof<ExportAssignment>("setExpression"), () => {
    function doTest(text: string, textOrWriterFunction: string | WriterFunction, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportAssignment>(text);
      firstChild.setExpression(textOrWriterFunction);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should set for an export equals", () => {
      doTest("export = 5;", "6", "export = 6;");
    });

    it("should set with writer and using queued child indentation", () => {
      doTest("export = 5;", writer => writer.writeLine("4 +").write("7"), "export = 4 +\n    7;");
    });

    it("should set for an export default", () => {
      doTest("export default 5;", writer => writer.write("6"), "export default 6;");
    });
  });

  describe(nameof<ExportAssignment>("set"), () => {
    function doTest(text: string, structure: Partial<ExportAssignmentStructure>, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportAssignment>(text);
      firstChild.set(structure);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should do nothing when empty", () => {
      doTest("export = 5;", {}, "export = 5;");
    });

    it("should set everything when specified", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ExportAssignmentStructure>> = {
        docs: [{ description: "Test" }],
        expression: "6",
        isExportEquals: false,
      };
      doTest("export = 5;", structure, "/** Test */\nexport default 6;");
    });
  });

  describe(nameof<ExportAssignment>("getStructure"), () => {
    function doTest(text: string, expected: OptionalTrivia<MakeRequired<ExportAssignmentStructure>>) {
      const structure = getInfoFromText<ExportAssignment>(text).firstChild.getStructure();
      expect(structure).to.deep.equals(expected);
    }

    it("should get structure for an export equals", () => {
      doTest("export = 5;", {
        kind: StructureKind.ExportAssignment,
        docs: [],
        expression: "5",
        isExportEquals: true,
      });
    });

    it("should get structure for an export default", () => {
      doTest("export default 5;", {
        kind: StructureKind.ExportAssignment,
        docs: [],
        expression: "5",
        isExportEquals: false,
      });
    });

    it("should get structure with docs", () => {
      doTest("/** Test */\nexport default 5;", {
        kind: StructureKind.ExportAssignment,
        docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
        expression: "5",
        isExportEquals: false,
      });
    });
  });

  describe(nameof<ExportAssignment>("findReferences"), () => {
    it("should find references for export default arrow function", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ExportAssignment>("export default () => {};", { filePath: "/a.ts" });
      project.createSourceFile("/b.ts", "import fn from './a';\nfn();");
      expect(Node.isReferenceFindable(firstChild)).to.be.true;

      const referencedSymbols = firstChild.findReferences();
      expect(referencedSymbols.length).to.equal(2);
      expect(referencedSymbols[0].getDefinition().getSourceFile()).to.equal(sourceFile);
      expect(referencedSymbols[0].getReferences().map(r => `${r.getSourceFile().getBaseName()}:${r.getNode().getText()}`)).to.deep.equal([
        "a.ts:default",
      ]);
      expect(referencedSymbols[0].getReferences()[0].isDefinition()).to.equal(true);
      expect(referencedSymbols[1].getReferences().map(r => `${r.getSourceFile().getBaseName()}:${r.getNode().getParentOrThrow().getText()}`)).to.deep.equal([
        "b.ts:fn",
        "b.ts:fn()",
      ]);
    });

    it("should find references for export default arrow function obtained via getExportedDeclarations", () => {
      const { sourceFile, project } = getInfoFromText("export default () => {};", { filePath: "/a.ts" });
      project.createSourceFile("/b.ts", "import fn from './a';\nfn();");

      const defaultDeclarations = sourceFile.getExportedDeclarations().get("default")!;
      expect(defaultDeclarations.length).to.equal(1);
      const arrowFn = defaultDeclarations[0].asKindOrThrow(SyntaxKind.ArrowFunction);
      const exportAssignment = arrowFn.getParentIfKindOrThrow(SyntaxKind.ExportAssignment);

      const referencedSymbols = exportAssignment.findReferences();
      expect(referencedSymbols.length).to.equal(2);
      expect(exportAssignment.findReferencesAsNodes().map(n => `${n.getSourceFile().getBaseName()}:${n.getParentOrThrow().getText()}`)).to.deep.equal([
        "b.ts:fn",
        "b.ts:fn()",
      ]);
    });

    it("should find references for export default async arrow function", () => {
      const { firstChild, project } = getInfoFromText<ExportAssignment>("export default async () => {};", { filePath: "/a.ts" });
      project.createSourceFile("/b.ts", "import fn from './a';\nfn();");

      const referencedSymbols = firstChild.findReferences();
      expect(referencedSymbols.length).to.equal(2);
      expect(firstChild.findReferencesAsNodes().map(n => `${n.getSourceFile().getBaseName()}:${n.getParentOrThrow().getText()}`)).to.deep.equal([
        "b.ts:fn",
        "b.ts:fn()",
      ]);
    });

    it("should find references for export default with leading jsdoc comment", () => {
      const { firstChild, project } = getInfoFromText<ExportAssignment>("/** Doc */\nexport default () => {};", { filePath: "/a.ts" });
      project.createSourceFile("/b.ts", "import fn from './a';\nfn();");

      expect(firstChild.findReferences().length).to.equal(2);
      expect(firstChild.findReferencesAsNodes().map(n => `${n.getSourceFile().getBaseName()}:${n.getParentOrThrow().getText()}`)).to.deep.equal([
        "b.ts:fn",
        "b.ts:fn()",
      ]);
    });

    it("should find references for export default object literal, literal, and parenthesized function expression", () => {
      for (
        const [exportCode, usageCode, expectedUsageParent] of [
          ["export default { a: 1 };", "import obj from './a';\nobj.a;", "b.ts:obj.a"],
          ["export default 42;", "import num from './a';\nconst x = num;", "b.ts:x = num"],
          ["export default (function() {});", "import fn from './a';\nfn();", "b.ts:fn()"],
        ]
      ) {
        const { firstChild, project } = getInfoFromText<ExportAssignment>(exportCode, { filePath: "/a.ts" });
        project.createSourceFile("/b.ts", usageCode);

        expect(firstChild.findReferences().length).to.equal(2);
        const refNodes = firstChild.findReferencesAsNodes();
        expect(refNodes.length).to.equal(2);
        expect(`${refNodes[0].getSourceFile().getBaseName()}:${refNodes[0].getParentOrThrow().getParentOrThrow().getText()}`).to.equal(
          `b.ts:${usageCode.split("\n")[0]}`,
        );
        expect(`${refNodes[1].getSourceFile().getBaseName()}:${refNodes[1].getParentOrThrow().getText()}`).to.equal(expectedUsageParent);
      }
    });

    it("should find references for export default identifier", () => {
      const { sourceFile, project } = getInfoFromText("const foo = () => {};\nfoo();\nexport default foo;", { filePath: "/a.ts" });
      project.createSourceFile("/b.ts", "import bar from './a';\nbar();");
      project.createSourceFile("/c.ts", "export { default as baz } from './a';");
      const exportAssignment = sourceFile.getExportAssignments()[0];

      const referencedSymbols = exportAssignment.findReferences();
      expect(referencedSymbols.length).to.equal(3);
      expect(referencedSymbols[0].getReferences().map(r => `${r.getSourceFile().getBaseName()}:${r.getNode().getText()}`)).to.deep.equal([
        "a.ts:default",
        "c.ts:default",
      ]);
      expect(referencedSymbols[1].getReferences().map(r => `${r.getSourceFile().getBaseName()}:${r.getNode().getParentOrThrow().getText()}`)).to.deep.equal([
        "b.ts:bar",
        "b.ts:bar()",
      ]);
      expect(referencedSymbols[2].getReferences().map(r => `${r.getSourceFile().getBaseName()}:${r.getNode().getText()}`)).to.deep.equal([
        "c.ts:baz",
      ]);
    });

    it("should find references across default imports, re-exports, and namespace access", () => {
      const { firstChild, project } = getInfoFromText<ExportAssignment>("export default () => {};", { filePath: "/a.ts" });
      project.createSourceFile("/b.ts", "import fn from './a';\nfn();");
      project.createSourceFile("/c.ts", "export { default } from './a';\nexport { default as bar } from './a';");
      project.createSourceFile("/d.ts", "import * as ns from './a';\nns.default();");

      const refNodes = firstChild.findReferencesAsNodes();
      expect(refNodes.map(n => `${n.getSourceFile().getBaseName()}:${n.getParentOrThrow().getText()}`)).to.deep.equal([
        "c.ts:default as bar",
        "d.ts:ns.default",
        "b.ts:fn",
        "b.ts:fn()",
        "c.ts:default",
        "c.ts:default as bar",
      ]);
    });

    it("should find references for export equals with identifier, named function expression, and named class expression", () => {
      {
        const { sourceFile, project } = getInfoFromText("const foo = () => {};\nexport = foo;", {
          filePath: "/a.ts",
          compilerOptions: { module: ModuleKind.CommonJS },
        });
        project.createSourceFile("/b.ts", "import bar = require('./a');\nbar();");
        const exportAssignment = sourceFile.getExportAssignments()[0];

        const referencedSymbols = exportAssignment.findReferences();
        expect(referencedSymbols.length).to.equal(2);
        expect(referencedSymbols[1].getReferences().map(r => `${r.getSourceFile().getBaseName()}:${r.getNode().getParentOrThrow().getText()}`)).to.deep.equal([
          "b.ts:import bar = require('./a');",
          "b.ts:bar()",
        ]);
      }

      {
        const { firstChild, project } = getInfoFromText<ExportAssignment>("export = function named() {};", {
          filePath: "/a.ts",
          compilerOptions: { module: ModuleKind.CommonJS },
        });
        project.createSourceFile("/b.ts", "import bar = require('./a');\nbar();");

        expect(firstChild.findReferences().length).to.equal(2);
        expect(firstChild.findReferencesAsNodes().map(n => `${n.getSourceFile().getBaseName()}:${n.getParentOrThrow().getText()}`)).to.deep.equal([
          "b.ts:import bar = require('./a');",
          "b.ts:bar()",
        ]);
      }

      {
        const { firstChild, project } = getInfoFromText<ExportAssignment>("export = class Named {};", {
          filePath: "/a.ts",
          compilerOptions: { module: ModuleKind.CommonJS },
        });
        project.createSourceFile("/b.ts", "import Bar = require('./a');\nnew Bar();");

        expect(firstChild.findReferences().length).to.equal(2);
        expect(firstChild.findReferencesAsNodes().map(n => `${n.getSourceFile().getBaseName()}:${n.getParentOrThrow().getText()}`)).to.deep.equal([
          "b.ts:import Bar = require('./a');",
          "b.ts:new Bar()",
        ]);
      }
    });

    it("should return empty results for export equals with anonymous arrow function", () => {
      // typescript's language service does not return symbol references for anonymous `export =` expressions
      const { firstChild, project } = getInfoFromText<ExportAssignment>("export = () => {};", {
        filePath: "/a.ts",
        compilerOptions: { module: ModuleKind.CommonJS },
      });
      project.createSourceFile("/b.ts", "import bar = require('./a');\nbar();");

      expect(firstChild.findReferences()).to.deep.equal([]);
      expect(firstChild.findReferencesAsNodes()).to.deep.equal([]);
    });
  });

  describe(nameof<ExportAssignment>("findReferencesAsNodes"), () => {
    it("should exclude the default export definition when there are no references", () => {
      const { firstChild } = getInfoFromText<ExportAssignment>("export default () => {};", { filePath: "/a.ts" });
      expect(firstChild.findReferencesAsNodes()).to.deep.equal([]);
    });

    it("should find referencing nodes and exclude the definition for export default arrow function", () => {
      const { firstChild, project } = getInfoFromText<ExportAssignment>("export default () => {};", { filePath: "/a.ts" });
      project.createSourceFile("/b.ts", "import fn from './a';\nfn();");
      project.createSourceFile("/c.ts", "export { default as bar } from './a';");

      const referencingNodes = firstChild.findReferencesAsNodes();
      expect(referencingNodes.map(n => `${n.getSourceFile().getBaseName()}:${n.getText()}`)).to.deep.equal([
        "c.ts:default",
        "b.ts:fn",
        "b.ts:fn",
        "c.ts:bar",
      ]);
    });
  });
});
