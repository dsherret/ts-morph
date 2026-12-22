import { ArrayUtils, errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { ExportDeclaration, ExportSpecifier, Identifier, QuoteKind, StringLiteral } from "../../../../compiler";
import { Project } from "../../../../Project";
import { ExportSpecifierStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, OptionalTrivia } from "../../testHelpers";

describe("ExportSpecifier", () => {
  function getProject() {
    return new Project({ useInMemoryFileSystem: true });
  }

  describe(nameof<ExportSpecifier>("getNameNode"), () => {
    function doTest(text: string, name: string) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      const namedExport = firstChild.getNamedExports()[0];
      expect(namedExport.getNameNode().getText()).to.equal(name);
    }

    it("should get the name when there is no alias", () => {
      doTest(`export {name} from "./test";`, "name");
    });

    it("should get the name when there is an alias", () => {
      doTest(`export {name as alias} from "./test";`, "name");
    });

    it("should get the identifier when it's a default keyword", () => {
      doTest(`export {default as alias} from "./test";`, "default");
    });

    it("should have the expected return type", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name} from "./test";`);
      const nameNode = firstChild.getNamedExports()[0].getNameNode();
      assert<IsExact<typeof nameNode, Identifier | StringLiteral>>(true);
    });
  });

  describe(nameof<ExportSpecifier>("getName"), () => {
    function doTest(text: string, name: string) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      const namedImport = firstChild.getNamedExports()[0];
      expect(namedImport.getName()).to.equal(name);
    }

    it("should get the name", () => {
      doTest(`export {name} from "./test";`, "name");
    });

    it("should get the literal text when the name is a string literal", () => {
      doTest(`export {"my-name" as alias} from "./test";`, "my-name");
    });
  });

  describe(nameof<ExportSpecifier>("setName"), () => {
    it("should change what's imported, but not change anything in the other files", () => {
      const project = getProject();
      const myClassFile = project.createSourceFile("MyClass.ts", {
        statements: [{ kind: StructureKind.Class, name: "MyClass", isExported: true }],
      });
      const exportsFile = project.createSourceFile("Exports.ts", {
        statements: [{ kind: StructureKind.ExportDeclaration, namedExports: ["MyClass"], moduleSpecifier: "./MyClass" }],
      });
      const mainFile = project.createSourceFile("Main.ts", `import { MyClass } from "./Exports";\n\nconst t = MyClass;\n`);
      exportsFile.getExportDeclarations()[0].getNamedExports()[0].setName("MyNewName");
      expect(myClassFile.getFullText()).to.equal(`export class MyClass {\n}\n`);
      expect(exportsFile.getFullText()).to.equal(`export { MyNewName } from "./MyClass";\n`);
      expect(mainFile.getFullText()).to.equal(`import { MyClass } from "./Exports";\n\nconst t = MyClass;\n`);
    });

    it("should change it when there's an alias", () => {
      const project = getProject();
      const exportsFile = project.createSourceFile("Exports.ts", {
        statements: [{ kind: StructureKind.ExportDeclaration, namedExports: [{ name: "MyClass", alias: "MyAlias" }], moduleSpecifier: "./MyClass" }],
      });
      exportsFile.getExportDeclarations()[0].getNamedExports()[0].setName("MyNewName");
      expect(exportsFile.getFullText()).to.equal(`export { MyNewName as MyAlias } from "./MyClass";\n`);
      exportsFile.getExportDeclarations()[0].getNamedExports()[0].setAlias("test-test");
      expect(exportsFile.getFullText()).to.equal(`export { MyNewName as "test-test" } from "./MyClass";\n`);
    });

    it("should rename in current file if exporting from current file", () => {
      const project = getProject();
      const myClassFile = project.createSourceFile("MyClass.ts", {
        statements: [{ kind: StructureKind.Class, name: "MyClass" }, { kind: StructureKind.ExportDeclaration, namedExports: ["MyClass"] }],
      });
      myClassFile.getExportDeclarations()[0].getNamedExports()[0].setName("Identifier");
      expect(myClassFile.getFullText()).to.equal(`class MyClass {\n}\n\nexport { Identifier };\n`);
    });

    it("should allow keywords unquoted and quote invalid names respecting quoteKind", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ExportDeclaration>(`export { name as alias } from "./MyClass";`);
      const spec = firstChild.getNamedExports()[0];
      spec.setName("default");
      expect(sourceFile.getFullText()).to.equal(`export { default as alias } from "./MyClass";`);
      spec.setName("123");
      expect(sourceFile.getFullText()).to.equal(`export { "123" as alias } from "./MyClass";`);
      spec.setName(`"a-b"`);
      expect(sourceFile.getFullText()).to.equal(`export { "a-b" as alias } from "./MyClass";`);

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      spec.setName("c-d");
      expect(sourceFile.getFullText()).to.equal(`export { 'c-d' as alias } from "./MyClass";`);
    });
  });

  describe(nameof<ExportSpecifier>("getAlias"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      const namedExport = firstChild.getNamedExports()[0];
      const alias = namedExport.getAlias();
      assert<IsExact<typeof alias, string | undefined>>(true);
      expect(alias).to.equal(expected);
    }

    it("should be undefined when there is no alias", () => {
      doTest(`export {name} from "./test";`, undefined);
    });

    it("should get the alias when it is an identifier", () => {
      doTest(`export {name as alias} from "./test";`, "alias");
    });

    it("should get the unquoted literal text when the alias is a string literal", () => {
      doTest(`export {name as "my-alias"} from "./test";`, "my-alias");
      doTest(`export {name as 'my-alias'} from "./test";`, "my-alias");
      doTest(`export {name as ""} from "./test";`, "");
    });
  });

  describe(nameof<ExportSpecifier>("getAliasOrThrow"), () => {
    it("should get the alias when it exists including empty string literal alias", () => {
      {
        const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name as "my-alias"} from "./test";`);
        const alias = firstChild.getNamedExports()[0].getAliasOrThrow();
        assert<IsExact<typeof alias, string>>(true);
        expect(alias).to.equal("my-alias");
      }
      {
        const { firstChild } = getInfoFromText<ExportDeclaration>(`export {a as ""} from "./test";`);
        expect(firstChild.getNamedExports()[0].getAliasOrThrow()).to.equal("");
      }
    });

    it("should throw when there is no alias", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name} from "./test";`);
      const namedExport = firstChild.getNamedExports()[0];
      expect(() => namedExport.getAliasOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find an alias.");
      expect(() => namedExport.getAliasOrThrow("Custom message")).to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => namedExport.getAliasOrThrow(() => "Lazy message")).to.throw(errors.InvalidOperationError, "Lazy message");
    });
  });

  describe(nameof<ExportSpecifier>("getAliasNode"), () => {
    function doTest(text: string, alias: string | undefined) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      const namedExport = firstChild.getNamedExports()[0];
      expect(namedExport.getAliasNode()?.getText()).to.equal(alias);
    }

    it("should be undefined there is no alias", () => {
      doTest(`export {name} from "./test";`, undefined);
    });

    it("should get the alias when there is an alias", () => {
      doTest(`export {name as alias} from "./test";`, "alias");
    });

    it("should get the alias when there is a default keyword", () => {
      doTest(`export {default as alias} from "./test";`, "alias");
    });

    it("should return Identifier | StringLiteral | undefined", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name as alias} from "./test";`);
      const namedExport = firstChild.getNamedExports()[0];
      const aliasNode = namedExport.getAliasNode();
      assert<IsExact<typeof aliasNode, Identifier | StringLiteral | undefined>>(true);
      const chained = namedExport.setName("name").setAlias("alias").setIsTypeOnly(false);
      assert<IsExact<typeof chained, ExportSpecifier>>(true);
    });
  });

  describe(nameof<ExportSpecifier>("getAliasNodeOrThrow"), () => {
    it("should get the alias node when it exists", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name as "my-alias"} from "./test";`);
      const aliasNode = firstChild.getNamedExports()[0].getAliasNodeOrThrow();
      assert<IsExact<typeof aliasNode, Identifier | StringLiteral>>(true);
      expect(aliasNode.getText()).to.equal(`"my-alias"`);
    });

    it("should throw when there is no alias", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name} from "./test";`);
      const namedExport = firstChild.getNamedExports()[0];
      expect(() => namedExport.getAliasNodeOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find an alias node.");
      expect(() => namedExport.getAliasNodeOrThrow("Custom message")).to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => namedExport.getAliasNodeOrThrow(() => "Lazy message")).to.throw(errors.InvalidOperationError, "Lazy message");
    });
  });

  describe(nameof<ExportSpecifier>("renameAlias"), () => {
    function doTest(text: string, newAlias: string, expected: string, expectedImportName: string) {
      const { sourceFile, project } = getInfoFromText<ExportDeclaration>(text, { filePath: "/b.ts" });
      const otherSourceFile = project.createSourceFile("a.ts", "export class name {}");
      const importingFile = project.createSourceFile("c.ts", `import { name } from './b';`);
      const namedImport = sourceFile.getExportDeclarations()[0].getNamedExports()[0];
      namedImport.renameAlias(newAlias);
      expect(sourceFile.getText()).to.equal(expected);
      expect(importingFile.getImportDeclarations()[0].getNamedImports()[0].getName()).to.equal(expectedImportName);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should rename existing alias", () => {
      doTest(
        "import {name as alias} from './file'; export { alias as name };",
        "newAlias",
        "import {name as alias} from './file'; export { alias as newAlias };",
        "newAlias",
      );
    });

    it("should rename when export alias is the same", () => {
      doTest("import { name } from './a'; export { name as name };", "newAlias", "import { name } from './a'; export { name as newAlias };", "newAlias");
    });

    it("should add new alias and update all usages to the new alias", () => {
      doTest("import {name} from './file'; export { name };", "newAlias", "import {name} from './file'; export { name as newAlias };", "newAlias");
    });

    it("should remove and rename existing alias when specifying an empty string", () => {
      doTest("import {name as alias} from './file'; export { alias as name };", "", "import {name as alias} from './file'; export { alias };", "alias");
    });

    it("should not fail when the existing alias is a string literal", () => {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(`export { name as "my-alias" } from './file';`);
      firstChild.getNamedExports()[0].renameAlias("newAlias");
      expect(sourceFile.getText()).to.equal(`export { name as "my-alias" } from './file';`);
    });
  });

  describe(nameof<ExportSpecifier>("setAlias"), () => {
    function doTest(text: string, newAlias: string, expected: string, expectedImportName: string) {
      const { sourceFile, project } = getInfoFromText<ExportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const importingFile = project.createSourceFile("importingFile.ts", `import { name } from './testFile';`);
      const namedImport = sourceFile.getExportDeclarations()[0].getNamedExports()[0];
      namedImport.setAlias(newAlias);
      expect(sourceFile.getText()).to.equal(expected);
      expect(importingFile.getImportDeclarations()[0].getNamedImports()[0].getName()).to.equal(expectedImportName);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should update existing alias and not update the usages", () => {
      doTest(
        "import {name as alias} from './file'; export { alias as name };",
        "newAlias",
        "import {name as alias} from './file'; export { alias as newAlias };",
        "name",
      );
    });

    it("should add new alias and not update the usages", () => {
      doTest("import {name} from './file'; export { name };", "newAlias", "import {name} from './file'; export { name as newAlias };", "name");
    });

    it("should remove existing alias when specifying an empty string and not update the usages", () => {
      doTest("import {name as alias} from './file'; export { alias as name };", "", "import {name as alias} from './file'; export { alias };", "name");
    });

    it("should quote invalid aliases when adding or updating and respect quoteKind", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ExportDeclaration>(`export { name } from './file';`);
      const spec = firstChild.getNamedExports()[0];
      spec.setAlias("a-b");
      expect(sourceFile.getFullText()).to.equal(`export { name as "a-b" } from './file';`);
      spec.setAlias("default");
      expect(sourceFile.getFullText()).to.equal(`export { name as default } from './file';`);
      spec.setAlias("123");
      expect(sourceFile.getFullText()).to.equal(`export { name as "123" } from './file';`);
      spec.setAlias(`"c-d"`);
      expect(sourceFile.getFullText()).to.equal(`export { name as "c-d" } from './file';`);

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      spec.removeAlias();
      spec.setAlias("e-f");
      expect(sourceFile.getFullText()).to.equal(`export { name as 'e-f' } from './file';`);
      spec.setAlias("g-h");
      expect(sourceFile.getFullText()).to.equal(`export { name as 'g-h' } from './file';`);
    });
  });

  describe(nameof<ExportSpecifier>("removeAlias"), () => {
    function doTest(text: string, expected: string, expectedImportName: string) {
      const { sourceFile, project } = getInfoFromText<ExportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const importingFile = project.createSourceFile("importingFile.ts", `import { name } from './testFile';`);
      const namedImport = sourceFile.getExportDeclarations()[0].getNamedExports()[0];
      namedImport.removeAlias();
      expect(sourceFile.getText()).to.equal(expected);
      expect(importingFile.getImportDeclarations()[0].getNamedImports()[0].getName()).to.equal(expectedImportName);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should do nothing when there is no alias", () => {
      doTest("export {name} from './file';", "export {name} from './file';", "name");
    });

    it("should be remove and not rename when there is an alias", () => {
      doTest("import {name as alias } from './file'; export { alias as name };", "import {name as alias } from './file'; export { alias };", "name");
    });
  });

  describe(nameof<ExportSpecifier>("removeAliasWithRename"), () => {
    function doTest(text: string, expected: string, expectedImportName: string) {
      const { sourceFile, project } = getInfoFromText<ExportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const importingFile = project.createSourceFile("importingFile.ts", `import { name } from './testFile';`);
      const namedImport = sourceFile.getExportDeclarations()[0].getNamedExports()[0];
      namedImport.removeAliasWithRename();
      expect(sourceFile.getText()).to.equal(expected);
      expect(importingFile.getImportDeclarations()[0].getNamedImports()[0].getName()).to.equal(expectedImportName);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should do nothing when there is no alias", () => {
      doTest("export {name} from './file';", "export {name} from './file';", "name");
    });

    it("should be remove and update the current file when there is an alias", () => {
      doTest("import {name as alias} from './file'; export { alias as name};", "import {name as alias} from './file'; export { alias};", "alias");
    });

    it("should remove a string literal alias without failing", () => {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(`export { name as "my-alias" } from './file';`);
      firstChild.getNamedExports()[0].removeAliasWithRename();
      expect(sourceFile.getText()).to.equal(`export { name } from './file';`);
    });
  });

  describe(nameof<ExportSpecifier>("setIsTypeOnly"), () => {
    it("should set if type only", () => {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>("export { name } from './file';");
      const namedExport = firstChild.getNamedExports()[0];
      expect(namedExport.isTypeOnly()).to.be.false;
      namedExport.setIsTypeOnly(true);
      expect(namedExport.isTypeOnly()).to.be.true;
      expect(sourceFile.getText()).to.equal("export { type name } from './file';");
      namedExport.setIsTypeOnly(true);
      expect(sourceFile.getText()).to.equal("export { type name } from './file';");
      namedExport.setIsTypeOnly(false);
      expect(sourceFile.getText()).to.equal("export { name } from './file';");
      namedExport.setIsTypeOnly(false);
      expect(sourceFile.getText()).to.equal("export { name } from './file';");
    });
  });

  function setupLocalTargetSymbolTest() {
    const project = getProject();
    const mainFile = project.createSourceFile("main.ts", `export { MyClass, OtherClass } from "./MyClass";`);
    const myClassFile = project.createSourceFile("MyClass.ts", `export class MyClass {}`);
    return mainFile.getExportDeclarations()[0].getNamedExports();
  }

  describe(nameof<ExportSpecifier>("getLocalTargetSymbol"), () => {
    it("should get the local target symbol when it exists", () => {
      const myClassExportSpecifier = setupLocalTargetSymbolTest()[0];
      expect(myClassExportSpecifier.getLocalTargetSymbol()!.getDeclarations()[0].getKind()).to.equal(SyntaxKind.ClassDeclaration);
    });

    it("should returned undefined when it doesn't exist", () => {
      const otherClassExportSpecifier = setupLocalTargetSymbolTest()[1];
      expect(otherClassExportSpecifier.getLocalTargetSymbol()).to.be.undefined;
    });
  });

  describe(nameof<ExportSpecifier>("getLocalTargetSymbolOrThrow"), () => {
    it("should get the local target symbol when it exists", () => {
      const myClassExportSpecifier = setupLocalTargetSymbolTest()[0];
      expect(myClassExportSpecifier.getLocalTargetSymbolOrThrow().getDeclarations()[0].getKind()).to.equal(SyntaxKind.ClassDeclaration);
    });

    it("should throw when it doesn't exist", () => {
      const otherClassExportSpecifier = setupLocalTargetSymbolTest()[1];
      expect(() => otherClassExportSpecifier.getLocalTargetSymbolOrThrow()).to.throw();
    });
  });

  describe(nameof<ExportSpecifier>("getLocalTargetDeclarations"), () => {
    it("should get the local target declarations when they exist", () => {
      const myClassExportSpecifier = setupLocalTargetSymbolTest()[0];
      expect(myClassExportSpecifier.getLocalTargetDeclarations().map(d => d.getKind())).to.deep.equal([SyntaxKind.ClassDeclaration]);
    });

    it("should returned an empty array when they don't exist", () => {
      const otherClassExportSpecifier = setupLocalTargetSymbolTest()[1];
      expect(otherClassExportSpecifier.getLocalTargetDeclarations()).to.deep.equal([]);
    });

    it("should get when it's a variable declaration", () => {
      const project = getProject();
      const mainFile = project.createSourceFile("main.ts", `export { myVar } from "./myVar";`);
      project.createSourceFile("myVar.ts", `export var myVar = 5;`);

      const namedExport = mainFile.getExportDeclarations()[0].getNamedExports()[0];
      expect(namedExport.getLocalTargetDeclarations().map(d => d.getKind())).to.deep.equal([SyntaxKind.VariableDeclaration]);
    });

    it("should get the original declaration when it's re-exported from another file", () => {
      const project = getProject();
      const mainFile = project.createSourceFile("main.ts", `export { myVar } from "./other";`);
      project.createSourceFile("other.ts", `export * from "./myVar";`);
      project.createSourceFile("myVar.ts", `export var myVar = 5;`);

      const namedExport = mainFile.getExportDeclarations()[0].getNamedExports()[0];
      expect(namedExport.getLocalTargetDeclarations().map(d => d.getKind())).to.deep.equal([SyntaxKind.VariableDeclaration]);
    });

    it("should get the original declaration when it's exported from another file as an alias", () => {
      const project = getProject();
      const mainFile = project.createSourceFile("main.ts", `export { myNewVar } from "./other";`);
      project.createSourceFile("other.ts", `export { myVar as myNewVar } from "./myVar";`);
      project.createSourceFile("myVar.ts", `export var myVar = 5;`);

      const namedExport = mainFile.getExportDeclarations()[0].getNamedExports()[0];
      expect(namedExport.getLocalTargetDeclarations().map(d => d.getKind())).to.deep.equal([SyntaxKind.VariableDeclaration]);
    });

    it("should get the source file when it's exported", () => {
      const project = getProject();
      const mainFile = project.createSourceFile("main.ts", `export { vars } from "./other";`);
      project.createSourceFile("other.ts", `import * as vars from "./myVar"; export { vars };`);
      project.createSourceFile("myVar.ts", `export var myVar = 5;`);

      const namedExport = mainFile.getExportDeclarations()[0].getNamedExports()[0];
      expect(namedExport.getLocalTargetDeclarations().map(d => d.getKind())).to.deep.equal([SyntaxKind.SourceFile]);
    });

    it("should get the import specifier that's exported", () => {
      const project = getProject();
      const mainFile = project.createSourceFile("main.ts", `import * as vars from "./myVar"; export { vars };`);
      project.createSourceFile("myVar.ts", `export var myVar = 5;`);

      const namedExport = mainFile.getExportDeclarations()[0].getNamedExports()[0];
      expect(namedExport.getLocalTargetDeclarations().map(d => d.getKind())).to.deep.equal([SyntaxKind.NamespaceImport]);
    });

    it("should get an export assignment", () => {
      const project = getProject();
      const mainFile = project.createSourceFile("main.ts", `export { default } from "./other";`);
      project.createSourceFile("other.ts", `export default 5;`);

      const namedExport = mainFile.getExportDeclarations()[0].getNamedExports()[0];
      expect(namedExport.getLocalTargetDeclarations().map(d => d.getKind())).to.deep.equal([SyntaxKind.ExportAssignment]);
    });
  });

  describe(nameof<ExportSpecifier>("getExportDeclaration"), () => {
    it("should get the parent export declaration", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name} from "./test";`);
      const namedExport = firstChild.getNamedExports()[0];
      expect(namedExport.getExportDeclaration()).to.equal(firstChild);
    });
  });

  describe(nameof<ExportSpecifier>("remove"), () => {
    function doTest(text: string, nameToRemove: string, expectedText: string) {
      const { sourceFile, firstChild } = getInfoFromText<ExportDeclaration>(text);
      const namedExport = firstChild.getNamedExports().find(e => e.getNameNode().getText() === nameToRemove);
      namedExport!.remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should change to a namespace import when there's only one to remove and a module specifier exists", () => {
      doTest(`export {name} from "./test";`, "name", `export {} from "./test";`);
    });

    it("should not remove the export declaration when there's only one to remove and no module specifier exists", () => {
      doTest(`export {name};`, "name", `export {};`);
    });

    it("should remove the named import when it's the first", () => {
      doTest(`export {name1, name2} from "./test";`, "name1", `export {name2} from "./test";`);
    });

    it("should remove the named import when it's in the middle", () => {
      doTest(`export {name1, name2, name3} from "./test";`, "name2", `export {name1, name3} from "./test";`);
    });

    it("should remove the named import when it's the last", () => {
      doTest(`export {name1, name2} from "./test";`, "name2", `export {name1} from "./test";`);
    });
  });

  describe(nameof<ExportSpecifier>("set"), () => {
    function doTest(text: string, structure: Partial<ExportSpecifierStructure>, expectedText: string, expectedImportName: string) {
      const { sourceFile, project } = getInfoFromText<ExportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const importingFile = project.createSourceFile("importingFile.ts", `import { name } from './testFile';`);
      sourceFile.getExportDeclarations()[0].getNamedExports()[0].set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
      expect(importingFile.getImportDeclarations()[0].getNamedImports()[0].getName()).to.equal(expectedImportName);
    }

    it("should not change anything when nothing is specified", () => {
      const code = `import {name as alias} from './file'; export { alias as name};`;
      doTest(code, {}, code, "name");
    });

    it("should not rename when adding an alias and changing the name", () => {
      doTest(
        `import { name as alias } from './file'; export { alias as name};`,
        { name: "a", alias: "alias" },
        `import { name as alias } from './file'; export { a as alias};`,
        "name",
      );
    });

    it("should not rename when adding an alias", () => {
      doTest(`import { name } from './file'; export { name };`, { alias: "alias" }, `import { name } from './file'; export { name as alias };`, "name");
    });

    it("should not rename when removing an alias", () => {
      doTest(
        `import { name as alias } from './file'; export { alias as name };`,
        { alias: undefined },
        `import { name as alias } from './file'; export { alias };`,
        "name",
      );
    });

    it("should not rename when changing the alias and name", () => {
      doTest(
        `import { name as alias } from './file'; export { alias as name };`,
        { name: "name2", alias: "alias2" },
        `import { name as alias } from './file'; export { name2 as alias2 };`,
        "name",
      );
    });

    it("should not rename when removing the alias and changing the name", () => {
      doTest(
        `import { name as alias } from './file'; export { alias as name };`,
        { name: "name2", alias: undefined },
        `import { name as alias } from './file'; export { name2 };`,
        "name",
      );
    });

    it("should set if type only", () => {
      doTest(
        `export { name as alias } from './file';`,
        { isTypeOnly: true },
        `export { type name as alias } from './file';`,
        "name",
      );
    });

    it("should set docs and type only", () => {
      doTest(
        `export { name } from './file';`,
        { docs: [{ description: "Test" }], isTypeOnly: true },
        `export {\n    /** Test */\n    type name } from './file';`,
        "name",
      );
    });

    it("should round-trip getStructure with string literal names and aliases without double-quoting", () => {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(`export { "a-b" as "c-d", 'e-f' as 'g-h', x } from './file';`);
      const [first, second, third] = firstChild.getNamedExports();
      first.set(first.getStructure());
      second.set(second.getStructure());
      expect(sourceFile.getFullText()).to.equal(`export { "a-b" as "c-d", 'e-f' as 'g-h', x } from './file';`);

      third.set(first.getStructure());
      expect(sourceFile.getFullText()).to.equal(`export { "a-b" as "c-d", 'e-f' as 'g-h', "a-b" as "c-d" } from './file';`);
    });

    it("should quote invalid names and aliases and allow keywords unquoted", () => {
      doTest(
        `export { name } from './file';`,
        { name: "a-b", alias: "c-d" },
        `export { "a-b" as "c-d" } from './file';`,
        "name",
      );
      doTest(
        `export { name } from './file';`,
        { name: "default", alias: "default" },
        `export { default as default } from './file';`,
        "name",
      );
      doTest(
        `export { "a-b" as "c-d" } from './file';`,
        { name: "foo", alias: undefined },
        `export { foo } from './file';`,
        "name",
      );
      doTest(
        `export { "a-b" as "c-d" } from './file';`,
        { name: "a-b", alias: "" },
        `export { "a-b" } from './file';`,
        "name",
      );
    });
  });

  describe(nameof<ExportSpecifier>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<ExportSpecifierStructure>>) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.getNamedExports()[0].getStructure()).to.deep.equal(expectedStructure);
    }

    it("should get structure when no alias", () => {
      doTest(`export { name } from "./test";`, {
        kind: StructureKind.ExportSpecifier,
        docs: [],
        alias: undefined,
        name: "name",
        isTypeOnly: false,
      });
    });

    it("should get structure when has alias", () => {
      doTest(`export { name as alias } from "./test";`, {
        kind: StructureKind.ExportSpecifier,
        docs: [],
        alias: "alias",
        name: "name",
        isTypeOnly: false,
      });
    });

    it("should get when has type only", () => {
      doTest(`export { /** Test */ type a } from 'foo'`, {
        kind: StructureKind.ExportSpecifier,
        docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
        name: "a",
        alias: undefined,
        isTypeOnly: true,
      });
    });

    it("should get when name and alias are string literals", () => {
      doTest(`export { "a-b" as "c-d" } from 'foo'`, {
        kind: StructureKind.ExportSpecifier,
        docs: [],
        name: `"a-b"`,
        alias: `"c-d"`,
        isTypeOnly: false,
      });
    });
  });
});
