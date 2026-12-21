import { errors, nameof, SymbolFlags } from "@ts-morph/common";
import { expect } from "chai";
import { SourceFile, Symbol, TypeAliasDeclaration } from "../../../compiler";
import { Project } from "../../../Project";
import { createWrappedNode } from "../../../utils/compiler/createWrappedNode";
import { getInfoFromText } from "../testHelpers";

describe("Symbol", () => {
  const { sourceFile: enumSourceFile } = getInfoFromText("enum MyEnum {}");
  const enumDeclaration = enumSourceFile.getEnums()[0];
  const enumNameNodeSymbol = enumDeclaration.getNameNode().getSymbol()!;

  describe(nameof<Symbol>("getName"), () => {
    it("should get the symbol name", () => {
      expect(enumNameNodeSymbol.getName()).to.equal("MyEnum");
    });

    it("should get the declared name of a private identifier class member", () => {
      const { sourceFile } = getInfoFromText(
        "class C { #prop = 1; pub = 2; #method() {} get #getter() { return 1; } set #setter(value: number) {} }\nlet c: C;",
      );
      const type = sourceFile.getVariableDeclarationOrThrow("c").getType();
      expect(type.getProperties().map(p => p.getName())).to.deep.equal(["#prop", "pub", "#method", "#getter", "#setter"]);
      expect(type.getProperty("#prop")?.getName()).to.equal("#prop");
      // the escaped name keeps the mangled form the symbol table uses
      expect(type.getPropertyOrThrow("#prop").getEscapedName()).to.match(/^__#\d+@#prop$/);
    });

    it("should get the declared name of a static and an auto accessor private identifier member", () => {
      const { sourceFile } = getInfoFromText("class C { static #stat = 1; accessor #auto = 2; }");
      const classDec = sourceFile.getClassOrThrow("C");
      expect(classDec.getStaticPropertyOrThrow("#stat").getSymbolOrThrow().getName()).to.equal("#stat");
      expect(classDec.getPropertyOrThrow("#auto").getSymbolOrThrow().getName()).to.equal("#auto");
    });
  });

  describe(nameof<Symbol>("getDeclarations"), () => {
    it("should get the symbol declarations", () => {
      const result = enumNameNodeSymbol.getDeclarations();
      expect(result.length).to.equal(1);
      expect(result[0]).to.equal(enumDeclaration);
    });
  });

  describe(nameof<Symbol>("getFlags"), () => {
    it("should get the symbol flags", () => {
      expect(enumNameNodeSymbol.getFlags()).to.equal(SymbolFlags.RegularEnum);
    });
  });

  describe(nameof<Symbol>("getExport"), () => {
    function doTest(code: string, exportName: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(code);
      const exportSymbol = sourceFile.getSymbolOrThrow().getExport(exportName);
      expect(exportSymbol?.getName()).to.equal(expectedName);
    }

    it("should get the export when it exists", () => {
      doTest("export class MyName {}", "MyName", "MyName");
    });

    it("should not get the export when it doesn't exist", () => {
      doTest("export class MyName {}", "MyName2", undefined);
    });
  });

  describe(nameof<Symbol>("getExportOrThrow"), () => {
    function doTest(code: string, exportName: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(code);
      if (expectedName == null)
        expect(() => sourceFile.getSymbolOrThrow().getExportOrThrow(exportName)).to.throw();
      else
        expect(sourceFile.getSymbolOrThrow().getExportOrThrow(exportName).getName()).to.equal(expectedName);
    }

    it("should get the export when it exists", () => {
      doTest("export class MyName {}", "MyName", "MyName");
    });

    it("should not get the export when it doesn't exist", () => {
      doTest("export class MyName {}", "MyName2", undefined);
    });
  });

  describe(nameof<Symbol>("getGlobalExports"), () => {
    function doTest(code: string, exportNames: string[]) {
      const { sourceFile } = getInfoFromText(code, { isDefinitionFile: true });
      expect(sourceFile.getSymbolOrThrow().getGlobalExports().map(e => e.getName())).to.deep.equal(exportNames);
    }

    it("should get the global exports when they exist", () => {
      doTest("export class MyName {}\nexport as namespace test;", ["test"]);
    });

    it("should not get the global exports when they don't exist", () => {
      doTest("export class Test {}", []);
    });
  });

  describe(nameof<Symbol>("getGlobalExport"), () => {
    function doTest(code: string, exportName: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(code, { isDefinitionFile: true });
      const exportSymbol = sourceFile.getSymbolOrThrow().getGlobalExport(exportName);
      expect(exportSymbol?.getName()).to.equal(expectedName);
    }

    it("should get the global export when it exists", () => {
      doTest("export class MyName {}\nexport as namespace test;", "test", "test");
    });

    it("should not get the export when it doesn't exist", () => {
      doTest("export class MyName {}\nexport as namespace test;", "otherName", undefined);
    });

    it("should not get the export when not a valid file", () => {
      doTest("export class MyName {}", "MyName", undefined);
    });
  });

  describe(nameof<Symbol>("getGlobalExportOrThrow"), () => {
    function doTest(code: string, exportName: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(code, { isDefinitionFile: true });
      const symbol = sourceFile.getSymbolOrThrow();
      if (expectedName == null)
        expect(() => symbol.getGlobalExportOrThrow(exportName)).to.throw();
      else
        expect(symbol.getGlobalExportOrThrow(exportName).getName()).to.equal(expectedName);
    }

    it("should get the global export when it exists", () => {
      doTest("export class MyName {}\nexport as namespace test;", "test", "test");
    });

    it("should not get the export when it doesn't exist", () => {
      doTest("export class MyName {}\nexport as namespace test;", "otherName", undefined);
    });

    it("should not get the export when not a valid file", () => {
      doTest("export class MyName {}", "MyName", undefined);
    });
  });

  describe(nameof<Symbol>("getMembers"), () => {
    function doTest(code: string, expectedNames: string[]) {
      const { sourceFile } = getInfoFromText(code);
      const typeAlias = sourceFile.getTypeAliasOrThrow("myType");
      const symbol = typeAlias.getType().getSymbolOrThrow();
      expect(symbol.getMembers().map(m => m.getName())).to.deep.equal(expectedNames);
    }

    it("should get the members", () => {
      doTest("type myType = { a: string; b: string; }", ["a", "b"]);
    });
  });

  describe(nameof<Symbol>("getMember"), () => {
    function doTest(code: string, name: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(code);
      const typeAlias = sourceFile.getTypeAliasOrThrow("myType");
      const symbol = typeAlias.getType().getSymbolOrThrow();
      expect(symbol.getMember(name)?.getName()).to.equal(expectedName);
    }

    it("should get the member when it exists", () => {
      doTest("type myType = { a: string; }", "a", "a");
    });

    it("should not get the member when it doesn't exist", () => {
      doTest("type myType = { a: string; }", "b", undefined);
    });
  });

  describe(nameof<Symbol>("getMemberOrThrow"), () => {
    function doTest(code: string, name: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(code);
      const typeAlias = sourceFile.getTypeAliasOrThrow("myType");
      const symbol = typeAlias.getType().getSymbolOrThrow();
      if (expectedName == null)
        expect(() => symbol.getMemberOrThrow(name)).to.throw();
      else
        expect(symbol.getMemberOrThrow(name).getName()).to.equal(expectedName);
    }

    it("should get the member when it exists", () => {
      doTest("type myType = { a: string; }", "a", "a");
    });

    it("should not get the member when it doesn't exist", () => {
      doTest("type myType = { a: string; }", "b", undefined);
    });
  });

  describe(nameof<Symbol>("getAliasedSymbol"), () => {
    it("should get the aliased symbol when it exists", () => {
      const { sourceFile } = getInfoFromText("class MyTest {}\nexport default MyTest;");
      expect(sourceFile.getDefaultExportSymbolOrThrow().getAliasedSymbol()!.getName()).to.equal("MyTest");
    });

    it("should return undefined when it doesn't exist", () => {
      const { sourceFile } = getInfoFromText("class MyTest {}\nexport default MyTest;");
      expect(sourceFile.getClassOrThrow("MyTest").getSymbolOrThrow().getAliasedSymbol()).to.be.undefined;
    });
  });

  describe(nameof<Symbol>("getAliasedSymbolOrThrow"), () => {
    it("should get the aliased symbol when it exists", () => {
      const { sourceFile } = getInfoFromText("class MyTest {}\nexport default MyTest;");
      expect(sourceFile.getDefaultExportSymbolOrThrow().getAliasedSymbolOrThrow().getName()).to.equal("MyTest");
    });

    it("should throw when it doesn't exist", () => {
      const { sourceFile } = getInfoFromText("class MyTest {}\nexport default MyTest;");
      expect(() => sourceFile.getClassOrThrow("MyTest").getSymbolOrThrow().getAliasedSymbolOrThrow()).to.throw();
    });
  });

  describe(nameof<Symbol>("getExportSymbol"), () => {
    it("should get the export symbol of an export symbol", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("export type T = number;");
      const typeAliasSymbol = firstChild.getNameNode().getSymbolsInScope(SymbolFlags.TypeAlias)[0];
      expect(typeAliasSymbol.getName()).to.equal("T");

      const exportSymbol = typeAliasSymbol.getExportSymbol();
      expect(exportSymbol).to.not.equal(typeAliasSymbol);
      expect(exportSymbol.getName()).to.equal("T");
    });

    it("should return the local symbol ", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type T = number;");
      const typeAliasSymbol = firstChild.getNameNode().getSymbolsInScope(SymbolFlags.TypeAlias)[0];
      expect(typeAliasSymbol.getName()).to.equal("T");

      const exportSymbol = typeAliasSymbol.getExportSymbol();
      expect(exportSymbol).to.equal(typeAliasSymbol);
    });
  });

  describe("using a symbol after a manipulation", () => {
    // a symbol is a handle into the snapshot it was taken from, so it goes stale
    // for the same reason a type does and has to say so the same way
    it("should throw an error that says the program has been replaced", () => {
      const { firstChild, sourceFile } = getInfoFromText<TypeAliasDeclaration>("type T = number;");
      const symbol = firstChild.getNameNode().getSymbolOrThrow();
      sourceFile.addStatements("let other: number;");

      expect(() => symbol.getFullyQualifiedName())
        .to.throw(errors.InvalidOperationError, "This symbol came from a program that a manipulation has since replaced.");
    });
  });

  describe(nameof<Symbol>("getDocumentationComment"), () => {
    it("should return an empty array when there is no documentation comment", () => {
      const { sourceFile } = getInfoFromText("class MyClass {}");
      const symbol = sourceFile.getClassOrThrow("MyClass").getSymbolOrThrow();
      expect(symbol.getDocumentationComment()).to.deep.equal([]);
    });

    it("should get the documentation comment when it exists", () => {
      const { sourceFile } = getInfoFromText(`
/**
 * My class docs.
 */
class MyClass {}
`);
      const symbol = sourceFile.getClassOrThrow("MyClass").getSymbolOrThrow();
      const parts = symbol.getDocumentationComment();

      expect(parts.map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "My class docs.", kind: "text" },
      ]);
    });

    it("should get the documentation comment description excluding JSDoc tags", () => {
      const { sourceFile } = getInfoFromText(`
/**
 * Adds two numbers.
 * @param a First number.
 * @param b Second number.
 * @returns The sum.
 */
function add(a: number, b: number) {
  return a + b;
}
`);
      const symbol = sourceFile.getFunctionOrThrow("add").getSymbolOrThrow();
      expect(symbol.getDocumentationComment().map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "Adds two numbers.", kind: "text" },
      ]);
    });

    it("should include inline links in the documentation comment", () => {
      const { sourceFile } = getInfoFromText(`
class Target {}

/**
 * References {@link Target}.
 */
const value = 1;
`);
      const symbol = sourceFile.getVariableDeclarationOrThrow("value").getSymbolOrThrow();
      expect(symbol.getDocumentationComment().map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "References Target.", kind: "text" },
      ]);
    });

    it("should get documentation comments from merged declarations", () => {
      const { sourceFile } = getInfoFromText(`
/** First doc. */
interface MyInterface { a: string; }
/** Second doc. */
interface MyInterface { b: number; }
`);
      const symbol = sourceFile.getInterfaceOrThrow("MyInterface").getSymbolOrThrow();
      expect(symbol.getDocumentationComment().map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "First doc.\nSecond doc.", kind: "text" },
      ]);
    });

    it("should inherit documentation comments from base classes using the type checker", () => {
      const { sourceFile } = getInfoFromText(`
class Base {
  /** Base method docs. */
  greet() {}
}

class Derived extends Base {
  greet() {}
}

class DerivedInheritDoc extends Base {
  /**
   * @inheritDoc
   * Extra docs.
   */
  greet() {}
}
`);
      const derivedSymbol = sourceFile.getClassOrThrow("Derived").getMethodOrThrow("greet").getSymbolOrThrow();
      expect(derivedSymbol.getDocumentationComment().map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "Base method docs.", kind: "text" },
      ]);
    });

    it("should get the documentation comment of a re-exported aliased symbol", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile(
        "a.ts",
        `
/** Original class docs. */
export class Original {}
`,
      );
      const reExportFile = project.createSourceFile(
        "b.ts",
        `
export { Original as Renamed } from "./a";
`,
      );
      const aliasSymbol = reExportFile.getSymbolOrThrow().getExportOrThrow("Renamed");
      expect(aliasSymbol.getDocumentationComment()).to.deep.equal([]);
      expect(aliasSymbol.getAliasedSymbolOrThrow().getDocumentationComment().map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "Original class docs.", kind: "text" },
      ]);
    });

    it("should use the custom type checker on a wrapped node when provided", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile(
        "test.ts",
        `
class Base {
  /** Base docs. */
  method() {}
}
class Sub extends Base {
  method() {}
}
`,
      );
      const wrappedSourceFile = createWrappedNode(sourceFile.compilerNode, {
        typeChecker: project.getTypeChecker().compilerObject,
      }) as SourceFile;
      const symbol = wrappedSourceFile.getClassOrThrow("Sub").getMethodOrThrow("method").getSymbolOrThrow();
      expect(symbol.getDocumentationComment().map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "Base docs.", kind: "text" },
      ]);
    });
  });
});
