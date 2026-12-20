import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { Identifier, NamespaceExportDeclaration, Node, Statement } from "../../../../compiler";
import { NamespaceExportDeclaration as MainNamespaceExportDeclaration } from "../../../../main";
import { ManipulationError } from "../../../../manipulation";
import { Project } from "../../../../Project";
import { getInfoFromText } from "../../testHelpers";

describe("NamespaceExportDeclaration", () => {
  function getNamespaceExportDeclaration(text: string, filePath = "index.d.ts") {
    const result = getInfoFromText<NamespaceExportDeclaration>(text, { filePath });
    return { ...result, declaration: result.firstChild };
  }

  it("should be exported from main and inherit from Statement", () => {
    expect(MainNamespaceExportDeclaration).to.equal(NamespaceExportDeclaration);
    const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace Foo;");
    expect(declaration).to.be.instanceOf(NamespaceExportDeclaration);
    expect(declaration).to.be.instanceOf(Statement);

    const stmt = sourceFile.getStatementByKind(SyntaxKind.NamespaceExportDeclaration);
    assert<IsExact<typeof stmt, NamespaceExportDeclaration | undefined>>(true);
    expect(stmt).to.equal(declaration);
  });

  describe(nameof<NamespaceExportDeclaration>("getName"), () => {
    it("should get the name", () => {
      const { declaration } = getNamespaceExportDeclaration("export as namespace Foo;");
      expect(declaration.getName()).to.equal("Foo");
    });

    it("should get the name without a trailing semicolon", () => {
      const { declaration } = getNamespaceExportDeclaration("export as namespace Bar");
      expect(declaration.getName()).to.equal("Bar");
    });
  });

  describe(nameof<NamespaceExportDeclaration>("getNameNode"), () => {
    it("should get the identifier name node", () => {
      const { declaration } = getNamespaceExportDeclaration("export as namespace Foo;");
      const nameNode = declaration.getNameNode();
      assert<IsExact<typeof nameNode, Identifier>>(true);
      expect(Node.isIdentifier(nameNode)).to.be.true;
      expect(nameNode.getText()).to.equal("Foo");
    });
  });

  describe(nameof<NamespaceExportDeclaration>("setName"), () => {
    it("should set the name without renaming references", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dtsFile = project.createSourceFile("lib.d.ts", "export const x: number;\nexport as namespace Foo;");
      const scriptFile = project.createSourceFile("app.ts", "const y = Foo.x;");
      const decl = dtsFile.getStatementByKindOrThrow(SyntaxKind.NamespaceExportDeclaration);

      const result = decl.setName("Bar");
      expect(result).to.equal(decl);
      expect(decl.wasForgotten()).to.be.false;
      expect(decl.getName()).to.equal("Bar");
      expect(dtsFile.getFullText()).to.equal("export const x: number;\nexport as namespace Bar;");
      expect(scriptFile.getFullText()).to.equal("const y = Foo.x;");
    });

    it("should trim surrounding whitespace and be a no-op without reparsing when setting the same name", () => {
      const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace Foo;");
      const originalCompilerNode = sourceFile.compilerNode;
      const originalNameNode = declaration.getNameNode();

      declaration.setName("Foo");
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalNameNode.wasForgotten()).to.be.false;

      declaration.setName("  Foo  ");
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
      expect(originalNameNode.wasForgotten()).to.be.false;

      declaration.setName("  Bar  ");
      expect(sourceFile.getFullText()).to.equal("export as namespace Bar;");
    });

    it("should preserve inline comments and work without a trailing semicolon before another statement", () => {
      const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace /* c */ Foo;");
      declaration.setName("Bar");
      expect(sourceFile.getFullText()).to.equal("export as namespace /* c */ Bar;");

      const { declaration: noSemiDecl, sourceFile: noSemiFile } = getNamespaceExportDeclaration("export as namespace Foo\nexport const x: number;");
      noSemiDecl.setName("Bar");
      expect(noSemiFile.getFullText()).to.equal("export as namespace Bar\nexport const x: number;");
    });

    it("should throw when setting an empty or whitespace name", () => {
      const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace Foo;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(() => declaration.setName("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => declaration.setName("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });

    it("should throw ManipulationError when setting an invalid identifier name", () => {
      for (const invalidName of ["123", "a b", "export"]) {
        const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace Foo;");
        expect(() => declaration.setName(invalidName)).to.throw(ManipulationError);
        expect(sourceFile.getFullText()).to.equal("export as namespace Foo;");
      }
    });
  });

  describe(nameof<NamespaceExportDeclaration>("rename"), () => {
    it("should rename the namespace export declaration and its UMD global references", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dtsFile = project.createSourceFile("lib.d.ts", "export const x: number;\nexport as namespace Foo;");
      const scriptFile = project.createSourceFile("app.ts", "const y = Foo.x;");
      const decl = dtsFile.getStatementByKindOrThrow(SyntaxKind.NamespaceExportDeclaration);

      const result = decl.rename("Bar");
      expect(result).to.equal(decl);
      expect(decl.getName()).to.equal("Bar");
      expect(dtsFile.getFullText()).to.equal("export const x: number;\nexport as namespace Bar;");
      expect(scriptFile.getFullText()).to.equal("const y = Bar.x;");
    });

    it("should throw when renaming to an empty or whitespace name", () => {
      const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace Foo;");
      const originalCompilerNode = sourceFile.compilerNode;
      expect(() => declaration.rename("")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(() => declaration.rename("   ")).to.throw(errors.ArgumentNullOrWhitespaceError);
      expect(sourceFile.compilerNode).to.equal(originalCompilerNode);
    });
  });

  describe(nameof<NamespaceExportDeclaration>("findReferencesAsNodes"), () => {
    it("should find UMD global references", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const dtsFile = project.createSourceFile("lib.d.ts", "export const x: number;\nexport as namespace Foo;");
      const scriptFile = project.createSourceFile("app.ts", "const y = Foo.x;");
      const decl = dtsFile.getStatementByKindOrThrow(SyntaxKind.NamespaceExportDeclaration);

      const refs = decl.findReferencesAsNodes();
      expect(refs.map(r => r.getSourceFile())).to.include(scriptFile);
      expect(refs.map(r => r.getText())).to.include("Foo");
    });
  });

  describe(nameof<NamespaceExportDeclaration>("getJsDocs"), () => {
    it("should get existing JSDoc comments", () => {
      const { declaration } = getNamespaceExportDeclaration("/** UMD global namespace. */\nexport as namespace Foo;");
      const jsDocs = declaration.getJsDocs();
      expect(jsDocs.length).to.equal(1);
      expect(jsDocs[0].getDescription().trim()).to.equal("UMD global namespace.");
    });

    it("should add and insert JSDoc comments", () => {
      const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace Foo;");
      declaration.addJsDoc("Second doc.");
      declaration.insertJsDoc(0, "First doc.");

      expect(declaration.getJsDocs().length).to.equal(2);
      expect(sourceFile.getFullText()).to.equal("/** First doc. */\n/** Second doc. */\nexport as namespace Foo;");
    });
  });

  describe(nameof<NamespaceExportDeclaration>("remove"), () => {
    it("should remove a standalone declaration", () => {
      const { declaration, sourceFile } = getNamespaceExportDeclaration("export as namespace Foo;");
      declaration.remove();
      expect(sourceFile.getFullText()).to.equal("");
    });

    it("should remove the declaration along with its JSDoc and preserve sibling statements", () => {
      const { sourceFile } = getInfoFromText(
        "export const x: number;\n/** Global namespace. */\nexport as namespace Foo;\nexport const y: string;\n",
        { filePath: "lib.d.ts" },
      );
      const decl = sourceFile.getStatementByKindOrThrow(SyntaxKind.NamespaceExportDeclaration);
      decl.remove();
      expect(sourceFile.getFullText()).to.equal("export const x: number;\nexport const y: string;\n");
    });
  });

  describe(nameof<NamespaceExportDeclaration>("setOrder"), () => {
    it("should reorder the statement", () => {
      const { sourceFile } = getInfoFromText("export const x: number;\nexport as namespace Foo;", { filePath: "lib.d.ts" });
      const decl = sourceFile.getStatementByKindOrThrow(SyntaxKind.NamespaceExportDeclaration);
      decl.setOrder(0);
      expect(sourceFile.getFullText()).to.equal("export as namespace Foo;\nexport const x: number;");
    });
  });

  describe("type guards", () => {
    it("should narrow with Node.isNamespaceExportDeclaration and match expected mixin guards", () => {
      const { sourceFile } = getInfoFromText(
        "export * as ns from './other';\nexport as namespace Foo;\nnamespace Bar {}",
        { filePath: "lib.d.ts" },
      );
      const nsExportDecl: Node | undefined = sourceFile.getFirstDescendantByKind(SyntaxKind.NamespaceExportDeclaration);
      const nsExport: Node | undefined = sourceFile.getFirstDescendantByKind(SyntaxKind.NamespaceExport);
      const exportDecl: Node | undefined = sourceFile.getFirstDescendantByKind(SyntaxKind.ExportDeclaration);
      const moduleDecl: Node | undefined = sourceFile.getFirstDescendantByKind(SyntaxKind.ModuleDeclaration);

      expect(Node.isNamespaceExportDeclaration(nsExportDecl)).to.be.true;
      expect(Node.isNamespaceExportDeclaration(nsExport)).to.be.false;
      expect(Node.isNamespaceExportDeclaration(exportDecl)).to.be.false;
      expect(Node.isNamespaceExportDeclaration(moduleDecl)).to.be.false;
      expect(Node.isNamespaceExportDeclaration(sourceFile)).to.be.false;
      expect(Node.isNamespaceExportDeclaration(undefined)).to.be.false;

      if (Node.isNamespaceExportDeclaration(nsExportDecl))
        assert<IsExact<typeof nsExportDecl, NamespaceExportDeclaration>>(true);

      expect(Node.isStatement(nsExportDecl)).to.be.true;
      expect(Node.isChildOrderable(nsExportDecl)).to.be.true;
      expect(Node.isJSDocable(nsExportDecl)).to.be.true;
      expect(Node.isNamed(nsExportDecl)).to.be.true;
      expect(Node.hasName(nsExportDecl!)).to.be.true;
      expect(Node.isRenameable(nsExportDecl)).to.be.true;
      expect(Node.isReferenceFindable(nsExportDecl)).to.be.true;
      expect(Node.isModifierable(nsExportDecl)).to.be.false;
      expect(Node.isExportable(nsExportDecl)).to.be.false;
      expect(Node.isAmbientable(nsExportDecl)).to.be.false;
    });
  });
});
