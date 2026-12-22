import { errors, IndexKind, nameof, SymbolFlags, SyntaxKind, ts, TypeFlags, TypeFormatFlags, TypePredicateKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import { CallExpression, NamedNode, Node, Signature, SourceFile, Symbol, Type, TypeChecker, TypeParameter } from "../../../compiler";
import { SymbolFlags as MainSymbolFlags } from "../../../main";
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

    it("should return undefined for untyped, never, and non-callable calls", () => {
      const { sourceFile, project } = getInfoFromText(
        `
foo();
const anyVal: any = 1;
anyVal();
declare const fnType: Function;
fnType();
declare const neverVal: never;
neverVal();
declare const unknownVal: unknown;
unknownVal();
const numVal = 1;
(numVal as number)();
declare const partialCallable: (() => void) | number;
partialCallable();
`,
        { compilerOptions: { strict: true }, includeLibDts: true },
      );
      const typeChecker = project.getTypeChecker();
      const calls = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);
      expect(calls).to.have.lengthOf(7);
      for (const call of calls)
        expect(typeChecker.getResolvedSignature(call), call.getText()).to.be.undefined;
    });

    it("should resolve merged signatures for unions of callable types", () => {
      const { sourceFile, project } = getInfoFromText(
        `
interface Box<T> { value: T; }
declare const fn1: ((a: string) => number) | ((a: string) => boolean);
fn1("x");
declare const fn2: (<T>(a: T) => T[]) | (<U>(a: U) => Box<U>);
fn2(1);
declare const fn3: Function | (() => number);
fn3();
declare const fn4: (() => any) | (() => any);
fn4();
declare const fn5: (() => never) | (() => never);
fn5();
declare const fn6: Function | (() => any);
fn6();
declare const fn7: (Function | (() => number)) | undefined;
fn7?.();
declare const fn8: Function | undefined;
fn8?.();
`,
        { compilerOptions: { strict: true }, includeLibDts: true },
      );
      const typeChecker = project.getTypeChecker();
      const calls = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);

      const sig1 = typeChecker.getResolvedSignature(calls[0])!;
      expect(sig1).to.not.be.undefined;
      expect(sig1.getReturnType().getText()).to.equal("number | boolean");
      expect(sig1.getParameters().map(p => p.getName())).to.deep.equal(["a"]);
      expect(sig1.getText()).to.equal("(a: string): number | boolean");

      const sig2 = typeChecker.getResolvedSignature(calls[1])!;
      expect(sig2).to.not.be.undefined;
      expect(sig2.getReturnType().getText()).to.equal("number[] | Box<number>");
      expect(sig2.getTypeArguments().map(t => t.getText())).to.deep.equal(["number"]);

      const sig3 = typeChecker.getResolvedSignature(calls[2])!;
      expect(sig3).to.not.be.undefined;
      expect(sig3.getDeclarationIfExists()).to.be.undefined;
      expect(sig3.getReturnType().getText()).to.equal("any");
      expect(sig3.getText()).to.equal("(): any");

      const sig4 = typeChecker.getResolvedSignature(calls[3])!;
      expect(sig4).to.not.be.undefined;
      expect(sig4.getReturnType().getText()).to.equal("any");
      expect(sig4.getText()).to.equal("(): any");

      const sig5 = typeChecker.getResolvedSignature(calls[4])!;
      expect(sig5).to.not.be.undefined;
      expect(sig5.getReturnType().getText()).to.equal("never");
      expect(sig5.getText()).to.equal("(): never");

      const sig6 = typeChecker.getResolvedSignature(calls[5])!;
      expect(sig6).to.not.be.undefined;
      expect(sig6.getDeclarationIfExists()).to.be.undefined;
      expect(sig6.getReturnType().getText()).to.equal("any");

      const sig7 = typeChecker.getResolvedSignature(calls[6])!;
      expect(sig7).to.not.be.undefined;
      expect(sig7.getDeclarationIfExists()).to.be.undefined;
      expect(sig7.getReturnType().getText()).to.equal("any");

      expect(typeChecker.getResolvedSignature(calls[7])).to.be.undefined;
    });

    it("should resolve synthesized default construct signatures and super calls without declarations", () => {
      const { sourceFile, project } = getInfoFromText(
        `
class Plain { x = 1; }
class GenericBox<T> { value?: T; }
class Other { y = 2; }
class Sub extends Plain { constructor() { super(); } }
declare const MixinAny: typeof Plain & (new (...args: any[]) => any);
declare const MixinNever: typeof Plain & (new (...args: any[]) => never);
class SubAny extends MixinAny { constructor() { super(); } }
class SubBaseAny extends (null as any) { constructor() { super(); } }
class SubUndeclared extends UndeclaredBase { constructor() { super(); } }
declare const UnionCtor: typeof Plain | typeof Other;
declare const IntersectCtor: typeof Plain & typeof Other;
const a = new Plain();
const b = new GenericBox<string>();
const c = new UnionCtor();
const d = new IntersectCtor(123);
const e = new MixinAny();
const f = new MixinNever();
`,
        { compilerOptions: { strict: true }, includeLibDts: true },
      );
      const typeChecker = project.getTypeChecker();

      const plainNew = sourceFile.getVariableDeclarationOrThrow("a").getInitializerIfKindOrThrow(SyntaxKind.NewExpression);
      const plainSig = typeChecker.getResolvedSignature(plainNew)!;
      expect(plainSig).to.not.be.undefined;
      expect(plainSig.getDeclarationIfExists()).to.be.undefined;
      expect(plainSig.getReturnType().getText()).to.equal("Plain");
      expect(plainSig.getParameters()).to.have.lengthOf(0);
      expect(plainSig.getText()).to.equal("new (): Plain");

      const genericNew = sourceFile.getVariableDeclarationOrThrow("b").getInitializerIfKindOrThrow(SyntaxKind.NewExpression);
      const genericSig = typeChecker.getResolvedSignature(genericNew)!;
      expect(genericSig).to.not.be.undefined;
      expect(genericSig.getDeclarationIfExists()).to.be.undefined;
      expect(genericSig.getReturnType().getText()).to.equal("GenericBox<string>");
      expect(genericSig.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);

      const unionNew = sourceFile.getVariableDeclarationOrThrow("c").getInitializerIfKindOrThrow(SyntaxKind.NewExpression);
      const unionSig = typeChecker.getResolvedSignature(unionNew)!;
      expect(unionSig).to.not.be.undefined;
      expect(unionSig.getDeclarationIfExists()).to.be.undefined;
      expect(unionSig.getReturnType().getText()).to.equal("Other | Plain");

      const superCall = sourceFile.getClassOrThrow("Sub").getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      const superSig = typeChecker.getResolvedSignature(superCall)!;
      expect(superSig).to.not.be.undefined;
      expect(superSig.getDeclarationIfExists()).to.be.undefined;
      expect(superSig.getReturnType().getText()).to.equal("Plain");

      // synthesized mixin construct signatures collapsing to any/never still resolve
      const mixinAnyNew = sourceFile.getVariableDeclarationOrThrow("e").getInitializerIfKindOrThrow(SyntaxKind.NewExpression);
      const mixinAnySig = typeChecker.getResolvedSignature(mixinAnyNew)!;
      expect(mixinAnySig).to.not.be.undefined;
      expect(mixinAnySig.getDeclarationIfExists()).to.be.undefined;
      expect(mixinAnySig.getReturnType().getText()).to.equal("any");

      const mixinNeverNew = sourceFile.getVariableDeclarationOrThrow("f").getInitializerIfKindOrThrow(SyntaxKind.NewExpression);
      const mixinNeverSig = typeChecker.getResolvedSignature(mixinNeverNew)!;
      expect(mixinNeverSig).to.not.be.undefined;
      expect(mixinNeverSig.getDeclarationIfExists()).to.be.undefined;
      expect(mixinNeverSig.getReturnType().getText()).to.equal("never");

      const subAnySuperCall = sourceFile.getClassOrThrow("SubAny").getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      const subAnySuperSig = typeChecker.getResolvedSignature(subAnySuperCall)!;
      expect(subAnySuperSig).to.not.be.undefined;
      expect(subAnySuperSig.getDeclarationIfExists()).to.be.undefined;
      expect(subAnySuperSig.getReturnType().getText()).to.equal("any");

      const subBaseAnySuperCall = sourceFile.getClassOrThrow("SubBaseAny").getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      expect(typeChecker.getResolvedSignature(subBaseAnySuperCall)).to.be.undefined;

      const subUndeclaredSuperCall = sourceFile.getClassOrThrow("SubUndeclared").getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      expect(typeChecker.getResolvedSignature(subUndeclaredSuperCall)).to.be.undefined;

      // repeated calls on overload failure preserve the cached signature without side effects
      const intersectNew = sourceFile.getVariableDeclarationOrThrow("d").getInitializerIfKindOrThrow(SyntaxKind.NewExpression);
      const intersectSig1 = typeChecker.getResolvedSignature(intersectNew)!;
      const intersectSig2 = typeChecker.getResolvedSignature(intersectNew)!;
      expect(intersectSig1).to.not.be.undefined;
      expect(intersectSig1.getDeclarationIfExists()).to.be.undefined;
      expect(intersectSig1).to.equal(intersectSig2);
    });

    it("should handle new expressions, tagged templates, decorators, JSX elements, and instanceof expressions", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: { strict: true, experimentalDecorators: true, jsx: ts.JsxEmit.React },
      });
      const sourceFile = project.createSourceFile(
        "/test.tsx",
        `
declare namespace JSX {
  interface IntrinsicElements { div: { id?: string }; }
  interface Element {}
}
abstract class AbstractClass {}
class PrivateCtor { private constructor() {} }
class ExplicitCtor { constructor(x: string) {} }
declare const anyVal: any;
const n1 = new ExplicitCtor("a");
const n2 = new UndeclaredClass();
const n3 = new anyVal();
const n4 = new AbstractClass();
const n5 = new PrivateCtor();

function tag<T>(strings: TemplateStringsArray, value: T): T { return value; }
const t1 = tag\`hello \${123}\`;
const t2 = undeclaredTag\`hello\`;
const t3 = anyVal\`hello\`;

function dec(target: any) {}
@dec
@undeclaredDec
@anyVal
class Decorated {}

class MixinBase {}
declare const MixinComp: typeof MixinBase & (new (...args: any[]) => any);
function Comp<T>(props: { value: T }) { return null as any; }
declare const AnyComp: any;
declare const TagStr: string;
const j1 = <Comp value={123} />;
const j2 = <Comp value="hi"></Comp>;
const j3 = <div id="a" />;
const j4 = <UndeclaredComp />;
const j5 = <AnyComp />;
const j6 = <TagStr />;
const j7 = <MixinComp />;

const customInst = { [Symbol.hasInstance](x: unknown): x is string { return typeof x === "string"; } };
const i1 = "a" instanceof customInst;
const i2 = "a" instanceof anyVal;
const i3 = "a" instanceof (123 as any as number);
`,
      );
      const typeChecker = project.getTypeChecker();

      const n1Sig = typeChecker.getResolvedSignature(
        sourceFile.getVariableDeclarationOrThrow("n1").getInitializerIfKindOrThrow(SyntaxKind.NewExpression),
      )!;
      expect(n1Sig.getDeclaration()).to.equal(sourceFile.getClassOrThrow("ExplicitCtor").getConstructors()[0]);
      expect(typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("n2").getInitializerIfKindOrThrow(SyntaxKind.NewExpression))).to.be
        .undefined;
      expect(typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("n3").getInitializerIfKindOrThrow(SyntaxKind.NewExpression))).to.be
        .undefined;
      expect(typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("n4").getInitializerIfKindOrThrow(SyntaxKind.NewExpression))).to.be
        .undefined;
      expect(typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("n5").getInitializerIfKindOrThrow(SyntaxKind.NewExpression))).to.be
        .undefined;

      const t1Sig = typeChecker.getResolvedSignature(
        sourceFile.getVariableDeclarationOrThrow("t1").getInitializerIfKindOrThrow(SyntaxKind.TaggedTemplateExpression),
      )!;
      expect(t1Sig.getDeclaration()).to.equal(sourceFile.getFunctionOrThrow("tag"));
      expect(t1Sig.getTypeArguments().map(t => t.getText())).to.deep.equal(["123"]);
      expect(
        typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("t2").getInitializerIfKindOrThrow(SyntaxKind.TaggedTemplateExpression)),
      ).to.be.undefined;
      expect(
        typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("t3").getInitializerIfKindOrThrow(SyntaxKind.TaggedTemplateExpression)),
      ).to.be.undefined;

      const decorators = sourceFile.getClassOrThrow("Decorated").getDecorators();
      expect(typeChecker.getResolvedSignature(decorators[0])!.getDeclaration()).to.equal(sourceFile.getFunctionOrThrow("dec"));
      expect(typeChecker.getResolvedSignature(decorators[1])).to.be.undefined;
      expect(typeChecker.getResolvedSignature(decorators[2])).to.be.undefined;

      const j1Sig = typeChecker.getResolvedSignature(
        sourceFile.getVariableDeclarationOrThrow("j1").getInitializerIfKindOrThrow(SyntaxKind.JsxSelfClosingElement),
      )!;
      expect(j1Sig.getDeclaration()).to.equal(sourceFile.getFunctionOrThrow("Comp"));
      expect(j1Sig.getTypeArguments().map(t => t.getText())).to.deep.equal(["number"]);

      const j2Opening = sourceFile.getVariableDeclarationOrThrow("j2").getInitializerIfKindOrThrow(SyntaxKind.JsxElement).getOpeningElement();
      const j2Sig = typeChecker.getResolvedSignature(j2Opening)!;
      expect(j2Sig.getDeclaration()).to.equal(sourceFile.getFunctionOrThrow("Comp"));
      expect(j2Sig.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);

      const j3Sig = typeChecker.getResolvedSignature(
        sourceFile.getVariableDeclarationOrThrow("j3").getInitializerIfKindOrThrow(SyntaxKind.JsxSelfClosingElement),
      )!;
      expect(j3Sig.getReturnType().getText()).to.equal("JSX.Element");
      expect(j3Sig.getDeclarationIfExists()).to.be.undefined;
      expect(() => j3Sig.getDeclaration()).to.throw(errors.InvalidOperationError, "Expected to find a declaration for the signature.");
      expect(
        typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("j4").getInitializerIfKindOrThrow(SyntaxKind.JsxSelfClosingElement)),
      ).to.be.undefined;
      expect(
        typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("j5").getInitializerIfKindOrThrow(SyntaxKind.JsxSelfClosingElement)),
      ).to.be.undefined;
      expect(
        typeChecker.getResolvedSignature(sourceFile.getVariableDeclarationOrThrow("j6").getInitializerIfKindOrThrow(SyntaxKind.JsxSelfClosingElement)),
      ).to.be.undefined;
      const j7Sig = typeChecker.getResolvedSignature(
        sourceFile.getVariableDeclarationOrThrow("j7").getInitializerIfKindOrThrow(SyntaxKind.JsxSelfClosingElement),
      )!;
      expect(j7Sig).to.not.be.undefined;
      expect(j7Sig.getDeclarationIfExists()).to.be.undefined;
      expect(j7Sig.getReturnType().getText()).to.equal("any");

      const i1Expr = sourceFile.getVariableDeclarationOrThrow("i1").getInitializerIfKindOrThrow(SyntaxKind.BinaryExpression);
      const i1Sig = typeChecker.getResolvedSignature(i1Expr as any)!;
      expect(i1Sig.getTypePredicate()?.getText()).to.equal("x is string");

      const i2Expr = sourceFile.getVariableDeclarationOrThrow("i2").getInitializerIfKindOrThrow(SyntaxKind.BinaryExpression);
      expect(typeChecker.getResolvedSignature(i2Expr as any)).to.be.undefined;

      const i3Expr = sourceFile.getVariableDeclarationOrThrow("i3").getInitializerIfKindOrThrow(SyntaxKind.BinaryExpression);
      expect(typeChecker.getResolvedSignature(i3Expr as any)).to.be.undefined;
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

    it("should throw with custom message for unresolved calls and resolve synthesized signatures", () => {
      const { sourceFile, project } = getInfoFromText("class A {}\nconst a = new A();\nconst x: any = 1;\nx();");
      const typeChecker = project.getTypeChecker();

      const newExpr = sourceFile.getVariableDeclarationOrThrow("a").getInitializerIfKindOrThrow(SyntaxKind.NewExpression);
      expect(typeChecker.getResolvedSignatureOrThrow(newExpr).getReturnType().getText()).to.equal("A");

      const anyCall = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      expect(() => typeChecker.getResolvedSignatureOrThrow(anyCall, "Custom message.")).to.throw(
        errors.InvalidOperationError,
        "Custom message.",
      );
      expect(() => typeChecker.getResolvedSignatureOrThrow(anyCall, () => "Lazy message.")).to.throw(
        errors.InvalidOperationError,
        "Lazy message.",
      );
    });
  });

  describe(nameof<TypeChecker>("getTypeArgumentsForResolvedSignature"), () => {
    it("should return an empty array for non-generic calls and uninstantiated signatures", () => {
      const { sourceFile, project } = getInfoFromText(
        `
function regular(a: string): number { return a.length; }
function generic<T>(x: T): T { return x; }
class Box<T> { get(): T { return null!; } }
declare const box: Box<string>;
regular("hi");
box.get();
`,
      );
      const typeChecker = project.getTypeChecker();
      const calls = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);

      const regularTypeArgs = typeChecker.getTypeArgumentsForResolvedSignature(typeChecker.getResolvedSignatureOrThrow(calls[0]));
      assert<IsExact<typeof regularTypeArgs, Type[]>>(true);
      expect(regularTypeArgs).to.deep.equal([]);

      const uninstantiatedSig = sourceFile.getFunctionOrThrow("generic").getSignature();
      expect(typeChecker.getTypeArgumentsForResolvedSignature(uninstantiatedSig)).to.deep.equal([]);

      const boxGetTypeArgs = typeChecker.getTypeArgumentsForResolvedSignature(typeChecker.getResolvedSignatureOrThrow(calls[1]));
      expect(boxGetTypeArgs).to.deep.equal([]);
    });

    it("should get inferred, explicit, and defaulted type arguments and return cached types", () => {
      const { sourceFile, project } = getInfoFromText(
        `
function id<T>(x: T): T { return x; }
function pair<T, U = boolean>(a: T): [T, U] { return null!; }
function two<A, B>(a: A, b: B): [A, B] { return [a, b]; }
function overloaded<T>(a: T): T;
function overloaded(a: string): number;
function overloaded(a: any) { return a; }
class Box<T> {
  map<U>(fn: (value: T) => U): U { return null!; }
}
interface Item { count: number; }
function forward<TOuter>(x: TOuter) { return id(x); }
declare const box: Box<Item>;

id(42);
pair<string>("a");
two("a", 1);
overloaded(123);
box.map(item => item.count);
new Box<number>();
`,
        { compilerOptions: { strict: true } },
      );
      const typeChecker = project.getTypeChecker();
      const calls = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);

      // forward's call to id(x) is calls[0]
      const forwardSig = typeChecker.getResolvedSignatureOrThrow(calls[0]);
      const forwardTypeArgs = typeChecker.getTypeArgumentsForResolvedSignature(forwardSig);
      expect(forwardTypeArgs).to.have.lengthOf(1);
      expect(forwardTypeArgs[0]).to.be.instanceOf(TypeParameter);
      expect(forwardTypeArgs[0]).to.equal(sourceFile.getFunctionOrThrow("forward").getTypeParameterOrThrow("TOuter").getType());

      const idSig = typeChecker.getResolvedSignatureOrThrow(calls[1]);
      const idTypeArgs = typeChecker.getTypeArgumentsForResolvedSignature(idSig);
      expect(idTypeArgs.map(t => t.getText())).to.deep.equal(["42"]);
      expect(idTypeArgs[0]).to.equal(idSig.getTypeArguments()[0]);

      const pairSig = typeChecker.getResolvedSignatureOrThrow(calls[2]);
      const pairTypeArgs = typeChecker.getTypeArgumentsForResolvedSignature(pairSig);
      expect(pairTypeArgs.map(t => t.getText())).to.deep.equal(["string", "boolean"]);
      expect(pairTypeArgs[0]).to.equal(typeChecker.getStringType());
      expect(pairTypeArgs[1]).to.equal(typeChecker.getBooleanType());

      expect(typeChecker.getTypeArgumentsForResolvedSignature(typeChecker.getResolvedSignatureOrThrow(calls[3])).map(t => t.getText()))
        .to.deep.equal(["string", "number"]);
      expect(typeChecker.getTypeArgumentsForResolvedSignature(typeChecker.getResolvedSignatureOrThrow(calls[4])).map(t => t.getText()))
        .to.deep.equal(["123"]);
      expect(typeChecker.getTypeArgumentsForResolvedSignature(typeChecker.getResolvedSignatureOrThrow(calls[5])).map(t => t.getText()))
        .to.deep.equal(["number"]);

      const newExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NewExpression);
      expect(typeChecker.getTypeArgumentsForResolvedSignature(typeChecker.getResolvedSignatureOrThrow(newExpr)).map(t => t.getText()))
        .to.deep.equal(["number"]);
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

  describe(nameof<TypeChecker>("isArrayType"), () => {
    it("should return true only for Array and ReadonlyArray types from lib.d.ts", () => {
      const { sourceFile, project } = getInfoFromText(
        `
export {};
interface Array<T> { custom: T; }
interface ReadonlyArray<T> { customRo: T; }
interface SubArray<T> extends globalThis.Array<T> { extra: number; }
let arr: string[];
let genArr: globalThis.Array<string>;
let roArr: readonly string[];
let genRoArr: globalThis.ReadonlyArray<string>;
let shadowedArr: Array<string>;
let shadowedRoArr: ReadonlyArray<string>;
let subArr: SubArray<string>;
let tup: [string, number];
let roTup: readonly [string, number];
let emptyTup: [];
let unionArr: string[] | number[];
let str: string;
let obj: {};
let anyVal: any;
let unknownVal: unknown;
let neverVal: never;
let nullVal: null;
let undefVal: undefined;
`,
        { includeLibDts: true, compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();
      const getType = (name: string) => sourceFile.getVariableDeclarationOrThrow(name).getType();

      expect(typeChecker.isArrayType(getType("arr"))).to.be.true;
      expect(typeChecker.isArrayType(getType("genArr"))).to.be.true;
      expect(typeChecker.isArrayType(getType("roArr"))).to.be.true;
      expect(typeChecker.isArrayType(getType("genRoArr"))).to.be.true;
      expect(typeChecker.isArrayType(getType("genArr").getTargetTypeOrThrow())).to.be.true;

      for (
        const name of [
          "shadowedArr",
          "shadowedRoArr",
          "subArr",
          "tup",
          "roTup",
          "emptyTup",
          "unionArr",
          "str",
          "obj",
          "anyVal",
          "unknownVal",
          "neverVal",
          "nullVal",
          "undefVal",
        ]
      ) {
        expect(typeChecker.isArrayType(getType(name)), name).to.be.false;
      }
    });
  });

  describe(nameof<TypeChecker>("isArrayLikeType"), () => {
    it("should check assignability to ReadonlyArray<any>", () => {
      const { sourceFile, project } = getInfoFromText(
        `
interface SubArray<T> extends Array<T> { extra: number; }
interface SubReadonlyArray<T> extends ReadonlyArray<T> { extra: number; }
interface PlainArrayLike { readonly length: number; readonly [n: number]: string; }
let arr: string[];
let roArr: readonly string[];
let tup: [string, number];
let roTup: readonly [string, number];
let emptyTup: [];
let subArr: SubArray<string>;
let subRoArr: SubReadonlyArray<string>;
let unionArr: string[] | number[];
let anyVal: any;
let neverVal: never;
let plainArrayLike: PlainArrayLike;
let arrOrUndef: string[] | undefined;
let str: string;
let num: number;
let obj: {};
let unknownVal: unknown;
let nullVal: null;
let undefVal: undefined;
`,
        { includeLibDts: true, compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();
      const getType = (name: string) => sourceFile.getVariableDeclarationOrThrow(name).getType();

      for (const name of ["arr", "roArr", "tup", "roTup", "emptyTup", "subArr", "subRoArr", "unionArr", "anyVal", "neverVal"])
        expect(typeChecker.isArrayLikeType(getType(name)), name).to.be.true;

      for (const name of ["plainArrayLike", "arrOrUndef", "str", "num", "obj", "unknownVal", "nullVal", "undefVal"])
        expect(typeChecker.isArrayLikeType(getType(name)), name).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("isTupleType"), () => {
    it("should return true only for tuple types", () => {
      const { sourceFile, project } = getInfoFromText(
        `
interface SubTuple extends Array<string> { 0: string; length: 1; }
let single: [string];
let multi: [string, number];
let roTup: readonly [string, number];
let emptyTup: [];
let roEmptyTup: readonly [];
let restTup: [string, ...number[]];
let labeledTup: [a: string, b?: number];
let arr: string[];
let roArr: readonly string[];
let subTup: SubTuple;
let unionTup: [string] | [number];
let interTup: [string] & { tag: true };
let str: string;
let anyVal: any;
let unknownVal: unknown;
let neverVal: never;
let nullVal: null;
let undefVal: undefined;
`,
        { includeLibDts: true, compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();
      const getType = (name: string) => sourceFile.getVariableDeclarationOrThrow(name).getType();

      for (const name of ["single", "multi", "roTup", "emptyTup", "roEmptyTup", "restTup", "labeledTup"])
        expect(typeChecker.isTupleType(getType(name)), name).to.be.true;
      expect(typeChecker.isTupleType(getType("multi").getTargetTypeOrThrow())).to.be.true;

      for (const name of ["arr", "roArr", "subTup", "unionTup", "interTup", "str", "anyVal", "unknownVal", "neverVal", "nullVal", "undefVal"])
        expect(typeChecker.isTupleType(getType(name)), name).to.be.false;
    });
  });

  describe(nameof<TypeChecker>("getBaseConstraintOfType"), () => {
    it("should get the resolved base constraint or undefined when none exists", () => {
      const { sourceFile, project } = getInfoFromText(
        `
function f<
  T1 extends string,
  T2 extends T1,
  T3,
  TCirc1 extends TCirc2,
  TCirc2 extends TCirc1,
  TObj extends { a: number },
  K extends keyof TObj,
>(
  pDirect: T1,
  pChained: T2,
  pUnconstrained: T3,
  pCircular: TCirc1,
  pKeyofParam: K,
  pKeyof: keyof TObj,
  pTemplate: \`id-\${T1}\`,
  pConditional: T3 extends string ? number : boolean,
  pConcrete: string,
  pAny: any,
  pNever: never,
) {}
`,
        { includeLibDts: true, compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();
      const paramsByName = new Map(sourceFile.getFunctionOrThrow("f").getParameters().map(p => [p.getName(), p.getType()]));

      const directConstraint = typeChecker.getBaseConstraintOfType(paramsByName.get("pDirect")!)!;
      expect(directConstraint.getText()).to.equal("string");
      expect(directConstraint).to.equal(paramsByName.get("pDirect")!.getBaseConstraint());
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pChained")!)!.getText()).to.equal("string");
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pKeyofParam")!)!.getText()).to.equal("string | number | symbol");
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pKeyof")!)!.getText()).to.equal("string | number | symbol");
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pTemplate")!)!.getText()).to.equal("`id-${string}`");
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pConditional")!)!.getText()).to.equal("number | boolean");

      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pUnconstrained")!)).to.be.undefined;
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pCircular")!)).to.be.undefined;
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pConcrete")!)).to.be.undefined;
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pAny")!)).to.be.undefined;
      expect(typeChecker.getBaseConstraintOfType(paramsByName.get("pNever")!)).to.be.undefined;
    });
  });

  describe(nameof<TypeChecker>("getBaseConstraintOfTypeOrThrow"), () => {
    it("should get the base constraint when it exists", () => {
      const { sourceFile, project } = getInfoFromText("function f<T extends U, U extends string>(x: T) {}");
      const type = sourceFile.getFunctionOrThrow("f").getParameters()[0].getType();
      expect(project.getTypeChecker().getBaseConstraintOfTypeOrThrow(type).getText()).to.equal("string");
    });

    it("should throw when no base constraint exists", () => {
      const { sourceFile, project } = getInfoFromText("function f<T>(x: T, y: string) {}");
      const typeChecker = project.getTypeChecker();
      const unconstrained = sourceFile.getFunctionOrThrow("f").getParameters()[0].getType();
      const concrete = sourceFile.getFunctionOrThrow("f").getParameters()[1].getType();

      expect(() => typeChecker.getBaseConstraintOfTypeOrThrow(unconstrained))
        .to.throw(errors.InvalidOperationError, "Expected to find a base constraint.");
      expect(() => typeChecker.getBaseConstraintOfTypeOrThrow(concrete, "Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => typeChecker.getBaseConstraintOfTypeOrThrow(unconstrained, () => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<TypeChecker>("getDefaultFromTypeParameter"), () => {
    it("should get the default type of type parameters and safely return undefined otherwise", () => {
      const { sourceFile, project } = getInfoFromText(
        `
type SimpleDefault<T = string> = T;
type NoDefault<T> = T;
type ChainedDefault<U = number, T = U> = [U, T];
interface Merged<T> { a: T; }
interface Merged<T = boolean> { b: T; }
function fn<T extends object = { a: number }>(x: T) {}
let str: string;
let num: number;
let obj: { a: 1 };
let unionVal: string | number;
let anyVal: any;
let unknownVal: unknown;
let neverVal: never;
let nullVal: null;
let undefVal: undefined;
`,
        { compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();

      const simpleTp = sourceFile.getTypeAliasOrThrow("SimpleDefault").getTypeParameterOrThrow("T").getType();
      const noDefaultTp = sourceFile.getTypeAliasOrThrow("NoDefault").getTypeParameterOrThrow("T").getType();
      const chainedT = sourceFile.getTypeAliasOrThrow("ChainedDefault").getTypeParameterOrThrow("T").getType();
      const mergedTp = sourceFile.getInterfaces()[0].getTypeParameterOrThrow("T").getType();
      const fnTp = sourceFile.getFunctionOrThrow("fn").getTypeParameterOrThrow("T").getType();

      expect(typeChecker.getDefaultFromTypeParameter(simpleTp)!.getText()).to.equal("string");
      expect(typeChecker.getDefaultFromTypeParameter(noDefaultTp)).to.be.undefined;
      const chainedDefault = typeChecker.getDefaultFromTypeParameter(chainedT)!;
      expect(chainedDefault.getText()).to.equal("U");
      expect(chainedDefault.isTypeParameter()).to.be.true;
      expect(typeChecker.getDefaultFromTypeParameter(mergedTp)!.getText()).to.equal("boolean");
      expect(typeChecker.getDefaultFromTypeParameter(fnTp)!.getText()).to.equal("{ a: number; }");

      for (const name of ["str", "num", "obj", "unionVal", "anyVal", "unknownVal", "neverVal", "nullVal", "undefVal"])
        expect(typeChecker.getDefaultFromTypeParameter(sourceFile.getVariableDeclarationOrThrow(name).getType()), name).to.be.undefined;
    });

    it("should throw when the type checker has been disposed even for non-type-parameter inputs", () => {
      const { sourceFile, project } = getInfoFromText("let str: string;");
      const typeChecker = project.getTypeChecker();
      const strType = sourceFile.getVariableDeclarationOrThrow("str").getType();

      project.getLanguageService().dispose();
      expect(() => typeChecker.getDefaultFromTypeParameter(strType)).to.throw(
        errors.InvalidOperationError,
        "Cannot perform this operation on a disposed TypeChecker.",
      );
    });
  });

  describe(nameof<TypeChecker>("getDefaultFromTypeParameterOrThrow"), () => {
    it("should get the default type when it exists", () => {
      const { sourceFile, project } = getInfoFromText("type Box<T = string> = { value: T };");
      const tp = sourceFile.getTypeAliasOrThrow("Box").getTypeParameterOrThrow("T").getType();
      expect(project.getTypeChecker().getDefaultFromTypeParameterOrThrow(tp).getText()).to.equal("string");
    });

    it("should throw when there is no default or the input is not a type parameter", () => {
      const { sourceFile, project } = getInfoFromText("type Box<T> = { value: T }; let str: string;");
      const typeChecker = project.getTypeChecker();
      const tp = sourceFile.getTypeAliasOrThrow("Box").getTypeParameterOrThrow("T").getType();
      const strType = sourceFile.getVariableDeclarationOrThrow("str").getType();

      expect(() => typeChecker.getDefaultFromTypeParameterOrThrow(tp))
        .to.throw(errors.InvalidOperationError, "Expected to find a default type.");
      expect(() => typeChecker.getDefaultFromTypeParameterOrThrow(strType))
        .to.throw(errors.InvalidOperationError, "Expected to find a default type.");
      expect(() => typeChecker.getDefaultFromTypeParameterOrThrow(strType, "Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => typeChecker.getDefaultFromTypeParameterOrThrow(tp, () => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<TypeChecker>("getRootSymbols"), () => {
    it("should get root symbols for synthetic union, intersection, spread, mapped, and plain symbols", () => {
      const { sourceFile, project } = getInfoFromText(
        `
interface A { prop: string; }
interface B { prop?: number; }
let unionVal: A | B;
let interVal: A & B;
let mappedVal: Readonly<A>;
declare const objA: A;
declare const objB: B;
const spreadVal = { ...objA, ...objB };
let plainVal: A;
`,
        { includeLibDts: true, compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();
      const propA = sourceFile.getInterfaceOrThrow("A").getPropertyOrThrow("prop");
      const propB = sourceFile.getInterfaceOrThrow("B").getPropertyOrThrow("prop");
      const propASymbol = propA.getSymbolOrThrow();
      const propBSymbol = propB.getSymbolOrThrow();

      const getPropRootSymbols = (varName: string) =>
        typeChecker.getRootSymbols(sourceFile.getVariableDeclarationOrThrow(varName).getType().getPropertyOrThrow("prop"));

      expect(getPropRootSymbols("unionVal")).to.deep.equal([propASymbol, propBSymbol]);
      expect(getPropRootSymbols("interVal")).to.deep.equal([propASymbol, propBSymbol]);
      expect(getPropRootSymbols("spreadVal")).to.deep.equal([propASymbol, propBSymbol]);
      expect(getPropRootSymbols("mappedVal")).to.deep.equal([propASymbol]);
      expect(getPropRootSymbols("plainVal")).to.deep.equal([propASymbol]);
    });
  });

  describe(nameof<TypeChecker>("getTypeFromTypeNode"), () => {
    it("should get the type for various type nodes", () => {
      const { sourceFile, project } = getInfoFromText(
        `
interface MyInterface { x: number; }
type AliasUnion = string | number;
type AliasTuple = [MyInterface, \`id-\${number}\`];
let inlineUnion: string | number;
function greet(name?: string): Array<number> { return []; }
`,
        { includeLibDts: true, compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();

      const aliasUnion = sourceFile.getTypeAliasOrThrow("AliasUnion");
      const unionNode = aliasUnion.getTypeNodeOrThrow();
      const inlineUnionNode = sourceFile.getVariableDeclarationOrThrow("inlineUnion").getTypeNodeOrThrow();
      const tupleNode = sourceFile.getTypeAliasOrThrow("AliasTuple").getTypeNodeOrThrow();
      const param = sourceFile.getFunctionOrThrow("greet").getParameterOrThrow("name");
      const paramTypeNode = param.getTypeNodeOrThrow();
      const returnTypeNode = sourceFile.getFunctionOrThrow("greet").getReturnTypeNodeOrThrow();

      const unionType = typeChecker.getTypeFromTypeNode(unionNode);
      expect(unionType.isUnion()).to.be.true;
      expect(unionType.getUnionTypes().map(t => t.getText())).to.deep.equal(["string", "number"]);
      expect(unionType.getText(aliasUnion)).to.equal("string | number");
      expect(unionType).to.equal(typeChecker.getTypeFromTypeNode(unionNode));

      const inlineUnionType = typeChecker.getTypeFromTypeNode(inlineUnionNode);
      expect(inlineUnionType.getText()).to.equal("string | number");

      const tupleType = typeChecker.getTypeFromTypeNode(tupleNode);
      expect(tupleType.isTuple()).to.be.true;
      expect(tupleType.getTupleElements().map(t => t.getText())).to.deep.equal(["MyInterface", "`id-${number}`"]);

      // optional parameter type node resolves to the declared annotation without | undefined
      expect(param.getType().getText()).to.equal("string | undefined");
      expect(typeChecker.getTypeFromTypeNode(paramTypeNode).getText()).to.equal("string");

      const returnType = typeChecker.getTypeFromTypeNode(returnTypeNode);
      expect(returnType.isArray()).to.be.true;
      expect(returnType.getArrayElementTypeOrThrow().getText()).to.equal("number");
    });
  });

  describe(nameof<TypeChecker>("getPrivateIdentifierPropertyOfType"), () => {
    it("should resolve private identifier properties according to lexical class scope", () => {
      const { sourceFile, project } = getInfoFromText(
        `
class Base {
  #secret = 42;
  #compute() { return this.#secret; }
  get #value() { return this.#secret; }
  static #staticSecret = "hi";
  insideMethod(other: Base) {
    return other.#secret;
  }
  static insideStatic() {
    return Base.#staticSecret;
  }
}

class Sub extends Base {
  subMethod(b: Base) {
    return b;
  }
}

class Unrelated {
  #secret = "other";
  unrelatedMethod(b: Base) {
    return b;
  }
}

const outside = new Base();
const baseCtor = Base;
`,
        { includeLibDts: true, compilerOptions: { strictNullChecks: true, target: ts.ScriptTarget.ES2022 } },
      );
      const typeChecker = project.getTypeChecker();
      const baseClass = sourceFile.getClassOrThrow("Base");
      const baseInstanceType = sourceFile.getVariableDeclarationOrThrow("outside").getType();
      const baseCtorType = sourceFile.getVariableDeclarationOrThrow("baseCtor").getType();
      const insideMethod = baseClass.getMethodOrThrow("insideMethod");
      const insideStatic = baseClass.getStaticMethodOrThrow("insideStatic");
      const subMethod = sourceFile.getClassOrThrow("Sub").getMethodOrThrow("subMethod");
      const unrelatedMethod = sourceFile.getClassOrThrow("Unrelated").getMethodOrThrow("unrelatedMethod");
      const outsideDecl = sourceFile.getVariableDeclarationOrThrow("outside");

      const secretSymbol = typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#secret", insideMethod)!;
      expect(secretSymbol.getName()).to.equal("#secret");
      expect(secretSymbol.getValueDeclaration()).to.equal(baseClass.getPropertyOrThrow("#secret"));
      expect(typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#secret", insideMethod)).to.equal(secretSymbol);

      const methodSymbol = typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#compute", insideMethod)!;
      expect(methodSymbol.getName()).to.equal("#compute");
      expect(methodSymbol.getValueDeclaration()).to.equal(baseClass.getMethodOrThrow("#compute"));

      const getterSymbol = typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#value", insideMethod)!;
      expect(getterSymbol.getName()).to.equal("#value");
      expect(getterSymbol.getValueDeclaration()).to.equal(baseClass.getGetAccessorOrThrow("#value"));

      const staticSymbol = typeChecker.getPrivateIdentifierPropertyOfType(baseCtorType, "#staticSecret", insideStatic)!;
      expect(staticSymbol.getName()).to.equal("#staticSecret");
      expect(staticSymbol.getValueDeclaration()).to.equal(baseClass.getStaticPropertyOrThrow("#staticSecret"));

      expect(typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#missing", insideMethod)).to.be.undefined;
      expect(typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "secret", insideMethod)).to.be.undefined;
      expect(typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#secret", subMethod)).to.be.undefined;
      expect(typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#secret", unrelatedMethod)).to.be.undefined;
      expect(typeChecker.getPrivateIdentifierPropertyOfType(baseInstanceType, "#secret", outsideDecl)).to.be.undefined;
    });
  });

  describe(nameof<TypeChecker>("getPrivateIdentifierPropertyOfTypeOrThrow"), () => {
    it("should get the private identifier symbol when accessible", () => {
      const { sourceFile, project } = getInfoFromText(
        `
class Box {
  #value = 1;
  read() { return this.#value; }
}
const b = new Box();
`,
        { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
      );
      const typeChecker = project.getTypeChecker();
      const boxType = sourceFile.getVariableDeclarationOrThrow("b").getType();
      const readMethod = sourceFile.getClassOrThrow("Box").getMethodOrThrow("read");

      const sym = typeChecker.getPrivateIdentifierPropertyOfTypeOrThrow(boxType, "#value", readMethod);
      expect(sym.getName()).to.equal("#value");
    });

    it("should throw when the private identifier property does not exist or is out of scope", () => {
      const { sourceFile, project } = getInfoFromText(
        `
class Box {
  #value = 1;
  read() { return this.#value; }
}
const b = new Box();
`,
        { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
      );
      const typeChecker = project.getTypeChecker();
      const boxType = sourceFile.getVariableDeclarationOrThrow("b").getType();
      const readMethod = sourceFile.getClassOrThrow("Box").getMethodOrThrow("read");
      const outsideDecl = sourceFile.getVariableDeclarationOrThrow("b");

      expect(() => typeChecker.getPrivateIdentifierPropertyOfTypeOrThrow(boxType, "#missing", readMethod))
        .to.throw(errors.InvalidOperationError, "Expected to find private identifier property '#missing'.");
      expect(() => typeChecker.getPrivateIdentifierPropertyOfTypeOrThrow(boxType, "#value", outsideDecl))
        .to.throw(errors.InvalidOperationError, "Expected to find private identifier property '#value'.");
      expect(() => typeChecker.getPrivateIdentifierPropertyOfTypeOrThrow(boxType, "#value", outsideDecl, "Custom message."))
        .to.throw(errors.InvalidOperationError, "Custom message.");
      expect(() => typeChecker.getPrivateIdentifierPropertyOfTypeOrThrow(boxType, "#value", outsideDecl, () => "Custom lazy message."))
        .to.throw(errors.InvalidOperationError, "Custom lazy message.");
    });
  });

  describe(nameof<TypeChecker>("isOptionalParameter"), () => {
    it("should check whether parameter declarations are semantically optional", () => {
      const { sourceFile, project } = getInfoFromText(
        `
function f1(req: number, opt?: string, def = 1, ...rest: boolean[]) {}
function f2(defBeforeReq = 1, req: number, trailingDef = 2) {}
function f3(voidParam: void, undefParam: number | undefined) {}
((iifePassed, iifeOmitted) => {})(1);
`,
        { compilerOptions: { strictNullChecks: true } },
      );
      const typeChecker = project.getTypeChecker();

      const f1 = sourceFile.getFunctionOrThrow("f1");
      expect(typeChecker.isOptionalParameter(f1.getParameterOrThrow("req"))).to.be.false;
      expect(typeChecker.isOptionalParameter(f1.getParameterOrThrow("opt"))).to.be.true;
      expect(typeChecker.isOptionalParameter(f1.getParameterOrThrow("def"))).to.be.true;
      expect(typeChecker.isOptionalParameter(f1.getParameterOrThrow("rest"))).to.be.false;

      const f2 = sourceFile.getFunctionOrThrow("f2");
      expect(typeChecker.isOptionalParameter(f2.getParameterOrThrow("defBeforeReq"))).to.be.false;
      expect(typeChecker.isOptionalParameter(f2.getParameterOrThrow("req"))).to.be.false;
      expect(typeChecker.isOptionalParameter(f2.getParameterOrThrow("trailingDef"))).to.be.true;

      const f3 = sourceFile.getFunctionOrThrow("f3");
      expect(typeChecker.isOptionalParameter(f3.getParameterOrThrow("voidParam"))).to.be.false;
      expect(typeChecker.isOptionalParameter(f3.getParameterOrThrow("undefParam"))).to.be.false;

      const iifeArrow = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction);
      expect(typeChecker.isOptionalParameter(iifeArrow.getParameterOrThrow("iifePassed"))).to.be.false;
      expect(typeChecker.isOptionalParameter(iifeArrow.getParameterOrThrow("iifeOmitted"))).to.be.true;
    });

    it("should recognize JSDoc optional parameters in JavaScript files", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { allowJs: true, checkJs: true } });
      const jsFile = project.createSourceFile(
        "/test.js",
        `
/**
 * @param {number} required
 * @param {string} [optional]
 */
function jsFn(required, optional) {}
`,
      );
      const typeChecker = project.getTypeChecker();
      const fn = jsFile.getFunctionOrThrow("jsFn");
      expect(typeChecker.isOptionalParameter(fn.getParameterOrThrow("required"))).to.be.false;
      expect(typeChecker.isOptionalParameter(fn.getParameterOrThrow("optional"))).to.be.true;
    });
  });

  describe(nameof<TypeChecker>("symbolToString"), () => {
    it("should re-export SymbolFlags from main", () => {
      expect(MainSymbolFlags).to.equal(SymbolFlags);
      expect(MainSymbolFlags).to.equal(ts.SymbolFlags);
    });

    it("should format symbols with optional enclosingDeclaration, meaning, and flags", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const otherFile = project.createSourceFile(
        "/other.ts",
        `
export interface Bar { a: number; }
export const Bar = { b: 2 };
export namespace NS {
  export class Inner {}
}
export import AliasedInner = NS.Inner;
`,
      );
      const mainFile = project.createSourceFile(
        "/main.ts",
        `
import { Bar as AliasedBar, NS } from "./other";
export const ref = NS.Inner;
export function shadowValue() {
  const AliasedBar = 1;
  return AliasedBar;
}
export type UseBar = AliasedBar;
`,
      );
      const typeChecker = project.getTypeChecker();

      const barSymbol = otherFile.getInterfaceOrThrow("Bar").getSymbolOrThrow();
      const nsDecl = otherFile.getModuleOrThrow("NS");
      const innerSymbol = nsDecl.getClassOrThrow("Inner").getSymbolOrThrow();
      const shadowBody = mainFile.getFunctionOrThrow("shadowValue").getBodyOrThrow();

      expect(typeChecker.symbolToString(barSymbol)).to.equal("Bar");
      expect(typeChecker.symbolToString(barSymbol, mainFile)).to.equal("AliasedBar");
      expect(typeChecker.symbolToString(barSymbol, mainFile, SymbolFlags.Type, ts.SymbolFormatFlags.UseOnlyExternalAliasing)).to.equal("Bar");
      expect(typeChecker.symbolToString(barSymbol, shadowBody, SymbolFlags.Type)).to.equal("AliasedBar");
      expect(typeChecker.symbolToString(barSymbol, shadowBody, SymbolFlags.Value)).to.equal("Bar");

      expect(typeChecker.symbolToString(innerSymbol)).to.equal("Inner");
      expect(typeChecker.symbolToString(innerSymbol, nsDecl)).to.equal("Inner");
      expect(typeChecker.symbolToString(innerSymbol, otherFile)).to.equal("AliasedInner");
      expect(typeChecker.symbolToString(innerSymbol, otherFile, SymbolFlags.Type, ts.SymbolFormatFlags.UseOnlyExternalAliasing)).to.equal("NS.Inner");
      expect(typeChecker.symbolToString(innerSymbol, mainFile)).to.equal("NS.Inner");
    });
  });
});
