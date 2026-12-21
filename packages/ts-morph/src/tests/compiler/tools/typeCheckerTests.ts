import { IndexKind, nameof, SymbolFlags, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { CallExpression, NamedNode, Node, SourceFile, TypeChecker } from "../../../compiler";
import { Project } from "../../../Project";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../testHelpers";

describe("TypeChecker", () => {
  describe(nameof<TypeChecker>("getAmbientModules"), () => {
    it("should get the ambient modules when they exist", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { types: ["jquery"] } });
      const fileSystem = project.getFileSystem();

      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/index.d.ts",
        `
    declare module 'jquery' {
        export = jQuery;
    }
    declare const jQuery: JQueryStatic;
    interface JQueryStatic {
        test: string;
    }`,
      );
      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/package.json",
        `{ "name": "@types/jquery", "version": "1.0.0", "typeScriptVersion": "2.3" }`,
      );
      project.createSourceFile("/main.ts", "");

      const ambientModules = project.getTypeChecker().getAmbientModules();
      expect(ambientModules.length).to.equal(1);
      expect(ambientModules[0].getName()).to.equal(`"jquery"`);
    });

    it("should discover @types added to the file system after the project is opened", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { types: ["jquery"] } });
      project.createSourceFile("/main.ts", "");
      expect(project.getTypeChecker().getAmbientModules().length).to.equal(0);

      const fileSystem = project.getFileSystem();
      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/index.d.ts",
        "declare module 'jquery' { export const version: string; }",
      );
      fileSystem.writeFileSync(
        "/node_modules/@types/jquery/package.json",
        `{ "name": "@types/jquery", "version": "1.0.0" }`,
      );

      const ambientModules = project.getTypeChecker().getAmbientModules();
      expect(ambientModules.map(m => m.getName())).to.deep.equal([`"jquery"`]);
    });

    it("should not have any when they don't exist", () => {
      const { project } = getInfoFromText("");
      expect(project.getTypeChecker().getAmbientModules().length).to.equal(0);
    });
  });

  describe(nameof<TypeChecker>("getResolvedSignature"), () => {
    function doTest(text: string, declarationName: string | undefined) {
      const { descendant, project } = getInfoFromTextWithDescendant<CallExpression>(text, SyntaxKind.CallExpression);
      const result = project.getTypeChecker().getResolvedSignature(descendant);
      expect((result?.getDeclaration() as NamedNode)?.getName()).to.equal(declarationName);
    }

    it("should not resolve unknown signature", () => {
      doTest("foo();", undefined);
    });

    it("should resolve signature in same file", () => {
      doTest("function foo(){}; foo();", "foo");
    });
  });

  describe(nameof<TypeChecker>("getResolvedSignatureOrThrow"), () => {
    function doTest(text: string, declarationName: string | undefined) {
      const { descendant, project } = getInfoFromTextWithDescendant<CallExpression>(text, SyntaxKind.CallExpression);
      if (declarationName == null)
        expect(() => project.getTypeChecker().getResolvedSignatureOrThrow(descendant)).to.throw();
      else {
        const result = project.getTypeChecker().getResolvedSignatureOrThrow(descendant);
        expect((result.getDeclaration() as NamedNode).getName()).to.equal(declarationName);
      }
    }

    it("should not resolve unknown signature", () => {
      doTest("foo();", undefined);
    });

    it("should resolve signature in same file", () => {
      doTest("function foo(){}; foo();", "foo");
    });
  });

  describe(nameof<TypeChecker>("getSymbolsInScope"), () => {
    function doTest(text: string, selectNode: (sourceFile: SourceFile) => Node, meaning: SymbolFlags, expectedSymbolNames: string[]) {
      const { sourceFile, project } = getInfoFromText(text);
      const node = selectNode(sourceFile);
      const result = project.getTypeChecker().getSymbolsInScope(node, meaning);
      expect(result.map(s => s.getName()).sort()).to.deep.equal(expectedSymbolNames.sort());
    }

    it("should get all the symbols in the provided scope filtered by meaning", () => {
      doTest(
        "function a() { function b() {} const c = ''; function e() { function f() {} } }",
        sourceFile => sourceFile.getFunctionOrThrow("a").getVariableDeclarationOrThrow("c"),
        SymbolFlags.Function,
        ["a", "b", "e"],
      );
    });
  });

  describe(nameof<TypeChecker>("getExportSymbolOfSymbol"), () => {
    it("should get the export symbol of a local symbol", () => {
      const { sourceFile, project } = getInfoFromText("export type T = number;");
      const local = sourceFile.getTypeAliasOrThrow("T").getNameNode().getSymbolsInScope(SymbolFlags.TypeAlias)[0];
      const exportSymbol = project.getTypeChecker().getExportSymbolOfSymbol(local);
      expect(exportSymbol).to.not.equal(local);
      expect(exportSymbol.getName()).to.equal("T");
    });

    it("should return the symbol when it is not a local symbol with an export symbol", () => {
      const { sourceFile, project } = getInfoFromText("type T = number;");
      const local = sourceFile.getTypeAliasOrThrow("T").getNameNode().getSymbolsInScope(SymbolFlags.TypeAlias)[0];
      expect(project.getTypeChecker().getExportSymbolOfSymbol(local)).to.equal(local);
    });
  });

  // an identifier or qualified name written in type position is not a TypeNode, but
  // the checker treats one as a type expression and resolves it through its symbol
  describe(nameof<TypeChecker>("getTypeAtLocation") + " on an entity name in type position", () => {
    function doTest(text: string, kind: SyntaxKind, expected: string) {
      const { sourceFile } = getInfoFromText(text);
      const node = sourceFile.getFirstDescendantByKindOrThrow(kind);
      const entityName = kind === SyntaxKind.TypeReference ? (node as any).getTypeName() : node;
      expect(entityName.getType().getText()).to.equal(expected);
    }

    it("should get the type of an interface name", () => {
      doTest("interface I { a: 1 }\nlet v: I;", SyntaxKind.TypeReference, "I");
    });

    it("should get the type of a qualified name", () => {
      doTest("namespace N { export interface I { a: 1 } }\nlet v: N.I;", SyntaxKind.QualifiedName, "N.I");
    });

    it("should get the aliased type of a type alias name", () => {
      doTest("type Al = string;\nlet v: Al;", SyntaxKind.TypeReference, "string");
    });

    it("should get the type of a type parameter name", () => {
      doTest("interface Foo<T> { a: T }\nlet v: Foo<string>;", SyntaxKind.TypeReference, "T");
    });
  });

  describe(nameof<TypeChecker>("getWidenedType"), () => {
    it("should get the widened type of a union of object literal expressions", () => {
      const { sourceFile, project } = getInfoFromText("declare const cond: boolean; const x = cond ? { a: 1 } : { b: 2 };", {
        compilerOptions: { strictNullChecks: true },
      });
      const initType = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow().getType();
      expect(initType.getText()).to.equal("{ a: number; } | { b: number; }");
      expect(project.getTypeChecker().getWidenedType(initType).getText()).to.equal("{ a: number; b?: undefined; } | { a?: undefined; b: number; }");
    });

    it("should widen null properties when strictNullChecks is false", () => {
      const { sourceFile, project } = getInfoFromText("const x = { a: null };", {
        compilerOptions: { strictNullChecks: false },
      });
      const initType = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow().getType();
      expect(initType.getText()).to.equal("{ a: null; }");
      expect(project.getTypeChecker().getWidenedType(initType).getText()).to.equal("{ a: any; }");
    });

    it("should return an already-widened type unchanged", () => {
      const { sourceFile, project } = getInfoFromText("let x: string;");
      const type = sourceFile.getVariableDeclarationOrThrow("x").getType();
      expect(project.getTypeChecker().getWidenedType(type)).to.equal(type);
    });
  });

  describe(nameof<TypeChecker>("getIndexInfosOfType"), () => {
    it("should return an empty array when there are none", () => {
      const { sourceFile, project } = getInfoFromText("interface Empty {}");
      const type = sourceFile.getInterfaceOrThrow("Empty").getType();
      expect(project.getTypeChecker().getIndexInfosOfType(type)).to.deep.equal([]);
    });

    it("should get all index infos of a type", () => {
      const { sourceFile, project } = getInfoFromText(
        "interface Indexed { readonly [k: string]: object; [k: number]: Date; [k: symbol]: boolean; [k: `id_${number}`]: string; }",
      );
      const interfaceDec = sourceFile.getInterfaceOrThrow("Indexed");
      const indexInfos = project.getTypeChecker().getIndexInfosOfType(interfaceDec.getType());
      expect(indexInfos.map(info => ({
        keyType: info.getKeyType().getText(),
        type: info.getType().getText(),
        isReadonly: info.isReadonly(),
        declaration: info.getDeclaration(),
      }))).to.deep.equal([
        { keyType: "string", type: "object", isReadonly: true, declaration: interfaceDec.getIndexSignatures()[0] },
        { keyType: "number", type: "Date", isReadonly: false, declaration: interfaceDec.getIndexSignatures()[1] },
        { keyType: "symbol", type: "boolean", isReadonly: false, declaration: interfaceDec.getIndexSignatures()[2] },
        { keyType: "`id_${number}`", type: "string", isReadonly: false, declaration: interfaceDec.getIndexSignatures()[3] },
      ]);
    });
  });

  describe(nameof<TypeChecker>("getIndexInfoOfType"), () => {
    it("should return undefined when no matching index info exists", () => {
      const { sourceFile, project } = getInfoFromText("interface Empty {}");
      const type = sourceFile.getInterfaceOrThrow("Empty").getType();
      const typeChecker = project.getTypeChecker();
      expect(typeChecker.getIndexInfoOfType(type, IndexKind.String)).to.be.undefined;
      expect(typeChecker.getIndexInfoOfType(type, IndexKind.Number)).to.be.undefined;
    });

    it("should get the index info for string and number kinds", () => {
      const { sourceFile, project } = getInfoFromText("interface Indexed { readonly [k: string]: object; [k: number]: Date; }");
      const interfaceDec = sourceFile.getInterfaceOrThrow("Indexed");
      const type = interfaceDec.getType();
      const typeChecker = project.getTypeChecker();

      const stringInfo = typeChecker.getIndexInfoOfType(type, IndexKind.String)!;
      const numberInfo = typeChecker.getIndexInfoOfType(type, IndexKind.Number)!;
      expect(stringInfo.getType().getText()).to.equal("object");
      expect(stringInfo.isReadonly()).to.be.true;
      expect(stringInfo.getDeclaration()).to.equal(interfaceDec.getIndexSignatures()[0]);
      expect(numberInfo.getType().getText()).to.equal("Date");
      expect(numberInfo.isReadonly()).to.be.false;
      expect(numberInfo.getDeclaration()).to.equal(interfaceDec.getIndexSignatures()[1]);
      const fromType = type.getIndexInfo(IndexKind.String)!;
      expect(fromType.getType()).to.equal(stringInfo.getType());
      expect(fromType.isReadonly()).to.equal(stringInfo.isReadonly());
      expect(fromType.getDeclaration()).to.equal(stringInfo.getDeclaration());
    });
  });

  describe(nameof<TypeChecker>("getIndexInfoOfTypeOrThrow"), () => {
    it("should throw when no matching index info exists", () => {
      const { sourceFile, project } = getInfoFromText("interface Empty {}");
      const type = sourceFile.getInterfaceOrThrow("Empty").getType();
      const typeChecker = project.getTypeChecker();
      expect(() => typeChecker.getIndexInfoOfTypeOrThrow(type, IndexKind.String)).to.throw("Expected to find a string index info.");
      expect(() => typeChecker.getIndexInfoOfTypeOrThrow(type, IndexKind.Number)).to.throw("Expected to find a number index info.");
      expect(() => typeChecker.getIndexInfoOfTypeOrThrow(type, IndexKind.String, "Custom message.")).to.throw("Custom message.");
    });

    it("should get the index info when it exists", () => {
      const { sourceFile, project } = getInfoFromText("interface Indexed { [k: string]: number; }");
      const type = sourceFile.getInterfaceOrThrow("Indexed").getType();
      const info = project.getTypeChecker().getIndexInfoOfTypeOrThrow(type, IndexKind.String);
      expect(info.getType().getText()).to.equal("number");
    });
  });

  describe(nameof<TypeChecker>("runWithCancellationToken"), () => {
    it("should pass the type checker to the callback and return its result", () => {
      const { sourceFile, project } = getInfoFromText("const x = 1;");
      const typeChecker = project.getTypeChecker();
      const token: ts.CancellationToken = {
        isCancellationRequested: () => false,
        throwIfCancellationRequested() {},
      };
      const result = typeChecker.runWithCancellationToken(token, checker => {
        expect(checker).to.equal(typeChecker);
        return checker.getTypeAtLocation(sourceFile.getVariableDeclarationOrThrow("x")).getText();
      });
      expect(result).to.equal("1");
    });

    it("should throw OperationCanceledException when cancelled", () => {
      const { sourceFile, project } = getInfoFromText("const x = { a: 1 };");
      const typeChecker = project.getTypeChecker();
      const token: ts.CancellationToken = {
        isCancellationRequested: () => true,
        throwIfCancellationRequested() {
          throw new ts.OperationCanceledException();
        },
      };
      expect(() => {
        typeChecker.runWithCancellationToken(token, checker => {
          return checker.getTypeAtLocation(sourceFile.getVariableDeclarationOrThrow("x")).getText();
        });
      }).to.throw(ts.OperationCanceledException);
    });
  });
});
