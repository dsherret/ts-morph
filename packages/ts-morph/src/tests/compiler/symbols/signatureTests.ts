import { errors, nameof, SyntaxKind, ts, TypeFormatFlags, TypePredicateKind } from "@ts-morph/common";
import { expect } from "chai";
import { Signature, TypeParameter } from "../../../compiler";
import { Project } from "../../../Project";
import { getInfoFromText } from "../testHelpers";

describe("Signature", () => {
  function getSignature(text: string) {
    const { sourceFile } = getInfoFromText(text);
    const type = sourceFile.getVariableDeclarations()[0].getType();
    return type.getCallSignatures()[0];
  }

  describe(nameof<Signature>("getTypeParameters"), () => {
    it("should return an empty array when there are none", () => {
      const signature = getSignature("let t: () => void;");
      expect(signature.getTypeParameters().length).to.equal(0);
    });

    it("should get the type parameters", () => {
      const signature = getSignature("let t: <T>() => T;");
      expect(signature.getTypeParameters().map(t => t.getText())).to.deep.equal(["T"]);
    });
  });

  describe(nameof<Signature>("getTypeArguments"), () => {
    it("should return an empty array for non-generic and uninstantiated signatures", () => {
      const { sourceFile, project } = getInfoFromText("function regular(x: number) {}\nfunction generic<T>(x: T) { return x; }\nregular(1);");
      const typeChecker = project.getTypeChecker();

      const callSig = typeChecker.getResolvedSignatureOrThrow(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression));
      expect(callSig.getTypeArguments()).to.deep.equal([]);
      expect(sourceFile.getFunctionOrThrow("generic").getSignature().getTypeArguments()).to.deep.equal([]);
    });

    it("should get the resolved type arguments for generic calls and constructors", () => {
      const { sourceFile, project } = getInfoFromText(
        `
function pair<T, U = boolean>(a: T): [T, U] { return null!; }
function outer<T>(x: T) { return pair(x); }
class Box<T> { value?: T; }
declare const unionFn: (<T>(a: T) => T[]) | (<U>(a: U) => Box<U>);

pair<string>("a");
unionFn(123);
new Box<number>();
`,
        { compilerOptions: { strict: true } },
      );
      const typeChecker = project.getTypeChecker();
      const calls = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression);

      const outerCallSig = typeChecker.getResolvedSignatureOrThrow(calls[0]);
      const outerArgs = outerCallSig.getTypeArguments();
      expect(outerArgs.map(t => t.getText())).to.deep.equal(["T", "boolean"]);
      expect(outerArgs[0]).to.be.instanceOf(TypeParameter);
      expect(outerArgs).to.deep.equal(typeChecker.getTypeArgumentsForResolvedSignature(outerCallSig));

      const explicitSig = typeChecker.getResolvedSignatureOrThrow(calls[1]);
      expect(explicitSig.getTypeArguments().map(t => t.getText())).to.deep.equal(["string", "boolean"]);
      expect(explicitSig.getTypeArguments()[0]).to.equal(typeChecker.getStringType());

      const unionSig = typeChecker.getResolvedSignatureOrThrow(calls[2]);
      expect(unionSig.getTypeArguments().map(t => t.getText())).to.deep.equal(["number"]);

      const newSig = typeChecker.getResolvedSignatureOrThrow(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NewExpression));
      expect(newSig.getTypeArguments().map(t => t.getText())).to.deep.equal(["number"]);
    });
  });

  describe(nameof<Signature>("getParameters"), () => {
    it("should return an empty array when there are none", () => {
      const signature = getSignature("let t: () => void;");
      expect(signature.getParameters().length).to.deep.equal(0);
    });

    it("should get the parameters", () => {
      const signature = getSignature("let t: (a) => void;");
      expect(signature.getParameters().map(p => p.getName())).to.deep.equal(["a"]);
    });
  });

  describe(nameof<Signature>("getThisParameter"), () => {
    it("should return undefined when there is no this parameter", () => {
      const { sourceFile } = getInfoFromText("function f(x: number) {}");
      const signature = sourceFile.getFunctionOrThrow("f").getSignature();
      expect(signature.getThisParameter()).to.be.undefined;
    });

    it("should get the this parameter when it exists and return cached symbol", () => {
      const { sourceFile, project } = getInfoFromText("interface Foo { a: string; }\nfunction f(this: Foo, x: number) {}");
      const fn = sourceFile.getFunctionOrThrow("f");
      const signature = fn.getSignature();
      const thisParam = signature.getThisParameter();

      expect(thisParam).to.not.be.undefined;
      expect(thisParam!.getName()).to.equal("this");
      expect(thisParam!.getValueDeclaration()).to.equal(fn.getParameters()[0]);
      expect(project.getTypeChecker().getTypeOfSymbolAtLocation(thisParam!, fn).getText()).to.equal("Foo");
      expect(signature.getParameters().map(p => p.getName())).to.deep.equal(["x"]);
      expect(signature.getThisParameter()).to.equal(thisParam);
    });

    it("should get the this parameter on function types and methods", () => {
      const { sourceFile } = getInfoFromText("interface Foo {}\nclass C { m(this: Foo, x: number) {} }\nlet t: (this: Foo, x: number) => void;");
      const methodSig = sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getSignature();
      expect(methodSig.getThisParameter()?.getName()).to.equal("this");

      const fnTypeSig = sourceFile.getVariableDeclarationOrThrow("t").getType().getCallSignatures()[0];
      expect(fnTypeSig.getThisParameter()?.getName()).to.equal("this");
    });
  });

  describe(nameof<Signature>("getThisParameterOrThrow"), () => {
    it("should get the this parameter when it exists", () => {
      const { sourceFile } = getInfoFromText("interface Foo {}\nfunction f(this: Foo, x: number) {}");
      const signature = sourceFile.getFunctionOrThrow("f").getSignature();
      expect(signature.getThisParameterOrThrow().getName()).to.equal("this");
    });

    it("should throw when there is no this parameter", () => {
      const { sourceFile } = getInfoFromText("function f(x: number) {}");
      const signature = sourceFile.getFunctionOrThrow("f").getSignature();
      expect(() => signature.getThisParameterOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find a 'this' parameter.");
      expect(() => signature.getThisParameterOrThrow("Custom error.")).to.throw(errors.InvalidOperationError, "Custom error.");
      expect(() => signature.getThisParameterOrThrow(() => "Lazy error.")).to.throw(errors.InvalidOperationError, "Lazy error.");
    });
  });

  describe(nameof<Signature>("getReturnType"), () => {
    it("should get the return type", () => {
      const signature = getSignature("let t: (a) => void;");
      expect(signature.getReturnType().getText()).to.equal("void");
    });
  });

  describe(nameof<Signature>("getTypePredicate"), () => {
    it("should return undefined for a regular function with no type predicate", () => {
      const { sourceFile } = getInfoFromText("function f(x: number): boolean { return x > 0; }");
      expect(sourceFile.getFunctionOrThrow("f").getSignature().getTypePredicate()).to.be.undefined;
    });

    it("should get the type predicate and cache the wrapped instance", () => {
      const { sourceFile, project } = getInfoFromText("function isStr(x: unknown): x is string { return typeof x === 'string'; }");
      const signature = sourceFile.getFunctionOrThrow("isStr").getSignature();
      const typePredicate = signature.getTypePredicate();

      expect(typePredicate).to.not.be.undefined;
      expect(typePredicate!.getKind()).to.equal(TypePredicateKind.Identifier);
      expect(typePredicate!.getParameterName()).to.equal("x");
      expect(typePredicate!.getParameterIndex()).to.equal(0);
      expect(typePredicate!.getTypeOrThrow().getText()).to.equal("string");
      expect(signature.getTypePredicate()).to.equal(typePredicate);
      expect(project.getTypeChecker().getTypePredicateOfSignature(signature)).to.equal(typePredicate);
    });
  });

  describe(nameof<Signature>("getTypePredicateOrThrow"), () => {
    it("should get the type predicate when it exists", () => {
      const { sourceFile } = getInfoFromText("function assertVal(x: unknown): asserts x { if (!x) throw new Error(); }");
      const typePredicate = sourceFile.getFunctionOrThrow("assertVal").getSignature().getTypePredicateOrThrow();
      expect(typePredicate.getKind()).to.equal(TypePredicateKind.AssertsIdentifier);
      expect(typePredicate.getParameterName()).to.equal("x");
      expect(typePredicate.getType()).to.be.undefined;
    });

    it("should throw when there is no type predicate", () => {
      const { sourceFile } = getInfoFromText("function f(x: number): boolean { return x > 0; }");
      const signature = sourceFile.getFunctionOrThrow("f").getSignature();
      expect(() => signature.getTypePredicateOrThrow()).to.throw(errors.InvalidOperationError, "Expected to find a type predicate.");
      expect(() => signature.getTypePredicateOrThrow("Custom error.")).to.throw(errors.InvalidOperationError, "Custom error.");
      expect(() => signature.getTypePredicateOrThrow(() => "Lazy error.")).to.throw(errors.InvalidOperationError, "Lazy error.");
    });
  });

  describe(nameof<Signature>("getText"), () => {
    it("should get the text of a signature", () => {
      const { sourceFile } = getInfoFromText(
        `
interface Foo { a: string; }
function regular(a: number, b: string): boolean { return true; }
function generic<T>(x: T): T { return x; }
function withThis(this: Foo, x: number): void {}
function isStr(x: unknown): x is string { return typeof x === "string"; }
`,
      );
      expect(sourceFile.getFunctionOrThrow("regular").getSignature().getText()).to.equal("(a: number, b: string): boolean");
      expect(sourceFile.getFunctionOrThrow("generic").getSignature().getText()).to.equal("<T>(x: T): T");
      expect(sourceFile.getFunctionOrThrow("withThis").getSignature().getText()).to.equal("(this: Foo, x: number): void");
      expect(sourceFile.getFunctionOrThrow("isStr").getSignature().getText()).to.equal("(x: unknown): x is string");
    });

    it("should respect enclosingNode and flags", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("/other.ts", "export interface Bar { b: string; }");
      const mainFile = project.createSourceFile(
        "/main.ts",
        `import { Bar } from "./other";
export function fn(this: Bar, x: Bar): Bar { return x; }`,
      );
      const consumerFile = project.createSourceFile("/consumer.ts", "export const y = 1;");

      const signature = mainFile.getFunctionOrThrow("fn").getSignature();
      expect(signature.getText()).to.equal("(this: Bar, x: Bar): Bar");
      expect(signature.getText(mainFile)).to.equal("(this: Bar, x: Bar): Bar");
      expect(signature.getText(consumerFile)).to.equal(`(this: import("./other").Bar, x: import("./other").Bar): import("./other").Bar`);
      expect(signature.getText(undefined, TypeFormatFlags.WriteArrowStyleSignature)).to.equal("(this: Bar, x: Bar) => Bar");
      expect(signature.getText(undefined, TypeFormatFlags.OmitThisParameter)).to.equal("(x: Bar): Bar");
      expect(signature.getText(undefined, TypeFormatFlags.OmitThisParameter | TypeFormatFlags.WriteArrowStyleSignature)).to.equal("(x: Bar) => Bar");
    });
  });

  describe(nameof<Signature>("getDocumentationComments"), () => {
    it("should be empty when they don't exist", () => {
      const signature = getSignature("let t: (a) => void;");
      expect(signature.getDocumentationComments().length).to.equal(0);
    });

    it("should get the doc comments when they exist", () => {
      const signature = getSignature(`
interface MyInterface {
    /**
     * Docs
     */
    () => void;
}
let t: MyInterface;
`);

      expect(signature.getDocumentationComments().map(c => ({ text: c.getText(), kind: c.getKind() }))).to.deep.equal([
        { text: "Docs", kind: "text" },
      ]);
    });
  });

  describe(nameof<Signature>("getJsDocTags"), () => {
    it("should be empty when they don't exist", () => {
      const signature = getSignature(`
interface MyInterface {
    /**
     * Docs
     */
    /**
     * Docs 2
     */
    () => void;
}
let t: MyInterface;
`);
      expect(signature.getJsDocTags().length).to.equal(0);
    });

    it("should get the js doc tags when they exist", () => {
      const signature = getSignature(`
interface MyInterface {
    /**
     * @property Testing.
     */
    (a) => void;
}
let t: MyInterface;
`);

      expect(signature.getJsDocTags().map(c => ({ name: c.getName(), text: c.getText() }))).to.deep.equal([{
        name: "property",
        text: [{
          kind: "text",
          text: "Testing.",
        }],
      }]);
    });
  });

  describe(nameof<Signature>("getDeclaration"), () => {
    it("signature<->declaration should match", () => {
      const signature = getSignature("let t: () => void;");
      const declaration = signature.getDeclaration();
      expect(declaration.getSignature()).to.equal(signature);
    });

    it("should throw when a synthesized signature has no declaration", () => {
      const { sourceFile, project } = getInfoFromText("class A {}\nconst a = new A();");
      const newExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NewExpression);
      const signature = project.getTypeChecker().getResolvedSignatureOrThrow(newExpr);

      expect(() => signature.getDeclaration()).to.throw(
        errors.InvalidOperationError,
        "Expected to find a declaration for the signature.",
      );
      expect(() => signature.getDeclaration("Custom error.")).to.throw(
        errors.InvalidOperationError,
        "Custom error.",
      );
      expect(() => signature.getDeclaration(() => "Lazy error.")).to.throw(
        errors.InvalidOperationError,
        "Lazy error.",
      );
    });
  });

  describe(nameof<Signature>("getDeclarationIfExists"), () => {
    it("should return the declaration when it exists", () => {
      const signature = getSignature("let t: () => void;");
      const declaration = signature.getDeclarationIfExists();
      expect(declaration).to.not.be.undefined;
      expect(declaration).to.equal(signature.getDeclaration());
    });

    it("should return undefined when the signature has no declaration and allow all other methods safely", () => {
      const { sourceFile, project } = getInfoFromText(
        `
class A { x = 1; }
class B<T> { y?: T; }
declare const C: typeof A | typeof B;
const a = new A();
const b = new B<string>();
const c = new C();
`,
        { compilerOptions: { strict: true } },
      );
      const typeChecker = project.getTypeChecker();

      const aSig = typeChecker.getResolvedSignatureOrThrow(
        sourceFile.getVariableDeclarationOrThrow("a").getInitializerIfKindOrThrow(SyntaxKind.NewExpression),
      );
      expect(aSig.getDeclarationIfExists()).to.be.undefined;
      expect(aSig.getTypeParameters()).to.deep.equal([]);
      expect(aSig.getTypeArguments()).to.deep.equal([]);
      expect(aSig.getParameters()).to.deep.equal([]);
      expect(aSig.getThisParameter()).to.be.undefined;
      expect(aSig.getReturnType().getText()).to.equal("A");
      expect(aSig.getTypePredicate()).to.be.undefined;
      expect(aSig.getText()).to.equal("new (): A");
      expect(aSig.getDocumentationComments()).to.deep.equal([]);
      expect(aSig.getJsDocTags()).to.deep.equal([]);

      const bSig = typeChecker.getResolvedSignatureOrThrow(
        sourceFile.getVariableDeclarationOrThrow("b").getInitializerIfKindOrThrow(SyntaxKind.NewExpression),
      );
      expect(bSig.getDeclarationIfExists()).to.be.undefined;
      expect(bSig.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);
      expect(bSig.getReturnType().getText()).to.equal("B<string>");

      const cSig = typeChecker.getResolvedSignatureOrThrow(
        sourceFile.getVariableDeclarationOrThrow("c").getInitializerIfKindOrThrow(SyntaxKind.NewExpression),
      );
      expect(cSig.getDeclarationIfExists()).to.be.undefined;
      expect(cSig.getReturnType().getText()).to.equal("A | B<unknown>");

      // construct signature obtained directly from constructor type
      const ctorType = sourceFile.getClassOrThrow("A").getSymbolOrThrow().getTypeAtLocation(sourceFile);
      const constructSig = ctorType.getConstructSignatures()[0];
      expect(constructSig.getDeclarationIfExists()).to.be.undefined;
      expect(() => constructSig.getDeclaration()).to.throw(errors.InvalidOperationError);
    });

    it("should return undefined when the compiler signature declaration is synthesized without a source file", () => {
      const project = new Project({ useInMemoryFileSystem: true, compilerOptions: { jsx: ts.JsxEmit.React } });
      const sourceFile = project.createSourceFile(
        "/test.tsx",
        `
declare namespace JSX {
  interface IntrinsicElements { div: { id?: string }; }
  interface Element {}
}
const el = <div id="a" />;
`,
      );
      const jsx = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxSelfClosingElement);
      const signature = project.getTypeChecker().getResolvedSignatureOrThrow(jsx);

      expect(signature.getDeclarationIfExists()).to.be.undefined;
      expect(() => signature.getDeclaration()).to.throw(
        errors.InvalidOperationError,
        "Expected to find a declaration for the signature.",
      );
    });
  });

  describe("using a signature after a manipulation", () => {
    // a signature is a handle into the program it was taken from, so it goes
    // stale for the same reason a type does and has to say so the same way
    it("should throw an error that says the program has been replaced", () => {
      const { sourceFile } = getInfoFromText("let t: () => void;");
      const signature = sourceFile.getVariableDeclarations()[0].getType().getCallSignatures()[0];
      sourceFile.addStatements("let other: number;");

      expect(() => signature.getJsDocTags())
        .to.throw(errors.InvalidOperationError, "This signature came from a program that a manipulation has since replaced.");
    });
  });
});
