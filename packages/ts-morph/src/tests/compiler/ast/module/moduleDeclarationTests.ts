import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ModuleDeclaration, ModuleDeclarationKind, VariableDeclarationKind } from "../../../../compiler";
import { Project } from "../../../../main";
import { ModuleDeclarationSpecificStructure, ModuleDeclarationStructure, OptionalKind, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { fillStructures, getInfoFromText, OptionalTrivia } from "../../testHelpers";

describe("ModuleDeclaration", () => {
  describe(nameof<ModuleDeclaration>("getName"), () => {
    function doTest(text: string, expectedName: string) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(text);
      expect(firstChild.getName()).to.equal(expectedName);
    }

    it("should get the name when not using dot notation", () => {
      doTest("namespace MyNamespace {}", "MyNamespace");
    });

    it("should get the name when using dot notation", () => {
      doTest("namespace MyNamespace.Inner.MoreInner {}", "MyNamespace.Inner.MoreInner");
    });

    it("should get the name when in quotes", () => {
      doTest("declare module 'test' {}", "'test'");
    });

    it("should get the name when an ambient shorthand module declaration", () => {
      doTest("declare module 'test';", "'test'");
    });
  });

  describe(nameof<ModuleDeclaration>("getNameNodes"), () => {
    function doTest(text: string, expectedNames: string[] | string) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(text);
      const names = firstChild.getNameNodes();
      if (names instanceof Array)
        expect(names.map(n => n.getText())).to.deep.equal(expectedNames);
      else
        expect(names.getText()).to.equal(expectedNames);
    }

    it("should get the name nodes when not using dot notation", () => {
      doTest("namespace MyNamespace {}", ["MyNamespace"]);
    });

    it("should get the name nodes when using dot notation", () => {
      doTest("namespace MyNamespace.Inner.MoreInner {}", ["MyNamespace", "Inner", "MoreInner"]);
    });

    it("should get the name when it's a string literal", () => {
      doTest("declare module 'test' {}", "'test'");
    });
  });

  describe(nameof<ModuleDeclaration>("rename"), () => {
    function doTest(text: string, newName: string, expectedText: string) {
      const { sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>(text);
      firstChild.rename(newName);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should rename a namespace that doesn't use dot notation", () => {
      doTest("namespace MyNamespace { export class T {} } const t = MyNamespace.T;", "NewName", "namespace NewName { export class T {} } const t = NewName.T;");
    });

    it("should add a namespace keyword for a global module", () => {
      doTest("global {}", "NewName", "namespace NewName {}");
    });

    it("should do nothing for a global module when specifying global", () => {
      doTest("global {}", "global", "global {}");
    });

    it("should throw an exception when passing in a name with a period", () => {
      const { firstChild } = getInfoFromText<ModuleDeclaration>("namespace MyNamespace {}");
      expect(() => firstChild.rename("NewName.Inner")).to.throw(errors.NotSupportedError);
    });

    it("should throw an exception when renaming a namespace whose name uses dot notation", () => {
      const { firstChild } = getInfoFromText<ModuleDeclaration>("namespace MyNamespace.MyInner {}");
      expect(() => firstChild.rename("NewName")).to.throw(errors.NotSupportedError);
    });

    it("should support renaming a string identifier module name", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const testFile = project.createSourceFile("test.d.ts", "declare module 'test' { export class Test {} }");
      const mainFile = project.createSourceFile("main.ts", "/// <reference path='test.d.ts' />\nimport { Test } from 'test';");

      const testModule = testFile.getFirstChildByKindOrThrow(SyntaxKind.ModuleDeclaration);
      testModule.rename("'asdf'");
      expect(testFile.getFullText()).to.equal("declare module 'asdf' { export class Test {} }");
      testModule.rename("testing");
      expect(testFile.getFullText()).to.equal("declare module 'testing' { export class Test {} }");

      // unfortunately the ts compiler won't update the other module declarations
      expect(mainFile.getFullText()).to.equal("/// <reference path='test.d.ts' />\nimport { Test } from 'test';");
    });
  });

  describe(nameof<ModuleDeclaration>("setName"), () => {
    function doTest(text: string, newName: string, expectedText: string) {
      const { sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>(text);
      firstChild.setName(newName);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should set the name when not using dot notation", () => {
      doTest(
        "namespace MyNamespace { export class Test {} } const t = MyNamespace;",
        "NewName",
        "namespace NewName { export class Test {} } const t = MyNamespace;",
      );
    });

    it("should set the name to one with quotes", () => {
      doTest("namespace MyNamespace {}", "'test'", "declare module 'test' {}");
    });

    it("should set the name to one without quotes", () => {
      doTest("declare module 'test' {}", "MyNamespace", "declare module MyNamespace {}");
    });

    it("should add a namespace keyword for a global module", () => {
      doTest("global {}", "NewName", "namespace NewName {}");
    });

    it("should do nothing for a global module when specifying global", () => {
      doTest("global {}", "global", "global {}");
    });

    it("should set the name to one with dot notation", () => {
      doTest("namespace MyNamespace { export class Test {} }", "NewName.NewName", "namespace NewName.NewName { export class Test {} }");
    });

    it("should set the name when already using dot notation", () => {
      doTest("namespace MyNamespace.Name { export class Test {} }", "NewName", "namespace NewName { export class Test {} }");
    });

    it("should set the name from dot notation to different dot notation", () => {
      doTest("namespace A.B.C { export const x = 1; }", "X.Y", "namespace X.Y { export const x = 1; }");
      doTest("namespace A.B { export const x = 1; }", "X.Y.Z", "namespace X.Y.Z { export const x = 1; }");
      doTest("namespace A.B { export const x = 1; }", "C.D", "namespace C.D { export const x = 1; }");
    });

    it("should set the name from dot notation to a quoted module name with a period", () => {
      doTest("namespace A.B { export const x = 1; }", "'my.module'", "declare module 'my.module' { export const x = 1; }");
    });

    it("should set the name from a quoted module name with a period to another quoted module name or dot notation", () => {
      doTest("declare module 'a.b' { export const x = 1; }", "'c.d'", "declare module 'c.d' { export const x = 1; }");
      doTest("declare module 'a.b';", "'c.d'", "declare module 'c.d';");
      doTest("declare module 'a.b' { export const x = 1; }", "A.B", "declare module A.B { export const x = 1; }");
    });

    it("should set the name from global to dot notation", () => {
      doTest("global { const x = 1; }", "A.B", "namespace A.B { const x = 1; }");
    });

    it("should throw when setting an empty or whitespace name", () => {
      const { firstChild } = getInfoFromText<ModuleDeclaration>("namespace A.B {}");
      expect(() => firstChild.setName("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => firstChild.setName("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
    });

    it("should trim padded names when checking for quotes and global", () => {
      doTest("namespace A.B {}", " 'my.module' ", "declare module 'my.module' {}");
      doTest("global {}", " global ", "global {}");
      doTest("namespace A.B {}", " X.Y ", "namespace X.Y {}");
    });

    it("should be a no-op when setting a dot-notation namespace to its current name", () => {
      const { sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>("namespace A.B { export const x = 1; }");
      const nameNodes = firstChild.getNameNodes();
      const innerMod = firstChild.getFirstChildByKindOrThrow(SyntaxKind.ModuleDeclaration);

      firstChild.setName("A.B");

      expect(sourceFile.getFullText()).to.equal("namespace A.B { export const x = 1; }");
      expect(innerMod.wasForgotten()).to.be.false;
      expect(Array.isArray(nameNodes) && nameNodes.every(n => !n.wasForgotten())).to.be.true;
    });

    it("should set the name on an inner ModuleDeclaration of a dot-notation namespace", () => {
      const { sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>("namespace A.B.C { export const x = 1; }");
      const stmt = firstChild.getVariableStatementOrThrow("x");
      const innerB = firstChild.getFirstChildByKindOrThrow(SyntaxKind.ModuleDeclaration);

      innerB.setName("X.Y");
      expect(sourceFile.getFullText()).to.equal("namespace A.X.Y { export const x = 1; }");
      expect(innerB.wasForgotten()).to.be.false;
      expect(stmt.wasForgotten()).to.be.false;

      innerB.setName("Z");
      expect(sourceFile.getFullText()).to.equal("namespace A.Z { export const x = 1; }");
      expect(innerB.wasForgotten()).to.be.false;
      expect(stmt.wasForgotten()).to.be.false;
      expect(firstChild.getName()).to.equal("A.Z");
    });

    it("should preserve JSDoc, modifiers, and ModuleBlock while forgetting old intermediate ModuleDeclarations", () => {
      const { sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>("/** docs */\nexport namespace A.B { export const x = 1; }");
      const jsDoc = firstChild.getJsDocs()[0];
      const innerMod = firstChild.getFirstChildByKindOrThrow(SyntaxKind.ModuleDeclaration);
      const innerBody = firstChild.getFirstDescendantByKindOrThrow(SyntaxKind.ModuleBlock);
      const stmt = firstChild.getVariableStatementOrThrow("x");

      firstChild.setName("C");
      expect(sourceFile.getFullText()).to.equal("/** docs */\nexport namespace C { export const x = 1; }");
      expect(firstChild.wasForgotten()).to.be.false;
      expect(jsDoc.wasForgotten()).to.be.false;
      expect(innerMod.wasForgotten()).to.be.true;
      expect(innerBody.wasForgotten()).to.be.false;
      expect(stmt.wasForgotten()).to.be.false;
      expect(firstChild.getBody()).to.equal(innerBody);
    });

    it("should work when the inner body was not wrapped beforehand", () => {
      const { sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>("namespace A.B { export const x = 1; }");

      firstChild.setName("C.D.E");
      expect(sourceFile.getFullText()).to.equal("namespace C.D.E { export const x = 1; }");
      firstChild.addStatements("export const y = 2;");
      expect(firstChild.getStatements().map(s => s.getText())).to.deep.equal(["export const x = 1;", "export const y = 2;"]);
    });

    it("should keep preserved descendants connected after forgetNodesCreatedInBlock", () => {
      // pre-existing nodes before block
      {
        const { project, sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>("namespace A { export const x = 1; }");
        const stmt = firstChild.getVariableStatementOrThrow("x");

        project.forgetNodesCreatedInBlock(() => {
          firstChild.setName("X.Y");
        });

        sourceFile.insertStatements(0, "const a = 1;");
        expect(firstChild.wasForgotten()).to.be.false;
        expect(stmt.wasForgotten()).to.be.false;
        expect(stmt.getText()).to.equal("export const x = 1;");
        stmt.setIsExported(false);
        expect(sourceFile.getFullText()).to.equal("const a = 1;\nnamespace X.Y { const x = 1; }");
      }

      // remember(...) inside block
      {
        const { project, sourceFile } = getInfoFromText<ModuleDeclaration>("namespace A { export const x = 1; }");
        let savedNs!: ModuleDeclaration;
        let savedStmt!: ReturnType<ModuleDeclaration["getVariableStatementOrThrow"]>;

        project.forgetNodesCreatedInBlock(remember => {
          const ns = sourceFile.getModules()[0];
          const stmt = ns.getVariableStatementOrThrow("x");
          remember(ns, stmt);
          ns.setName("X.Y.Z");
          savedNs = ns;
          savedStmt = stmt;
        });

        sourceFile.insertStatements(0, "const a = 1;");
        expect(savedNs.wasForgotten()).to.be.false;
        expect(savedStmt.wasForgotten()).to.be.false;
        expect(savedStmt.getText()).to.equal("export const x = 1;");
      }

      // nested forgetNodesCreatedInBlock
      {
        const { project, sourceFile } = getInfoFromText<ModuleDeclaration>("namespace A { export const x = 1; }");
        let outerStmt!: ReturnType<ModuleDeclaration["getVariableStatementOrThrow"]>;

        project.forgetNodesCreatedInBlock(() => {
          const ns = sourceFile.getModules()[0];
          outerStmt = ns.getVariableStatementOrThrow("x");

          project.forgetNodesCreatedInBlock(() => {
            ns.setName("X.Y");
          });

          sourceFile.insertStatements(0, "const a = 1;");
          expect(outerStmt.wasForgotten()).to.be.false;
          expect(outerStmt.getText()).to.equal("export const x = 1;");
        });

        expect(outerStmt.wasForgotten()).to.be.true;
      }
    });

    it("should preserve the namespace and body statements across dot-notation changes and subsequent edits", () => {
      const { sourceFile, firstChild } = getInfoFromText<ModuleDeclaration>("export namespace A.B { export const x = 1; }");
      const stmt = firstChild.getVariableStatementOrThrow("x");

      firstChild.setName("C");
      expect(sourceFile.getFullText()).to.equal("export namespace C { export const x = 1; }");
      expect(firstChild.wasForgotten()).to.be.false;
      expect(stmt.wasForgotten()).to.be.false;
      expect(firstChild.getName()).to.equal("C");
      expect(firstChild.getStatements()[0]).to.equal(stmt);

      stmt.addDeclaration({ name: "y", initializer: "2" });
      expect(sourceFile.getFullText()).to.equal("export namespace C { export const x = 1, y = 2; }");

      firstChild.setName("X.Y.Z");
      expect(sourceFile.getFullText()).to.equal("export namespace X.Y.Z { export const x = 1, y = 2; }");
      expect(firstChild.wasForgotten()).to.be.false;
      expect(stmt.wasForgotten()).to.be.false;
      expect(firstChild.getName()).to.equal("X.Y.Z");
      const nameNodes = firstChild.getNameNodes();
      expect(Array.isArray(nameNodes) ? nameNodes.map(n => n.getText()) : nameNodes.getText()).to.deep.equal(["X", "Y", "Z"]);

      stmt.setIsExported(false);
      expect(sourceFile.getFullText()).to.equal("export namespace X.Y.Z { const x = 1, y = 2; }");
    });
  });

  describe(nameof<ModuleDeclaration>("hasNamespaceKeyword"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(text);
      expect(firstChild.hasNamespaceKeyword()).to.equal(expected);
    }

    it("should have when it has one", () => {
      doTest("namespace Identifier {}", true);
    });

    it("should not have when a module", () => {
      doTest("module Identifier {}", false);
    });

    it("should not have when a global module", () => {
      doTest("global {}", false);
    });
  });

  describe(nameof<ModuleDeclaration>("hasModuleKeyword"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(text);
      expect(firstChild.hasModuleKeyword()).to.equal(expected);
    }

    it("should have when it has one", () => {
      doTest("module Identifier {}", true);
    });

    it("should not have when a namespace", () => {
      doTest("namespace Identifier {}", false);
    });

    it("should not have when a global module", () => {
      doTest("global {}", false);
    });
  });

  describe(nameof<ModuleDeclaration>("getDeclarationKind"), () => {
    function doTest(text: string, expected: ModuleDeclarationKind) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(text);
      expect(firstChild.getDeclarationKind()).to.equal(expected);
    }

    it("should be equal for namespace", () => {
      doTest("namespace Identifier {}", ModuleDeclarationKind.Namespace);
    });

    it("should be equal for module", () => {
      doTest("module Identifier {}", ModuleDeclarationKind.Module);
    });

    it("should be equal for global", () => {
      doTest("global {}", ModuleDeclarationKind.Global);
    });
  });

  describe(nameof<ModuleDeclaration>("getDeclarationKindKeyword"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(text);
      const keyword = firstChild.getDeclarationKindKeyword();
      expect(keyword?.getText()).equals(expected);
    }

    it("should get the declaration kind keyword for a namespace", () => {
      doTest("namespace Identifier {}", "namespace");
    });

    it("should get the declaration kind keyword for a module", () => {
      doTest("module Identifier {}", "module");
    });

    it("should be undefined for global", () => {
      doTest("global {}", undefined);
    });
  });

  describe(nameof<ModuleDeclaration>("setDeclarationKind"), () => {
    function doTest(text: string, kind: ModuleDeclarationKind, expectedText: string) {
      const { firstChild, sourceFile } = getInfoFromText<ModuleDeclaration>(text);
      firstChild.setDeclarationKind(kind);
      expect(sourceFile.getFullText()).equals(expectedText);
    }

    it("should do nothing when the same", () => {
      doTest("module Identifier {}", ModuleDeclarationKind.Module, "module Identifier {}");
    });

    it("should change from module to namespace", () => {
      doTest("module Identifier {}", ModuleDeclarationKind.Namespace, "namespace Identifier {}");
    });

    it("should change from namespace to global", () => {
      doTest("namespace Identifier {}", ModuleDeclarationKind.Global, "global {}");
    });

    it("should change from module to global", () => {
      doTest("module Identifier {}", ModuleDeclarationKind.Global, "global {}");
    });

    it("should change from dot-notation namespace to global while preserving body statements", () => {
      const { firstChild, sourceFile } = getInfoFromText<ModuleDeclaration>("namespace A.B { export const x = 1; }");
      const stmt = firstChild.getVariableStatementOrThrow("x");

      firstChild.setDeclarationKind(ModuleDeclarationKind.Global);

      expect(sourceFile.getFullText()).to.equal("global { export const x = 1; }");
      expect(firstChild.wasForgotten()).to.be.false;
      expect(stmt.wasForgotten()).to.be.false;
      expect(stmt.getText()).to.equal("export const x = 1;");
    });

    it("should change from global to namespace", () => {
      doTest("global {}", ModuleDeclarationKind.Namespace, "namespace global {}");
    });

    it("should change from global to module", () => {
      doTest("global {}", ModuleDeclarationKind.Module, "module global {}");
    });
  });

  describe(nameof<ModuleDeclaration>("set"), () => {
    function doTest(startingCode: string, structure: Partial<ModuleDeclarationStructure>, expectedCode: string) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(startingCode);
      firstChild.set(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
    }

    it("should not modify anything if the structure doesn't change anything", () => {
      doTest("namespace Identifier {\n}", {}, "namespace Identifier {\n}");
    });

    it("should modify when changed", () => {
      const structure: OptionalKind<MakeRequired<ModuleDeclarationSpecificStructure>> = {
        declarationKind: ModuleDeclarationKind.Module,
      };
      doTest("namespace Identifier {\n}", structure, "module Identifier {\n}");
    });

    it("should ignore name when specifying global module", () => {
      doTest("namespace Identifier {\n}", { name: "NewName", declarationKind: ModuleDeclarationKind.Global }, "global {\n}");
    });

    it("should add a namespace keyword when specifying a name for a global module", () => {
      doTest("global {\n}", { name: "NewName" }, "namespace NewName {\n}");
    });

    it("should do nothing when specifying a new name of global for a global module", () => {
      doTest("global {\n}", { name: "global" }, "global {\n}");
    });

    it("should set dot-notation names via structure", () => {
      doTest("namespace A.B {\n}", { name: "C" }, "namespace C {\n}");
      doTest("namespace A {\n}", { name: "X.Y" }, "namespace X.Y {\n}");
      doTest("namespace A.B {\n}", { name: "NewName", declarationKind: ModuleDeclarationKind.Global }, "global {\n}");
      doTest(
        "declare module 'a.b';",
        { name: "A.B", statements: ["export const x = 1;"] },
        "declare module A.B {\n    export const x = 1;\n}",
      );

      const { firstChild, sourceFile } = getInfoFromText<ModuleDeclaration>("namespace A.B {\n}");
      firstChild.set({
        name: "X.Y",
        statements: ["const x = 1;"],
        docs: ["Test"],
        hasDeclareKeyword: true,
        isExported: true,
      });
      expect(sourceFile.getFullText()).to.equal("/** Test */\nexport declare namespace X.Y {\n    const x = 1;\n}");
    });
  });

  describe(nameof<ModuleDeclaration>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<ModuleDeclarationStructure>>) {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(text);
      const structure = firstChild.getStructure();
      expect(structure).to.deep.equal(fillStructures.moduleDeclaration(expectedStructure));
    }

    it("should get when has nothing", () => {
      doTest("namespace Identifier {\n}", {
        kind: StructureKind.Module,
        declarationKind: ModuleDeclarationKind.Namespace,
        statements: [],
        docs: [],
        hasDeclareKeyword: false,
        isDefaultExport: false,
        isExported: false,
        name: "Identifier",
      });
    });

    it("should get when has everything", () => {
      const code = `
/** Test */
export declare module Identifier {
    const t = 5;
}`;
      doTest(code, {
        kind: StructureKind.Module,
        declarationKind: ModuleDeclarationKind.Module,
        statements: [fillStructures.variableStatement({
          declarationKind: VariableDeclarationKind.Const,
          declarations: [{
            name: "t",
            initializer: "5",
          }],
        })],
        docs: [{ description: "Test" }],
        hasDeclareKeyword: true,
        isDefaultExport: false,
        isExported: true,
        name: "Identifier",
      });
    });

    it("should get for global module", () => {
      doTest("global {\n}", {
        kind: StructureKind.Module,
        declarationKind: ModuleDeclarationKind.Global,
        statements: [],
        docs: [],
        hasDeclareKeyword: false,
        isDefaultExport: false,
        isExported: false,
        name: "global",
      });
    });

    it("should get shorthand ambient module", () => {
      doTest("declare module 'test';", {
        kind: StructureKind.Module,
        declarationKind: ModuleDeclarationKind.Module,
        statements: undefined,
        docs: [],
        hasDeclareKeyword: true,
        isDefaultExport: false,
        isExported: false,
        name: "'test'",
      });
    });
  });

  describe(nameof<ModuleDeclaration>("remove"), () => {
    function doTest(text: string, index: number, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getModules()[index].remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the namespace declaration", () => {
      doTest("namespace I {}\n\nnamespace J {}\n\nnamespace K {}", 1, "namespace I {}\n\nnamespace K {}");
    });
  });
});
