import { errors, InMemoryFileSystemHost, ModuleResolutionKind, nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ImportDeclaration } from "../../../../compiler";
import { Project } from "../../../../Project";
import { ImportAttributeStructure, ImportDeclarationStructure, ImportSpecifierStructure, OptionalKind, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromText, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

describe("ImportDeclaration", () => {
  describe(nameof<ImportDeclaration>("isTypeOnly"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.isTypeOnly()).to.equal(expected);
    }

    it("should be when is", () => {
      doTest("import type { Test } from './test'", true);
    });

    it("should not be when not", () => {
      doTest("import { Test } from './test'", false);
    });
  });

  describe(nameof<ImportDeclaration>("setIsTypeOnly"), () => {
    function doTest(text: string, value: boolean, expectedText: string) {
      const { sourceFile, firstChild } = getInfoFromText<ImportDeclaration>(text);
      firstChild.setIsTypeOnly(value);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should leave alone when setting the same for named imports", () => {
      doTest("import type { Test } from './test'", true, "import type { Test } from './test'");
      doTest("import { Test } from './test'", false, "import { Test } from './test'");
      doTest("import * as test from './test'", false, "import * as test from './test'");
    });

    it("should set when not for named imports", () => {
      doTest("import { Test } from './test'", true, "import type { Test } from './test'");
    });

    it("should set not when is for named imports", () => {
      doTest("import type { Test } from './test'", false, "import { Test } from './test'");
    });

    it("should leave alone when setting the same for default import", () => {
      doTest("import type Test from './test'", true, "import type Test from './test'");
      doTest("import Test from './test'", false, "import Test from './test'");
    });

    it("should set when not for default import", () => {
      doTest("import Test from './test'", true, "import type Test from './test'");
    });

    it("should set not when is for default import", () => {
      doTest("import type Test from './test'", false, "import Test from './test'");
    });

    it("should leave alone when setting the same for namespace import", () => {
      doTest("import type * as test from './test'", true, "import type * as test from './test'");
      doTest("import * as test from './test'", false, "import * as test from './test'");
    });

    it("should set when not for namespace import", () => {
      doTest("import * as test from './test'", true, "import type * as test from './test'");
    });

    it("should set not when is for namespace import", () => {
      doTest("import type * as test from './test'", false, "import * as test from './test'");
    });

    it("should replace defer with type for deferred import", () => {
      doTest("import defer * as test from './test'", true, "import type * as test from './test'");
    });

    it("should leave defer intact when setting isTypeOnly to false", () => {
      doTest("import defer * as test from './test'", false, "import defer * as test from './test'");
    });
  });

  describe(nameof<ImportDeclaration>("setModuleSpecifier"), () => {
    function doTest(text: string, newModuleSpecifier: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.setModuleSpecifier(newModuleSpecifier);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should set the module specifier when using single quotes", () => {
      doTest(`import test from './test';`, "./new-test", `import test from './new-test';`);
    });

    it("should set the module specifier when using double quotes", () => {
      doTest(`import test from "./test";`, "./new-test", `import test from "./new-test";`);
    });

    it("should set the module specifier when it's empty", () => {
      doTest(`import test from "";`, "./new-test", `import test from "./new-test";`);
    });

    it("should set the module specifier when it's provided a source file", () => {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(`import {test} from "./other";`);
      firstChild.setModuleSpecifier(sourceFile.copy("newFile.ts"));
      expect(sourceFile.getText()).to.equal(`import {test} from "./newFile";`);
    });
  });

  describe(nameof<ImportDeclaration>("getModuleSpecifier"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.getModuleSpecifier().getText()).to.equal(expected);
    }

    it("should get the module specifier", () => {
      doTest("import * as test from './test'", "'./test'");
    });
  });

  describe(nameof<ImportDeclaration>("getModuleSpecifierValue"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.getModuleSpecifierValue()).to.equal(expected);
    }

    it("should get the module specifier when using single quotes", () => {
      doTest("import * as test from './test'", "./test");
    });

    it("should get the module specifier when using double quotes", () => {
      doTest(`import defaultExport, {test} from "./test"`, "./test");
    });

    it("should get the module specifier when importing for side effects", () => {
      doTest(`import "./test"`, "./test");
    });
  });

  describe(nameof<ImportDeclaration>("getModuleSpecifierSourceFileOrThrow"), () => {
    it("should get the source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import {Class} from "./class";`);
      const classSourceFile = project.createSourceFile("class.ts", `export class Class {}`);

      expect(mainSourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow()).to.equal(classSourceFile);
    });

    it("should throw when it doesn't exist", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import {Class} from "./class";`);

      expect(() => mainSourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFileOrThrow()).to.throw();
    });
  });

  describe(nameof<ImportDeclaration>("getModuleSpecifierSourceFile"), () => {
    it("should get the source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import {Class} from "./class";`);
      const classSourceFile = project.createSourceFile("class.ts", `export class Class {}`);

      expect(mainSourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(classSourceFile);
    });

    it("should get the source file when it's an index.ts file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import {Class} from "./class";`);
      const classSourceFile = project.createSourceFile("class/index.ts", `export class Class {}`);

      expect(mainSourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(classSourceFile);
    });

    it("should get the source file when it's an index.ts file and asking for classic module resolution", () => {
      // classic no longer resolves as classic: TypeScript 7 folds it into bundler
      // resolution, so an implicit index resolves where it previously would not.
      // See CompilerOptions.GetModuleResolutionKind in internal/core/compileroptions.go.
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { moduleResolution: ModuleResolutionKind.Classic } });
      const mainSourceFile = project.createSourceFile("main.ts", `import {Class} from "./class";`);
      const classSourceFile = project.createSourceFile("class/index.ts", `export class Class {}`);

      expect(mainSourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(classSourceFile);
    });

    it("should return undefined when it doesn't exist", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import {Class} from "./class";`);

      expect(mainSourceFile.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.be.undefined;
    });

    it("should get the source file resolved via tsconfig paths", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/src/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            paths: {
              "vs/*": ["./vs/*"],
            },
          },
          include: ["./**/*.ts"],
        }),
      );
      fileSystem.writeFileSync("/repo/src/vs/editor/a.ts", "export const a = 1;");
      fileSystem.writeFileSync("/repo/src/vs/editor/main.ts", `import { a } from "vs/editor/a"; export { a };`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/repo/src/tsconfig.json", skipLoadingLibFiles: true });
      const main = project.getSourceFileOrThrow("/repo/src/vs/editor/main.ts");
      const fileA = project.getSourceFileOrThrow("/repo/src/vs/editor/a.ts");

      expect(main.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(fileA);
    });

    it("should get the source file for a side-effect import of a non-module script file", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/main.ts", `import "./script";`);
      const script = project.createSourceFile("/script.ts", `console.log("side effect");`);

      expect(main.getImportDeclarations()[0].getModuleSpecifierSourceFile()).to.equal(script);
    });

    it("should return undefined without throwing when called on a wrapped node without a language service", () => {
      const project = new Project({ useInMemoryFileSystem: true, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/main.ts", `import "./missing";`);
      const wrappedImport = createWrappedNode(main.getImportDeclarations()[0].compilerNode, {
        sourceFile: main.compilerNode,
        typeChecker: project.getTypeChecker().compilerObject,
      }) as ImportDeclaration;

      expect(wrappedImport.getModuleSpecifierSourceFile()).to.be.undefined;
    });
  });

  describe(nameof<ImportDeclaration>("isModuleSpecifierRelative"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.isModuleSpecifierRelative()).to.equal(expected);
    }

    it("should be when using ./", () => {
      doTest("import * as test from './test'", true);
    });

    it("should be when using ../", () => {
      doTest("import * as test from '../test'", true);
    });

    it("should not be when using /", () => {
      doTest("import * as test from '/test'", false);
    });

    it("should not be when not", () => {
      doTest("import * as test from 'test'", false);
    });
  });

  describe(nameof<ImportDeclaration>("setDefaultImport"), () => {
    function doTest(text: string, newDefaultImport: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.setDefaultImport(newDefaultImport);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should remove when empty", () => {
      doTest(`import identifier from './file'; const t = identifier;`, "", `import './file'; const t = identifier;`);
    });

    it("should not rename when exists", () => {
      doTest(`import identifier from './file'; const t = identifier;`, "newName", `import newName from './file'; const t = identifier;`);
    });

    it("should set the default import when importing for side effects", () => {
      doTest(`import './file';`, "identifier", `import identifier from './file';`);
    });

    it("should set the default import when named import exists", () => {
      doTest(`import {named} from './file';`, "identifier", `import identifier, {named} from './file';`);
    });

    it("should set the default import when namespace import exists", () => {
      doTest(`import * as name from './file';`, "identifier", `import identifier, * as name from './file';`);
    });

    it("should insert after the phase modifier when import is type-only", () => {
      doTest(`import type { named } from './file';`, "identifier", `import type identifier, { named } from './file';`);
      doTest(`import type * as name from './file';`, "identifier", `import type identifier, * as name from './file';`);
    });

    it("should throw when setting a default import on a deferred import", () => {
      const text = `import defer * as name from './file';`;
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      expect(() => firstChild.setDefaultImport("identifier"))
        .to.throw(errors.InvalidOperationError, "Cannot set a default import on a deferred import declaration.");
      expect(sourceFile.getText()).to.equal(text);
    });

    it("should do nothing when setting empty default import on a deferred import", () => {
      doTest(`import defer * as name from './file';`, "", `import defer * as name from './file';`);
    });
  });

  describe(nameof<ImportDeclaration>("renameDefaultImport"), () => {
    function doTest(text: string, newDefaultImport: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.renameDefaultImport(newDefaultImport);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should remove when empty", () => {
      doTest(`import identifier from './file'; const t = identifier;`, "", `import './file'; const t = identifier;`);
    });

    it("should not rename when exists", () => {
      doTest(`import identifier from './file'; const t = identifier;`, "newName", `import newName from './file'; const t = newName;`);
    });

    it("should set the default import when importing for side effects", () => {
      doTest(`import './file';`, "identifier", `import identifier from './file';`);
    });

    it("should set the default import when named import exists", () => {
      doTest(`import {named} from './file';`, "identifier", `import identifier, {named} from './file';`);
    });

    it("should set the default import when namespace import exists", () => {
      doTest(`import * as name from './file';`, "identifier", `import identifier, * as name from './file';`);
    });

    it("should insert after the phase modifier when import is type-only", () => {
      doTest(`import type { named } from './file';`, "identifier", `import type identifier, { named } from './file';`);
      doTest(`import type * as name from './file';`, "identifier", `import type identifier, * as name from './file';`);
    });

    it("should throw when setting a default import on a deferred import", () => {
      const text = `import defer * as name from './file';`;
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      expect(() => firstChild.renameDefaultImport("identifier"))
        .to.throw(errors.InvalidOperationError, "Cannot set a default import on a deferred import declaration.");
      expect(sourceFile.getText()).to.equal(text);
    });

    it("should do nothing when renaming default import to empty on a deferred import", () => {
      doTest(`import defer * as name from './file';`, "", `import defer * as name from './file';`);
    });
  });

  describe(nameof<ImportDeclaration>("getDefaultImport"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      const defaultImport = firstChild.getDefaultImport();
      expect(defaultImport?.getText()).to.equal(expectedName);
    }

    it("should get the default import when it exists", () => {
      doTest(`import defaultImport from "./test";`, "defaultImport");
    });

    it("should get the default import when a named import exists as well", () => {
      doTest(`import defaultImport, {name as any} from "./test";`, "defaultImport");
    });

    it("should get the default import when a namespace import exists as well", () => {
      doTest(`import defaultImport, * as name from "./test";`, "defaultImport");
    });

    it("should not get the default import when a named import exists", () => {
      doTest(`import {name as any} from "./test";`, undefined);
    });

    it("should not get the default import when a namespace import exists", () => {
      doTest(`import * as name from "./test";`, undefined);
    });

    it("should not get the default import when importing for the side effects", () => {
      doTest(`import "./test";`, undefined);
    });
  });

  describe(nameof<ImportDeclaration>("getDefaultImport"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      if (expectedName == null)
        expect(() => firstChild.getDefaultImportOrThrow()).to.throw();
      else
        expect(firstChild.getDefaultImportOrThrow().getText()).to.equal(expectedName);
    }

    it("should get the default import when it exists", () => {
      doTest(`import defaultImport from "./test";`, "defaultImport");
    });

    it("should throw when default import does not exists", () => {
      doTest(`import { named } from "./test";`, undefined);
    });
  });

  describe(nameof<ImportDeclaration>("setNamespaceImport"), () => {
    function doTest(text: string, newNamespaceImport: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.setNamespaceImport(newNamespaceImport);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should rename when exists", () => {
      doTest(`import * as identifier from './file'; const t = identifier;`, "newName", `import * as newName from './file'; const t = newName;`);
    });

    it("should set the namespace import when importing for side effects", () => {
      doTest(`import './file';`, "identifier", `import * as identifier from './file';`);
    });

    it("should remove it when providing an empty string", () => {
      doTest(`import * as identifier from './file';`, "", `import './file';`);
    });

    it("should do nothing when it doesn't exist and providing an empty string", () => {
      doTest(`import './file';`, "", `import './file';`);
    });

    it("should throw an error when a named import exists", () => {
      expect(() => {
        const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(`import {named} from './file';`);
        firstChild.setNamespaceImport("identifier");
      }).to.throw();
    });

    it("should set the namespace import when a default import exists", () => {
      doTest(`import name from './file';`, "identifier", `import name, * as identifier from './file';`);
    });

    it("should replace empty named imports with a namespace import", () => {
      doTest(`import {} from './file';`, "ns", `import * as ns from './file';`);
      doTest(`import {}from './file';`, "ns", `import * as ns from './file';`);
      doTest(`import type {} from './file';`, "ns", `import type * as ns from './file';`);
      doTest(`import type {}from './file';`, "ns", `import type * as ns from './file';`);
      doTest(`import def, {} from './file';`, "ns", `import def, * as ns from './file';`);
    });
  });

  describe(nameof<ImportDeclaration>("removeDefaultImport"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.removeDefaultImport();
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should remove it when it exists", () => {
      doTest(`import identifier from './file';`, `import './file';`);
    });

    it("should do nothing when it doesn't exists", () => {
      doTest(`import './file';`, `import './file';`);
    });

    it("should remove it when a namespace import exists", () => {
      doTest(`import name, * as identifier from './file';`, `import * as identifier from './file';`);
    });

    it("should remove it when named imports exists", () => {
      doTest(`import name, { test } from './file';`, `import { test } from './file';`);
    });

    it("should handle import type", () => {
      doTest(`import type test from './file';`, `import type {} from './file';`);
    });

    it("should handle import type with named imports", () => {
      doTest(`import type test, { other } from './file';`, `import type { other } from './file';`);
    });
  });

  describe(nameof<ImportDeclaration>("removeNamespaceImport"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.removeNamespaceImport();
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should remove it when a namespace import exists", () => {
      doTest(`import * as identifier from './file';`, `import './file';`);
    });

    it("should do nothing when a namespace import doesn't exists", () => {
      doTest(`import './file';`, `import './file';`);
    });

    it("should remove it when a default import exists", () => {
      doTest(`import name, * as identifier from './file';`, `import name from './file';`);
    });

    it("should preserve import type when removing namespace import", () => {
      doTest(`import type * as identifier from './file';`, `import type {} from './file';`);
      doTest(`import type name, * as identifier from './file';`, `import type name from './file';`);
    });

    it("should convert deferred import to side-effect import when removing namespace import", () => {
      doTest(`import defer * as identifier from './file';`, `import './file';`);
    });
  });

  describe(nameof<ImportDeclaration>("getNamespaceImport"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      const identifier = firstChild.getNamespaceImport();
      expect(identifier?.getText()).to.equal(expectedName);
    }

    it("should get the namespace import when it exists", () => {
      doTest(`import * as name from "./test";`, "name");
    });

    it("should get the namespace import when a default import exists as well", () => {
      doTest(`import defaultImport, * as name from "./test";`, "name");
    });

    it("should not get the default import when a default and named import exist", () => {
      doTest(`import defaultImport, {name as any} from "./test";`, undefined);
    });

    it("should not get the namespace import when a named import exists", () => {
      doTest(`import {name as any} from "./test";`, undefined);
    });

    it("should not get the namespace import when a default import exists", () => {
      doTest(`import defaultImport from "./test";`, undefined);
    });

    it("should not get the namespace import when importing for the side effects", () => {
      doTest(`import "./test";`, undefined);
    });
  });

  describe(nameof<ImportDeclaration>("getNamespaceImportOrThrow"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      if (expectedName == null)
        expect(() => firstChild.getNamespaceImportOrThrow()).to.throw();
      else
        expect(firstChild.getNamespaceImportOrThrow().getText()).to.equal(expectedName);
    }

    it("should get the namespace import when it exists", () => {
      doTest(`import * as name from "./test";`, "name");
    });

    it("should throw when the namespace import doesn't exist", () => {
      doTest(`import "./test";`, undefined);
    });
  });

  describe(nameof<ImportDeclaration>("getNamedImport"), () => {
    it("should get a named import by name", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { name, name2, name3 as name4 } from "./test";`);
      expect(firstChild.getNamedImport("name2")?.getText()).to.equal("name2");
    });

    it("should get an aliased named import by its imported name and not its alias", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { a as b } from "./test";`);
      expect(firstChild.getNamedImport("a")?.getText()).to.equal("a as b");
      expect(firstChild.getNamedImport("b")).to.be.undefined;
    });

    it("should get type-only named imports by name", () => {
      const { firstChild: inlineTypeImport } = getInfoFromText<ImportDeclaration>(`import { type Foo, Bar } from "./test";`);
      expect(inlineTypeImport.getNamedImport("Foo")?.getText()).to.equal("type Foo");

      const { firstChild: typeOnlyImport } = getInfoFromText<ImportDeclaration>(`import type { Baz } from "./test";`);
      expect(typeOnlyImport.getNamedImport("Baz")?.getText()).to.equal("Baz");
    });

    it("should get a named import with a string literal name", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { "a-b" as ab } from "./test";`);
      expect(firstChild.getNamedImport("a-b")?.getText()).to.equal(`"a-b" as ab`);
    });

    it("should get the first matching named import when multiple share the same name", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { a as a1, a as a2 } from "./test";`);
      expect(firstChild.getNamedImport("a")?.getText()).to.equal("a as a1");
    });

    it("should get a named import when a default import also exists", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import defaultImport, { a } from "./test";`);
      expect(firstChild.getNamedImport("a")?.getText()).to.equal("a");
      expect(firstChild.getNamedImport("defaultImport")).to.be.undefined;
    });

    it("should get a named import using a find function", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { name, type Foo, a as b } from "./test";`);
      expect(firstChild.getNamedImport(n => n.getAliasNode()?.getText() === "b")?.getText()).to.equal("a as b");
      expect(firstChild.getNamedImport(n => n.isTypeOnly())?.getText()).to.equal("type Foo");
      expect(firstChild.getNamedImport(n => n.getName() === "missing")).to.be.undefined;
    });

    it("should return undefined when the named import does not exist", () => {
      expect(getInfoFromText<ImportDeclaration>(`import { name } from "./test";`).firstChild.getNamedImport("other")).to.be.undefined;
      expect(getInfoFromText<ImportDeclaration>(`import {} from "./test";`).firstChild.getNamedImport("name")).to.be.undefined;
      expect(getInfoFromText<ImportDeclaration>(`import defaultImport from "./test";`).firstChild.getNamedImport("defaultImport")).to.be.undefined;
      expect(getInfoFromText<ImportDeclaration>(`import * as ns from "./test";`).firstChild.getNamedImport("ns")).to.be.undefined;
      expect(getInfoFromText<ImportDeclaration>(`import "./test";`).firstChild.getNamedImport("name")).to.be.undefined;
    });
  });

  describe(nameof<ImportDeclaration>("getNamedImportOrThrow"), () => {
    it("should get a named import by name", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { name, a as b } from "./test";`);
      expect(firstChild.getNamedImportOrThrow("name").getText()).to.equal("name");
      expect(firstChild.getNamedImportOrThrow("a").getText()).to.equal("a as b");
    });

    it("should get a named import using a find function", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { name, a as b } from "./test";`);
      expect(firstChild.getNamedImportOrThrow(n => n.getAliasNode()?.getText() === "b").getText()).to.equal("a as b");
    });

    it("should throw with the default error message when not found", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { name } from "./test";`);
      expect(() => firstChild.getNamedImportOrThrow("missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find import specifier named 'missing'.");
      expect(() => firstChild.getNamedImportOrThrow(n => n.getName() === "missing"))
        .to.throw(errors.InvalidOperationError, "Expected to find import specifier that matched the provided condition.");
    });

    it("should throw with a custom error message when provided", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import { name } from "./test";`);
      expect(() => firstChild.getNamedImportOrThrow("missing", "Custom message"))
        .to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => firstChild.getNamedImportOrThrow("missing", () => "Custom lazy message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy message");
      expect(() => firstChild.getNamedImportOrThrow(n => n.getName() === "missing", "Custom predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom predicate message");
      expect(() => firstChild.getNamedImportOrThrow(n => n.getName() === "missing", () => "Custom lazy predicate message"))
        .to.throw(errors.InvalidOperationError, "Custom lazy predicate message");
    });
  });

  describe(nameof<ImportDeclaration>("getNamedImports"), () => {
    function doTest(text: string, expected: { name: string; alias?: string }[]) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      const namedImports = firstChild.getNamedImports();
      expect(namedImports.length).to.equal(expected.length);
      for (let i = 0; i < namedImports.length; i++) {
        expect(namedImports[i].getNameNode().getText()).to.equal(expected[i].name);
        if (expected[i].alias == null)
          expect(namedImports[i].getAliasNode()).to.equal(undefined);
        else
          expect(namedImports[i].getAliasNode()!.getText()).to.equal(expected[i].alias);
      }
    }

    it("should get the named imports", () => {
      doTest(`import {name, name2, name3 as name4} from "./test";`, [{ name: "name" }, { name: "name2" }, { name: "name3", alias: "name4" }]);
    });

    it("should get the named import when a default and named import exist", () => {
      doTest(`import defaultImport, {name as any} from "./test";`, [{ name: "name", alias: "any" }]);
    });

    it("should not get anything when only a namespace import exists", () => {
      doTest(`import * as name from "./test";`, []);
    });

    it("should not get anything when a a namespace import and a default import exists", () => {
      doTest(`import defaultImport, * as name from "./test";`, []);
    });

    it("should not get anything when a default import exists", () => {
      doTest(`import defaultImport from "./test";`, []);
    });

    it("should not get anything when importing for the side effects", () => {
      doTest(`import "./test";`, []);
    });
  });

  describe(nameof<ImportDeclaration>("insertNamedImports"), () => {
    function doTest(
      text: string,
      index: number,
      structuresOrNames: (OptionalKind<ImportSpecifierStructure> | string | WriterFunction)[] | WriterFunction,
      expected: string,
      surroundWithSpaces = true,
    ) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      if (!surroundWithSpaces)
        firstChild._context.manipulationSettings.set({ insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: false });
      const originalCount = firstChild.getNamedImports().length;
      const result = firstChild.insertNamedImports(index, structuresOrNames);
      const afterCount = firstChild.getNamedImports().length;
      expect(result.length).to.equal(afterCount - originalCount);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should insert named imports when importing for the side effects", () => {
      doTest(
        `import "./test";`,
        0,
        ["name", { name: "name", alias: "alias" }, writer => writer.write("name2")],
        `import { name, name as alias, name2 } from "./test";`,
      );
    });

    it("should insert named imports when a default import exists", () => {
      doTest(`import Default from "./test";`, 0, [{ name: "name" }, { name: "name2" }], `import Default, { name, name2 } from "./test";`);
    });

    it("should insert named imports at the start", () => {
      doTest(`import { name3 } from "./test";`, 0, [{ name: "name1" }, { name: "name2" }], `import { name1, name2, name3 } from "./test";`);
    });

    it("should insert named imports at the start when it shouldn't use a space", () => {
      doTest(`import {name2} from "./test";`, 0, ["name1"], `import {name1, name2} from "./test";`, false);
    });

    it("should insert named imports at the end", () => {
      doTest(`import { name1 } from "./test";`, 1, [{ name: "name2" }, { name: "name3" }], `import { name1, name2, name3 } from "./test";`);
    });

    it("should insert named imports at the end when it shouldn't use a space", () => {
      doTest(`import {name1} from "./test";`, 1, ["name2"], `import {name1, name2} from "./test";`, false);
    });

    it("should insert named imports in the middle", () => {
      doTest(`import {name1, name4} from "./test";`, 1, [{ name: "name2" }, { name: "name3" }], `import {name1, name2, name3, name4} from "./test";`);
    });

    it("should insert with a writer function", () => {
      doTest(`import { name1 } from "./test";`, 1, writer => writer.writeLine("name2,").write("name3"), `import { name1, name2,\n    name3 } from "./test";`);
    });

    it("should throw when inserting named imports on a deferred import", () => {
      const text = `import defer * as ns from "./test";`;
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      expect(() => firstChild.insertNamedImports(0, ["name1"]))
        .to.throw(errors.InvalidOperationError, "Cannot add a named import to a deferred import declaration.");
      expect(() => firstChild.addNamedImport("name1"))
        .to.throw(errors.InvalidOperationError, "Cannot add a named import to a deferred import declaration.");
      expect(sourceFile.getText()).to.equal(text);
    });
  });

  describe(nameof<ImportDeclaration>("insertNamedImport"), () => {
    function doTest(text: string, index: number, structureOrName: OptionalKind<ImportSpecifierStructure> | string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.insertNamedImport(index, structureOrName);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should insert at the specified index", () => {
      doTest(`import {name1, name3} from "./test";`, 1, { name: "name2" }, `import {name1, name2, name3} from "./test";`);
    });

    it("should insert at the specified index as a string", () => {
      doTest(`import {name1, name3} from "./test";`, 1, "name2", `import {name1, name2, name3} from "./test";`);
    });
  });

  describe(nameof<ImportDeclaration>("addNamedImport"), () => {
    function doTest(text: string, structureOrName: OptionalKind<ImportSpecifierStructure> | string, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.addNamedImport(structureOrName);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should add at the end", () => {
      doTest(`import { name1, name2 } from "./test";`, { name: "name3" }, `import { name1, name2, name3 } from "./test";`);
    });

    it("should add at the end as a string", () => {
      doTest(`import { name1, name2 } from "./test";`, "name3", `import { name1, name2, name3 } from "./test";`);
    });
  });

  describe(nameof<ImportDeclaration>("addNamedImports"), () => {
    function doTest(text: string, structures: (OptionalKind<ImportSpecifierStructure> | string)[], expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.addNamedImports(structures);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should add named imports at the end", () => {
      doTest(`import { name1 } from "./test";`, [{ name: "name2" }, { name: "name3" }, "name4"], `import { name1, name2, name3, name4 } from "./test";`);
    });
  });

  describe(nameof<ImportDeclaration>("remove"), () => {
    function doTest(text: string, index: number, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getImportDeclarations()[index].remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the import declaration", () => {
      doTest("import * from 'i';\nimport * from 'j';\nimport * from 'k';\n", 1, "import * from 'i';\nimport * from 'k';\n");
    });

    it("should preserve a following blank line when removing the last import declaration before a statement", () => {
      doTest("import foo from 'bar'\nimport 'react'\n\nconst baz = 1", 1, "import foo from 'bar'\n\nconst baz = 1");
      doTest("import foo from 'bar';\nimport 'react';\n\nexport const baz = 1;", 1, "import foo from 'bar';\n\nexport const baz = 1;");
      doTest("import foo from 'bar';\nimport 'react';\n\nexport { foo };", 1, "import foo from 'bar';\n\nexport { foo };");
      doTest("import foo from 'bar';\nimport 'react';\n\nfunction baz() {}", 1, "import foo from 'bar';\n\nfunction baz() {}");
      doTest("import foo from 'bar';\nimport 'react';\n\n// comment\nconst baz = 1;", 1, "import foo from 'bar';\n\n// comment\nconst baz = 1;");
      doTest("import foo from 'bar';\nimport 'react';\n\n/** docs */\nconst baz = 1;", 1, "import foo from 'bar';\n\n/** docs */\nconst baz = 1;");
    });

    it("should not leave a leading blank line when removing the only import declaration", () => {
      doTest("import 'react'\n\nconst baz = 1", 0, "const baz = 1");
    });

    it("should not add a blank line when there was no blank line originally", () => {
      doTest("import foo from 'bar'\nimport 'react'\nconst baz = 1", 1, "import foo from 'bar'\nconst baz = 1");
      doTest("import foo from 'bar';\nimport 'react';\n// comment\nimport baz from 'baz';", 1, "import foo from 'bar';\n// comment\nimport baz from 'baz';");
      doTest("// header\nimport 'react';\nimport foo from 'bar';", 0, "// header\nimport foo from 'bar';");
    });

    it("should preserve blank lines separating import groups or header comments", () => {
      doTest("import a from 'a';\nimport b from 'b';\n\nimport c from './c';", 1, "import a from 'a';\n\nimport c from './c';");
      doTest("import a from 'a';\n\nimport b from './b';\nimport c from './c';", 1, "import a from 'a';\n\nimport c from './c';");
      doTest("import foo from 'bar';\n\nimport 'react';\n\nconst baz = 1;", 1, "import foo from 'bar';\n\nconst baz = 1;");
      doTest("// header\n\nimport 'react';\nimport foo from 'bar';", 0, "// header\n\nimport foo from 'bar';");
    });

    it("should preserve a blank line with trailing comments, whitespace-only blank lines, CRLF, and indentation", () => {
      doTest("import foo from 'bar'; // keep\nimport 'react'; // remove\n\nconst baz = 1;", 1, "import foo from 'bar'; // keep\n\nconst baz = 1;");
      doTest("import foo from 'bar'\nimport 'react'\n    \nconst baz = 1", 1, "import foo from 'bar'\n\nconst baz = 1");

      const { sourceFile: crlfFile } = getInfoFromText("import foo from 'bar'\r\nimport 'react'\r\n\r\nconst baz = 1");
      crlfFile._context.manipulationSettings.set({ newLineKind: NewLineKind.CarriageReturnLineFeed });
      crlfFile.getImportDeclarations()[1].remove();
      expect(crlfFile.getFullText()).to.equal("import foo from 'bar'\r\n\r\nconst baz = 1");

      const { sourceFile: moduleFile } = getInfoFromText("declare module 'm' {\n    import foo from 'bar';\n    import 'react';\n\n    const baz = 1;\n}");
      moduleFile.getModules()[0].getImportDeclarations()[1].remove();
      expect(moduleFile.getFullText()).to.equal("declare module 'm' {\n    import foo from 'bar';\n\n    const baz = 1;\n}");
    });

    it("should preserve blank lines when removing multiple side-effect imports sequentially", () => {
      const { sourceFile } = getInfoFromText("import foo from 'bar'\nimport 'a'\n\nimport 'b'\n\nconst baz = 1");
      sourceFile
        .getImportDeclarations()
        .filter(d => d.getImportClause() == null)
        .forEach(d => d.remove());
      expect(sourceFile.getFullText()).to.equal("import foo from 'bar'\n\nconst baz = 1");
    });
  });

  describe(nameof<ImportDeclaration>("removeNamedImports"), () => {
    function doTest(text: string, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.getImportDeclarations()[0].removeNamedImports();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the named imports when only named imports exist", () => {
      doTest(`import {Name1, Name2} from "module-name";`, `import "module-name";`);
    });

    it("should remove the named imports when a default import exist", () => {
      doTest(`import defaultExport, {Name1, Name2} from "module-name";`, `import defaultExport from "module-name";`);
    });

    it("should preserve import type when removing named imports", () => {
      doTest(`import type { Name1, Name2 } from "module-name";`, `import type {} from "module-name";`);
      doTest(`import type {} from "module-name";`, `import type {} from "module-name";`);
      doTest(`import type defaultExport, { Name1 } from "module-name";`, `import type defaultExport from "module-name";`);
    });
  });

  describe(nameof<ImportDeclaration>("getImportClauseOrThrow"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      if (expectedName == null)
        expect(() => firstChild.getImportClauseOrThrow()).to.throw();
      else
        expect(firstChild.getImportClauseOrThrow().getText()).to.equal(expectedName);
    }

    it("should get the import clause when it exists", () => {
      doTest(`import * as name from "./test";`, "* as name");
    });

    it("should throw when the import clause doesn't exist", () => {
      doTest(`import "./test";`, undefined);
    });
  });

  describe(nameof<ImportDeclaration>("getImportClause"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.getImportClause()?.getText()).to.equal(expectedName);
    }

    it("should get the import clause when it exists", () => {
      doTest(`import * as name from "./test";`, "* as name");
    });

    it("should return undefined when the import clause doesn't exist", () => {
      doTest(`import "./test";`, undefined);
    });
  });

  describe(nameof<ImportDeclaration>("setAttributes"), () => {
    function doTest(text: string, structure: OptionalKind<ImportAttributeStructure>[] | undefined, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.setAttributes(structure);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should add", () => {
      doTest(
        `import {} from "./test";`,
        [{ name: "type", value: `"value"` }],
        `import {} from "./test" with {\n    type: "value"\n};`,
      );
    });

    it("should add when no semi-colon", () => {
      doTest(
        `import {} from "./test"`,
        [{ name: "type", value: `"value"` }],
        `import {} from "./test" with {\n    type: "value"\n}`,
      );
    });

    it("should remove for undefined", () => {
      doTest(
        `import {} from "./test" with { type: "value" };`,
        undefined,
        `import {} from "./test";`,
      );
    });

    it("should set", () => {
      doTest(
        `import {} from "./test" with { something: "asdf" };`,
        [{ name: "type", value: `"value"` }, { name: "other", value: `"test"` }],
        `import {} from "./test" with {\n    type: "value",\n    other: "test"\n};`,
      );
    });
  });

  describe(nameof<ImportDeclaration>("getAttributesOrThrow"), () => {
    it("should get the import attributes when they exist", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {} from "./test" with { type: "json" };`);
      expect(firstChild.getAttributesOrThrow().getText()).to.equal(`with { type: "json" }`);
    });

    it("should throw when import attributes don't exist", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {} from "./test";`);
      expect(() => firstChild.getAttributesOrThrow())
        .to.throw(errors.InvalidOperationError, "Expected to find import attributes.");
      expect(() => firstChild.getAttributesOrThrow("Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => firstChild.getAttributesOrThrow(() => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<ImportDeclaration>("set"), () => {
    function doTest(text: string, structure: Partial<ImportDeclarationStructure>, expectedText: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      firstChild.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should do nothing when empty", () => {
      const code = `import asdf, * as test from "test";`;
      doTest(code, {}, code);
    });

    it("should add default when nothing exists", () => {
      doTest(`import "test";`, { defaultImport: "asdf" }, `import asdf from "test";`);
    });

    it("should add namespace when nothing exists", () => {
      doTest(`import "test";`, { namespaceImport: "asdf" }, `import * as asdf from "test";`);
    });

    it("should add named imports when nothing exists", () => {
      doTest(`import "test";`, { namedImports: [{ name: "asdf" }] }, `import { asdf } from "test";`);
    });

    it("should add named when a default exists", () => {
      doTest(`import asdf from "test";`, { namedImports: [{ name: "asdf" }] }, `import asdf, { asdf } from "test";`);
    });

    it("should add namespace when a default exists", () => {
      doTest(`import asdf from "test";`, { namespaceImport: "asdf" }, `import asdf, * as asdf from "test";`);
    });

    it("should replace namespace", () => {
      doTest(`import * as test from "test";`, { namespaceImport: "asdf" }, `import * as asdf from "test";`);
    });

    it("should replace namespace when a default also exists", () => {
      doTest(`import asdf, * as test from "test";`, { namespaceImport: "asdf" }, `import asdf, * as asdf from "test";`);
    });

    it("should replace named imports", () => {
      doTest(`import { test } from "test";`, { namedImports: [{ name: "asdf" }] }, `import { asdf } from "test";`);
    });

    it("should replace named imports when a default also exists", () => {
      doTest(`import asdf, { test } from "test";`, { namedImports: [{ name: "asdf" }] }, `import asdf, { asdf } from "test";`);
    });

    it("should preserve import type when updating bindings", () => {
      doTest(`import type { Foo } from "test";`, { namedImports: ["Bar"] }, `import type { Bar } from "test";`);
      doTest(`import type { Foo } from "test";`, { namedImports: undefined, namespaceImport: "ns" }, `import type * as ns from "test";`);
      doTest(`import type { Foo } from "test";`, { namedImports: undefined, defaultImport: "Bar" }, `import type Bar from "test";`);
      doTest(`import type * as ns from "test";`, { namespaceImport: undefined, namedImports: ["Bar"] }, `import type { Bar } from "test";`);
      doTest(`import type * as ns from "test";`, { namespaceImport: undefined, defaultImport: "Bar" }, `import type Bar from "test";`);
      doTest(`import type Foo from "test";`, { defaultImport: undefined, namespaceImport: "ns" }, `import type * as ns from "test";`);
    });

    it("should convert to a side-effect import when clearing isTypeOnly and all bindings", () => {
      doTest(`import type { Foo } from "test";`, { isTypeOnly: false, namedImports: undefined }, `import "test";`);
      doTest(`import type * as ns from "test";`, { isTypeOnly: false, namespaceImport: undefined }, `import "test";`);
      doTest(`import type Foo from "test";`, { isTypeOnly: false, defaultImport: undefined }, `import "test";`);
    });

    it("should add named imports when removing a namespace import", () => {
      doTest(`import * as test from "test";`, { namedImports: [{ name: "asdf" }], namespaceImport: undefined }, `import { asdf } from "test";`);
    });

    it("should add namespace import when removing a named import", () => {
      doTest(`import * as test from "test";`, { namedImports: [{ name: "asdf" }], namespaceImport: undefined }, `import { asdf } from "test";`);
    });

    it("should remove default specifying", () => {
      doTest(`import asdf from "test";`, { defaultImport: undefined }, `import "test";`);
    });

    it("should remove named imports specifying", () => {
      doTest(`import { test } from "test";`, { namedImports: undefined }, `import "test";`);
    });

    it("should remove namespace import when specifying", () => {
      doTest(`import * as test from "test";`, { namespaceImport: undefined }, `import "test";`);
    });

    it("should change module specifier when specifying", () => {
      doTest(`import * as test from "test";`, { moduleSpecifier: "new" }, `import * as test from "new";`);
    });

    it("should set everything when specified", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ImportDeclarationStructure>> = {
        docs: [{ description: "Test" }],
        isTypeOnly: true,
        isDeferred: false,
        defaultImport: "asdf",
        moduleSpecifier: "new",
        namedImports: undefined,
        namespaceImport: "test",
        attributes: [{
          name: "type",
          value: `"asdf"`,
        }],
      };
      doTest(
        "import 'test';",
        structure,
        `/** Test */\nimport type asdf, * as test from 'new' with {\n    type: "asdf"\n};`,
      );
    });

    it("should set deferred import properties", () => {
      doTest(`import "test";`, { isDeferred: true, namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(`import * as ns from "test";`, { isDeferred: true }, `import defer * as ns from "test";`);
      doTest(`import defer * as ns from "test";`, { isDeferred: false }, `import * as ns from "test";`);
      doTest(`import defer * as ns from "test";`, { namespaceImport: "other" }, `import defer * as other from "test";`);
      doTest(`import defer * as ns from "test";`, { moduleSpecifier: "./new" }, `import defer * as ns from "./new";`);
      doTest(`import defer * as ns from "test";`, { isTypeOnly: false }, `import defer * as ns from "test";`);
      doTest(`import type * as ns from "test";`, { isDeferred: false }, `import type * as ns from "test";`);
      doTest(`import type { Foo } from "test";`, { isDeferred: false }, `import type { Foo } from "test";`);
      doTest(`import "test";`, { isDeferred: false }, `import "test";`);
      doTest(`import defer * as ns from "test";`, { namedImports: [] }, `import defer * as ns from "test";`);
      doTest(`import {} from "test";`, { isDeferred: true, namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(`import { Foo } from "test";`, { isDeferred: true, namedImports: undefined, namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(`import { Foo } from "test";`, { isDeferred: true, namedImports: [], namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(`import Foo from "test";`, { isDeferred: true, defaultImport: undefined, namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(`import Foo, * as ns from "test";`, { isDeferred: true, defaultImport: undefined }, `import defer * as ns from "test";`);
      doTest(`import Foo, * as ns from "test";`, { isDeferred: true, defaultImport: "" }, `import defer * as ns from "test";`);
      doTest(`import defer * as ns from "test";`, { isDeferred: false, defaultImport: "Foo" }, `import Foo, * as ns from "test";`);
      doTest(`import defer * as ns from "test";`, { isDeferred: false, namespaceImport: undefined }, `import "test";`);
      doTest(`import defer * as ns from "test";`, { isDeferred: false, namespaceImport: undefined, defaultImport: "Foo" }, `import Foo from "test";`);
      doTest(`import defer * as ns from "test";`, { isDeferred: false, namespaceImport: undefined, namedImports: ["Foo"] }, `import { Foo } from "test";`);
      doTest(`import "test";`, { namedImports: (...args) => args[0].write("Foo") }, `import { Foo } from "test";`);
    });

    it("should round-trip deferred import structures via set(getStructure())", () => {
      const { firstChild: deferredImport, sourceFile } = getInfoFromText<ImportDeclaration>(`import defer * as ns from "./mod";`);
      const deferredStructure = deferredImport.getStructure();
      deferredImport.set(deferredStructure);
      expect(sourceFile.getFullText()).to.equal(`import defer * as ns from "./mod";`);

      const { firstChild: sideEffect, sourceFile: sf2 } = getInfoFromText<ImportDeclaration>(`import "./other";`);
      sideEffect.set(deferredStructure);
      expect(sf2.getFullText()).to.equal(`import defer * as ns from "./mod";`);

      const { firstChild: typeNamed, sourceFile: sf3 } = getInfoFromText<ImportDeclaration>(`import type { Foo } from "./other";`);
      typeNamed.set(deferredStructure);
      expect(sf3.getFullText()).to.equal(`import defer * as ns from "./mod";`);

      const { firstChild: defaultImport } = getInfoFromText<ImportDeclaration>(`import Foo from "./other";`);
      deferredImport.set(defaultImport.getStructure());
      expect(sourceFile.getFullText()).to.equal(`import Foo from "./other";`);
    });

    it("should transition cleanly between type-only and deferred imports", () => {
      doTest(`import type * as ns from "test";`, { isDeferred: true }, `import defer * as ns from "test";`);
      doTest(`import type * as ns from "test";`, { isTypeOnly: false, isDeferred: true }, `import defer * as ns from "test";`);
      doTest(`import type { Foo } from "test";`, { isDeferred: true, namedImports: undefined, namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(`import type { Foo } from "test";`, { isDeferred: true, namedImports: [], namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(
        `import type { Foo } from "test";`,
        { isTypeOnly: false, isDeferred: true, namedImports: undefined, namespaceImport: "ns" },
        `import defer * as ns from "test";`,
      );
      doTest(`import type Foo from "test";`, { isDeferred: true, defaultImport: undefined, namespaceImport: "ns" }, `import defer * as ns from "test";`);
      doTest(`import type Foo, * as ns from "test";`, { isDeferred: true, defaultImport: undefined }, `import defer * as ns from "test";`);
      doTest(`import defer * as ns from "test";`, { isTypeOnly: true }, `import type * as ns from "test";`);
      doTest(`import defer * as ns from "test";`, { isDeferred: false, isTypeOnly: true }, `import type * as ns from "test";`);
      doTest(`import defer * as ns from "test";`, { isTypeOnly: true, namespaceImport: undefined }, `import type {} from "test";`);
      doTest(`import defer * as ns from "test";`, { isDeferred: false, isTypeOnly: true, namespaceImport: undefined }, `import type {} from "test";`);
      doTest(`import defer * as ns from "test";`, { isTypeOnly: true, namespaceImport: undefined, defaultImport: "Foo" }, `import type Foo from "test";`);
      doTest(`import defer * as ns from "test";`, { isTypeOnly: true, namespaceImport: undefined, namedImports: ["Foo"] }, `import type { Foo } from "test";`);
      doTest(`import defer * as ns from "test";`, { isTypeOnly: true, defaultImport: "Foo" }, `import type Foo, * as ns from "test";`);
    });

    it("should set all fields for a deferred import", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ImportDeclarationStructure>> = {
        docs: [{ description: "Lazy" }],
        isTypeOnly: false,
        isDeferred: true,
        defaultImport: undefined,
        moduleSpecifier: "new",
        namedImports: undefined,
        namespaceImport: "ns",
        attributes: [{
          name: "type",
          value: `"json"`,
        }],
      };
      doTest(
        "import 'test';",
        structure,
        `/** Lazy */\nimport defer * as ns from 'new' with {\n    type: "json"\n};`,
      );
    });

    function doThrowTest(text: string, structure: Partial<ImportDeclarationStructure>, expectedMessage?: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(text);
      if (expectedMessage != null)
        expect(() => firstChild.set(structure)).to.throw(errors.InvalidOperationError, expectedMessage);
      else
        expect(() => firstChild.set(structure)).to.throw(errors.InvalidOperationError);
      expect(sourceFile.getFullText()).to.equal(text);
    }

    it("should throw when adding named imports when a namespace exists", () => {
      doThrowTest(`import * as asdf from "test";`, { namedImports: [{ name: "test" }] });
    });

    it("should throw when adding namespace import when named exist", () => {
      doThrowTest(`import { asdf } from "test";`, { namespaceImport: "test" });
    });

    it("should throw when setting both isTypeOnly and isDeferred", () => {
      doThrowTest(
        `import * as ns from "test";`,
        { isTypeOnly: true, isDeferred: true },
        "An import declaration cannot be both type-only and deferred.",
      );
      doThrowTest(
        `import "test";`,
        { docs: [{ description: "Test" }], isTypeOnly: true, isDeferred: true, namespaceImport: "ns" },
        "An import declaration cannot be both type-only and deferred.",
      );
    });

    it("should throw without mutating when deferred import constraints are violated", () => {
      doThrowTest(`import "test";`, { isDeferred: true }, "Cannot set an import as deferred when there is no import clause.");
      doThrowTest(`import Foo from "test";`, { isDeferred: true }, "Cannot set an import as deferred when not a namespace import.");
      doThrowTest(`import { Foo } from "test";`, { isDeferred: true }, "Cannot set an import as deferred when not a namespace import.");
      doThrowTest(`import {} from "test";`, { isDeferred: true }, "Cannot set an import as deferred when not a namespace import.");
      doThrowTest(`import Foo, * as ns from "test";`, { isDeferred: true }, "Cannot set an import as deferred when a default import exists.");
      doThrowTest(
        `import "test";`,
        { docs: [{ description: "Test" }], isDeferred: true, defaultImport: "Foo", namespaceImport: "ns" },
        "Cannot set an import as deferred when a default import exists.",
      );
      doThrowTest(
        `import "test";`,
        { isDeferred: true, namedImports: ["Foo"], namespaceImport: "ns" },
        "Cannot add a named import to an import declaration that has a namespace import.",
      );
      doThrowTest(`import defer * as ns from "test";`, { defaultImport: "Foo" }, "Cannot set an import as deferred when a default import exists.");
      doThrowTest(`import defer * as ns from "test";`, { namedImports: ["Foo"] });
      doThrowTest(`import defer * as ns from "test";`, { namedImports: writer => writer.write("Foo") });
      doThrowTest(`import defer * as ns from "test";`, { namedImports: (...args) => args[0].write("Foo") });
      doThrowTest(`import defer * as ns from "test";`, { namespaceImport: undefined });
      doThrowTest(`import defer * as ns from "test";`, { namespaceImport: "" });
      doThrowTest(`import defer * as ns from "test";`, { namespaceImport: undefined, defaultImport: "Foo" });
      doThrowTest(`import defer * as ns from "test";`, { namespaceImport: undefined, namedImports: ["Foo"] });
    });
  });

  describe(nameof<ImportDeclaration>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<ImportDeclarationStructure>>) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.getStructure()).to.deep.equal(expectedStructure);
    }

    it("should work when is type only", () => {
      doTest(`import type { } from 'foo' with { type: 'asdf' }`, {
        kind: StructureKind.ImportDeclaration,
        docs: [],
        isTypeOnly: true,
        isDeferred: false,
        defaultImport: undefined,
        moduleSpecifier: "foo",
        namedImports: [],
        namespaceImport: undefined,
        attributes: [{
          kind: StructureKind.ImportAttribute,
          name: "type",
          value: "'asdf'",
        }],
      });
    });

    it("should work when is deferred", () => {
      doTest(`/** Lazy */\nimport defer * as feature from './some-feature.js' with { type: 'json' }`, {
        kind: StructureKind.ImportDeclaration,
        docs: [{ kind: StructureKind.JSDoc, description: "Lazy", tags: [] }],
        isTypeOnly: false,
        isDeferred: true,
        defaultImport: undefined,
        moduleSpecifier: "./some-feature.js",
        namedImports: [],
        namespaceImport: "feature",
        attributes: [{
          kind: StructureKind.ImportAttribute,
          name: "type",
          value: "'json'",
        }],
      });
    });

    it("should work when has named imports", () => {
      doTest(`import { a } from 'foo'`, {
        kind: StructureKind.ImportDeclaration,
        docs: [],
        isTypeOnly: false,
        isDeferred: false,
        defaultImport: undefined,
        moduleSpecifier: "foo",
        namedImports: [{
          kind: StructureKind.ImportSpecifier,
          name: "a",
          alias: undefined,
          isTypeOnly: false,
        }],
        namespaceImport: undefined,
        attributes: undefined,
      });
    });

    it("should work when is a namespace import", () => {
      doTest(`/** Test */\nimport * as ts from 'typescript'`, {
        kind: StructureKind.ImportDeclaration,
        docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
        isTypeOnly: false,
        isDeferred: false,
        defaultImport: undefined,
        moduleSpecifier: "typescript",
        namedImports: [],
        namespaceImport: "ts",
        attributes: undefined,
      });
    });

    it("should work for default imports", () => {
      doTest(`import bar from 'foo'`, {
        kind: StructureKind.ImportDeclaration,
        docs: [],
        isTypeOnly: false,
        isDeferred: false,
        defaultImport: "bar",
        moduleSpecifier: "foo",
        namedImports: [],
        namespaceImport: undefined,
        attributes: undefined,
      });
    });

    it("should work for default with named imports", () => {
      doTest(`import bar, {test} from 'foo'`, {
        kind: StructureKind.ImportDeclaration,
        docs: [],
        isTypeOnly: false,
        isDeferred: false,
        defaultImport: "bar",
        moduleSpecifier: "foo",
        namedImports: [{
          kind: StructureKind.ImportSpecifier,
          name: "test",
          alias: undefined,
          isTypeOnly: false,
        }],
        namespaceImport: undefined,
        attributes: undefined,
      });
    });
  });

  describe("import defer", () => {
    it("should get the details of an import defer", () => {
      const text = "import defer * as feature from './some-feature.js';";
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.getPhaseModifier()).to.equal(SyntaxKind.DeferKeyword);
      expect(firstChild.isDeferred()).to.equal(true);
      expect(firstChild.isTypeOnly()).to.equal(false);
    });

    it("should add and remove the defer keyword", () => {
      const text = "import defer * as feature from './some-feature.js';";
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      firstChild.setIsDeferred(false);
      firstChild.setIsDeferred(false);
      expect(firstChild.getText()).to.equal("import * as feature from './some-feature.js';");
      firstChild.setIsDeferred(true);
      firstChild.setIsDeferred(true);
      expect(firstChild.getText()).to.equal("import defer * as feature from './some-feature.js';");
    });

    it("should switch cleanly between type-only and deferred", () => {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>("import type * as feature from './some-feature.js';");
      firstChild.setIsDeferred(true);
      expect(sourceFile.getFullText()).to.equal("import defer * as feature from './some-feature.js';");
      expect(firstChild.isDeferred()).to.be.true;
      expect(firstChild.isTypeOnly()).to.be.false;

      firstChild.setIsTypeOnly(true);
      expect(sourceFile.getFullText()).to.equal("import type * as feature from './some-feature.js';");
      expect(firstChild.isTypeOnly()).to.be.true;
      expect(firstChild.isDeferred()).to.be.false;

      firstChild.setIsDeferred(false);
      expect(sourceFile.getFullText()).to.equal("import type * as feature from './some-feature.js';");
      expect(firstChild.isTypeOnly()).to.be.true;
      expect(firstChild.isDeferred()).to.be.false;
    });

    it("should error setting for non-namespace import", () => {
      const text = "import feature from './some-feature.js';";
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      firstChild.setIsDeferred(false);
      expect(() => firstChild.setIsDeferred(true)).to.throw(errors.InvalidOperationError, "Cannot set an import as deferred when not a namespace import.");
    });

    it("should error setting when there is no import clause or a default import exists", () => {
      const { firstChild: sideEffect } = getInfoFromText<ImportDeclaration>("import './some-feature.js';");
      sideEffect.setIsDeferred(false);
      expect(() => sideEffect.setIsDeferred(true))
        .to.throw(errors.InvalidOperationError, "Cannot set an import as deferred when there is no import clause.");

      const { firstChild: defaultAndNs } = getInfoFromText<ImportDeclaration>("import def, * as feature from './some-feature.js';");
      expect(() => defaultAndNs.setIsDeferred(true))
        .to.throw(errors.InvalidOperationError, "Cannot set an import as deferred when a default import exists.");
    });

    it("should round-trip a deferred import via addImportDeclaration and getStructure", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "");
      const added = sourceFile.addImportDeclaration({
        isDeferred: true,
        namespaceImport: "feature",
        moduleSpecifier: "./some-feature.js",
      });
      expect(sourceFile.getFullText()).to.equal(`import defer * as feature from "./some-feature.js";\n`);
      expect(added.isDeferred()).to.be.true;

      const sourceFile2 = project.createSourceFile("test2.ts", "");
      sourceFile2.addImportDeclaration(added.getStructure());
      expect(sourceFile2.getFullText()).to.equal(`import defer * as feature from "./some-feature.js";\n`);
    });
  });
});
