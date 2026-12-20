import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { Identifier, ImportDeclaration, ImportSpecifier, JSDocImportTag, QuoteKind, StringLiteral } from "../../../../compiler";
import { ExtendedParser } from "../../../../compiler/ast/utils";
import { ManipulationError } from "../../../../manipulation";
import { ImportSpecifierStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, OptionalTrivia } from "../../testHelpers";

describe("ImportSpecifier", () => {
  describe(nameof<ImportSpecifier>("setName"), () => {
    it("should only change what's imported", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>("import {name} from './file'; const t = name;");
      const namedImport = firstChild.getNamedImports()[0];
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}\nexport class newName {}");
      namedImport.setName("newName");
      expect(sourceFile.getText()).to.equal("import {newName} from './file'; const t = name;");
      expect(otherSourceFile.getText()).to.equal("export class name {}\nexport class newName {}");
      namedImport.setAlias("newName");
      namedImport.setName("new-Name");
      expect(sourceFile.getText()).to.equal("import {\"new-Name\" as newName} from './file'; const t = name;");
      expect(namedImport.getName()).to.equal("new-Name");
      namedImport.setName("newName");
      expect(sourceFile.getText()).to.equal("import {newName as newName} from './file'; const t = name;");
    });

    it("should set only the identifier when an alias already exists", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>("import {name as alias} from './file'; const t = alias;");
      const namedImport = firstChild.getNamedImports()[0];
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}\nexport class newName {}");
      namedImport.setName("newName");
      expect(sourceFile.getText()).to.equal("import {newName as alias} from './file'; const t = alias;");
      expect(otherSourceFile.getText()).to.equal("export class name {}\nexport class newName {}");
    });

    it("should allow keywords unquoted and quote invalid names respecting quoteKind", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>("import { name as alias } from './file';");
      const namedImport = firstChild.getNamedImports()[0];
      namedImport.setName("default");
      expect(sourceFile.getText()).to.equal("import { default as alias } from './file';");
      namedImport.setName("123");
      expect(sourceFile.getText()).to.equal(`import { "123" as alias } from './file';`);
      namedImport.setName("#foo");
      expect(sourceFile.getText()).to.equal(`import { "#foo" as alias } from './file';`);
      namedImport.setName("[x]");
      expect(sourceFile.getText()).to.equal(`import { "[x]" as alias } from './file';`);
      namedImport.setName(`"a-b"`);
      expect(sourceFile.getText()).to.equal(`import { "a-b" as alias } from './file';`);

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      namedImport.setName("c-d");
      expect(sourceFile.getText()).to.equal(`import { 'c-d' as alias } from './file';`);
    });
  });

  describe(nameof<ImportSpecifier>("getNameNode"), () => {
    function doTest(text: string, name: string) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      const namedImport = firstChild.getNamedImports()[0];
      expect(namedImport.getNameNode().getText()).to.equal(name);
    }

    it("should get the name when there is no alias", () => {
      doTest(`import {name} from "./test";`, "name");
    });

    it("should get the name when there is an alias", () => {
      doTest(`import {name as alias} from "./test";`, "name");
    });

    it("should get the identifier when it's a default keyword", () => {
      doTest(`import {default as alias} from "./test";`, "default");
    });

    it("should have the expected return type", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {name} from "./test";`);
      const nameNode = firstChild.getNamedImports()[0].getNameNode();
      assert<IsExact<typeof nameNode, Identifier | StringLiteral>>(true);
    });
  });

  describe(nameof<ImportSpecifier>("getName"), () => {
    function doTest(text: string, name: string) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      const namedImport = firstChild.getNamedImports()[0];
      expect(namedImport.getName()).to.equal(name);
    }

    it("should get the name", () => {
      doTest(`import {name} from "./test";`, "name");
    });

    it("should get the literal text when the name is a string literal", () => {
      doTest(`import {"my-name" as alias} from "./test";`, "my-name");
    });
  });

  describe(nameof<ImportSpecifier>("renameAlias"), () => {
    function doTest(text: string, alias: string, expected: string) {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const namedImport = firstChild.getNamedImports()[0];
      namedImport.renameAlias(alias);
      expect(sourceFile.getText()).to.equal(expected);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should be set when there is no alias", () => {
      doTest("import {name} from './file';", "alias", "import {name as alias} from './file';");
    });

    it("should be set and rename anything in the current file to the alias", () => {
      doTest("import {name} from './file'; const t = name;", "alias", "import {name as alias} from './file'; const t = alias;");
    });

    it("should rename when there is an alias", () => {
      doTest("import {name as alias} from './file'; const t = alias;", "newAlias", "import {name as newAlias} from './file'; const t = newAlias;");
    });

    it("should be remove and update the usages when specifying an empty string", () => {
      doTest("import {name as alias} from './file'; const t = alias;", "", "import {name} from './file'; const t = name;");
    });
  });

  describe(nameof<ImportSpecifier>("setAlias"), () => {
    function doTest(text: string, alias: string, expected: string) {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const namedImport = firstChild.getNamedImports()[0];
      namedImport.setAlias(alias);
      expect(sourceFile.getText()).to.equal(expected);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should be set when there is no alias", () => {
      doTest("import {name} from './file';", "alias", "import {name as alias} from './file';");
    });

    it("should be set and not rename anything in the current file to the alias", () => {
      doTest("import {name} from './file'; const t = name;", "alias", "import {name as alias} from './file'; const t = name;");
    });

    it("should not rename when there is an alias", () => {
      doTest("import {name as alias} from './file'; const t = alias;", "newAlias", "import {name as newAlias} from './file'; const t = alias;");
    });

    it("should be remove and not update the usages when specifying an empty string", () => {
      doTest("import {name as alias} from './file'; const t = alias;", "", "import {name} from './file'; const t = alias;");
    });

    it("should not quote import aliases into string literals", () => {
      for (const code of ["import { name } from './file';", "import { name as alias } from './file';"]) {
        const { firstChild } = getInfoFromText<ImportDeclaration>(code);
        expect(() => firstChild.getNamedImports()[0].setAlias("a-b"))
          .to.throw(ManipulationError, `Text: "import { name as a-b } from './file';"`);
      }
    });
  });

  describe(nameof<ImportSpecifier>("removeAlias"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const namedImport = firstChild.getNamedImports()[0];
      namedImport.removeAlias();
      expect(sourceFile.getText()).to.equal(expected);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should do nothing when there is no alias", () => {
      doTest("import {name} from './file';", "import {name} from './file';");
    });

    it("should be remove and not rename when there is an alias", () => {
      doTest("import {name as alias} from './file'; const t = alias;", "import {name} from './file'; const t = alias;");
    });
  });

  describe(nameof<ImportSpecifier>("removeAliasWithRename"), () => {
    function doTest(text: string, expected: string) {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      const namedImport = firstChild.getNamedImports()[0];
      namedImport.removeAliasWithRename();
      expect(sourceFile.getText()).to.equal(expected);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should do nothing when there is no alias", () => {
      doTest("import {name} from './file';", "import {name} from './file';");
    });

    it("should be remove and update the current file when there is an alias", () => {
      doTest("import {name as alias} from './file'; const t = alias;", "import {name} from './file'; const t = name;");
    });
  });

  describe(nameof<ImportSpecifier>("getAlias"), () => {
    function doTest(text: string, expected: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      const namedImport = firstChild.getNamedImports()[0];
      const alias = namedImport.getAlias();
      assert<IsExact<typeof alias, string | undefined>>(true);
      expect(alias).to.equal(expected);
    }

    it("should be undefined when there is no alias", () => {
      doTest(`import {name} from "./test";`, undefined);
    });

    it("should get the alias when there is an alias", () => {
      doTest(`import {name as alias} from "./test";`, "alias");
    });

    it("should get the alias when name is a string literal", () => {
      doTest(`import {"a-b" as alias} from "./test";`, "alias");
    });
  });

  describe(nameof<ImportSpecifier>("getAliasOrThrow"), () => {
    it("should get the alias when it exists", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {name as alias} from "./test";`);
      const alias = firstChild.getNamedImports()[0].getAliasOrThrow();
      assert<IsExact<typeof alias, string>>(true);
      expect(alias).to.equal("alias");
    });

    it("should throw when there is no alias", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {name} from "./test";`);
      const namedImport = firstChild.getNamedImports()[0];
      expect(() => namedImport.getAliasOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find an alias.");
      expect(() => namedImport.getAliasOrThrow("Custom message")).to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => namedImport.getAliasOrThrow(() => "Lazy message")).to.throw(errors.InvalidOperationError, "Lazy message");
    });
  });

  describe(nameof<ImportSpecifier>("getAliasNode"), () => {
    function doTest(text: string, alias: string | undefined) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      const namedImport = firstChild.getNamedImports()[0];
      expect(namedImport.getAliasNode()?.getText()).to.equal(alias);
    }

    it("should be undefined there is no alias", () => {
      doTest(`import {name} from "./test";`, undefined);
    });

    it("should get the alias when there is an alias", () => {
      doTest(`import {name as alias} from "./test";`, "alias");
    });

    it("should get the alias when there is a default keyword", () => {
      doTest(`import {default as alias} from "./test";`, "alias");
    });

    it("should return Identifier | undefined", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {name as alias} from "./test";`);
      const namedImport = firstChild.getNamedImports()[0];
      const aliasNode = namedImport.getAliasNode();
      assert<IsExact<typeof aliasNode, Identifier | undefined>>(true);
      const chained = namedImport.setName("name").setAlias("alias").setIsTypeOnly(false);
      assert<IsExact<typeof chained, ImportSpecifier>>(true);
    });
  });

  describe(nameof<ImportSpecifier>("getAliasNodeOrThrow"), () => {
    it("should get the alias node when it exists", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {name as alias} from "./test";`);
      const aliasNode = firstChild.getNamedImports()[0].getAliasNodeOrThrow();
      assert<IsExact<typeof aliasNode, Identifier>>(true);
      expect(aliasNode.getText()).to.equal("alias");
    });

    it("should throw when there is no alias", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {name} from "./test";`);
      const namedImport = firstChild.getNamedImports()[0];
      expect(() => namedImport.getAliasNodeOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find an alias node.");
      expect(() => namedImport.getAliasNodeOrThrow("Custom message")).to.throw(errors.InvalidOperationError, "Custom message");
      expect(() => namedImport.getAliasNodeOrThrow(() => "Lazy message")).to.throw(errors.InvalidOperationError, "Lazy message");
    });
  });

  describe(nameof<ImportSpecifier>("getImportDeclaration"), () => {
    it("should get the parent import declaration", () => {
      const { firstChild } = getInfoFromText<ImportDeclaration>(`import {name} from "./test";`);
      const namedImport = firstChild.getNamedImports()[0];
      expect(namedImport.getImportDeclaration()).to.equal(firstChild);
    });
  });

  describe(nameof<ImportSpecifier>("setIsTypeOnly"), () => {
    it("should set if type only", () => {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>("import { name } from './file';");
      const namedImport = firstChild.getNamedImports()[0];
      expect(namedImport.isTypeOnly()).to.be.false;
      namedImport.setIsTypeOnly(true);
      expect(namedImport.isTypeOnly()).to.be.true;
      expect(sourceFile.getText()).to.equal("import { type name } from './file';");
      namedImport.setIsTypeOnly(true);
      expect(sourceFile.getText()).to.equal("import { type name } from './file';");
      namedImport.setIsTypeOnly(false);
      expect(sourceFile.getText()).to.equal("import { name } from './file';");
      namedImport.setIsTypeOnly(false);
      expect(sourceFile.getText()).to.equal("import { name } from './file';");
    });
  });

  describe(nameof<ImportSpecifier>("remove"), () => {
    function doTest(text: string, nameToRemove: string, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const importSpecifier = sourceFile.getImportDeclarations()[0].getNamedImports().find(i => i.getNameNode().getText() === nameToRemove)!;
      importSpecifier.remove();
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should remove the named import when it's the first one", () => {
      doTest(`import {Name1, Name2} from "module-name";`, "Name1", `import {Name2} from "module-name";`);
    });

    it("should remove the named import when it's in the middle", () => {
      doTest(`import {Name1, Name2, Name3} from "module-name";`, "Name2", `import {Name1, Name3} from "module-name";`);
    });

    it("should remove the named import when it's the last one", () => {
      doTest(`import {Name1, Name2} from "module-name";`, "Name2", `import {Name1} from "module-name";`);
    });

    it("should remove the named imports when only one exist", () => {
      doTest(`import {Name1} from "module-name";`, "Name1", `import {} from "module-name";`);
    });

    it("should remove the named imports when only one exists and a default import exist", () => {
      doTest(`import defaultExport, {Name1} from "module-name";`, "Name1", `import defaultExport from "module-name";`);
    });

    describe("in JSDocImportTag", () => {
      function doJsDocTest(text: string, nameToRemove: string, expectedText: string, filePath = "test.js") {
        const { sourceFile } = getInfoFromText(text, { filePath });
        const tag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);
        const importSpecifier = tag.getNamedImports().find(i => i.getNameNode().getText() === nameToRemove)!;
        importSpecifier.remove();
        expect(importSpecifier.wasForgotten()).to.be.true;
        expect(tag.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(expectedText);
      }

      it("should remove the first named import", () => {
        doJsDocTest(`/** @import { Name1, Name2 } from "./mod" */\nlet x;`, "Name1", `/** @import { Name2 } from "./mod" */\nlet x;`);
      });

      it("should remove a middle named import", () => {
        doJsDocTest(`/** @import { Name1, Name2, Name3 } from "./mod" */\nlet x;`, "Name2", `/** @import { Name1, Name3 } from "./mod" */\nlet x;`);
      });

      it("should remove the last named import", () => {
        doJsDocTest(`/** @import { Name1, Name2 } from "./mod" */\nlet x;`, "Name2", `/** @import { Name1 } from "./mod" */\nlet x;`);
      });

      it("should leave empty braces when removing the only named import", () => {
        doJsDocTest(`/** @import {Name1} from "./mod" */\nlet x;`, "Name1", `/** @import {} from "./mod" */\nlet x;`);
        doJsDocTest(`/** @import { Name1 } from "./mod" */\nlet x;`, "Name1", `/** @import { } from "./mod" */\nlet x;`);
      });

      it("should remove the named imports block when only one exists and a default import exists", () => {
        doJsDocTest(`/** @import defaultExport, { Name1 } from "./mod" */\nlet x;`, "Name1", `/** @import defaultExport from "./mod" */\nlet x;`);
      });

      it("should remove multiple named imports down to the default import", () => {
        const { sourceFile } = getInfoFromText(`/** @import defaultExport, { Name1, Name2 } from "./mod" */\nlet x;`, { filePath: "test.js" });
        const tag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);
        tag.getNamedImports()[0].remove();
        expect(sourceFile.getFullText()).to.equal(`/** @import defaultExport, { Name2 } from "./mod" */\nlet x;`);
        tag.getNamedImports()[0].remove();
        expect(sourceFile.getFullText()).to.equal(`/** @import defaultExport from "./mod" */\nlet x;`);
      });

      it("should remove a named import inside a multiline JSDoc import tag", () => {
        doJsDocTest(
          `/**\n * @import {\n *   Name1,\n *   Name2\n * } from "./mod"\n */\nlet x;`,
          "Name1",
          `/**\n * @import {\n *   Name2\n * } from "./mod"\n */\nlet x;`,
        );
      });

      it("should work inside a TypeScript file", () => {
        doJsDocTest(`/** @import { Name1, Name2 } from "./mod" */\nlet x;`, "Name1", `/** @import { Name2 } from "./mod" */\nlet x;`, "test.ts");
      });

      it("should remove the named imports block when a default import exists with a trailing comma", () => {
        doJsDocTest(`/** @import defaultExport, { Name1, } from "./mod" */\nlet x;`, "Name1", `/** @import defaultExport from "./mod" */\nlet x;`);
      });

      it("should remove the named imports block when a default import exists in a multiline JSDoc import tag", () => {
        doJsDocTest(
          `/**\n * @import defaultExport, {\n *   Name1\n * } from "./mod"\n */\nlet x;`,
          "Name1",
          `/**\n * @import defaultExport from "./mod"\n */\nlet x;`,
        );
      });

      it("should remove a specifier from a multi-specifier tag obtained via getJsDocs when host tokens are not parsed", () => {
        const { sourceFile } = getInfoFromText(`/** @import { Name1, Name2 } from "./mod" */\nlet x;`, { filePath: "test.js" });
        const stmt = sourceFile.getVariableStatements()[0];
        const tag = stmt.getJsDocs()[0].getTags()[0] as JSDocImportTag;
        expect(ExtendedParser.hasParsedTokens(stmt.compilerNode)).to.be.false;

        const spec = tag.getNamedImports()[0];
        spec.remove();

        expect(spec.wasForgotten()).to.be.true;
        expect(tag.wasForgotten()).to.be.false;
        expect(tag.getNamedImports().map(i => i.getName())).to.deep.equal(["Name2"]);
        expect(sourceFile.getFullText()).to.equal(`/** @import { Name2 } from "./mod" */\nlet x;`);
      });

      it("should remove a single named specifier alongside a default import obtained via getJsDocs when host tokens are not parsed", () => {
        const { sourceFile } = getInfoFromText(`/** @import defaultExport, { Name1 } from "./mod" */\nlet x;`, { filePath: "test.js" });
        const stmt = sourceFile.getVariableStatements()[0];
        const tag = stmt.getJsDocs()[0].getTags()[0] as JSDocImportTag;
        expect(ExtendedParser.hasParsedTokens(stmt.compilerNode)).to.be.false;

        const spec = tag.getNamedImports()[0];
        spec.remove();

        expect(spec.wasForgotten()).to.be.true;
        expect(tag.wasForgotten()).to.be.false;
        expect(tag.getNamedImports()).to.deep.equal([]);
        expect(sourceFile.getFullText()).to.equal(`/** @import defaultExport from "./mod" */\nlet x;`);
      });

      it("should remove a specifier from an EOF-only JSDoc import tag obtained via getImportStringLiterals", () => {
        const { sourceFile } = getInfoFromText(`/** @import { Name1, Name2 } from "./mod" */`, {
          filePath: "test.js",
          compilerOptions: { allowJs: true },
        });
        const tag = sourceFile.getImportStringLiterals()[0].getParentOrThrow() as JSDocImportTag;
        const spec = tag.getNamedImports()[0];
        spec.remove();

        expect(spec.wasForgotten()).to.be.true;
        expect(tag.wasForgotten()).to.be.false;
        expect(tag.getNamedImports().map(i => i.getName())).to.deep.equal(["Name2"]);
        expect(sourceFile.getFullText()).to.equal(`/** @import { Name2 } from "./mod" */`);
      });
    });
  });

  describe(nameof<ImportSpecifier>("set"), () => {
    function doTest(text: string, structure: Partial<ImportSpecifierStructure>, expectedText: string) {
      const { firstChild, sourceFile, project } = getInfoFromText<ImportDeclaration>(text);
      const otherSourceFile = project.createSourceFile("file.ts", "export class name {}");
      firstChild.getNamedImports()[0].set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(otherSourceFile.getText()).to.equal("export class name {}");
    }

    it("should not change anything when nothing is specified", () => {
      const code = `import { a as b } from './file'`;
      doTest(code, {}, code);
    });

    it("should not rename when adding an alias and changing the name", () => {
      doTest(`import { name } from './file'; const t = name;`, { name: "a", alias: "alias" }, `import { a as alias } from './file'; const t = name;`);
    });

    it("should not rename when adding an alias", () => {
      doTest(`import { name } from './file'; const t = name;`, { alias: "alias" }, `import { name as alias } from './file'; const t = name;`);
    });

    it("should not rename when removing an alias", () => {
      doTest(`import { name as alias } from './file'; const t = alias;`, { alias: undefined }, `import { name } from './file'; const t = alias;`);
    });

    it("should not rename when changing the alias and name", () => {
      doTest(
        `import { name as alias } from './file'; const t = alias;`,
        { name: "name2", alias: "alias2" },
        `import { name2 as alias2 } from './file'; const t = alias;`,
      );
    });

    it("should not rename when removing the alias and changing the name", () => {
      doTest(
        `import { name as alias } from './file'; const t = alias;`,
        { name: "name2", alias: undefined },
        `import { name2 } from './file'; const t = alias;`,
      );
    });

    it("should set if type only", () => {
      doTest(
        `import { name as alias } from './file';`,
        { isTypeOnly: true },
        `import { type name as alias } from './file';`,
      );
    });

    it("should set string literal and keyword names together with an alias", () => {
      doTest(
        `import { name } from './file';`,
        { name: "a-b", alias: "myAlias" },
        `import { "a-b" as myAlias } from './file';`,
      );
      doTest(
        `import { name } from './file';`,
        { name: "default", alias: "def" },
        `import { default as def } from './file';`,
      );
      doTest(
        `import { "a-b" as myAlias } from './file';`,
        { name: "name", alias: undefined },
        `import { name } from './file';`,
      );
    });

    it("should round-trip getStructure with string literal names without double-quoting", () => {
      const { firstChild, sourceFile } = getInfoFromText<ImportDeclaration>(`import { "a-b" as alias, x } from './file';`);
      const [first, second] = firstChild.getNamedImports();
      first.set(first.getStructure());
      expect(sourceFile.getFullText()).to.equal(`import { "a-b" as alias, x } from './file';`);

      second.set(first.getStructure());
      expect(sourceFile.getFullText()).to.equal(`import { "a-b" as alias, "a-b" as alias } from './file';`);
    });
  });

  describe(nameof<ImportSpecifier>("getStructure"), () => {
    function doTest(text: string, expectedStructure: OptionalTrivia<MakeRequired<ImportSpecifierStructure>>) {
      const { firstChild } = getInfoFromText<ImportDeclaration>(text);
      expect(firstChild.getNamedImports()[0].getStructure()).to.deep.equal(expectedStructure);
    }

    it("should get when has no alias", () => {
      doTest(`import { a } from 'foo'`, {
        kind: StructureKind.ImportSpecifier,
        name: "a",
        alias: undefined,
        isTypeOnly: false,
      });
    });

    it("should get when has an alias", () => {
      doTest(`import { a as alias } from 'foo'`, {
        kind: StructureKind.ImportSpecifier,
        name: "a",
        alias: "alias",
        isTypeOnly: false,
      });
    });

    it("should get when has type only", () => {
      doTest(`import { type a } from 'foo'`, {
        kind: StructureKind.ImportSpecifier,
        name: "a",
        alias: undefined,
        isTypeOnly: true,
      });
    });

    it("should get when name is a string literal", () => {
      doTest(`import { "a-b" as alias } from 'foo'`, {
        kind: StructureKind.ImportSpecifier,
        name: "a-b",
        alias: "alias",
        isTypeOnly: false,
      });
    });
  });
});
