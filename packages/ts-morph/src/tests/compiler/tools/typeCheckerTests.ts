import { errors, IndexKind, nameof, SymbolFlags, SyntaxKind, ts, TypeFlags, TypeFormatFlags, TypePredicateKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { CallExpression, NamedNode, Node, Signature, SourceFile, Symbol, Type, TypeChecker, TypeParameter } from "../../../compiler";
import { Project } from "../../../Project";
import { createWrappedNode } from "../../../utils/compiler/createWrappedNode";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../testHelpers";

describe("TypeChecker", () => {
  describe(nameof<TypeChecker>("getTypeFromCompilerType"), () => {
    it("should wrap compiler types, preserve specific type parameters, and return cached instances", () => {
      const { sourceFile, project } = getInfoFromText(
        "const str = 'hello';\nconst num = 42;\nfunction identity<T extends string>(value: T) { return value; }\n",
      );
      const typeChecker = project.getTypeChecker();
      const tsChecker = typeChecker.compilerObject;

      const strDecl = sourceFile.getVariableDeclarationOrThrow("str");
      const numDecl = sourceFile.getVariableDeclarationOrThrow("num");
      const typeParamDecl = sourceFile.getFunctionOrThrow("identity").getTypeParameterOrThrow("T");

      const tsStrType = tsChecker.getTypeAtLocation(strDecl.compilerNode) as ts.StringLiteralType;
      const tsNumType = tsChecker.getTypeAtLocation(numDecl.compilerNode);
      const tsTypeParam = tsChecker.getTypeAtLocation(typeParamDecl.compilerNode) as ts.TypeParameter;

      const wrappedStrType = typeChecker.getTypeFromCompilerType(tsStrType);
      const wrappedNumType = typeChecker.getTypeFromCompilerType(tsNumType);
      const wrappedTypeParam = typeChecker.getTypeFromCompilerType(tsTypeParam);

      assert<IsExact<typeof wrappedStrType, Type<ts.StringLiteralType>>>(true);
      assert<IsExact<typeof wrappedNumType, Type<ts.Type>>>(true);
      assert<IsExact<typeof wrappedTypeParam, Type<ts.TypeParameter>>>(true);

      expect(wrappedStrType.compilerType.value).to.equal("hello");
      expect(wrappedStrType.getText()).to.equal(`"hello"`);
      expect(wrappedStrType).to.equal(strDecl.getType());
      expect(wrappedStrType).to.equal(typeChecker.getTypeFromCompilerType(tsStrType));

      expect(wrappedNumType.getText()).to.equal("42");
      expect(wrappedNumType).to.equal(numDecl.getType());
      expect(wrappedNumType).to.equal(typeChecker.getTypeFromCompilerType(tsNumType));

      expect(wrappedTypeParam).to.be.instanceOf(TypeParameter);
      expect((wrappedTypeParam as TypeParameter).getConstraint()?.getText()).to.equal("string");
      expect(wrappedTypeParam).to.equal(typeParamDecl.getType());
      expect(wrappedTypeParam).to.equal(typeChecker.getTypeFromCompilerType(tsTypeParam));
    });

    it("should work with createWrappedNode when a typeChecker is provided", () => {
      const { sourceFile, project } = getInfoFromText("const value = 'ok';\nfunction id<T extends number>(x: T) { return x; }\n");
      const tsChecker = project.getTypeChecker().compilerObject;
      const wrappedSourceFile = createWrappedNode(sourceFile.compilerNode, { typeChecker: tsChecker });
      const valueDecl = wrappedSourceFile.getVariableDeclarationOrThrow("value");
      const typeParamDecl = wrappedSourceFile.getFunctionOrThrow("id").getTypeParameterOrThrow("T");

      const tsValueType = tsChecker.getTypeAtLocation(valueDecl.compilerNode);
      const tsUncastTypeParam: ts.Type = tsChecker.getTypeAtLocation(typeParamDecl.compilerNode);

      const checker = wrappedSourceFile._context.typeChecker;
      const wrappedValueType = checker.getTypeFromCompilerType(tsValueType);
      const wrappedTypeParam = checker.getTypeFromCompilerType(tsUncastTypeParam);

      expect(wrappedValueType.getText()).to.equal(`"ok"`);
      expect(wrappedValueType).to.equal(valueDecl.getType());
      expect(wrappedTypeParam).to.be.instanceOf(TypeParameter);
      expect((wrappedTypeParam as TypeParameter).getConstraint()?.getText()).to.equal("number");
      expect(wrappedTypeParam).to.equal(typeParamDecl.getType());
    });

    it("should throw for null or undefined compiler type values", () => {
      const { project } = getInfoFromText("function foo() { return 1; }");
      const typeChecker = project.getTypeChecker();

      expect(() => typeChecker.getTypeFromCompilerType(undefined as any)).to.throw(
        errors.InvalidOperationError,
        "The provided compiler type cannot be null or undefined.",
      );
      expect(() => typeChecker.getTypeFromCompilerType(null as any)).to.throw(
        errors.InvalidOperationError,
        "The provided compiler type cannot be null or undefined.",
      );
    });
  });

  describe(nameof<TypeChecker>("getSymbolFromCompilerSymbol"), () => {
    it("should wrap compiler symbols and return cached instances", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/index.ts", "export class MyClass { prop = 1; }\nconst arr: Array<string> = [];\n");
      const typeChecker = project.getTypeChecker();
      const tsChecker = typeChecker.compilerObject;

      const classDecl = sourceFile.getClassOrThrow("MyClass");
      const arrDecl = sourceFile.getVariableDeclarationOrThrow("arr");

      const tsClassSymbol = tsChecker.getSymbolAtLocation(classDecl.getNameNodeOrThrow().compilerNode)!;
      const tsLibSymbol = tsChecker.getTypeAtLocation(arrDecl.compilerNode).getSymbol()!;

      const wrappedClassSymbol = typeChecker.getSymbolFromCompilerSymbol(tsClassSymbol);
      const wrappedLibSymbol = typeChecker.getSymbolFromCompilerSymbol(tsLibSymbol);

      assert<IsExact<typeof wrappedClassSymbol, Symbol>>(true);

      expect(wrappedClassSymbol.compilerSymbol).to.equal(tsClassSymbol);
      expect(wrappedClassSymbol.getName()).to.equal("MyClass");
      expect(wrappedClassSymbol.getValueDeclaration()).to.equal(classDecl);
      expect(wrappedClassSymbol).to.equal(classDecl.getSymbolOrThrow());
      expect(wrappedClassSymbol).to.equal(typeChecker.getSymbolFromCompilerSymbol(tsClassSymbol));

      expect(wrappedLibSymbol.getName()).to.equal("Array");
      expect(wrappedLibSymbol).to.equal(arrDecl.getType().getSymbolOrThrow());
      expect(wrappedLibSymbol).to.equal(typeChecker.getSymbolFromCompilerSymbol(tsLibSymbol));
    });

    it("should work with createWrappedNode when a typeChecker is provided", () => {
      const { sourceFile, project } = getInfoFromText("const value = 123;");
      const tsChecker = project.getTypeChecker().compilerObject;
      const wrappedSourceFile = createWrappedNode(sourceFile.compilerNode, { typeChecker: tsChecker });
      const decl = wrappedSourceFile.getVariableDeclarationOrThrow("value");
      const tsSymbol = tsChecker.getSymbolAtLocation(decl.getNameNode().compilerNode)!;

      const checker = wrappedSourceFile._context.typeChecker;
      const wrappedSymbol = checker.getSymbolFromCompilerSymbol(tsSymbol);
      expect(wrappedSymbol.getName()).to.equal("value");
      expect(wrappedSymbol).to.equal(decl.getSymbolOrThrow());
    });

    it("should throw for null or undefined compiler symbol values", () => {
      const { project } = getInfoFromText("function foo() { return 1; }");
      const typeChecker = project.getTypeChecker();

      expect(() => typeChecker.getSymbolFromCompilerSymbol(undefined as any)).to.throw(
        errors.InvalidOperationError,
        "The provided compiler symbol cannot be null or undefined.",
      );
      expect(() => typeChecker.getSymbolFromCompilerSymbol(null as any)).to.throw(
        errors.InvalidOperationError,
        "The provided compiler symbol cannot be null or undefined.",
      );
    });
  });

  describe(nameof<TypeChecker>("getSignatureFromCompilerSignature"), () => {
    it("should wrap compiler signatures and return cached instances", () => {
      const { sourceFile, project } = getInfoFromText("function greet(name: string): number { return name.length; }\ngreet('hi');\n");
      const typeChecker = project.getTypeChecker();
      const tsChecker = typeChecker.compilerObject;

      const fn = sourceFile.getFunctionOrThrow("greet");
      const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);

      const tsDeclSig = tsChecker.getSignatureFromDeclaration(fn.compilerNode)!;
      const tsResolvedSig = tsChecker.getResolvedSignature(callExpr.compilerNode)!;

      const wrappedDeclSig = typeChecker.getSignatureFromCompilerSignature(tsDeclSig);
      const wrappedResolvedSig = typeChecker.getSignatureFromCompilerSignature(tsResolvedSig);

      assert<IsExact<typeof wrappedDeclSig, Signature>>(true);

      expect(wrappedDeclSig.compilerSignature).to.equal(tsDeclSig);
      expect(wrappedDeclSig.getReturnType().getText()).to.equal("number");
      expect(wrappedDeclSig.getParameters().map(p => p.getName())).to.deep.equal(["name"]);
      expect(wrappedDeclSig.getDeclaration()).to.equal(fn);
      expect(wrappedDeclSig).to.equal(fn.getSignature());
      expect(wrappedDeclSig).to.equal(typeChecker.getSignatureFromNode(fn));
      expect(wrappedDeclSig).to.equal(typeChecker.getSignatureFromCompilerSignature(tsDeclSig));
      expect(wrappedResolvedSig).to.equal(typeChecker.getResolvedSignature(callExpr));
    });

    it("should work with createWrappedNode when a typeChecker is provided", () => {
      const { sourceFile, project } = getInfoFromText("function sum(a: number, b: number): number { return a + b; }");
      const tsChecker = project.getTypeChecker().compilerObject;
      const wrappedSourceFile = createWrappedNode(sourceFile.compilerNode, { typeChecker: tsChecker });
      const fn = wrappedSourceFile.getFunctionOrThrow("sum");
      const tsSignature = tsChecker.getSignatureFromDeclaration(fn.compilerNode)!;

      const checker = wrappedSourceFile._context.typeChecker;
      const wrappedSignature = checker.getSignatureFromCompilerSignature(tsSignature);
      expect(wrappedSignature.getReturnType().getText()).to.equal("number");
      expect(wrappedSignature.getParameters().map(p => p.getName())).to.deep.equal(["a", "b"]);
      expect(wrappedSignature).to.equal(fn.getSignature());
    });

    it("should throw for null or undefined compiler signature values", () => {
      const { project } = getInfoFromText("function foo() { return 1; }");
      const typeChecker = project.getTypeChecker();

      expect(() => typeChecker.getSignatureFromCompilerSignature(undefined as any)).to.throw(
        errors.InvalidOperationError,
        "The provided compiler signature cannot be null or undefined.",
      );
      expect(() => typeChecker.getSignatureFromCompilerSignature(null as any)).to.throw(
        errors.InvalidOperationError,
        "The provided compiler signature cannot be null or undefined.",
      );
    });
  });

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

  describe(nameof<TypeChecker>("getTypePredicateOfSignature"), () => {
    it("should return undefined when the signature has no type predicate", () => {
      const { sourceFile, project } = getInfoFromText("function f(x: number): boolean { return x > 0; }");
      const signature = sourceFile.getFunctionOrThrow("f").getSignature();
      expect(project.getTypeChecker().getTypePredicateOfSignature(signature)).to.be.undefined;
    });

    it("should get type predicates for all kinds and return cached instances", () => {
      const { sourceFile, project } = getInfoFromText(
        `
function isStr(x: unknown): x is string { return typeof x === "string"; }
function assertDefined(x: unknown): asserts x { if (!x) throw new Error(); }
function assertNum(x: unknown): asserts x is number { if (typeof x !== "number") throw new Error(); }
class Base {
  isSub(): this is Sub { return this instanceof Sub; }
  assertValid(): asserts this {}
  assertSub(): asserts this is Sub {}
}
class Sub extends Base {}
`,
      );
      const typeChecker = project.getTypeChecker();

      const isStrSig = sourceFile.getFunctionOrThrow("isStr").getSignature();
      const isStrPred = typeChecker.getTypePredicateOfSignature(isStrSig)!;
      expect(isStrPred.getKind()).to.equal(TypePredicateKind.Identifier);
      expect(isStrPred.getParameterName()).to.equal("x");
      expect(isStrPred.getParameterIndex()).to.equal(0);
      expect(isStrPred.getTypeOrThrow().getText()).to.equal("string");
      expect(typeChecker.getTypePredicateOfSignature(isStrSig)).to.equal(isStrPred);
      expect(isStrSig.getTypePredicate()).to.equal(isStrPred);

      const assertDefinedPred = typeChecker.getTypePredicateOfSignature(sourceFile.getFunctionOrThrow("assertDefined").getSignature())!;
      expect(assertDefinedPred.getKind()).to.equal(TypePredicateKind.AssertsIdentifier);
      expect(assertDefinedPred.getParameterName()).to.equal("x");
      expect(assertDefinedPred.getType()).to.be.undefined;

      const assertNumPred = typeChecker.getTypePredicateOfSignature(sourceFile.getFunctionOrThrow("assertNum").getSignature())!;
      expect(assertNumPred.getKind()).to.equal(TypePredicateKind.AssertsIdentifier);
      expect(assertNumPred.getParameterName()).to.equal("x");
      expect(assertNumPred.getTypeOrThrow().getText()).to.equal("number");

      const baseClass = sourceFile.getClassOrThrow("Base");
      const isSubPred = typeChecker.getTypePredicateOfSignature(baseClass.getMethodOrThrow("isSub").getSignature())!;
      expect(isSubPred.getKind()).to.equal(TypePredicateKind.This);
      expect(isSubPred.getParameterName()).to.be.undefined;
      expect(isSubPred.getTypeOrThrow().getText()).to.equal("Sub");

      const assertValidPred = typeChecker.getTypePredicateOfSignature(baseClass.getMethodOrThrow("assertValid").getSignature())!;
      expect(assertValidPred.getKind()).to.equal(TypePredicateKind.AssertsThis);
      expect(assertValidPred.getType()).to.be.undefined;

      const assertSubPred = typeChecker.getTypePredicateOfSignature(baseClass.getMethodOrThrow("assertSub").getSignature())!;
      expect(assertSubPred.getKind()).to.equal(TypePredicateKind.AssertsThis);
      expect(assertSubPred.getTypeOrThrow().getText()).to.equal("Sub");
    });
  });

  describe(nameof<TypeChecker>("getTypePredicateOfSignatureOrThrow"), () => {
    it("should get the type predicate when it exists", () => {
      const { sourceFile, project } = getInfoFromText("function isStr(x: unknown): x is string { return typeof x === 'string'; }");
      const signature = sourceFile.getFunctionOrThrow("isStr").getSignature();
      const pred = project.getTypeChecker().getTypePredicateOfSignatureOrThrow(signature);
      expect(pred.getText()).to.equal("x is string");
    });

    it("should throw when the signature has no type predicate", () => {
      const { sourceFile, project } = getInfoFromText("function f(x: number): boolean { return x > 0; }");
      const signature = sourceFile.getFunctionOrThrow("f").getSignature();
      const typeChecker = project.getTypeChecker();
      expect(() => typeChecker.getTypePredicateOfSignatureOrThrow(signature)).to.throw(
        errors.InvalidOperationError,
        "Expected to find a type predicate.",
      );
      expect(() => typeChecker.getTypePredicateOfSignatureOrThrow(signature, "Custom message.")).to.throw(
        errors.InvalidOperationError,
        "Custom message.",
      );
      expect(() => typeChecker.getTypePredicateOfSignatureOrThrow(signature, () => "Lazy message.")).to.throw(
        errors.InvalidOperationError,
        "Lazy message.",
      );
    });
  });

  describe(nameof<TypeChecker>("signatureToString"), () => {
    it("should format signatures with optional enclosingNode and flags", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const repeated = "o".repeat(200);
      project.createSourceFile("/other.ts", "export interface Bar { b: string; }");
      const mainFile = project.createSourceFile(
        "/main.ts",
        `import { Bar } from "./other";
export function fn(this: Bar, x: Bar): x is Bar { return true; }
export declare function longFn(x: { a${repeated}: string; b${repeated}: number }): { c${repeated}: boolean };`,
      );
      const consumerFile = project.createSourceFile("/consumer.ts", "export const y = 1;");
      const typeChecker = project.getTypeChecker();

      const fnSig = mainFile.getFunctionOrThrow("fn").getSignature();
      expect(typeChecker.signatureToString(fnSig)).to.equal("(this: Bar, x: Bar): x is Bar");
      expect(typeChecker.signatureToString(fnSig, mainFile)).to.equal("(this: Bar, x: Bar): x is Bar");
      expect(typeChecker.signatureToString(fnSig, consumerFile)).to.equal(
        `(this: import("./other").Bar, x: import("./other").Bar): x is import("./other").Bar`,
      );
      expect(typeChecker.signatureToString(fnSig, undefined, TypeFormatFlags.WriteArrowStyleSignature)).to.equal(
        "(this: Bar, x: Bar) => x is Bar",
      );
      expect(typeChecker.signatureToString(fnSig, undefined, TypeFormatFlags.OmitThisParameter)).to.equal("(x: Bar): x is Bar");

      const longSig = mainFile.getFunctionOrThrow("longFn").getSignature();
      expect(typeChecker.signatureToString(longSig)).to.include("...");
      expect(typeChecker.signatureToString(longSig, undefined, TypeFormatFlags.NoTruncation)).to.not.include("...");
    });
  });

  describe(nameof<TypeChecker>("typePredicateToString"), () => {
    it("should format type predicates with optional enclosingNode and flags", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("/other.ts", "export interface Bar { b: string; }");
      const mainFile = project.createSourceFile(
        "/main.ts",
        `import { Bar } from "./other";
export function isBar(x: unknown): x is Bar { return true; }
export function isStrings(x: unknown): x is string[] { return true; }
export function assertDefined(x: unknown): asserts x { if (!x) throw new Error(); }`,
      );
      const consumerFile = project.createSourceFile("/consumer.ts", "export const y = 1;");
      const typeChecker = project.getTypeChecker();

      const barPred = mainFile.getFunctionOrThrow("isBar").getSignature().getTypePredicateOrThrow();
      expect(typeChecker.typePredicateToString(barPred)).to.equal("x is Bar");
      expect(typeChecker.typePredicateToString(barPred, mainFile, TypeFormatFlags.None)).to.equal("x is Bar");
      expect(typeChecker.typePredicateToString(barPred, consumerFile, TypeFormatFlags.None)).to.equal(`x is import("./other").Bar`);
      expect(typeChecker.typePredicateToString(barPred, undefined, TypeFormatFlags.UseFullyQualifiedType)).to.equal(`x is import("/other").Bar`);

      const stringsPred = mainFile.getFunctionOrThrow("isStrings").getSignature().getTypePredicateOrThrow();
      expect(typeChecker.typePredicateToString(stringsPred)).to.equal("x is string[]");
      expect(typeChecker.typePredicateToString(stringsPred, undefined, TypeFormatFlags.WriteArrayAsGenericType)).to.equal("x is Array<string>");

      const assertPred = mainFile.getFunctionOrThrow("assertDefined").getSignature().getTypePredicateOrThrow();
      expect(typeChecker.typePredicateToString(assertPred)).to.equal("asserts x");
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

  describe(nameof<TypeChecker>("getIndexTypeOfType"), () => {
    it("should return undefined when no matching index signature exists", () => {
      const { sourceFile, project } = getInfoFromText(
        "interface Empty {} interface NonIndexed { a: string; } interface OtherIndexed { [k: symbol]: boolean; [k: `id_${number}`]: string; }",
      );
      const typeChecker = project.getTypeChecker();

      for (const name of ["Empty", "NonIndexed", "OtherIndexed"]) {
        const type = sourceFile.getInterfaceOrThrow(name).getType();
        expect(typeChecker.getIndexTypeOfType(type, IndexKind.String)).to.be.undefined;
        expect(typeChecker.getIndexTypeOfType(type, IndexKind.Number)).to.be.undefined;
      }
    });

    it("should get only the string index type when only a string index signature exists", () => {
      const { sourceFile, project } = getInfoFromText("interface StringOnly { readonly [k: string]: number; }");
      const type = sourceFile.getInterfaceOrThrow("StringOnly").getType();
      const typeChecker = project.getTypeChecker();

      expect(typeChecker.getIndexTypeOfType(type, IndexKind.String)!.getText()).to.equal("number");
      expect(typeChecker.getIndexTypeOfType(type, IndexKind.Number)).to.be.undefined;
    });

    it("should get only the number index type when only a number index signature exists", () => {
      const { sourceFile, project } = getInfoFromText("interface NumberOnly { [k: number]: boolean; }");
      const type = sourceFile.getInterfaceOrThrow("NumberOnly").getType();
      const typeChecker = project.getTypeChecker();

      expect(typeChecker.getIndexTypeOfType(type, IndexKind.Number)!.getText()).to.equal("boolean");
      expect(typeChecker.getIndexTypeOfType(type, IndexKind.String)).to.be.undefined;
    });

    it("should get both string and number index types and return cached wrappers", () => {
      const { sourceFile, project } = getInfoFromText("interface Indexed { readonly [k: string]: object; [k: number]: Date; }");
      const type = sourceFile.getInterfaceOrThrow("Indexed").getType();
      const typeChecker = project.getTypeChecker();

      const stringIndexType = typeChecker.getIndexTypeOfType(type, IndexKind.String)!;
      const numberIndexType = typeChecker.getIndexTypeOfType(type, IndexKind.Number)!;
      expect(stringIndexType.getText()).to.equal("object");
      expect(numberIndexType.getText()).to.equal("Date");
      expect(stringIndexType).to.equal(type.getIndexTypeOfType(IndexKind.String));
      expect(numberIndexType).to.equal(type.getIndexTypeOfType(IndexKind.Number));
      expect(stringIndexType).to.equal(type.getStringIndexType());
      expect(numberIndexType).to.equal(type.getNumberIndexType());
      expect(stringIndexType).to.equal(typeChecker.getIndexInfoOfType(type, IndexKind.String)!.getType());
      expect(numberIndexType).to.equal(typeChecker.getIndexInfoOfType(type, IndexKind.Number)!.getType());
      expect(typeChecker.getIndexTypeOfType(type, ts.IndexKind.String)).to.equal(stringIndexType);
      expect(typeChecker.getIndexTypeOfType(type, ts.IndexKind.Number)).to.equal(numberIndexType);
    });
  });

  describe(nameof<TypeChecker>("getIndexTypeOfTypeOrThrow"), () => {
    it("should get the index type when it exists", () => {
      const { sourceFile, project } = getInfoFromText("interface Indexed { [k: string]: number; [k: number]: boolean; }");
      const type = sourceFile.getInterfaceOrThrow("Indexed").getType();
      const typeChecker = project.getTypeChecker();

      expect(typeChecker.getIndexTypeOfTypeOrThrow(type, IndexKind.String).getText()).to.equal("number");
      expect(typeChecker.getIndexTypeOfTypeOrThrow(type, IndexKind.Number).getText()).to.equal("boolean");
    });

    it("should throw when no matching index type exists", () => {
      const { sourceFile, project } = getInfoFromText("interface Empty {}");
      const type = sourceFile.getInterfaceOrThrow("Empty").getType();
      const typeChecker = project.getTypeChecker();

      expect(() => typeChecker.getIndexTypeOfTypeOrThrow(type, IndexKind.String))
        .to.throw(errors.InvalidOperationError, "Expected to find a string index type.");
      expect(() => typeChecker.getIndexTypeOfTypeOrThrow(type, IndexKind.Number))
        .to.throw(errors.InvalidOperationError, "Expected to find a number index type.");
      expect(() => typeChecker.getIndexTypeOfTypeOrThrow(type, IndexKind.String, "Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => typeChecker.getIndexTypeOfTypeOrThrow(type, IndexKind.Number, () => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<TypeChecker>("getAwaitedTypeOrThrow"), () => {
    it("should get the awaited type when it exists", () => {
      const { sourceFile, project } = getInfoFromText("declare const p: Promise<string>; declare const n: number;", { includeLibDts: true });
      const typeChecker = project.getTypeChecker();

      expect(typeChecker.getAwaitedTypeOrThrow(sourceFile.getVariableDeclarationOrThrow("p").getType()).getText()).to.equal("string");
      expect(typeChecker.getAwaitedTypeOrThrow(sourceFile.getVariableDeclarationOrThrow("n").getType()).getText()).to.equal("number");
    });

    it("should throw when the awaited type does not exist", () => {
      const { sourceFile, project } = getInfoFromText(
        "interface CircularThenable { then(onfulfilled: (value: CircularThenable) => void): void; } declare const c: CircularThenable;",
        { includeLibDts: true },
      );
      const typeChecker = project.getTypeChecker();
      const circularType = sourceFile.getVariableDeclarationOrThrow("c").getType();

      expect(() => typeChecker.getAwaitedTypeOrThrow(circularType))
        .to.throw(errors.InvalidOperationError, "Expected to find an awaited type.");
      expect(() => typeChecker.getAwaitedTypeOrThrow(circularType, "Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => typeChecker.getAwaitedTypeOrThrow(circularType, () => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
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

  describe(nameof<TypeChecker>("getAnyType"), () => {
    it("should get the intrinsic any type", () => {
      const { project } = getInfoFromText("");
      const typeChecker = project.getTypeChecker();
      const anyType = typeChecker.getAnyType();
      const stringType = typeChecker.getStringType();

      expect(anyType.isAny()).to.be.true;
      expect(anyType.getText()).to.equal("any");
      expect(typeChecker.isTypeAssignableTo(stringType, anyType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(anyType, stringType)).to.be.true;
    });
  });

  describe(nameof<TypeChecker>("getStringType"), () => {
    it("should get the intrinsic string type", () => {
      const { sourceFile, project } = getInfoFromText("declare const a: string; const b = 'hello';");
      const typeChecker = project.getTypeChecker();
      const stringType = typeChecker.getStringType();

      expect(stringType.isString()).to.be.true;
      expect(stringType.getText()).to.equal("string");
      expect(stringType).to.equal(sourceFile.getVariableDeclarationOrThrow("a").getType());
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("b").getType(), stringType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(stringType, sourceFile.getVariableDeclarationOrThrow("b").getType())).to.be.false;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getNumberType(), stringType)).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getStringLiteralType"), () => {
    it("should get string literal types", () => {
      const { sourceFile, project } = getInfoFromText("const a = 'hello';");
      const typeChecker = project.getTypeChecker();
      const helloType = typeChecker.getStringLiteralType("hello");
      const worldType = typeChecker.getStringLiteralType("world");
      const emptyType = typeChecker.getStringLiteralType("");

      expect(helloType.isStringLiteral()).to.be.true;
      expect(helloType.getText()).to.equal(`"hello"`);
      expect(helloType.getLiteralValue()).to.equal("hello");
      expect(helloType.compilerType.value).to.equal("hello");
      expect(emptyType.getText()).to.equal(`""`);
      expect(emptyType.getLiteralValue()).to.equal("");
      expect(typeChecker.isTypeAssignableTo(helloType, typeChecker.getStringType())).to.be.true;
      expect(typeChecker.isTypeAssignableTo(helloType, worldType)).to.be.false;
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("a").getType(), helloType)).to.be.true;
    });
  });

  describe(nameof<TypeChecker>("getNumberType"), () => {
    it("should get the intrinsic number type", () => {
      const { sourceFile, project } = getInfoFromText("declare const a: number; const b = 42;");
      const typeChecker = project.getTypeChecker();
      const numberType = typeChecker.getNumberType();

      expect(numberType.isNumber()).to.be.true;
      expect(numberType.getText()).to.equal("number");
      expect(numberType).to.equal(sourceFile.getVariableDeclarationOrThrow("a").getType());
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("b").getType(), numberType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getStringType(), numberType)).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getNumberLiteralType"), () => {
    it("should get number literal types", () => {
      const { sourceFile, project } = getInfoFromText("const a = 42;");
      const typeChecker = project.getTypeChecker();
      const fortyTwoType = typeChecker.getNumberLiteralType(42);
      const negativeType = typeChecker.getNumberLiteralType(-3.5);
      const zeroType = typeChecker.getNumberLiteralType(0);

      expect(fortyTwoType.isNumberLiteral()).to.be.true;
      expect(fortyTwoType.getText()).to.equal("42");
      expect(fortyTwoType.getLiteralValue()).to.equal(42);
      expect(fortyTwoType.compilerType.value).to.equal(42);
      expect(negativeType.getText()).to.equal("-3.5");
      expect(negativeType.getLiteralValue()).to.equal(-3.5);
      expect(zeroType.getText()).to.equal("0");
      expect(typeChecker.isTypeAssignableTo(fortyTwoType, typeChecker.getNumberType())).to.be.true;
      expect(typeChecker.isTypeAssignableTo(fortyTwoType, negativeType)).to.be.false;
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("a").getType(), fortyTwoType)).to.be.true;
    });
  });

  describe(nameof<TypeChecker>("getBigIntType"), () => {
    it("should get the intrinsic bigint type", () => {
      const { sourceFile, project } = getInfoFromText("declare const a: bigint; const b = 42n;");
      const typeChecker = project.getTypeChecker();
      const bigIntType = typeChecker.getBigIntType();

      expect(bigIntType.isBigInt()).to.be.true;
      expect(bigIntType.getText()).to.equal("bigint");
      expect(bigIntType).to.equal(sourceFile.getVariableDeclarationOrThrow("a").getType());
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("b").getType(), bigIntType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getNumberType(), bigIntType)).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getBigIntLiteralType"), () => {
    it("should get bigint literal types from bigint values", () => {
      const { sourceFile, project } = getInfoFromText("const a = 42n;");
      const typeChecker = project.getTypeChecker();
      const positiveType = typeChecker.getBigIntLiteralType(42n);
      const negativeType = typeChecker.getBigIntLiteralType(-42n);
      const zeroType = typeChecker.getBigIntLiteralType(0n);
      const negZeroType = typeChecker.getBigIntLiteralType(-0n);
      const largeType = typeChecker.getBigIntLiteralType(9007199254740993123456789n);

      expect(positiveType.isBigIntLiteral()).to.be.true;
      expect(positiveType.getText()).to.equal("42n");
      expect(positiveType.getLiteralValue()).to.equal(42n);
      expect(positiveType.compilerType.value).to.equal(42n);
      expect(negativeType.isBigIntLiteral()).to.be.true;
      expect(negativeType.getText()).to.equal("-42n");
      expect(negativeType.getLiteralValue()).to.equal(-42n);
      expect(zeroType.getText()).to.equal("0n");
      expect(negZeroType).to.equal(zeroType);
      expect(largeType.getText()).to.equal("9007199254740993123456789n");
      expect(typeChecker.isTypeAssignableTo(positiveType, typeChecker.getBigIntType())).to.be.true;
      expect(typeChecker.isTypeAssignableTo(positiveType, negativeType)).to.be.false;
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("a").getType(), positiveType)).to.be.true;
    });

    it("should get bigint literal types from PseudoBigInt values", () => {
      const { project } = getInfoFromText("");
      const typeChecker = project.getTypeChecker();
      const positiveType = typeChecker.getBigIntLiteralType({ negative: false, base10Value: "42" });
      const negativeType = typeChecker.getBigIntLiteralType({ negative: true, base10Value: "42" });

      expect(positiveType).to.equal(typeChecker.getBigIntLiteralType(42n));
      expect(negativeType).to.equal(typeChecker.getBigIntLiteralType(-42n));
      expect(positiveType.getText()).to.equal("42n");
      expect(negativeType.getText()).to.equal("-42n");
    });
  });

  describe(nameof<TypeChecker>("getBooleanType"), () => {
    it("should get the intrinsic boolean type", () => {
      const { sourceFile, project } = getInfoFromText("declare const a: boolean;");
      const typeChecker = project.getTypeChecker();
      const booleanType = typeChecker.getBooleanType();

      expect(booleanType.isBoolean()).to.be.true;
      expect(booleanType.getText()).to.equal("boolean");
      expect(booleanType).to.equal(sourceFile.getVariableDeclarationOrThrow("a").getType());
      expect(typeChecker.isTypeAssignableTo(typeChecker.getTrueType(), booleanType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getFalseType(), booleanType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getStringType(), booleanType)).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getUnknownType"), () => {
    it("should get the intrinsic unknown type", () => {
      const { project } = getInfoFromText("");
      const typeChecker = project.getTypeChecker();
      const unknownType = typeChecker.getUnknownType();
      const stringType = typeChecker.getStringType();

      expect(unknownType.isUnknown()).to.be.true;
      expect(unknownType.getText()).to.equal("unknown");
      expect(typeChecker.isTypeAssignableTo(stringType, unknownType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(unknownType, stringType)).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getFalseType"), () => {
    it("should get the intrinsic false type", () => {
      const { sourceFile, project } = getInfoFromText("const a = false;");
      const typeChecker = project.getTypeChecker();
      const falseType = typeChecker.getFalseType();

      expect(falseType.isBooleanLiteral()).to.be.true;
      expect(falseType.getText()).to.equal("false");
      expect(typeChecker.isTypeAssignableTo(falseType, typeChecker.getBooleanType())).to.be.true;
      expect(typeChecker.isTypeAssignableTo(falseType, typeChecker.getTrueType())).to.be.false;
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("a").getType(), falseType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(falseType, sourceFile.getVariableDeclarationOrThrow("a").getType())).to.be.true;
    });
  });

  describe(nameof<TypeChecker>("getTrueType"), () => {
    it("should get the intrinsic true type", () => {
      const { sourceFile, project } = getInfoFromText("const a = true;");
      const typeChecker = project.getTypeChecker();
      const trueType = typeChecker.getTrueType();

      expect(trueType.isBooleanLiteral()).to.be.true;
      expect(trueType.getText()).to.equal("true");
      expect(typeChecker.isTypeAssignableTo(trueType, typeChecker.getBooleanType())).to.be.true;
      expect(typeChecker.isTypeAssignableTo(trueType, typeChecker.getFalseType())).to.be.false;
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("a").getType(), trueType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(trueType, sourceFile.getVariableDeclarationOrThrow("a").getType())).to.be.true;
    });
  });

  describe(nameof<TypeChecker>("getVoidType"), () => {
    it("should get the intrinsic void type", () => {
      const { project } = getInfoFromText("", { compilerOptions: { strictNullChecks: true } });
      const typeChecker = project.getTypeChecker();
      const voidType = typeChecker.getVoidType();

      expect(voidType.isVoid()).to.be.true;
      expect(voidType.getText()).to.equal("void");
      expect(typeChecker.isTypeAssignableTo(typeChecker.getUndefinedType(), voidType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(voidType, typeChecker.getUndefinedType())).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getUndefinedType"), () => {
    it("should get the intrinsic undefined type", () => {
      const { project } = getInfoFromText("", { compilerOptions: { strictNullChecks: true } });
      const typeChecker = project.getTypeChecker();
      const undefinedType = typeChecker.getUndefinedType();

      expect(undefinedType.isUndefined()).to.be.true;
      expect(undefinedType.getText()).to.equal("undefined");
      expect(typeChecker.isTypeAssignableTo(undefinedType, typeChecker.getStringType())).to.be.false;
      expect(typeChecker.isTypeAssignableTo(undefinedType, typeChecker.getNullType())).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getNullType"), () => {
    it("should get the intrinsic null type", () => {
      const { project } = getInfoFromText("", { compilerOptions: { strictNullChecks: true } });
      const typeChecker = project.getTypeChecker();
      const nullType = typeChecker.getNullType();

      expect(nullType.isNull()).to.be.true;
      expect(nullType.getText()).to.equal("null");
      expect(typeChecker.isTypeAssignableTo(nullType, typeChecker.getStringType())).to.be.false;
      expect(typeChecker.isTypeAssignableTo(nullType, typeChecker.getUndefinedType())).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getESSymbolType"), () => {
    it("should get the intrinsic symbol type", () => {
      const { sourceFile, project } = getInfoFromText("declare const a: symbol; declare const b: unique symbol;");
      const typeChecker = project.getTypeChecker();
      const symbolType = typeChecker.getESSymbolType();

      expect((symbolType.getFlags() & TypeFlags.ESSymbol) !== 0).to.be.true;
      expect(symbolType.getText()).to.equal("symbol");
      expect(symbolType).to.equal(sourceFile.getVariableDeclarationOrThrow("a").getType());
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("b").getType(), symbolType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getStringType(), symbolType)).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getNeverType"), () => {
    it("should get the intrinsic never type", () => {
      const { project } = getInfoFromText("");
      const typeChecker = project.getTypeChecker();
      const neverType = typeChecker.getNeverType();
      const stringType = typeChecker.getStringType();

      expect(neverType.isNever()).to.be.true;
      expect(neverType.getText()).to.equal("never");
      expect(typeChecker.isTypeAssignableTo(neverType, stringType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(stringType, neverType)).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getNonPrimitiveType"), () => {
    it("should get the intrinsic object type", () => {
      const { sourceFile, project } = getInfoFromText("declare const a: object; const b = { x: 1 };", {
        compilerOptions: { strictNullChecks: true },
      });
      const typeChecker = project.getTypeChecker();
      const nonPrimitiveType = typeChecker.getNonPrimitiveType();

      expect((nonPrimitiveType.getFlags() & TypeFlags.NonPrimitive) !== 0).to.be.true;
      expect(nonPrimitiveType.getText()).to.equal("object");
      expect(nonPrimitiveType).to.equal(sourceFile.getVariableDeclarationOrThrow("a").getType());
      expect(typeChecker.isTypeAssignableTo(sourceFile.getVariableDeclarationOrThrow("b").getType(), nonPrimitiveType)).to.be.true;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getStringType(), nonPrimitiveType)).to.be.false;
      expect(typeChecker.isTypeAssignableTo(typeChecker.getNullType(), nonPrimitiveType)).to.be.false;
    });
  });
});
