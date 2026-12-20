import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ImportEqualsDeclaration, ModuleDeclaration, QuoteKind } from "../../../../compiler";
import { Project } from "../../../../Project";
import { ImportEqualsDeclarationStructure, StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

describe("ImportEqualsDeclaration", () => {
  describe(nameof<ImportEqualsDeclaration>("getName"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild } = getInfoFromText<ImportEqualsDeclaration>(text);
      expect(firstChild.getName()).to.equal(expected);
    }

    it("should get the name", () => {
      doTest("import test = Namespace.Test;", "test");
    });
  });

  describe(nameof<ImportEqualsDeclaration>("isTypeOnly"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ImportEqualsDeclaration>(text);
      expect(firstChild.isTypeOnly()).to.equal(expected);
    }

    it("should get when not", () => {
      doTest("import test = Namespace.Test;", false);
    });

    it("should get when is", () => {
      doTest("import type test = Namespace.Test;", true);
    });
  });

  describe(nameof<ImportEqualsDeclaration>("setIsTypeOnly"), () => {
    function doTest(text: string, value: boolean, expected: string) {
      const { firstChild } = getInfoFromText<ImportEqualsDeclaration>(text);
      firstChild.setIsTypeOnly(value);
      expect(firstChild.getText()).to.equal(expected);
    }

    it("should set when not", () => {
      doTest(
        "import test = Namespace.Test;",
        true,
        "import type test = Namespace.Test;",
      );
    });

    it("should set as not when is", () => {
      doTest(
        "import type test = Namespace.Test;",
        false,
        "import test = Namespace.Test;",
      );
    });

    it("should not change when equal", () => {
      doTest(
        "import type test = Namespace.Test;",
        true,
        "import type test = Namespace.Test;",
      );

      doTest(
        "import test = Namespace.Test;",
        false,
        "import test = Namespace.Test;",
      );
    });
  });

  describe(nameof<ImportEqualsDeclaration>("getModuleReference"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild } = getInfoFromText<ImportEqualsDeclaration>(text);
      expect(firstChild.getModuleReference().getText()).to.equal(expected);
    }

    it("should get the module reference when specifying an entity", () => {
      doTest("import test = Namespace.Test;", "Namespace.Test");
    });

    it("should get the module specifier when importing a require", () => {
      doTest(`import test = require("testing");`, `require("testing")`);
    });
  });

  describe(nameof<ImportEqualsDeclaration>("setModuleReference"), () => {
    function doTest(text: string, textOrWriterFunction: string | WriterFunction, expected: string, useSingleQuotes = false) {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportEqualsDeclaration>(text);
      if (useSingleQuotes)
        project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      const result = firstChild.setModuleReference(textOrWriterFunction);
      expect(result).to.equal(firstChild);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should set an entity name from an entity name", () => {
      doTest("import test = Namespace.Test;", "Other.Value", "import test = Other.Value;");
    });

    it("should set an external module reference from an entity name", () => {
      doTest("import test = Namespace.Test;", `require("./test")`, `import test = require("./test");`);
    });

    it("should set an entity name from an external module reference", () => {
      doTest(`import test = require("./test");`, "Namespace.Test", "import test = Namespace.Test;");
    });

    it("should set using a writer function with queued child indentation and quote settings", () => {
      doTest(
        "import test = Namespace.Test;",
        writer => writer.write("require(").quote("./test").write(")"),
        `import test = require('./test');`,
        true,
      );
      doTest(
        "import test = Namespace.Test;",
        writer => writer.writeLine("Other.").write("Value"),
        "import test = Other.\n    Value;",
      );
    });
  });

  describe(nameof<ImportEqualsDeclaration>("isExternalModuleReferenceRelative"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ImportEqualsDeclaration>(text);
      expect(firstChild.isExternalModuleReferenceRelative()).to.equal(expected);
    }

    it("should not be when specifying an entity", () => {
      doTest("import test = Namespace.Test;", false);
    });

    it("should be when using ./", () => {
      doTest("import test = require('./test');", true);
    });

    it("should be when using ../", () => {
      doTest("import test = require('../test');", true);
    });

    it("should not be when using /", () => {
      doTest("import test = require('/test');", false);
    });

    it("should not be when not", () => {
      doTest("import test = require('test');", false);
    });

    it("should not be when empty", () => {
      doTest("import test = require();", false);
    });

    it("should not be when a number for some reason", () => {
      doTest("import test = require(5);", false);
    });
  });

  describe(nameof<ImportEqualsDeclaration>("setExternalModuleReference"), () => {
    function doTest(text: string, externalModuleReference: string, expected: string) {
      const { firstChild } = getInfoFromText<ImportEqualsDeclaration>(text);
      firstChild.setExternalModuleReference(externalModuleReference);
      expect(firstChild.getText()).to.equal(expected);
    }

    it("should set the external module reference when currently a namespace", () => {
      doTest("import test = Namespace.Test;", "./test", `import test = require("./test");`);
    });

    it("should set the external module reference when currently a require with no text", () => {
      doTest("import test = require();", "./test", `import test = require("./test");`);
    });

    it("should set the external module reference when currently a require with other text", () => {
      doTest("import test = require('./test2');", "./test", `import test = require("./test");`);
    });

    it("should set the external module reference when specifying a source file", () => {
      const { firstChild, sourceFile } = getInfoFromText<ImportEqualsDeclaration>("import test = require('./test2');");
      firstChild.setExternalModuleReference(sourceFile.getDirectory().createSourceFile("test3.ts"));
      expect(firstChild.getText()).to.equal(`import test = require("./test3");`);
    });
  });

  describe(nameof<ImportEqualsDeclaration>("remove"), () => {
    function doTest(text: string, index: number, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      (sourceFile.getStatements()[index] as ImportEqualsDeclaration).remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the import equals declaration", () => {
      doTest("import test = Namespace.Test;", 0, "");
    });

    it("should preserve a following blank line when removing the last import equals declaration before a statement", () => {
      doTest("import a = require('./a');\nimport b = require('./b');\n\nconst x = 1;\n", 1, "import a = require('./a');\n\nconst x = 1;\n");
    });
  });

  describe(nameof<ImportEqualsDeclaration>("getExternalModuleReferenceSourceFile"), () => {
    it("should get the referenced source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import test = require('./class');`);
      const classSourceFile = project.createSourceFile("class.ts", `export class Class {}`);

      expect(mainSourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportEqualsDeclaration).getExternalModuleReferenceSourceFile())
        .to.equal(classSourceFile);
    });

    it("should return undefined when the referenced file doesn't exist", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import test = require('./class');`);

      expect(mainSourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportEqualsDeclaration).getExternalModuleReferenceSourceFile()).to.be.undefined;
    });

    it("should return undefined when doesn't have an external module reference", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import test = Namespace.Test);`);

      expect(mainSourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportEqualsDeclaration).getExternalModuleReferenceSourceFile()).to.be.undefined;
    });
  });

  describe(nameof<ImportEqualsDeclaration>("getExternalModuleReferenceSourceFileOrThrow"), () => {
    it("should get the referenced source file", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import test = require('./class');`);
      const classSourceFile = project.createSourceFile("class.ts", `export class Class {}`);

      expect(mainSourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportEqualsDeclaration).getExternalModuleReferenceSourceFileOrThrow())
        .to.equal(classSourceFile);
    });

    it("should throw when doesn't have an external module reference", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const mainSourceFile = project.createSourceFile("main.ts", `import test = Namespace.Test;`);

      expect(() => mainSourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportEqualsDeclaration).getExternalModuleReferenceSourceFileOrThrow())
        .to.throw();
    });
  });

  describe(nameof<ImportEqualsDeclaration>("hasExportKeyword"), () => {
    function doTest(text: string, expected: boolean) {
      const { firstChild } = getInfoFromText<ImportEqualsDeclaration>(text);
      expect(firstChild.hasExportKeyword()).to.equal(expected);
    }

    it("should get if has export keyword", () => {
      doTest("import test = Namespace.Test;", false);
      doTest("export import test = Namespace.Test;", true);
    });
  });

  describe(nameof<ImportEqualsDeclaration>("setIsExported"), () => {
    function doTest(text: string, value: boolean, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportEqualsDeclaration>(text);
      firstChild.setIsExported(value);
      expect(sourceFile.getText()).to.equal(expected);
    }

    it("should add and remove", () => {
      doTest("import test = Namespace.Test;", true, "export import test = Namespace.Test;");
      doTest("export import test = Namespace.Test;", false, "import test = Namespace.Test;");
    });
  });

  describe(nameof<ImportEqualsDeclaration>("set"), () => {
    function doTest(text: string, structure: Partial<ImportEqualsDeclarationStructure>, expected: string) {
      const { firstChild, sourceFile } = getInfoFromText<ImportEqualsDeclaration>(text);
      const result = firstChild.set(structure);
      expect(result).to.equal(firstChild);
      expect(sourceFile.getFullText()).to.equal(expected);
    }

    it("should do nothing when empty", () => {
      doTest("import test = Namespace.Test;", {}, "import test = Namespace.Test;");
    });

    it("should set everything when specified", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<ImportEqualsDeclarationStructure>> = {
        docs: [{ description: "Test" }],
        isExported: true,
        isDefaultExport: false,
        isTypeOnly: true,
        name: "other",
        moduleReference: `require("./other")`,
      };
      doTest("import test = Namespace.Test;", structure, `/** Test */\nexport import type other = require("./other");`);
    });

    it("should clear modifiers and docs when set to false or empty", () => {
      doTest(
        `/** Test */\nexport import type other = require("./other");`,
        {
          docs: [],
          isExported: false,
          isTypeOnly: false,
          name: "test",
          moduleReference: writer => writer.write("Namespace.Test"),
        },
        "import test = Namespace.Test;",
      );
    });

    it("should add and remove a separate default export statement when toggling isDefaultExport", () => {
      const { firstChild, sourceFile } = getInfoFromText<ImportEqualsDeclaration>("import test = Namespace.Test;");
      firstChild.set({ name: "renamed", isDefaultExport: true, isTypeOnly: true, moduleReference: "Other.Ref" });
      expect(sourceFile.getFullText()).to.equal("import type renamed = Other.Ref;\n\nexport default renamed;");
      expect(firstChild.isDefaultExport()).to.equal(true);

      // setting isDefaultExport: true again should be idempotent
      firstChild.set({ isDefaultExport: true });
      expect(sourceFile.getFullText()).to.equal("import type renamed = Other.Ref;\n\nexport default renamed;");

      firstChild.set({ isDefaultExport: false });
      expect(sourceFile.getFullText()).to.equal("import type renamed = Other.Ref;");
      expect(firstChild.isDefaultExport()).to.equal(false);
    });
  });

  describe(nameof<ImportEqualsDeclaration>("getStructure"), () => {
    function doTest(text: string, expected: OptionalTrivia<MakeRequired<ImportEqualsDeclarationStructure>>) {
      const structure = getInfoFromText<ImportEqualsDeclaration>(text).firstChild.getStructure();
      expect(structure).to.deep.equal(expected);
    }

    it("should get structure for an entity name reference", () => {
      doTest("import test = Namespace.Test;", {
        kind: StructureKind.ImportEquals,
        docs: [],
        isExported: false,
        isDefaultExport: false,
        isTypeOnly: false,
        name: "test",
        moduleReference: "Namespace.Test",
      });
    });

    it("should get structure for an exported type-only external module reference with docs", () => {
      doTest(`/** Test */\nexport import type test = require("./test");`, {
        kind: StructureKind.ImportEquals,
        docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
        isExported: true,
        isDefaultExport: false,
        isTypeOnly: true,
        name: "test",
        moduleReference: `require("./test")`,
      });
    });

    it("should trim leading indentation for multiline module references inside a namespace", () => {
      const code = "namespace N {\n    import test = Namespace.\n        Test;\n}\n";
      const { firstChild, sourceFile } = getInfoFromText<ModuleDeclaration>(code);
      const importEquals = firstChild.getImportEqualsDeclarations()[0];
      expect(importEquals.getStructure()).to.deep.equal({
        kind: StructureKind.ImportEquals,
        docs: [],
        isExported: false,
        isDefaultExport: false,
        isTypeOnly: false,
        name: "test",
        moduleReference: "Namespace.\nTest",
      });

      sourceFile.set(sourceFile.getStructure());
      expect(sourceFile.getFullText()).to.equal(code);
    });

    it("should report isDefaultExport false and round-trip with a separate default export statement", () => {
      const code = "import test = Namespace.Test;\nexport default test;\n";
      const { firstChild, sourceFile } = getInfoFromText<ImportEqualsDeclaration>(code);
      expect(firstChild.isDefaultExport()).to.equal(true);
      expect(firstChild.getStructure()).to.deep.equal({
        kind: StructureKind.ImportEquals,
        docs: [],
        isExported: false,
        isDefaultExport: false,
        isTypeOnly: false,
        name: "test",
        moduleReference: "Namespace.Test",
      });

      const fileStructure = sourceFile.getStructure();
      expect(fileStructure).to.deep.equal({
        kind: StructureKind.SourceFile,
        statements: [
          {
            kind: StructureKind.ImportEquals,
            docs: [],
            isExported: false,
            isDefaultExport: false,
            isTypeOnly: false,
            name: "test",
            moduleReference: "Namespace.Test",
          },
          {
            kind: StructureKind.ExportAssignment,
            docs: [],
            isExportEquals: false,
            expression: "test",
          },
        ],
      });

      sourceFile.set(fileStructure);
      expect(sourceFile.getFullText()).to.equal(code);
    });
  });
});
