import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ExportDeclaration, QuoteKind } from "../../../../compiler";
import { Project } from "../../../../Project";
import { ExportDeclarationStructure, ExportSpecifierStructure, ImportAttributeStructure, OptionalKind, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, getInfoFromTextWithDescendant, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

describe("ExportDeclaration", () => {
  describe(nameof<ExportDeclaration>("isTypeOnly"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.isTypeOnly()).to.equal(expected);
    }

    it("should be when is", () => {
      doTest("export type { Test } from './test'", true);
    });

    it("should not be when not", () => {
      doTest("export { Test } from './test'", false);
    });
  });

  describe(nameof<ExportDeclaration>("setIsTypeOnly"), () => {
    function doTest(text: string, value: boolean, expectedText: string) {
      const { sourceFile, firstChild } = getInfoFromText<ExportDeclaration>(text);
      firstChild.setIsTypeOnly(value);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should leave alone when setting the same for named exports", () => {
      doTest("export type { Test } from './test'", true, "export type { Test } from './test'");
      doTest("export { Test } from './test'", false, "export { Test } from './test'");
      doTest("export * as test from './test'", false, "export * as test from './test'");
    });

    it("should set when not for named exports", () => {
      doTest("export { Test } from './test'", true, "export type { Test } from './test'");
    });

    it("should set not when is for named exports", () => {
      doTest("export type { Test } from './test'", false, "export { Test } from './test'");
    });

    it("should leave alone when setting the same for namespace export", () => {
      doTest("export type * as test from './test'", true, "export type * as test from './test'");
      doTest("export * as test from './test'", false, "export * as test from './test'");
    });

    it("should set when not for namespace export", () => {
      doTest("export * as test from './test'", true, "export type * as test from './test'");
    });

    it("should set not when is for namespace export", () => {
      doTest("export type * as test from './test'", false, "export * as test from './test'");
    });

    it("should leave alone when setting the same for namespace export with no name", () => {
      doTest("export type * from './test'", true, "export type * from './test'");
      doTest("export * from './test'", false, "export * from './test'");
    });

    it("should set when not for namespace export with no name", () => {
      doTest("export * from './test'", true, "export type * from './test'");
    });

    it("should set not when is for namespace export with no name", () => {
      doTest("export type * from './test'", false, "export * from './test'");
    });
  });

  describe(nameof<ExportDeclaration>("setNamespaceExport"), () => {
    function doTest(text: string, value: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.setNamespaceExport(value);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should set the namespace export when a * export", () => {
      doTest("export * from 'test';", "ns", "export * as ns from 'test';");
    });

    it("should set the namespace export when a * as ns export", () => {
      doTest("export * as ns from 'test';", "ns2", "export * as ns2 from 'test';");
    });

    it("should set the namespace export when a named export", () => {
      doTest("export { test } from 'test';", "ns", "export * as ns from 'test';");
    });

    it("should change * as ns to * when setting empty or whitespace", () => {
      doTest("export * as ns from 'test';", "", "export * from 'test';");
      doTest("export * as ns from 'test';", "   ", "export * from 'test';");
      doTest("export type * as ns from 'test';", "", "export type * from 'test';");
    });

    it("should do nothing when already * and setting empty", () => {
      doTest("export * from 'test';", "", "export * from 'test';");
    });

    it("should change named export to * when setting empty", () => {
      doTest("export { test } from 'test';", "", "export * from 'test';");
    });

    it("should quote invalid namespace export names, allow keywords, and respect quoteKind", () => {
      doTest("export * from 'test';", "a-b", `export * as "a-b" from 'test';`);
      doTest("export * as ns from 'test';", "a-b", `export * as "a-b" from 'test';`);
      doTest("export { test } from 'test';", "a-b", `export * as "a-b" from 'test';`);
      doTest("export * from 'test';", "123", `export * as "123" from 'test';`);
      doTest("export * from 'test';", "default", `export * as default from 'test';`);
      doTest("export * from 'test';", `"a-b"`, `export * as "a-b" from 'test';`);

      const { firstChild, sourceFile, project } = getInfoFromText<ExportDeclaration>("export * from 'test';");
      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      firstChild.setNamespaceExport("a-b");
      expect(sourceFile.getFullText()).to.equal(`export * as 'a-b' from 'test';`);
      firstChild.setNamespaceExport("c-d");
      expect(sourceFile.getFullText()).to.equal(`export * as 'c-d' from 'test';`);
    });
  });

  describe(nameof<ExportDeclaration>("getNamespaceExport"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.getNamespaceExport()?.getText()).to.equal(expected);
      if (expected == null)
        expect(() => firstChild.getNamespaceExportOrThrow()).to.throw();
      else
        expect(firstChild.getNamespaceExportOrThrow().getText()).to.equal(expected);
    }

    it("should be undefined for * export", () => {
      doTest("export * from 'test';", undefined);
    });

    it("should be undefined for named exports", () => {
      doTest("export { test } from 'test';", undefined);
    });

    it("should get for * as ns export", () => {
      doTest("export * as ns from 'test';", "* as ns");
    });
  });

  describe(nameof<ExportDeclaration>("isNamespaceExport"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.isNamespaceExport()).to.equal(expected);
    }

    it("should be a namespace export when is one", () => {
      doTest("export * from './test'", true);
    });

    it("should be a namespace export when is one with a name", () => {
      doTest("export * as ns from './test'", true);
    });

    it("should not be a namespace export when is a named export", () => {
      doTest(`export {name} from "./test"`, false);
    });
  });

  describe(nameof<ExportDeclaration>("hasNamedExports"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.hasNamedExports()).to.equal(expected);
    }

    it("should not have any named exports when is a namespace export", () => {
      doTest("export * from './test'", false);
    });

    it("should not have any named exports when is a namespace export with a name", () => {
      doTest("export * as ns from './test'", false);
    });

    it("should have named exports when has one", () => {
      doTest(`export {name} from "./test"`, true);
    });
  });

  describe(nameof<ExportDeclaration>("setModuleSpecifier"), () => {
    function doTest(text: string, newModuleSpecifier: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.setModuleSpecifier(newModuleSpecifier);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should set the module specifier when using single quotes", () => {
      doTest(`export * from './test';`, "./new-test", `export * from './new-test';`);
    });

    it("should set the module specifier when using double quotes", () => {
      doTest(`export * from "./test";`, "./new-test", `export * from "./new-test";`);
    });

    it("should set the module specifier when it's empty", () => {
      doTest(`export * from "";`, "./new-test", `export * from "./new-test";`);
    });

    it("should set the module specifier when it doesn't exist", () => {
      doTest(`export {test};`, "./new-test", `export {test} from "./new-test";`);
    });

    it("should set the module specifier when it doesn't exist and there's no semi-colon", () => {
      doTest(`export {test}`, "./new-test", `export {test} from "./new-test"`);
    });

    it("should remove when specifying an empty string", () => {
      doTest(`export {test} from './test';`, "", `export {test};`);
    });

    it("should set the module specifier when it's provided a source file", () => {
      doTest(`export {test}`, "./new-test", `export {test} from "./new-test"`);
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(`export {test} from "./other";`);
      firstChild.setModuleSpecifier(sourceFile.copy("newFile.ts"));
      expect(sourceFile.getText()).to.equal(`export {test} from "./newFile";`);
    });
  });

  describe(nameof<ExportDeclaration>("getModuleSpecifier"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.getModuleSpecifier()?.getText()).to.equal(expected);
    }

    it("should get the module specifier text", () => {
      doTest("export * from './test'", "'./test'");
    });

    it("should return undefined when it doesn't exist", () => {
      doTest(`export {name}`, undefined);
    });
  });

  describe(nameof<ExportDeclaration>("getModuleSpecifierOrThrow"), () => {
    it("should get the module specifier when it exists", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>("export * from './test'");
      expect(firstChild.getModuleSpecifierOrThrow().getText()).to.equal("'./test'");
    });

    it("should throw when it doesn't exist", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name}`);
      expect(() => firstChild.getModuleSpecifierOrThrow())
        .to.throw(errors.InvalidOperationError, "Expected to find a module specifier.");
      expect(() => firstChild.getModuleSpecifierOrThrow("Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => firstChild.getModuleSpecifierOrThrow(() => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<ExportDeclaration>("getModuleSpecifierValue"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.getModuleSpecifierValue()).to.equal(expected);
    }

    it("should get the module specifier when using single quotes", () => {
      doTest("export * from './test'", "./test");
    });

    it("should get the module specifier when using double quotes", () => {
      doTest(`export {name} from "./test"`, "./test");
    });

    it("should return undefined when it doesn't exist", () => {
      doTest(`export {name}`, undefined);
    });
  });

  describe(nameof<ExportDeclaration>("getModuleSpecifierValueOrThrow"), () => {
    it("should get the module specifier value when it exists", () => {
      expect(getInfoFromText<ExportDeclaration>("export * from './test'").firstChild.getModuleSpecifierValueOrThrow()).to.equal("./test");
      expect(getInfoFromText<ExportDeclaration>(`export {name} from "./test"`).firstChild.getModuleSpecifierValueOrThrow()).to.equal("./test");
      expect(getInfoFromText<ExportDeclaration>(`export * from ""`).firstChild.getModuleSpecifierValueOrThrow()).to.equal("");
    });

    it("should throw when it doesn't exist", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {name}`);
      expect(() => firstChild.getModuleSpecifierValueOrThrow())
        .to.throw(errors.InvalidOperationError, "Expected to find a module specifier.");
      expect(() => firstChild.getModuleSpecifierValueOrThrow("Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => firstChild.getModuleSpecifierValueOrThrow(() => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<ExportDeclaration>("hasModuleSpecifier"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.hasModuleSpecifier()).to.equal(expected);
    }

    it("should have a module specifier when using single quotes", () => {
      doTest("export * from './test'", true);
    });

    it("should have a module specifier when using double quotes", () => {
      doTest(`export {name} from "./test"`, true);
    });

    it("should not have a module specifier when one doesn't exist", () => {
      doTest(`export {name}`, false);
    });
  });

  describe(nameof<ExportDeclaration>("removeModuleSpecifier"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.removeModuleSpecifier();
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should remove the module specifier when it's a named export", () => {
      doTest(`export {name} from "./test";`, `export {name};`);
    });

    it("should do nothing when it doesn't exist", () => {
      doTest(`export {name};`, `export {name};`);
    });

    it("should throw when removing from a namespace export", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>("export * from './test';");
      expect(() => firstChild.removeModuleSpecifier()).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<ExportDeclaration>("getModuleSpecifierSourceFileOrThrow"), () => {
    it("should get the source file when it exists", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `export * from "./class";`);
      const classSourceFile = project.createSourceFile("class.ts", `export class Class {}`);

      expect(mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFileOrThrow()).to.equal(classSourceFile);
    });

    it("should throw when the referenced file doesn't exist", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `export * from "./class";`);

      expect(() => mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFileOrThrow()).to.throw();
    });

    it("should throw when there is no module specifier", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `export {MyClass};`);

      expect(() => mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFileOrThrow()).to.throw();
    });
  });

  describe(nameof<ExportDeclaration>("getModuleSpecifierSourceFile"), () => {
    it("should get the source file when it exists", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `export * from "./class";`);
      const classSourceFile = project.createSourceFile("class.ts", `export class Class {}`);

      expect(mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(classSourceFile);
    });

    it("should get the source file when it's an index.ts file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `export * from "./class";`);
      const classSourceFile = project.createSourceFile("class/index.ts", `export class Class {}`);

      expect(mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(classSourceFile);
    });

    it("should return undefined when the referenced file doesn't exist", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `export * from "./class";`);

      expect(mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFile()).to.be.undefined;
    });

    it("should return undefined when there is no module specifier", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `export {MyClass};`);

      expect(mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFile()).to.be.undefined;
    });

    it("should get the source file when the referenced file is a non-module script", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const mainSourceFile = project.createSourceFile("/main.ts", `export * from "./script";`);
      const scriptSourceFile = project.createSourceFile("/script.ts", `console.log("script");`);

      expect(mainSourceFile.getExportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(scriptSourceFile);
    });
  });

  describe(nameof<ExportDeclaration>("isModuleSpecifierRelative"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.isModuleSpecifierRelative()).to.equal(expected);
    }

    it("should be when using ./", () => {
      doTest("export * from './test'", true);
    });

    it("should be when using ../", () => {
      doTest("export * from '../test'", true);
    });

    it("should not be when using /", () => {
      doTest("export * from '/test'", false);
    });

    it("should not be when not", () => {
      doTest("export * from 'test'", false);
    });

    it("should not be when not existing", () => {
      doTest("export {test}", false);
    });
  });

  describe(nameof<ExportDeclaration>("getNamedExport"), () => {
    it("should get a named export by name", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { name, name2, name3 as name4 } from "./test";`);
      expect(firstChild.getNamedExport("name2")?.getText()).to.equal("name2");

      const { firstChild: localExport } = getInfoFromText<ExportDeclaration>(`export { name, name2 };`);
      expect(localExport.getNamedExport("name")?.getText()).to.equal("name");
    });

    it("should get an aliased named export by its name and not its alias", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { a as b } from "./test";`);
      expect(firstChild.getNamedExport("a")?.getText()).to.equal("a as b");
      expect(firstChild.getNamedExport("b")).to.be.undefined;
    });

    it("should get type-only named exports by name", () => {
      const { firstChild: inlineTypeExport } = getInfoFromText<ExportDeclaration>(`export { type Foo, Bar } from "./test";`);
      expect(inlineTypeExport.getNamedExport("Foo")?.getText()).to.equal("type Foo");

      const { firstChild: typeOnlyExport } = getInfoFromText<ExportDeclaration>(`export type { Baz } from "./test";`);
      expect(typeOnlyExport.getNamedExport("Baz")?.getText()).to.equal("Baz");
    });

    it("should get a named export with a string literal name", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { "a-b" as c } from "./test";`);
      expect(firstChild.getNamedExport("a-b")?.getText()).to.equal(`"a-b" as c`);
    });

    it("should get a named export using a find function", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { name, type Foo, a as b } from "./test";`);
      expect(firstChild.getNamedExport(n => n.getAliasNode()?.getText() === "b")?.getText()).to.equal("a as b");
      expect(firstChild.getNamedExport(n => n.isTypeOnly())?.getText()).to.equal("type Foo");
      expect(firstChild.getNamedExport(n => n.getName() === "missing")).to.be.undefined;
    });

    it("should return undefined when the named export does not exist", () => {
      expect(getInfoFromText<ExportDeclaration>(`export { name } from "./test";`).firstChild.getNamedExport("other")).to.be.undefined;
      expect(getInfoFromText<ExportDeclaration>(`export {} from "./test";`).firstChild.getNamedExport("name")).to.be.undefined;
      expect(getInfoFromText<ExportDeclaration>(`export * from "./test";`).firstChild.getNamedExport("name")).to.be.undefined;
      expect(getInfoFromText<ExportDeclaration>(`export * as ns from "./test";`).firstChild.getNamedExport("ns")).to.be.undefined;
    });
  });

  describe(nameof<ExportDeclaration>("getNamedExportOrThrow"), () => {
    it("should get a named export by name", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { name, a as b } from "./test";`);
      expect(firstChild.getNamedExportOrThrow("name").getText()).to.equal("name");
      expect(firstChild.getNamedExportOrThrow("a").getText()).to.equal("a as b");
    });

    it("should get a named export using a find function", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { name, a as b } from "./test";`);
      expect(firstChild.getNamedExportOrThrow(n => n.getAliasNode()?.getText() === "b").getText()).to.equal("a as b");
    });

    it("should throw with the default error message when not found", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { name } from "./test";`);
      expect(() => firstChild.getNamedExportOrThrow("missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find export specifier named 'missing'.");
      expect(() => firstChild.getNamedExportOrThrow(n => n.getName() === "missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find export specifier that matched the provided condition.");
    });

    it("should throw with a custom error message when provided", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export { name } from "./test";`);
      expect(() => firstChild.getNamedExportOrThrow("missing", "Custom message"))
        .to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => firstChild.getNamedExportOrThrow("missing", () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy message");
      expect(() => firstChild.getNamedExportOrThrow(n => n.getName() === "missing", "Custom predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom predicate message");
      expect(() => firstChild.getNamedExportOrThrow(n => n.getName() === "missing", () => "Custom lazy predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy predicate message");
    });
  });

  describe(nameof<ExportDeclaration>("getNamedExports"), () => {
    function doTest(text: string, expected: { name: string; alias?: string }[]) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      const namedExports = firstChild.getNamedExports();
      expect(namedExports.length).to.equal(expected.length);
      for (let i = 0; i < namedExports.length; i++) {
        expect(namedExports[i].getNameNode().getText()).to.equal(expected[i].name);
        if (expected[i].alias == null)
          expect(namedExports[i].getAliasNode()).to.equal(undefined);
        else
          expect(namedExports[i].getAliasNode()!.getText()).to.equal(expected[i].alias);
      }
    }

    it("should get the named exports", () => {
      doTest(`export {name, name2, name3 as name4} from "./test";`, [{ name: "name" }, { name: "name2" }, { name: "name3", alias: "name4" }]);
    });

    it("should not get anything when only a namespace export exists", () => {
      doTest(`export * from "./test";`, []);
    });
  });

  describe(nameof<ExportDeclaration>("insertNamedExports"), () => {
    function doTest(
      text: string,
      index: number,
      structures: (OptionalKind<ExportSpecifierStructure> | string | WriterFunction)[] | WriterFunction,
      expected: string,
      surroundWithSpaces = true,
    ) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ExportDeclaration>(text, SyntaxKind.ExportDeclaration);
      if (!surroundWithSpaces)
        descendant._context.manipulationSettings.set({ insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false });
      const originalCount = descendant.getNamedExports().length;
      const result = descendant.insertNamedExports(index, structures);
      const afterCount = descendant.getNamedExports().length;

      expect(result.length).to.equal(afterCount - originalCount);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should insert named exports when doing a namespace export", () => {
      doTest(`export * from "./test";`, 0, [{ name: "name", alias: "alias" }], `export { name as alias } from "./test";`);
    });

    it("should insert named exports when doing a namespace export with a name", () => {
      doTest(`export * as ns from "./test";`, 0, [{ name: "name", alias: "alias" }], `export { name as alias } from "./test";`);
    });

    it("should insert named exports at the start", () => {
      doTest(
        `export { name3 } from "./test";`,
        0,
        [{ name: "name1" }, writer => writer.write("name2")],
        `export { name1, name2, name3 } from "./test";`,
      );
    });

    it("should insert named exports at the start when it shouldn't use a space", () => {
      doTest(`export {name2} from "./test";`, 0, ["name1"], `export {name1, name2} from "./test";`, false);
    });

    it("should insert named exports at the end", () => {
      doTest(`export { name1 } from "./test";`, 1, ["name2", { name: "name3" }], `export { name1, name2, name3 } from "./test";`);
    });

    it("should insert named exports at the end when it shouldn't use a space", () => {
      doTest(`export {name1} from "./test";`, 1, ["name2"], `export {name1, name2} from "./test";`, false);
    });

    it("should insert named exports in the middle", () => {
      doTest(`export {name1, name4} from "./test";`, 1, [{ name: "name2" }, { name: "name3" }], `export {name1, name2, name3, name4} from "./test";`);
    });

    it("should insert named exports when there are none", () => {
      doTest(`export { } from "./test";`, 0, [{ name: "name1" }], `export { name1 } from "./test";`);
    });

    it("should insert named exports on multiple lines when there are none", () => {
      doTest(
        `declare module Test {\n    export { };\n}`,
        0,
        writer => writer.newLine().writeLine("name1"),
        `declare module Test {\n    export {\n        name1\n    };\n}`,
      );
    });

    it("should insert multiple with a writer", () => {
      doTest(
        `export { name3 } from "./test";`,
        0,
        writer => writer.writeLine("name1,").writeLine("name2,"),
        `export { name1,\n    name2,\n    name3 } from "./test";`,
      );
    });

    it("should insert multiple with a writer starting on a newline", () => {
      doTest(
        `export { name3 } from "./test";`,
        0,
        writer => writer.newLine().writeLine("name1,").write("name2"),
        `export {\n    name1,\n    name2, name3 } from "./test";`,
      );
    });

    it("should insert multiple with a writer and indent the last newline", () => {
      doTest(
        `export { name3 } from "./test";`,
        0,
        writer => writer.newLine().writeLine("name1,").writeLine("name2"),
        `export {\n    name1,\n    name2,\n    name3 } from "./test";`,
      );
    });
  });

  describe(nameof<ExportDeclaration>("insertNamedExport"), () => {
    function doTest(text: string, index: number, structureOrName: OptionalKind<ExportSpecifierStructure> | string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.insertNamedExport(index, structureOrName);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should insert at the specified index", () => {
      doTest(`export {name1, name3} from "./test";`, 1, { name: "name2" }, `export {name1, name2, name3} from "./test";`);
    });

    it("should insert at the specified index as a string", () => {
      doTest(`export {name1, name3} from "./test";`, 1, "name2", `export {name1, name2, name3} from "./test";`);
    });
  });

  describe(nameof<ExportDeclaration>("addNamedExport"), () => {
    function doTest(text: string, structureOrName: OptionalKind<ExportSpecifierStructure> | string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.addNamedExport(structureOrName);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should add at the end", () => {
      doTest(`export { name1, name2 } from "./test";`, { name: "name3" }, `export { name1, name2, name3 } from "./test";`);
    });

    it("should add at the end as a string", () => {
      doTest(`export { name1, name2 } from "./test";`, "name3", `export { name1, name2, name3 } from "./test";`);
    });
  });

  describe(nameof<ExportDeclaration>("addNamedExports"), () => {
    function doTest(text: string, structures: (OptionalKind<ExportSpecifierStructure> | string)[], expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.addNamedExports(structures);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should add named exports at the end", () => {
      doTest(`export { name1 } from "./test";`, [{ name: "name2" }, "name3"], `export { name1, name2, name3 } from "./test";`);
    });
  });

  describe(nameof<ExportDeclaration>("remove"), () => {
    function doTest(text: string, index: number, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getExportDeclarations()[index].remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the export declaration", () => {
      doTest("export * from 'i';\nexport * from 'j';\nexport * from 'k';\n", 1, "export * from 'i';\nexport * from 'k';\n");
    });

    it("should preserve a following blank line when removing the last export declaration before a statement", () => {
      doTest("export * from 'i';\nexport * from 'j';\n\nconst x = 1;\n", 1, "export * from 'i';\n\nconst x = 1;\n");
    });
  });

  describe(nameof<ExportDeclaration>("toNamespaceExport"), () => {
    function doTest(text: string, expectedText: string) {
      const { sourceFile, firstChild } = getInfoFromText<ExportDeclaration>(text);
      firstChild.toNamespaceExport();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should throw when no module specifier exists", () => {
      const { sourceFile, firstChild } = getInfoFromText<ExportDeclaration>(`export {name};`);
      expect(() => firstChild.toNamespaceExport()).to.throw(errors.InvalidOperationError);
    });

    it("should change to a namespace import when there's only one to remove", () => {
      doTest(`export {name} from "./test";`, `export * from "./test";`);
    });

    it("should change to a namespace import when there's multiple to remove", () => {
      doTest(`export {name, name2, name3, name4} from "./test";`, `export * from "./test";`);
    });
  });

  describe(nameof<ExportDeclaration>("set"), () => {
    function doTest(text: string, structure: Partial<ExportDeclarationStructure>, expectedText: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should not change when nothing is set and it's a namespace export", () => {
      const code = "export * from 'test';";
      doTest(code, {}, code);
    });

    it("should not change when nothing is set and it's has named exports", () => {
      const code = "export { test } from 'test';";
      doTest(code, {}, code);
    });

    it("should change to a namespace export when specifies undefined for named exports", () => {
      doTest("export { test } from 'test';", { namedExports: undefined }, "export * from 'test';");
    });

    it("should remove the named exports when specifying an empty array", () => {
      doTest("export { test1, test2 } from 'test';", { namedExports: [] }, "export { } from 'test';");
    });

    it("should remove the module specifier when specifying", () => {
      doTest("export { test } from 'test';", { moduleSpecifier: undefined }, "export { test };");
    });

    it("should remove the namespace export and module specifier when specifying", () => {
      doTest("export * from 'test';", { namedExports: [], moduleSpecifier: undefined }, "export { };");
      doTest("export * as ns from 'test';", { namedExports: [], moduleSpecifier: undefined }, "export { };");
    });

    it("should replace * as ns with empty named exports when specifying namedExports: []", () => {
      doTest("export * as ns from 'test';", { namedExports: [] }, "export { } from 'test';");
      doTest("export type * as ns from 'test';", { namedExports: [] }, "export type { } from 'test';");
      doTest("export {} from 'test';", { namedExports: [] }, "export {} from 'test';");
    });

    it("should clear the namespace export name when specifying namespaceExport: undefined", () => {
      doTest("export * as ns from 'test';", { namespaceExport: undefined }, "export * from 'test';");
      doTest("export type * as ns from 'test';", { namespaceExport: undefined }, "export type * from 'test';");
      doTest("export { test } from 'test';", { namespaceExport: undefined }, "export { test } from 'test';");
      doTest("export * as ns from 'test';", { namedExports: ["test"], namespaceExport: undefined }, "export { test } from 'test';");
      doTest("export * as ns from 'test';", { namedExports: [], namespaceExport: undefined }, "export { } from 'test';");
    });

    it("should add the namespace export and set module specifier when specifying", () => {
      doTest("export {};", { namedExports: undefined, moduleSpecifier: "test" }, `export * from "test";`);
    });

    it("should add the namespace export when specifying", () => {
      doTest("export {};", { namespaceExport: "ns", moduleSpecifier: "test" }, `export * as ns from "test";`);
    });

    it("should round-trip string literal namespace exports, specifiers, and attributes", () => {
      for (
        const code of [
          `export * as "a-b" from "./test";`,
          `export * as 'a-b' from "./test";`,
          `export * as "" from "./test";`,
          `export * as " " from "./test";`,
          `export * as "\\"a\\"" from "./test";`,
          `export * as default from "./test";`,
          `export { "a-b" as "c-d" } from "./test";`,
          `export { "a-b" as "c-d" } from "./test" with {\n    "my-attr": "val"\n};`,
        ]
      ) {
        const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(code);
        firstChild.set(firstChild.getStructure());
        expect(sourceFile.getFullText()).to.equal(code);
      }
    });

    it("should set everything when specified", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ExportDeclarationStructure>> = {
        docs: [{ description: "Test" }],
        isTypeOnly: true,
        namedExports: [{ name: "test" }, { name: "test2", alias: "alias" }],
        namespaceExport: undefined,
        moduleSpecifier: "asdf",
        attributes: [{ name: "type", value: `"test"` }],
      };
      doTest(
        "export * from 'test';",
        structure,
        "/** Test */\nexport type { test, test2 as alias } from 'asdf' with {\n    type: \"test\"\n};",
      );
    });

    function doThrowTest(text: string, structure: Partial<ExportDeclarationStructure>) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(() => firstChild.set(structure)).to.throw(errors.InvalidOperationError);
    }

    it("should throw when specifying no module specifier for a namespace export", () => {
      doThrowTest("export * from 'test';", { moduleSpecifier: undefined });
    });

    it("should throw when specifying a namespace export with no module specifier", () => {
      doThrowTest("export { } from 'test';", { namedExports: undefined, moduleSpecifier: undefined });
    });
  });

  describe(nameof<ExportDeclaration>("setAttributes"), () => {
    function doTest(text: string, structure: OptionalKind<ImportAttributeStructure>[] | undefined, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ExportDeclaration>(text);
      firstChild.setAttributes(structure);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should add", () => {
      doTest(
        `export {} from "./test";`,
        [{ name: "type", value: `"value"` }],
        `export {} from "./test" with {\n    type: "value"\n};`,
      );
    });

    it("should add when no semi-colon", () => {
      doTest(
        `export {} from "./test"`,
        [{ name: "type", value: `"value"` }],
        `export {} from "./test" with {\n    type: "value"\n}`,
      );
    });

    it("should remove for undefined", () => {
      doTest(
        `export {} from "./test" with { type: "value" };`,
        undefined,
        `export {} from "./test";`,
      );
    });

    it("should set", () => {
      doTest(
        `export {} from "./test" with { something: "asdf" };`,
        [{ name: "type", value: `"value"` }, { name: "other", value: `"test"` }],
        `export {} from "./test" with {\n    type: "value",\n    other: "test"\n};`,
      );
    });
  });

  describe(nameof<ExportDeclaration>("getAttributesOrThrow"), () => {
    it("should get the import attributes when they exist", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {} from "./test" with { type: "json" };`);
      expect(firstChild.getAttributesOrThrow().getText()).to.equal(`with { type: "json" }`);
    });

    it("should throw when import attributes don't exist", () => {
      const { firstChild } = getInfoFromText<ExportDeclaration>(`export {} from "./test";`);
      expect(() => firstChild.getAttributesOrThrow())
        .to.throw(errors.InvalidOperationError, "Expected to find import attributes.");
      expect(() => firstChild.getAttributesOrThrow("Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => firstChild.getAttributesOrThrow(() => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<ExportDeclaration>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<ExportDeclarationStructure>>) {
      const { firstChild } = getInfoFromText<ExportDeclaration>(text);
      expect(firstChild.getStructure()).to.deep.equal(expectedStructure);
    }

    it("should work with is type only", () => {
      doTest(`export type { } from "./test";`, {
        kind: StructureKind.ExportDeclaration,
        docs: [],
        isTypeOnly: true,
        moduleSpecifier: "./test",
        namedExports: [],
        namespaceExport: undefined,
        attributes: undefined,
      });
    });

    it("should work with named export declarations", () => {
      doTest(`export { name } from "./test";`, {
        kind: StructureKind.ExportDeclaration,
        docs: [],
        isTypeOnly: false,
        moduleSpecifier: "./test",
        namedExports: [{ kind: StructureKind.ExportSpecifier, docs: [], alias: undefined, name: "name", isTypeOnly: false }],
        namespaceExport: undefined,
        attributes: undefined,
      });
    });

    it("should work with namespace export declarations", () => {
      doTest(`export * from "./test" with { type: 'asdf' };`, {
        kind: StructureKind.ExportDeclaration,
        docs: [],
        isTypeOnly: false,
        moduleSpecifier: "./test",
        namedExports: [],
        namespaceExport: undefined,
        attributes: [{ kind: StructureKind.ImportAttribute, name: "type", value: "'asdf'" }],
      });
    });

    it("should work with namespace export declarations with a name", () => {
      doTest(`/** Test */\nexport * as ns from "./test";`, {
        kind: StructureKind.ExportDeclaration,
        docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
        isTypeOnly: false,
        moduleSpecifier: "./test",
        namedExports: [],
        namespaceExport: "ns",
        attributes: undefined,
      });
    });

    it("should preserve string literal text for namespace export declarations", () => {
      doTest(`export * as "a-b" from "./test";`, {
        kind: StructureKind.ExportDeclaration,
        docs: [],
        isTypeOnly: false,
        moduleSpecifier: "./test",
        namedExports: [],
        namespaceExport: `"a-b"`,
        attributes: undefined,
      });
      doTest(`export * as "" from "./test";`, {
        kind: StructureKind.ExportDeclaration,
        docs: [],
        isTypeOnly: false,
        moduleSpecifier: "./test",
        namedExports: [],
        namespaceExport: `""`,
        attributes: undefined,
      });
      doTest(`export * as 'a-b' from "./test";`, {
        kind: StructureKind.ExportDeclaration,
        docs: [],
        isTypeOnly: false,
        moduleSpecifier: "./test",
        namedExports: [],
        namespaceExport: `'a-b'`,
        attributes: undefined,
      });
    });
  });
});
