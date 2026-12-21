import { errors, InMemoryFileSystemHost, ModuleKind, ModuleResolutionKind, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { Identifier, ImportAttributes, ImportClause, ImportSpecifier, JSDocImportTag, StringLiteral } from "../../../../compiler";
import { ExtendedParser } from "../../../../compiler/ast/utils";
import { Project } from "../../../../Project";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocImportTag", () => {
  function getInfo(text: string, filePath = "test.js") {
    return getInfoFromTextWithDescendant<JSDocImportTag>(text, SyntaxKind.JSDocImportTag, { filePath });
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

  describe(nameof<JSDocImportTag>("getDefaultImport"), () => {
    it("should get the default import when present", () => {
      const { descendant } = getInfo(`/** @import Foo from "./mod" */\nlet x;`);
      const defaultImport = descendant.getDefaultImport();
      expect(defaultImport).to.be.instanceOf(Identifier);
      expect(defaultImport!.getText()).to.equal("Foo");
      expect(descendant.getDefaultImportOrThrow()).to.equal(defaultImport);
    });

    it("should get the default import when combined with named imports", () => {
      const { descendant } = getInfo(`/** @import Foo, { Bar } from "./mod" */\nlet x;`, "test.ts");
      expect(descendant.getDefaultImportOrThrow().getText()).to.equal("Foo");
    });

    it("should return undefined when no default import exists", () => {
      const { descendant } = getInfo(`/** @import { Bar } from "./mod" */\nlet x;`);
      expect(descendant.getDefaultImport()).to.be.undefined;
      expect(() => descendant.getDefaultImportOrThrow()).to.throw();
    });

    it("should return undefined when no import clause exists", () => {
      const { descendant } = getInfo(`/** @import */\nlet x;`);
      expect(descendant.getDefaultImport()).to.be.undefined;
      expect(() => descendant.getDefaultImportOrThrow("custom")).to.throw("custom");
    });
  });

  describe(nameof<JSDocImportTag>("getNamespaceImport"), () => {
    it("should get the namespace import when present", () => {
      const { descendant } = getInfo(`/** @import * as ns from "./mod" */\nlet x;`);
      const nsImport = descendant.getNamespaceImport();
      expect(nsImport).to.be.instanceOf(Identifier);
      expect(nsImport!.getText()).to.equal("ns");
      expect(descendant.getNamespaceImportOrThrow()).to.equal(nsImport);
    });

    it("should return undefined when no namespace import exists", () => {
      const { descendant } = getInfo(`/** @import Foo, { Bar } from "./mod" */\nlet x;`);
      expect(descendant.getNamespaceImport()).to.be.undefined;
      expect(() => descendant.getNamespaceImportOrThrow()).to.throw();
    });

    it("should return undefined when no import clause exists", () => {
      const { descendant } = getInfo(`/** @import */\nlet x;`);
      expect(descendant.getNamespaceImport()).to.be.undefined;
      expect(() => descendant.getNamespaceImportOrThrow("custom")).to.throw("custom");
    });
  });

  describe(nameof<JSDocImportTag>("getNamedImports"), () => {
    it("should get the named imports", () => {
      const { descendant } = getInfo(`/** @import Foo, { Bar, Baz as Qux } from "./mod" */\nlet x;`);
      const namedImports = descendant.getNamedImports();
      expect(namedImports.length).to.equal(2);
      expect(namedImports[0]).to.be.instanceOf(ImportSpecifier);
      expect(namedImports.map(i => [i.getName(), i.getAliasNode()?.getText()])).to.deep.equal([
        ["Bar", undefined],
        ["Baz", "Qux"],
      ]);
    });

    it("should return an empty array when there are no named imports", () => {
      expect(getInfo(`/** @import Foo from "./mod" */\nlet x;`).descendant.getNamedImports()).to.deep.equal([]);
      expect(getInfo(`/** @import * as ns from "./mod" */\nlet x;`).descendant.getNamedImports()).to.deep.equal([]);
      expect(getInfo(`/** @import {} from "./mod" */\nlet x;`).descendant.getNamedImports()).to.deep.equal([]);
      expect(getInfo(`/** @import */\nlet x;`).descendant.getNamedImports()).to.deep.equal([]);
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

  describe(nameof<JSDocImportTag>("setModuleSpecifier"), () => {
    it("should set the module specifier from a string while preserving quotes", () => {
      const { descendant, sourceFile } = getInfo(`/** @import { Foo } from './old' */\nlet x;`);
      const result = descendant.setModuleSpecifier("./new");
      expect(result).to.equal(descendant);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(`/** @import { Foo } from './new' */\nlet x;`);
      expect(descendant.getModuleSpecifierValue()).to.equal("./new");
    });

    it("should set the module specifier from a source file", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const target = project.createSourceFile("/dir2/bar.ts", "export interface Foo {}");
      const sourceFile = project.createSourceFile("/dir1/test.js", `/** @import { Foo } from "./old" */\nlet x;`);
      const tag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);

      tag.setModuleSpecifier(target);
      expect(sourceFile.getFullText()).to.equal(`/** @import { Foo } from "../dir2/bar" */\nlet x;`);
      expect(tag.getModuleSpecifierSourceFile()).to.equal(target);
    });

    it("should set the module specifier from a source file with NodeNext extensions", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: { allowJs: true, module: ModuleKind.NodeNext, moduleResolution: ModuleResolutionKind.NodeNext },
        skipLoadingLibFiles: true,
      });
      project.getFileSystem().writeFileSync("/package.json", `{ "type": "module" }`);
      const target = project.createSourceFile("/dir2/bar.mts", "export interface Foo {}");
      const sourceFile = project.createSourceFile("/dir1/test.js", `/** @import { Foo } from "./old.js" */\nexport const x = 1;`);
      const tag = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);

      tag.setModuleSpecifier(target);
      expect(sourceFile.getFullText()).to.equal(`/** @import { Foo } from "../dir2/bar.mjs" */\nexport const x = 1;`);
    });

    it("should set the module specifier in a TypeScript file", () => {
      const { descendant, sourceFile } = getInfo(`/** @import { Foo } from "./old" */\nlet x;`, "test.ts");
      descendant.setModuleSpecifier("./updated");
      expect(sourceFile.getFullText()).to.equal(`/** @import { Foo } from "./updated" */\nlet x;`);
    });

    it("should update consecutive module specifiers of different lengths when host tokens are not parsed", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const shortTarget = project.createSourceFile("/a.ts", "export interface Foo {}");
      const longTarget = project.createSourceFile("/very-long-module-name.ts", "export interface Foo {}");
      const sourceFile = project.createSourceFile("/main.js", `/** @import { Foo } from "./a" */\nconst x = 1;`);
      const stmt = sourceFile.getVariableStatements()[0];
      const tag = stmt.getJsDocs()[0].getTags()[0] as JSDocImportTag;
      expect(ExtendedParser.hasParsedTokens(stmt.compilerNode)).to.be.false;

      tag.setModuleSpecifier("./very-long-module-name");
      expect(tag.wasForgotten()).to.be.false;
      expect(tag.getModuleSpecifierValue()).to.equal("./very-long-module-name");
      expect(tag.getText()).to.equal(`@import { Foo } from "./very-long-module-name"`);
      expect(sourceFile.getFullText()).to.equal(`/** @import { Foo } from "./very-long-module-name" */\nconst x = 1;`);
      expect(sourceFile.getReferencedSourceFiles()).to.deep.equal([longTarget]);
      expect(longTarget.getReferencingSourceFiles()).to.deep.equal([sourceFile]);
      expect(shortTarget.getReferencingSourceFiles()).to.deep.equal([]);

      tag.setModuleSpecifier("./a");
      expect(tag.wasForgotten()).to.be.false;
      expect(tag.getModuleSpecifierValue()).to.equal("./a");
      expect(tag.getText()).to.equal(`@import { Foo } from "./a"`);
      expect(sourceFile.getFullText()).to.equal(`/** @import { Foo } from "./a" */\nconst x = 1;`);
      expect(sourceFile.getReferencedSourceFiles()).to.deep.equal([shortTarget]);
      expect(shortTarget.getReferencingSourceFiles()).to.deep.equal([sourceFile]);
      expect(longTarget.getReferencingSourceFiles()).to.deep.equal([]);
    });
  });

  describe(nameof<JSDocImportTag>("isModuleSpecifierRelative"), () => {
    function doTest(text: string, expected: boolean) {
      const { descendant } = getInfo(text);
      expect(descendant.isModuleSpecifierRelative()).to.equal(expected);
    }

    it("should return true when starting with ./", () => {
      doTest(`/** @import { Foo } from "./mod" */\nlet x;`, true);
    });

    it("should return true when starting with ../", () => {
      doTest(`/** @import { Foo } from "../mod" */\nlet x;`, true);
    });

    it("should return false when starting with /", () => {
      doTest(`/** @import { Foo } from "/mod" */\nlet x;`, false);
    });

    it("should return false for a bare specifier", () => {
      doTest(`/** @import { Foo } from "pkg/mod" */\nlet x;`, false);
    });
  });

  describe(nameof<JSDocImportTag>("getModuleSpecifierSourceFile"), () => {
    it("should get the referenced TypeScript source file from a JS file", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const target = project.createSourceFile("/bar.ts", "export interface Foo {}");
      const main = project.createSourceFile("/main.js", `/** @import { Foo } from "./bar" */\nlet x;`);
      const tag = main.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);

      expect(tag.getModuleSpecifierSourceFile()).to.equal(target);
      expect(tag.getModuleSpecifierSourceFileOrThrow()).to.equal(target);
    });

    it("should get the referenced JS source file and index file", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const jsTarget = project.createSourceFile("/util.js", "export const a = 1;");
      const indexTarget = project.createSourceFile("/sub/index.ts", "export interface Bar {}");
      const main = project.createSourceFile(
        "/main.js",
        `/**\n * @import * as util from "./util"\n * @import { Bar } from "./sub"\n */\nlet x;`,
      );
      const [tag1, tag2] = main.getDescendantsOfKind(SyntaxKind.JSDocImportTag);

      expect(tag1.getModuleSpecifierSourceFile()).to.equal(jsTarget);
      expect(tag2.getModuleSpecifierSourceFile()).to.equal(indexTarget);
    });

    it("should get a non-module script file via resolved modules", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const script = project.createSourceFile("/script.js", `console.log("side effect");`);
      const main = project.createSourceFile("/main.js", `/** @import { Foo } from "./script" */\nlet x;`);
      const tag = main.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);

      expect(tag.getModuleSpecifierSourceFile()).to.equal(script);
    });

    it("should get the source file resolved via tsconfig paths", () => {
      const fileSystem = new InMemoryFileSystemHost();
      fileSystem.writeFileSync(
        "/repo/tsconfig.json",
        JSON.stringify({
          compilerOptions: {
            allowJs: true,
            baseUrl: ".",
            paths: {
              "@models/*": ["./models/*"],
            },
          },
          include: ["./**/*"],
        }),
      );
      fileSystem.writeFileSync("/repo/models/user.ts", "export interface User { id: string; }");
      fileSystem.writeFileSync("/repo/app.js", `/** @import { User } from "@models/user" */\nlet u;`);

      const project = new Project({ fileSystem, tsConfigFilePath: "/repo/tsconfig.json", skipLoadingLibFiles: true });
      const app = project.getSourceFileOrThrow("/repo/app.js");
      const user = project.getSourceFileOrThrow("/repo/models/user.ts");
      const tag = app.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);

      expect(tag.getModuleSpecifierSourceFile()).to.equal(user);
    });

    it("should return undefined and throw from OrThrow when the target does not exist", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/main.js", `/** @import { Foo } from "./missing" */\nlet x;`);
      const tag = main.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);

      expect(tag.getModuleSpecifierSourceFile()).to.be.undefined;
      expect(() => tag.getModuleSpecifierSourceFileOrThrow()).to.throw();
      expect(() => tag.getModuleSpecifierSourceFileOrThrow("custom")).to.throw("custom");
    });

    it("should return undefined without throwing when called on a wrapped node without a language service", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const main = project.createSourceFile("/main.js", `/** @import { Foo } from "./missing" */\nlet x;`);
      const tag = main.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag);
      const wrappedTag = createWrappedNode(tag.compilerNode, {
        sourceFile: main.compilerNode,
        typeChecker: project.getTypeChecker().compilerObject,
      }) as JSDocImportTag;

      expect(wrappedTag.getModuleSpecifierSourceFile()).to.be.undefined;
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

  describe("forgetting host statement", () => {
    it("should forget wrapped JSDoc and JSDocImportTag children when host statement tokens are not parsed", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true }, skipLoadingLibFiles: true });
      const sourceFile = project.createSourceFile("/main.js", `/** @import { Foo } from "./bar" */\nconst x = 1;`);
      const stmt = sourceFile.getVariableStatements()[0];
      const doc = stmt.getJsDocs()[0];
      const tag = doc.getTags()[0] as JSDocImportTag;
      const literal = tag.getModuleSpecifier();
      expect(ExtendedParser.hasParsedTokens(stmt.compilerNode)).to.be.false;

      stmt.forget();
      expect(stmt.wasForgotten()).to.be.true;
      expect(doc.wasForgotten()).to.be.true;
      expect(tag.wasForgotten()).to.be.true;
      expect(literal.wasForgotten()).to.be.true;
    });
  });
});
