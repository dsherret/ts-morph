import { ModuleKind, ModuleResolutionKind, nameof } from "@ts-morph/common";
import { expect } from "chai";
import {
  ExportAssignment,
  ExportDeclaration,
  ExportedDeclarations,
  ImportDeclaration,
  ImportEqualsDeclaration,
  ModuleDeclaration,
  ModuledNode,
  Node,
  QuoteKind,
  SourceFile,
  VariableDeclarationKind,
} from "../../../../compiler";
import { Project } from "../../../../Project";
import { Writers } from "../../../../structurePrinters/Writers";
import {
  ExportAssignmentStructure,
  ExportDeclarationStructure,
  ImportDeclarationStructure,
  ImportEqualsDeclarationStructure,
  OptionalKind,
} from "../../../../structures";
import { getInfoFromText } from "../../testHelpers";

describe("ModuledNode", () => {
  describe(nameof<ModuledNode>("insertImportDeclarations"), () => {
    function doTest(
      startCode: string,
      index: number,
      structures: OptionalKind<ImportDeclarationStructure>[],
      expectedCode: string,
      useSingleQuotes = false,
    ) {
      const { sourceFile, project } = getInfoFromText(startCode);
      if (useSingleQuotes)
        project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      const result = sourceFile.insertImportDeclarations(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert the different kinds of imports", () => {
      doTest(
        "",
        0,
        [
          { moduleSpecifier: "./test" },
          { defaultImport: "identifier", moduleSpecifier: "./test" },
          { defaultImport: "identifier", namespaceImport: "name", moduleSpecifier: "./test" },
          {
            defaultImport: "identifier",
            namedImports: ["name1", { name: "name" }, { name: "name", alias: "alias", isTypeOnly: true }],
            moduleSpecifier: "./test",
          },
          { namedImports: ["name"], moduleSpecifier: "./test" },
          { namespaceImport: "name", moduleSpecifier: "./test" },
        ],
        [
          `import "./test";`,
          `import identifier from "./test";`,
          `import identifier, * as name from "./test";`,
          `import identifier, { name1, name, type name as alias } from "./test";`,
          `import { name } from "./test";`,
          `import * as name from "./test";`,
        ].join("\n") + "\n",
      );
    });

    it("should throw when specifying a namespace import and named imports", () => {
      const { sourceFile } = getInfoFromText("");

      expect(() => {
        sourceFile.insertImportDeclarations(0, [{ namespaceImport: "name", namedImports: ["name"], moduleSpecifier: "file" }]);
      }).to.throw();
    });

    it("should insert an import if the file was read with a utf-8 bom", () => {
      doTest("\uFEFF", 0, [{ moduleSpecifier: "./test" }], `import "./test";\n`);
    });

    it("should insert at the beginning and use single quotes when specified", () => {
      doTest(`export class Class {}\n`, 0, [{ moduleSpecifier: "./test" }], `import './test';\n\nexport class Class {}\n`, true);
    });

    it("should insert in the middle", () => {
      doTest(`import "./file1";\nimport "./file3";\n`, 1, [{ moduleSpecifier: "./file2" }], `import "./file1";\nimport "./file2";\nimport "./file3";\n`);
    });

    it("should insert at the end", () => {
      doTest(`export class Class {}\n`, 1, [{ moduleSpecifier: "./test" }], `export class Class {}\n\nimport "./test";\n`);
    });

    it("should support writing named imports with a writer", () => {
      doTest(
        ``,
        0,
        [{ namedImports: writer => writer.writeLine("test,").writeLine("test2"), moduleSpecifier: "./test" }],
        `import { test,\n    test2\n} from "./test";\n`,
      );
    });

    function doNamespaceTest(startCode: string, index: number, structures: OptionalKind<ImportDeclarationStructure>[], expectedCode: string) {
      const { sourceFile, project } = getInfoFromText(startCode);
      const result = sourceFile.getModules()[0].insertImportDeclarations(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert into namespace", () => {
      doNamespaceTest(`declare module N {\n}`, 0, [{ moduleSpecifier: "./test" }], `declare module N {\n    import "./test";\n}`);
    });
  });

  describe(nameof<ModuledNode>("insertImportDeclaration"), () => {
    function doTest(startCode: string, index: number, structure: OptionalKind<ImportDeclarationStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.insertImportDeclaration(index, structure);
      expect(result).to.be.instanceOf(ImportDeclaration);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should insert at the specified position", () => {
      doTest(`import "./file1";\nimport "./file3";\n`, 1, { moduleSpecifier: "./file2" }, `import "./file1";\nimport "./file2";\nimport "./file3";\n`);
    });
  });

  describe(nameof<ModuledNode>("addImportDeclaration"), () => {
    function doTest(startCode: string, structure: OptionalKind<ImportDeclarationStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addImportDeclaration(structure);
      expect(result).to.be.instanceOf(ImportDeclaration);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add at the last import if one exists", () => {
      doTest(
        `import "./file1";\nimport "./file2";\n\nexport class MyClass {}\n`,
        { moduleSpecifier: "./file3" },
        `import "./file1";\nimport "./file2";\nimport "./file3";\n\nexport class MyClass {}\n`,
      );
    });

    it("should add at the start if no imports exists", () => {
      doTest(`export class MyClass {}\n`, { moduleSpecifier: "./file" }, `import "./file";\n\nexport class MyClass {}\n`);
    });

    it("should insert after any comments at the start of a file", () => {
      doTest(`/* test */`, { moduleSpecifier: "./file" }, `/* test */\nimport "./file";\n`);
    });

    it("should insert before any comments at the start of a file", () => {
      doTest(`// test`, { moduleSpecifier: "./file" }, `import "./file";\n\n// test`);
    });
  });

  describe(nameof<ModuledNode>("addImportDeclarations"), () => {
    function doTest(startCode: string, structures: OptionalKind<ImportDeclarationStructure>[], expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addImportDeclarations(structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should add at the last import if one exists", () => {
      doTest(
        `import "./file1";\n\nexport class MyClass {}\n`,
        [{ moduleSpecifier: "./file2" }, { moduleSpecifier: "./file3" }],
        `import "./file1";\nimport "./file2";\nimport "./file3";\n\nexport class MyClass {}\n`,
      );
    });

    it("should add at the start if no imports exists", () => {
      doTest(
        `export class MyClass {}\n`,
        [{ moduleSpecifier: "./file1" }, { moduleSpecifier: "./file2" }],
        `import "./file1";\nimport "./file2";\n\nexport class MyClass {}\n`,
      );
    });
  });

  describe(nameof<ModuledNode>("getImportDeclarations"), () => {
    it("should get in a source file", () => {
      const { sourceFile } = getInfoFromText("import myImport from 'test'; import {next} from './test';");
      expect(sourceFile.getImportDeclarations().length).to.equal(2);
      expect(sourceFile.getImportDeclarations()[0]).to.be.instanceOf(ImportDeclaration);
    });

    it("should get in a namespace", () => {
      const { firstChild } = getInfoFromText<ModuleDeclaration>("declare namespace N { import myImport from 'test'; }");
      expect(firstChild.getImportDeclarations().length).to.equal(1);
      expect(firstChild.getImportDeclarations()[0]).to.be.instanceOf(ImportDeclaration);
    });
  });

  describe(nameof<ModuledNode>("getImportDeclaration"), () => {
    function doTest(text: string, conditionOrModuleSpecifier: string | ((importDeclaration: ImportDeclaration) => boolean), expected: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const result = sourceFile.getImportDeclaration(conditionOrModuleSpecifier);
      expect(result?.getText()).to.equal(expected);
    }

    it("should get the import declaration", () => {
      doTest("import myImport from 'test'; import {next} from './test';", i => i.getDefaultImport() != null, "import myImport from 'test';");
    });

    it("should get the import declaration when providing module specifier text", () => {
      doTest("import myImport from 'test'; import {next} from './test';", "./test", "import {next} from './test';");
    });

    it("should return undefined when not exists", () => {
      doTest("import myImport from 'test';", "asdfasdf", undefined);
    });
  });

  describe(nameof<ModuledNode>("getImportDeclarationOrThrow"), () => {
    function doTest(text: string, conditionOrModuleSpecifier: string | ((importDeclaration: ImportDeclaration) => boolean), expected: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      if (expected == null)
        expect(() => sourceFile.getImportDeclarationOrThrow(conditionOrModuleSpecifier)).to.throw();
      else
        expect(sourceFile.getImportDeclarationOrThrow(conditionOrModuleSpecifier).getText()).to.equal(expected);
    }

    it("should get the import declaration", () => {
      doTest("import myImport from 'test'; import {next} from './test';", i => i.getDefaultImport() != null, "import myImport from 'test';");
    });

    it("should get the import declaration when providing module specifier text", () => {
      doTest("import myImport from 'test'; import {next} from './test';", "./test", "import {next} from './test';");
    });

    it("should throw when not exists", () => {
      doTest("import myImport from 'test';", "asdfasdf", undefined);
    });
  });

  describe(nameof<ModuledNode>("insertImportEqualsDeclarations"), () => {
    function doTest(
      startCode: string,
      index: number,
      structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>>,
      expectedCode: string,
      useSingleQuotes = false,
    ) {
      const { sourceFile, project } = getInfoFromText(startCode);
      if (useSingleQuotes)
        project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      const result = sourceFile.insertImportEqualsDeclarations(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert different kinds of import equals declarations", () => {
      doTest(
        "",
        0,
        [
          { name: "a", moduleReference: `require("./a")` },
          { name: "b", moduleReference: "Namespace.B" },
          { isExported: true, name: "c", moduleReference: "Namespace.C" },
          { isTypeOnly: true, name: "d", moduleReference: `require("./d")` },
          {
            docs: [{ description: "Doc" }],
            isExported: true,
            isTypeOnly: true,
            name: "e",
            moduleReference: writer => writer.write("require(").quote("./e").write(")"),
          },
        ],
        [
          `import a = require("./a");`,
          `import b = Namespace.B;`,
          `export import c = Namespace.C;`,
          `import type d = require("./d");`,
          `/** Doc */`,
          `export import type e = require("./e");`,
        ].join("\n") + "\n",
      );
    });

    it("should return an empty array when inserting empty structures", () => {
      doTest("export class Class {}\n", 0, [], "export class Class {}\n");
    });

    it("should throw when specifying isDefaultExport as true", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.insertImportEqualsDeclarations(0, [{ name: "a", moduleReference: "Ns.A", isDefaultExport: true }])).to.throw();
    });

    it("should insert if the file was read with a utf-8 bom", () => {
      doTest("\uFEFF", 0, [{ name: "a", moduleReference: `require("./a")` }], `import a = require("./a");\n`);
    });

    it("should insert at the beginning and respect single quote setting with writer", () => {
      doTest(
        `export class Class {}\n`,
        0,
        [{ name: "a", moduleReference: writer => writer.write("require(").quote("./a").write(")") }],
        `import a = require('./a');\n\nexport class Class {}\n`,
        true,
      );
    });

    it("should insert in the middle", () => {
      doTest(
        `import a = require("./a");\nimport c = require("./c");\n`,
        1,
        [{ name: "b", moduleReference: `require("./b")` }],
        `import a = require("./a");\nimport b = require("./b");\nimport c = require("./c");\n`,
      );
    });

    it("should insert adjacent to regular import declarations with single newlines", () => {
      doTest(
        `import { a } from "./a";\nimport { c } from "./c";\n`,
        1,
        [{ name: "b", moduleReference: `require("./b")` }],
        `import { a } from "./a";\nimport b = require("./b");\nimport { c } from "./c";\n`,
      );
    });

    it("should insert at the end", () => {
      doTest(`export class Class {}\n`, 1, [{ name: "a", moduleReference: "Ns.A" }], `export class Class {}\n\nimport a = Ns.A;\n`);
    });

    it("should insert into a namespace", () => {
      const { sourceFile } = getInfoFromText(`declare module N {\n}`);
      const result = sourceFile.getModules()[0].insertImportEqualsDeclarations(0, [{ name: "a", moduleReference: "Ns.A" }]);
      expect(result.length).to.equal(1);
      expect(sourceFile.getFullText()).to.equal(`declare module N {\n    import a = Ns.A;\n}`);
    });

    it("should not mutate a bodyless ambient module when inserting or adding an empty array", () => {
      const { sourceFile } = getInfoFromText(`declare module "foo";`);
      const mod = sourceFile.getModuleOrThrow(`"foo"`);
      expect(mod.insertImportEqualsDeclarations(0, [])).to.deep.equal([]);
      expect(mod.addImportEqualsDeclarations([])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal(`declare module "foo";`);
    });

    it("should add a body when inserting into a bodyless ambient module", () => {
      const { sourceFile } = getInfoFromText(`declare module "foo";`);
      const mod = sourceFile.getModuleOrThrow(`"foo"`);
      const result = mod.insertImportEqualsDeclarations(0, [{ name: "a", moduleReference: "Ns.A" }]);
      expect(result.length).to.equal(1);
      expect(sourceFile.getFullText()).to.equal(`declare module "foo" {\n    import a = Ns.A;\n}`);
    });

    it("should insert into a dotted namespace", () => {
      const { sourceFile } = getInfoFromText(`namespace A.B {\n}`);
      const mod = sourceFile.getModuleOrThrow("A.B");
      const result = mod.insertImportEqualsDeclarations(0, [{ name: "a", moduleReference: "Ns.A" }]);
      expect(result.length).to.equal(1);
      expect(sourceFile.getFullText()).to.equal(`namespace A.B {\n    import a = Ns.A;\n}`);
    });
  });

  describe(nameof<ModuledNode>("insertImportEqualsDeclaration"), () => {
    function doTest(startCode: string, index: number, structure: OptionalKind<ImportEqualsDeclarationStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.insertImportEqualsDeclaration(index, structure);
      expect(result).to.be.instanceOf(ImportEqualsDeclaration);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should insert at the specified position", () => {
      doTest(
        `import a = require("./a");\nimport c = require("./c");\n`,
        1,
        { name: "b", moduleReference: `require("./b")` },
        `import a = require("./a");\nimport b = require("./b");\nimport c = require("./c");\n`,
      );
    });
  });

  describe(nameof<ModuledNode>("addImportEqualsDeclaration"), () => {
    function doTest(startCode: string, structure: OptionalKind<ImportEqualsDeclarationStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addImportEqualsDeclaration(structure);
      expect(result).to.be.instanceOf(ImportEqualsDeclaration);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add after the last import equals declaration if one exists", () => {
      doTest(
        `import a = require("./a");\nimport b = require("./b");\n\nexport class MyClass {}\n`,
        { name: "c", moduleReference: `require("./c")` },
        `import a = require("./a");\nimport b = require("./b");\nimport c = require("./c");\n\nexport class MyClass {}\n`,
      );
    });

    it("should add after existing import declarations", () => {
      doTest(
        `import { a } from "./a";\n\nexport class MyClass {}\n`,
        { name: "b", moduleReference: `require("./b")` },
        `import { a } from "./a";\nimport b = require("./b");\n\nexport class MyClass {}\n`,
      );
    });

    it("should add at the start if no imports exist", () => {
      doTest(`export class MyClass {}\n`, { name: "a", moduleReference: `require("./a")` }, `import a = require("./a");\n\nexport class MyClass {}\n`);
    });

    it("should insert after multiline header comments at the start of a file", () => {
      doTest(`/* test */`, { name: "a", moduleReference: `require("./a")` }, `/* test */\nimport a = require("./a");\n`);
    });

    it("should insert before single-line comments at the start of a file", () => {
      doTest(`// test`, { name: "a", moduleReference: `require("./a")` }, `import a = require("./a");\n\n// test`);
    });

    it("should add into a namespace", () => {
      const { sourceFile } = getInfoFromText(`namespace N {\n    export class C {}\n}\n`);
      const result = sourceFile.getModuleOrThrow("N").addImportEqualsDeclaration({ name: "a", moduleReference: "Other.A" });
      expect(result).to.be.instanceOf(ImportEqualsDeclaration);
      expect(sourceFile.getFullText()).to.equal(`namespace N {\n    import a = Other.A;\n\n    export class C {}\n}\n`);
    });
  });

  describe(nameof<ModuledNode>("addImportEqualsDeclarations"), () => {
    function doTest(startCode: string, structures: ReadonlyArray<OptionalKind<ImportEqualsDeclarationStructure>>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addImportEqualsDeclarations(structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should add after the last import equals declaration if one exists", () => {
      doTest(
        `import a = require("./a");\n\nexport class MyClass {}\n`,
        [{ name: "b", moduleReference: `require("./b")` }, { name: "c", moduleReference: "Ns.C" }],
        `import a = require("./a");\nimport b = require("./b");\nimport c = Ns.C;\n\nexport class MyClass {}\n`,
      );
    });

    it("should add at the start if no imports exist", () => {
      doTest(
        `export class MyClass {}\n`,
        [{ name: "a", moduleReference: `require("./a")` }, { name: "b", moduleReference: "Ns.B" }],
        `import a = require("./a");\nimport b = Ns.B;\n\nexport class MyClass {}\n`,
      );
    });
  });

  describe(nameof<ModuledNode>("getImportEqualsDeclarations"), () => {
    it("should get in a source file", () => {
      const { sourceFile } = getInfoFromText(`import a = require("./a"); import b = Ns.B; import c from "./c";`);
      const result = sourceFile.getImportEqualsDeclarations();
      expect(result.length).to.equal(2);
      expect(result[0]).to.be.instanceOf(ImportEqualsDeclaration);
      expect(result.map(d => d.getName())).to.deep.equal(["a", "b"]);
    });

    it("should get in a namespace", () => {
      const { firstChild } = getInfoFromText<ModuleDeclaration>(`namespace N { import a = Other.A; }`);
      const result = firstChild.getImportEqualsDeclarations();
      expect(result.length).to.equal(1);
      expect(result[0]).to.be.instanceOf(ImportEqualsDeclaration);
    });
  });

  describe(nameof<ModuledNode>("getImportEqualsDeclaration"), () => {
    const code = `import a = require("./a"); export import type b = Ns.B;`;

    it("should get by name", () => {
      const { sourceFile } = getInfoFromText(code);
      expect(sourceFile.getImportEqualsDeclaration("b")?.getText()).to.equal("export import type b = Ns.B;");
    });

    it("should get by condition", () => {
      const { sourceFile } = getInfoFromText(code);
      expect(sourceFile.getImportEqualsDeclaration(d => d.isTypeOnly())?.getName()).to.equal("b");
    });

    it("should return undefined when not exists", () => {
      const { sourceFile } = getInfoFromText(code);
      expect(sourceFile.getImportEqualsDeclaration("missing")).to.be.undefined;
      expect(sourceFile.getImportEqualsDeclaration(() => false)).to.be.undefined;
    });
  });

  describe(nameof<ModuledNode>("getImportEqualsDeclarationOrThrow"), () => {
    const code = `import a = require("./a"); export import type b = Ns.B;`;

    it("should get by name", () => {
      const { sourceFile } = getInfoFromText(code);
      expect(sourceFile.getImportEqualsDeclarationOrThrow("a").getText()).to.equal(`import a = require("./a");`);
    });

    it("should get by condition", () => {
      const { sourceFile } = getInfoFromText(code);
      expect(sourceFile.getImportEqualsDeclarationOrThrow(d => d.isExported()).getName()).to.equal("b");
    });

    it("should throw when not exists", () => {
      const { sourceFile } = getInfoFromText(code);
      expect(() => sourceFile.getImportEqualsDeclarationOrThrow("missing")).to.throw("Expected to find import equals declaration named 'missing'.");
      expect(() => sourceFile.getImportEqualsDeclarationOrThrow(() => false)).to.throw(
        "Expected to find import equals declaration that matched the provided condition.",
      );
      expect(() => sourceFile.getImportEqualsDeclarationOrThrow("missing", "Custom message")).to.throw("Custom message");
      expect(() => sourceFile.getImportEqualsDeclarationOrThrow(() => false, () => "Lazy message")).to.throw("Lazy message");
    });
  });

  describe(nameof<ModuledNode>("insertExportDeclarations"), () => {
    function doTest(startCode: string, index: number, structures: OptionalKind<ExportDeclarationStructure>[], expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.insertExportDeclarations(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert the different kinds of exports", () => {
      doTest(
        "",
        0,
        [
          { moduleSpecifier: "./test" },
          { namedExports: ["name1", { name: "name" }, { name: "name", alias: "alias" }], moduleSpecifier: "./test" },
          { namedExports: ["name"] },
          {},
        ],
        [
          `export * from "./test";`,
          `export { name1, name, name as alias } from "./test";`,
          `export { name };`,
          `export { };`,
        ].join("\n") + "\n",
      );
    });

    it("should insert at the beginning", () => {
      doTest(`export class Class {}\n`, 0, [{ moduleSpecifier: "./test" }], `export * from "./test";\n\nexport class Class {}\n`);
    });

    it("should insert in the middle", () => {
      doTest(
        `export * from "./file1";\nexport * from "./file3";\n`,
        1,
        [{ moduleSpecifier: "./file2" }],
        `export * from "./file1";\nexport * from "./file2";\nexport * from "./file3";\n`,
      );
    });

    it("should insert at the end", () => {
      doTest(`export class Class {}\n`, 1, [{ moduleSpecifier: "./test" }], `export class Class {}\n\nexport * from "./test";\n`);
    });

    it("should support writing named imports with a writer", () => {
      doTest(``, 0, [{ namedExports: writer => writer.newLine().writeLine("test,").writeLine("test2") }], `export {\n    test,\n    test2\n};\n`);
    });

    it("should insert after any comments at the start of a file", () => {
      doTest(`/* test */`, 1, [{ moduleSpecifier: "./file" }], `/* test */\nexport * from "./file";\n`);
    });

    it("should insert before any comments at the start of a file", () => {
      doTest(`// test`, 0, [{ moduleSpecifier: "./file" }], `export * from "./file";\n\n// test`);
    });

    function doNamespaceTest(startCode: string, index: number, structures: OptionalKind<ExportDeclarationStructure>[], expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.getModules()[0].insertExportDeclarations(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert into namespace", () => {
      doNamespaceTest(`declare module N {\n}`, 0, [{ moduleSpecifier: "./test" }], `declare module N {\n    export * from "./test";\n}`);
    });
  });

  describe(nameof<ModuledNode>("insertExportDeclaration"), () => {
    function doTest(startCode: string, index: number, structure: OptionalKind<ExportDeclarationStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.insertExportDeclaration(index, structure);
      expect(result).to.be.instanceOf(ExportDeclaration);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should insert at the specified position", () => {
      doTest(
        `export * from "./file1";\nexport * from "./file3";\n`,
        1,
        { moduleSpecifier: "./file2" },
        `export * from "./file1";\nexport * from "./file2";\nexport * from "./file3";\n`,
      );
    });
  });

  describe(nameof<ModuledNode>("addExportDeclaration"), () => {
    function doTest(startCode: string, structure: OptionalKind<ExportDeclarationStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addExportDeclaration(structure);
      expect(result).to.be.instanceOf(ExportDeclaration);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should always add at the end of the file", () => {
      doTest(`export class MyClass {}\n`, { moduleSpecifier: "./file" }, `export class MyClass {}\n\nexport * from "./file";\n`);
    });

    it("should preserve indentation when adding class members after a local type export", () => {
      const { sourceFile } = getInfoFromText("type T = string;\n");
      sourceFile.addExportDeclaration({ isTypeOnly: true, namedExports: ["T"] });
      const classDeclaration = sourceFile.addClass({ isDefaultExport: true });
      classDeclaration.addProperty({ name: "value", type: "T" });
      const ctor = classDeclaration.addConstructor();
      ctor.addParameter({ name: "opts", type: Writers.object({ value: "T" }) });
      const method = classDeclaration.addMethod({ name: "getValue" });
      method.setBodyText("return this.value;");

      expect(classDeclaration.getText()).to.equal(
        "export default class {\n"
          + "    value: T;\n\n"
          + "    constructor(opts: {\n"
          + "        value: T\n"
          + "    }) {\n"
          + "    }\n\n"
          + "    getValue() {\n"
          + "        return this.value;\n"
          + "    }\n"
          + "}",
      );
    });

    it("should preserve indentation when adding a class with members inside a module after a local export", () => {
      const { sourceFile } = getInfoFromText("declare module \"foo\" {\n    type T = string;\n}\n");
      const mod = sourceFile.getModuleOrThrow("\"foo\"");
      mod.addExportDeclaration({ isTypeOnly: true, namedExports: ["T"] });
      const classDeclaration = mod.addClass({ name: "Bar" });
      classDeclaration.addProperty({ name: "value", type: "T" });

      expect(sourceFile.getText()).to.equal(
        "declare module \"foo\" {\n"
          + "    type T = string;\n\n"
          + "    export type { T };\n\n"
          + "    class Bar {\n"
          + "        value: T;\n"
          + "    }\n"
          + "}\n",
      );
    });
  });

  describe(nameof<ModuledNode>("addExportDeclarations"), () => {
    function doTest(startCode: string, structures: OptionalKind<ExportDeclarationStructure>[], expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addExportDeclarations(structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should add multiple", () => {
      doTest(
        `export class MyClass {}\n`,
        [{ moduleSpecifier: "./file1" }, { moduleSpecifier: "./file2" }],
        `export class MyClass {}\n\nexport * from "./file1";\nexport * from "./file2";\n`,
      );
    });
  });

  describe(nameof<ModuledNode>("getExportDeclarations"), () => {
    it("should get in a source file", () => {
      const { sourceFile } = getInfoFromText("export * from 'test'; export {next} from './test';");
      expect(sourceFile.getExportDeclarations().length).to.equal(2);
      expect(sourceFile.getExportDeclarations()[0]).to.be.instanceOf(ExportDeclaration);
    });

    it("should get in a namespace", () => {
      const { firstChild } = getInfoFromText<ModuleDeclaration>("declare namespace N { export * from 'test'; }");
      expect(firstChild.getExportDeclarations().length).to.equal(1);
      expect(firstChild.getExportDeclarations()[0]).to.be.instanceOf(ExportDeclaration);
    });
  });

  describe(nameof<ModuledNode>("getExportDeclaration"), () => {
    function doTest(text: string, conditionOrModuleSpecifier: string | ((importDeclaration: ExportDeclaration) => boolean), expected: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const result = sourceFile.getExportDeclaration(conditionOrModuleSpecifier);
      expect(result?.getText()).to.equal(expected);
    }

    it("should get when exists", () => {
      doTest("export * from 'test'; export {next} from './test';", e => e.isNamespaceExport(), "export * from 'test';");
    });

    it("should get when exists by module specifier", () => {
      doTest("export * from 'test'; export {next} from './test';", "./test", "export {next} from './test';");
    });

    it("should return undefined when not exists", () => {
      doTest("export * from 'test'; export {next} from './test';", "not-exists", undefined);
    });
  });

  describe(nameof<ModuledNode>("getExportDeclarationOrThrow"), () => {
    function doTest(text: string, conditionOrModuleSpecifier: string | ((importDeclaration: ExportDeclaration) => boolean), expected: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      if (expected == null)
        expect(() => sourceFile.getExportDeclarationOrThrow(conditionOrModuleSpecifier)).to.throw();
      else
        expect(sourceFile.getExportDeclarationOrThrow(conditionOrModuleSpecifier).getText()).to.equal(expected);
    }

    it("should get when exists", () => {
      doTest("export * from 'test'; export {next} from './test';", e => e.isNamespaceExport(), "export * from 'test';");
    });

    it("should get when exists by module specifier", () => {
      doTest("export * from 'test'; export {next} from './test';", "./test", "export {next} from './test';");
    });

    it("should throw when not exists", () => {
      doTest("export * from 'test'; export {next} from './test';", "not-exists", undefined);
    });
  });

  describe(nameof<ModuledNode>("insertExportAssignments"), () => {
    function doTest(startCode: string, index: number, structures: OptionalKind<ExportAssignmentStructure>[], expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.insertExportAssignments(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert the different kinds of exports", () => {
      doTest(
        "",
        0,
        [
          { expression: "5" },
          { isExportEquals: true, expression: writer => writer.write("6") },
          { isExportEquals: false, expression: "name" },
        ],
        [
          `export = 5;`,
          `export = 6;`,
          `export default name;`,
        ].join("\n") + "\n",
      );
    });

    it("should insert at the beginning", () => {
      doTest(`export class Class {}\n`, 0, [{ expression: "5" }], `export = 5;\n\nexport class Class {}\n`);
    });

    it("should insert in the middle", () => {
      doTest(`export * from "./file1";\nexport = 6;\n`, 1, [{ expression: "5" }], `export * from "./file1";\n\nexport = 5;\nexport = 6;\n`);
    });

    it("should insert at the end", () => {
      doTest(`export class Class {}\n`, 1, [{ expression: "5" }], `export class Class {}\n\nexport = 5;\n`);
    });

    it("should insert after any comments at the start of a file", () => {
      doTest(`/* test */`, 1, [{ expression: "5" }], `/* test */\nexport = 5;\n`);
    });

    it("should insert before any comments at the start of a file", () => {
      doTest(`// test`, 0, [{ expression: "5" }], `export = 5;\n\n// test`);
    });

    function doNamespaceTest(startCode: string, index: number, structures: OptionalKind<ExportAssignmentStructure>[], expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.getModules()[0].insertExportAssignments(index, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert into a namespace", () => {
      doNamespaceTest(
        `namespace N {\n    export class Class {}\n}`,
        1,
        [{ expression: "5" }],
        `namespace N {\n    export class Class {}\n\n    export = 5;\n}`,
      );
    });
  });

  describe(nameof<ModuledNode>("insertExportAssignment"), () => {
    function doTest(startCode: string, index: number, structure: OptionalKind<ExportAssignmentStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.insertExportAssignment(index, structure);
      expect(result).to.be.instanceOf(ExportAssignment);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should insert at the specified position", () => {
      doTest(`export * from "./file1";\nexport = 6;\n`, 1, { expression: "5" }, `export * from "./file1";\n\nexport = 5;\nexport = 6;\n`);
    });
  });

  describe(nameof<ModuledNode>("addExportAssignment"), () => {
    function doTest(startCode: string, structure: OptionalKind<ExportAssignmentStructure>, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addExportAssignment(structure);
      expect(result).to.be.instanceOf(ExportAssignment);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should always add at the end of the file", () => {
      doTest(`export class MyClass {}\n`, { expression: "5" }, `export class MyClass {}\n\nexport = 5;\n`);
    });
  });

  describe(nameof<ModuledNode>("addExportAssignments"), () => {
    function doTest(startCode: string, structures: OptionalKind<ExportAssignmentStructure>[], expectedCode: string) {
      const { sourceFile } = getInfoFromText(startCode);
      const result = sourceFile.addExportAssignments(structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should add multiple", () => {
      doTest(`export class MyClass {}\n`, [{ expression: "5" }, { expression: "6" }], `export class MyClass {}\n\nexport = 5;\nexport = 6;\n`);
    });
  });

  describe(nameof<SourceFile>("getExportAssignments"), () => {
    it("should get from file", () => {
      const { sourceFile } = getInfoFromText("export = 5; export = 6;");
      expect(sourceFile.getExportAssignments().length).to.equal(2);
      expect(sourceFile.getExportAssignments()[0]).to.be.instanceOf(ExportAssignment);
    });

    it("should get from namespace", () => {
      const { sourceFile } = getInfoFromText("namespace T { export = 5; export = 6; }");
      const result = sourceFile.getModules()[0].getExportAssignments();
      expect(result.length).to.equal(2);
      expect(result[0]).to.be.instanceOf(ExportAssignment);
    });
  });

  describe(nameof<ModuledNode>("getExportAssignment"), () => {
    it("should get the export declaration", () => {
      const { sourceFile } = getInfoFromText("export = 5; export default 6;");
      expect(sourceFile.getExportAssignment(e => !e.isExportEquals())!.getText()).to.equal("export default 6;");
    });
  });

  describe(nameof<ModuledNode>("getExportAssignmentOrThrow"), () => {
    it("should get the export declaration", () => {
      const { sourceFile } = getInfoFromText("export = 5; export default 6;");
      expect(sourceFile.getExportAssignmentOrThrow(e => !e.isExportEquals()).getText()).to.equal("export default 6;");
    });

    it("should throw when not exists", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.getExportAssignmentOrThrow(e => false)).to.throw();
    });
  });

  describe(nameof<ModuledNode>("getExportedDeclarations"), () => {
    function assertMapsEqual(expected: [string, string[]][], actual: ReadonlyMap<string, ExportedDeclarations[]>) {
      for (const nodes of actual.values())
        nodes.forEach(assertExportedDeclaration);

      expect(sort(Array.from(actual.entries()).map(entry => [entry[0], entry[1].map(n => n.getText())] as [string, string[]])))
        .to.deep.equal(sort(expected));

      function sort(values: [string, string[]][]) {
        values.sort((a, b) => a > b ? 1 : -1);
        return values;
      }

      function assertExportedDeclaration(node: ExportedDeclarations) {
        if (
          !Node.isClassDeclaration(node) && !Node.isInterfaceDeclaration(node) && !Node.isEnumDeclaration(node) && !Node.isFunctionDeclaration(node)
          && !Node.isVariableDeclaration(node) && !Node.isTypeAliasDeclaration(node) && !Node.isModuleDeclaration(node)
          && !Node.isExpression(node) && !Node.isSourceFile(node) && !Node.isBindingElement(node)
        ) {
          const assertNever: never = node;
          throw new Error(`Node was not an exported declaration: ${(node as Node).getKindName()}`);
        }
      }
    }

    it("should get binding elements from exported destructuring declarations", () => {
      const { sourceFile } = getInfoFromText(
        `export const { foo, bar: baz, ...rest } = { foo: 1, bar: 2, other: 3 };\n`
          + `export const [first, ...[second, third]] = [1, 2, 3];\n`
          + `export const { nested: { value } } = { nested: { value: 4 } };`,
      );

      assertMapsEqual([
        ["foo", ["foo"]],
        ["baz", ["bar: baz"]],
        ["rest", ["...rest"]],
        ["first", ["first"]],
        ["second", ["second"]],
        ["third", ["third"]],
        ["value", ["value"]],
      ], sourceFile.getExportedDeclarations());

      const bindingElement = sourceFile.getDescendants().find(Node.isBindingElement)!;
      const exportedDeclaration: ExportedDeclarations = bindingElement;
      expect(exportedDeclaration.getKindName()).to.equal("BindingElement");

      for (const declarations of sourceFile.getExportedDeclarations().values()) {
        for (const declaration of declarations)
          expect(Node.isBindingElement(declaration)).to.equal(true);
      }
    });

    it("should get from a file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile(
        "main.ts",
        `export * from "./class";\nexport {OtherClass} from "./otherClass";\nexport * from "./barrel";\n`
          + "export class MainFileClass {}\nexport default MainFileClass;",
      );
      project.createSourceFile("class.ts", `export class Class {} export class MyClass {}`);
      project.createSourceFile("otherClass.ts", `export class OtherClass {}\nexport class InnerClass {}`);
      project.createSourceFile("barrel.ts", `export * from "./subBarrel";`);
      project.createSourceFile(
        "subBarrel.ts",
        `export * from "./subFile";\nexport {SubClass2 as Test} from "./subFile2";\n`
          + `export {default as SubClass3} from "./subFile3"`,
      );
      project.createSourceFile("subFile.ts", `export class SubClass {}`);
      project.createSourceFile("subFile2.ts", `export class SubClass2 {}`);
      project.createSourceFile("subFile3.ts", `class SubClass3 {}\nexport default SubClass3;`);

      assertMapsEqual([
        ["MainFileClass", ["export class MainFileClass {}"]],
        ["default", ["export class MainFileClass {}"]],
        ["OtherClass", ["export class OtherClass {}"]],
        ["Class", ["export class Class {}"]],
        ["MyClass", ["export class MyClass {}"]],
        ["SubClass", ["export class SubClass {}"]],
        ["Test", ["export class SubClass2 {}"]],
        ["SubClass3", ["class SubClass3 {}"]],
      ], mainSourceFile.getExportedDeclarations());
    });

    for (const module of [ModuleKind.Node16, ModuleKind.NodeNext]) {
      it(`should resolve conditional package exports under ${ModuleKind[module]}`, () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { module } });
        const fs = project.getFileSystem();
        fs.writeFileSync("/esm/package.json", "{\"type\":\"module\"}");
        fs.writeFileSync(
          "/node_modules/example/package.json",
          "{\"exports\":{\".\":{\"import\":\"./import.d.mts\",\"require\":\"./require.d.cts\"}}}",
        );
        fs.writeFileSync("/node_modules/example/import.d.mts", "export type Value = \"ESM\";");
        fs.writeFileSync("/node_modules/example/require.d.cts", "export type Value = \"CJS\";");

        for (const [filePath, expected] of [["/esm/main.ts", "ESM"], ["/main.ts", "CJS"], ["/main.mts", "ESM"], ["/esm/main.cts", "CJS"]]) {
          const sourceFile = project.createSourceFile(filePath, "export type { Value } from \"example\";");
          assertMapsEqual([["Value", [`export type Value = "${expected}";`]]], sourceFile.getExportedDeclarations());
        }
      });
    }

    for (const module of [ModuleKind.Node16, ModuleKind.Node18, ModuleKind.Node20, ModuleKind.NodeNext]) {
      it(`should resolve ESM-only conditional package exports under ${ModuleKind[module]}`, () => {
        const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { module } });
        const fs = project.getFileSystem();
        fs.writeFileSync("/package.json", JSON.stringify({ type: "module" }));
        fs.writeFileSync(
          "/node_modules/packageA/package.json",
          JSON.stringify({ name: "packageA", exports: { ".": { import: "./lib/index.js" } } }),
        );
        fs.writeFileSync("/node_modules/packageA/lib/index.d.ts", `export type Foo = "Foo";`);

        const sourceFile = project.createSourceFile("/test.ts", `export type { Foo } from "packageA";`);
        assertMapsEqual([["Foo", [`export type Foo = "Foo";`]]], sourceFile.getExportedDeclarations());
      });
    }

    it("should resolve conditional package exports using an unsaved in-memory package.json", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { module: ModuleKind.NodeNext } });
      const fs = project.getFileSystem();
      fs.writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      fs.writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      fs.writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);

      project.createSourceFile("/esm/package.json", JSON.stringify({ type: "module" }));
      const sourceFile = project.createSourceFile("/esm/main.ts", `export type { Value } from "example";`);
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], sourceFile.getExportedDeclarations());
    });

    it("should update conditional package export resolution when moving a file across CJS and ESM boundaries", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { module: ModuleKind.NodeNext } });
      const fs = project.getFileSystem();
      fs.writeFileSync("/esm/package.json", JSON.stringify({ type: "module" }));
      fs.writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      fs.writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      fs.writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);

      const extFile = project.createSourceFile("/ext.cts", `export type { Value } from "example";`);
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], extFile.getExportedDeclarations());
      extFile.move("/ext.mts");
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], extFile.getExportedDeclarations());

      const dirFile = project.createSourceFile("/dir.ts", `export type { Value } from "example";`);
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], dirFile.getExportedDeclarations());
      dirFile.move("/esm/dir.ts");
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], dirFile.getExportedDeclarations());
    });

    it("should update conditional package export resolution when package.json is added, modified, moved, or deleted after creating source files", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { module: ModuleKind.NodeNext } });
      const fs = project.getFileSystem();
      fs.writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      fs.writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      fs.writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);
      fs.writeFileSync("/esm/saved.ts", `export type { Value } from "example";`);

      const savedFile = project.addSourceFileAtPath("/esm/saved.ts");
      const exportDecl = savedFile.getExportDeclarations()[0];
      const namedExport = exportDecl.getNamedExports()[0];
      let modifiedCount = 0;
      savedFile.onModified(() => modifiedCount++);
      const otherFile = project.createSourceFile("/other/main.ts", `export type { Value } from "example";`);

      expect(savedFile.isSaved()).to.equal(true);
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], savedFile.getExportedDeclarations());
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], otherFile.getExportedDeclarations());

      const pkg = project.createSourceFile("/esm/package.json", JSON.stringify({ type: "module" }));
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], savedFile.getExportedDeclarations());
      expect(exportDecl.wasForgotten()).to.equal(false);
      expect(savedFile.isSaved()).to.equal(true);
      expect(modifiedCount).to.equal(0);
      expect(project.getLanguageService().getDefinitions(namedExport)[0].getSourceFile().getFilePath()).to.equal("/node_modules/example/import.d.mts");

      pkg.replaceWithText(JSON.stringify({ type: "commonjs" }));
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], savedFile.getExportedDeclarations());
      expect(project.getLanguageService().getDefinitions(namedExport)[0].getSourceFile().getFilePath()).to.equal("/node_modules/example/require.d.cts");

      pkg.replaceWithText(JSON.stringify({ type: "module" }));
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], savedFile.getExportedDeclarations());

      pkg.move("/other/package.json");
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], savedFile.getExportedDeclarations());
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], otherFile.getExportedDeclarations());

      pkg.delete();
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], otherFile.getExportedDeclarations());

      // deleting a saved package.json from disk should also refresh sibling files
      fs.writeFileSync("/disk-esm/package.json", JSON.stringify({ type: "module" }));
      const diskPkg = project.addSourceFileAtPath("/disk-esm/package.json");
      const diskFile = project.createSourceFile("/disk-esm/main.ts", `export type { Value } from "example";`);
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], diskFile.getExportedDeclarations());
      diskPkg.delete();
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], diskFile.getExportedDeclarations());

      // writing package.json directly to the file system before creating the program
      const lateProject = new Project({ useInMemoryFileSystem: true, compilerOptions: { module: ModuleKind.NodeNext } });
      const lateFs = lateProject.getFileSystem();
      lateFs.writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      lateFs.writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      lateFs.writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);
      const lateFile = lateProject.createSourceFile("/late/main.ts", `export type { Value } from "example";`);
      lateFs.writeFileSync("/late/package.json", JSON.stringify({ type: "module" }));
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], lateFile.getExportedDeclarations());
    });

    it("should follow TypeScript rules for ambiguous modules, resolution-mode overrides, dynamic imports, Bundler extensions, and NodeNext emit", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { module: ModuleKind.NodeNext } });
      const fs = project.getFileSystem();
      fs.writeFileSync("/package.json", JSON.stringify({ type: "module" }));
      fs.writeFileSync("/ambiguous/package.json", JSON.stringify({ name: "ambiguous" }));
      fs.writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      fs.writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";\nexport const value = "ESM" as const;`);
      fs.writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";\nexport const value = "CJS" as const;`);

      // nested package.json without "type" defaults to CJS in TypeScript (no Node syntax-based detection)
      const ambiguousFile = project.createSourceFile("/ambiguous/main.ts", `export type { Value } from "example";\nexport const x = 1;`);
      assertMapsEqual([
        ["Value", [`export type Value = "CJS";`]],
        ["x", ["x = 1"]],
      ], ambiguousFile.getExportedDeclarations());

      // explicit resolution-mode import attributes override the file's implied format
      const cjsWithImportMode = project.createSourceFile(
        "/ambiguous/override.ts",
        `export type { Value } from "example" with { "resolution-mode": "import" };`,
      );
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], cjsWithImportMode.getExportedDeclarations());

      const esmWithRequireMode = project.createSourceFile(
        "/override.ts",
        `export type { Value } from "example" with { "resolution-mode": "require" };`,
      );
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], esmWithRequireMode.getExportedDeclarations());

      // dynamic import() in a CJS file uses the "import" condition under NodeNext
      const cjsDynamicImport = project.createSourceFile(
        "/ambiguous/dynamic.ts",
        `export async function getVal() { return (await import("example")).value; }`,
      );
      expect(cjsDynamicImport.getFunctionOrThrow("getVal").getReturnType().getText()).to.equal(`Promise<"ESM">`);

      // NodeNext emit respects each file's impliedNodeFormat
      const esmEmitFile = project.createSourceFile("/emit.ts", `export const x = 1;`);
      const emitted = project.emitToMemory();
      const esmJs = emitted.getFiles().find(f => f.filePath === "/emit.js")!.text;
      const cjsJs = emitted.getFiles().find(f => f.filePath === "/ambiguous/main.js")!.text;
      expect(esmJs).to.contain("export const x = 1;");
      expect(cjsJs).to.contain("exports.x = 1;");
      expect(esmEmitFile.getEmitOutput().getOutputFiles()[0].getText()).to.contain("export const x = 1;");

      // explicit .mts/.cts extensions work under Bundler moduleResolution even when module differs
      const bundlerCjs = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: { module: ModuleKind.CommonJS, moduleResolution: ModuleResolutionKind.Bundler },
      });
      bundlerCjs.getFileSystem().writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      bundlerCjs.getFileSystem().writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      bundlerCjs.getFileSystem().writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);
      const mtsFile = bundlerCjs.createSourceFile("/main.mts", `export type { Value } from "example";`);
      assertMapsEqual([["Value", [`export type Value = "ESM";`]]], mtsFile.getExportedDeclarations());

      const bundlerEsm = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: { module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler },
      });
      bundlerEsm.getFileSystem().writeFileSync(
        "/node_modules/example/package.json",
        JSON.stringify({ exports: { ".": { import: "./import.d.mts", require: "./require.d.cts" } } }),
      );
      bundlerEsm.getFileSystem().writeFileSync("/node_modules/example/import.d.mts", `export type Value = "ESM";`);
      bundlerEsm.getFileSystem().writeFileSync("/node_modules/example/require.d.cts", `export type Value = "CJS";`);
      const ctsFile = bundlerEsm.createSourceFile("/main.cts", `export type { Value } from "example";`);
      assertMapsEqual([["Value", [`export type Value = "CJS";`]]], ctsFile.getExportedDeclarations());
    });

    it("should not re-read package.json from the file system during same-path AST manipulations", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { module: ModuleKind.NodeNext } });
      const fs = project.getFileSystem();
      fs.writeFileSync("/esm/package.json", JSON.stringify({ type: "module" }));
      const sourceFile = project.createSourceFile("/esm/main.ts", `export const a = 1;`);

      let packageJsonLookups = 0;
      const originalFileExistsSync = fs.fileExistsSync.bind(fs);
      const originalReadFileSync = fs.readFileSync.bind(fs);
      fs.fileExistsSync = filePath => {
        if (filePath.endsWith("package.json"))
          packageJsonLookups++;
        return originalFileExistsSync(filePath);
      };
      fs.readFileSync = (filePath, encoding) => {
        if (filePath.endsWith("package.json"))
          packageJsonLookups++;
        return originalReadFileSync(filePath, encoding);
      };

      sourceFile.addVariableStatement({ declarationKind: VariableDeclarationKind.Const, declarations: [{ name: "b", initializer: "2" }] });
      sourceFile.addImportDeclaration({ moduleSpecifier: "./other.js", namedImports: ["foo"] });
      expect(packageJsonLookups).to.equal(0);
    });

    it("should get the original declaration of one that's imported then exported", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import { Test } from "./Test"; export { Test };`);
      project.createSourceFile("Test.ts", `export class Test {}`);

      assertMapsEqual([
        ["Test", ["export class Test {}"]],
      ], mainSourceFile.getExportedDeclarations());
    });

    it("should get the original declaration of one that's imported on a different name then exported", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import { Test as NewTest } from "./Test"; export { NewTest };`);
      project.createSourceFile("Test.ts", `export class Test {}`);

      assertMapsEqual([
        ["NewTest", ["export class Test {}"]],
      ], mainSourceFile.getExportedDeclarations());
    });

    it("should get the namespace import identifier of one that's exported from an imported namespace export that doesn't import a namespace", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import * as ts from "./Test"; export { ts };`);
      project.createSourceFile("Test.ts", `export class Test {}`);

      assertMapsEqual([
        ["ts", ["export class Test {}"]],
      ], mainSourceFile.getExportedDeclarations());
    });

    it("should get the namespace import identifier of one that's exported from an imported namespace export that imports a namespace declaration", () => {
      // perhaps in the future this should return the namespace declarations
      const project = new Project({ useInMemoryFileSystem: true });
      const fileSystem = project.getFileSystem();
      fileSystem.writeFileSync(
        "/node_modules/@types/typescript/index.d.ts",
        `
declare namespace ts { const version: string; }
declare namespace ts { const version2: string; }
export = ts;`,
      );
      const mainSourceFile = project.createSourceFile("main.ts", `import * as ts from "typescript"; export { ts };`);

      assertMapsEqual([
        ["ts", [
          "declare namespace ts { const version: string; }",
          "declare namespace ts { const version2: string; }",
        ]],
      ], mainSourceFile.getExportedDeclarations());
    });

    it("should get the original declaration of one that's imported on a default import then exported", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import Test from "./Test"; export { Test };`);
      project.createSourceFile("Test.ts", `export default class Test {}`);

      assertMapsEqual([
        ["Test", ["export default class Test {}"]],
      ], mainSourceFile.getExportedDeclarations());
    });

    it("should follow a namespace export to the source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("foo.ts", `export const x: string;`);
      const mainSourceFile = project.createSourceFile("main.ts", `export * as foo from "./foo";`);

      assertMapsEqual([
        ["foo", ["export const x: string;"]],
      ], mainSourceFile.getExportedDeclarations());
    });

    function doTest(text: string, expected: [string, string[]][]) {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", text);

      assertMapsEqual(expected, mainSourceFile.getExportedDeclarations());
    }

    it("should get when there's only a default export using an export assignment", () => {
      doTest("class MainFileClass {}\nexport default MainFileClass;", [
        ["default", ["class MainFileClass {}"]],
      ]);
    });

    it("should get when the same declaration is exported twice as a named export and default export", () => {
      doTest("export class MainFileClass {}\nexport default MainFileClass;", [
        ["MainFileClass", ["export class MainFileClass {}"]],
        ["default", ["export class MainFileClass {}"]],
      ]);
    });

    it("should get when exporting a string literal as a default export", () => {
      doTest("export default 'test';", [
        ["default", ["'test'"]],
      ]);
    });

    it("should get when exporting a numeric literal as a default export", () => {
      doTest("export default 5;", [
        ["default", ["5"]],
      ]);
    });

    it("should get when exporting an object literal expression", () => {
      doTest("export default {};", [
        ["default", ["{}"]],
      ]);
    });

    it("should get when there's an interface and function with the same name", () => {
      doTest("export interface MyItem {}\nexport function MyItem() {}", [
        ["MyItem", ["export function MyItem() {}", "export interface MyItem {}"]],
      ]);
    });

    it("should not error for an empty file", () => {
      doTest("", []);
    });

    function doNamespaceTest(text: string, expected: [string, string[]][]) {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("file.d.ts", text);

      assertMapsEqual(expected, mainSourceFile.getModules()[0].getExportedDeclarations());
    }

    it("should get from namespace when there's a default export using an export assignment", () => {
      doNamespaceTest("declare module 'test' { class Test {} export default Test; }", [
        ["default", ["class Test {}"]],
      ]);
    });

    it("should not error for an empty namespace", () => {
      doNamespaceTest("namespace Test {}", []);
    });

    it("should not error for an empty ambient module", () => {
      doNamespaceTest("declare module 'test' {}", []);
    });
  });

  describe(nameof<ModuledNode>("getDefaultExportSymbol"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const defaultSymbol = sourceFile.getDefaultExportSymbol();
      expect(defaultSymbol?.getName()).to.equal(expectedName);
    }

    it("should return undefined when there's no default export", () => {
      doTest("", undefined);
    });

    it("should return the default export symbol when one exists", () => {
      doTest("export default class Identifier {}", "default");
    });

    it("should return the default export symbol when default exported on a separate statement", () => {
      doTest("class Identifier {}\nexport default Identifier;", "default");
    });

    it("should return the default export symbol for a module", () => {
      doTest("class Identifier {}\nexport default Identifier;", "default");
      const { sourceFile } = getInfoFromText("declare module 'test' { class Identifier {}\nexport default Identifier; }", { isDefinitionFile: true });
      const defaultSymbol = sourceFile.getModules()[0].getDefaultExportSymbol();
      expect(defaultSymbol!.getName()).to.equal("default");
    });
  });

  describe(nameof<ModuledNode>("getDefaultExportSymbolOrThrow"), () => {
    function doTest(text: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      if (expectedName == null)
        expect(() => sourceFile.getDefaultExportSymbolOrThrow()).to.throw();
      else
        expect(sourceFile.getDefaultExportSymbolOrThrow().getName()).to.equal(expectedName);
    }

    it("should throw when there's no default export", () => {
      doTest("", undefined);
    });

    it("should return the default export symbol when one exists", () => {
      doTest("export default class Identifier {}", "default");
    });
  });

  describe(nameof<SourceFile>("removeDefaultExport"), () => {
    function doTest(text: string, expected: string) {
      const { sourceFile } = getInfoFromText(text);
      sourceFile.removeDefaultExport();
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should do nothing when there's no default export", () => {
      doTest("", "");
    });

    it("should remove the default export symbol when one exists", () => {
      doTest("export default class Identifier {}", "class Identifier {}");
    });

    it("should remove the default export symbol when default exported on a separate statement", () => {
      doTest("namespace Identifier {}\nclass Identifier {}\nexport default Identifier;\n", "namespace Identifier {}\nclass Identifier {}\n");
    });

    function doNamespaceTest(text: string, expected: string) {
      const { sourceFile } = getInfoFromText(text, { isDefinitionFile: true });
      sourceFile.getModules()[0].removeDefaultExport();
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should remove the default export symbol from an ambient module", () => {
      doNamespaceTest(
        "declare module 'test' {\n    namespace Identifier {}\n    class Identifier {}\n    export default Identifier;\n}",
        "declare module 'test' {\n    namespace Identifier {}\n    class Identifier {}\n}",
      );
    });
  });
});
