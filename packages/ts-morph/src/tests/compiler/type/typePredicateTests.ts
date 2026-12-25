import { errors, nameof, SyntaxKind, ts, TypeFormatFlags, TypePredicateKind } from "@ts-morph/common";
import { expect } from "chai";
import { TypePredicate } from "../../../compiler";
import { TypePredicate as MainTypePredicate, TypePredicateKind as MainTypePredicateKind } from "../../../main";
import { Project } from "../../../Project";
import { getInfoFromText } from "../testHelpers";

describe("TypePredicate", () => {
  function getTypePredicate(text: string) {
    const info = getInfoFromText(text);
    const fn = info.sourceFile.getFunctions()[0];
    const signature = fn.getSignature();
    return { ...info, fn, signature, typePredicate: signature.getTypePredicateOrThrow() };
  }

  function getMethodTypePredicate(text: string) {
    const info = getInfoFromText(text);
    const method = info.sourceFile.getClasses()[0].getMethods()[0];
    const signature = method.getSignature();
    return { ...info, method, signature, typePredicate: signature.getTypePredicateOrThrow() };
  }

  it("should export TypePredicate and TypePredicateKind from main", () => {
    expect(MainTypePredicate).to.equal(TypePredicate);
    expect(MainTypePredicateKind).to.equal(TypePredicateKind);
    expect(MainTypePredicateKind).to.equal(ts.TypePredicateKind);
  });

  describe(nameof<TypePredicate>("compilerObject"), () => {
    it("should get the underlying compiler type predicate", () => {
      const { project, signature, typePredicate } = getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }");
      const compilerTypePredicate = project.getTypeChecker().compilerObject.getTypePredicateOfSignature(signature.compilerSignature);
      expect(typePredicate.compilerObject).to.deep.equal(compilerTypePredicate);
    });

    it("should cache wrapped TypePredicate instances", () => {
      const { project, signature, typePredicate } = getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }");
      expect(signature.getTypePredicate()).to.equal(typePredicate);
      expect(signature.getTypePredicateOrThrow()).to.equal(typePredicate);
      expect(project.getTypeChecker().getTypePredicateOfSignature(signature)).to.equal(typePredicate);
    });
  });

  describe(nameof<TypePredicate>("getKind"), () => {
    it("should get Identifier kind for x is T", () => {
      const { typePredicate } = getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }");
      expect(typePredicate.getKind()).to.equal(TypePredicateKind.Identifier);
    });

    it("should get This kind for this is T", () => {
      const { typePredicate } = getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}");
      expect(typePredicate.getKind()).to.equal(TypePredicateKind.This);
    });

    it("should get AssertsIdentifier kind for asserts x", () => {
      const { typePredicate } = getTypePredicate("function assertDefined(x: unknown): asserts x { if (!x) throw new Error(); }");
      expect(typePredicate.getKind()).to.equal(TypePredicateKind.AssertsIdentifier);
    });

    it("should get AssertsIdentifier kind for asserts x is T", () => {
      const { typePredicate } = getTypePredicate("function assertStr(x: unknown): asserts x is string { if (typeof x !== 'string') throw new Error(); }");
      expect(typePredicate.getKind()).to.equal(TypePredicateKind.AssertsIdentifier);
    });

    it("should get AssertsThis kind for asserts this", () => {
      const { typePredicate } = getMethodTypePredicate("class Base { assertValid(): asserts this {} }");
      expect(typePredicate.getKind()).to.equal(TypePredicateKind.AssertsThis);
    });

    it("should get AssertsThis kind for asserts this is T", () => {
      const { typePredicate } = getMethodTypePredicate("class Base { assertSub(): asserts this is Sub {} } class Sub extends Base {}");
      expect(typePredicate.getKind()).to.equal(TypePredicateKind.AssertsThis);
    });
  });

  describe("kind guards", () => {
    it("should identify Identifier type predicate", () => {
      const { typePredicate } = getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }");
      expect(typePredicate.isIdentifierTypePredicate()).to.be.true;
      expect(typePredicate.isThisTypePredicate()).to.be.false;
      expect(typePredicate.isAssertsThisTypePredicate()).to.be.false;
      expect(typePredicate.isAssertsIdentifierTypePredicate()).to.be.false;
    });

    it("should identify This type predicate", () => {
      const { typePredicate } = getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}");
      expect(typePredicate.isThisTypePredicate()).to.be.true;
      expect(typePredicate.isIdentifierTypePredicate()).to.be.false;
      expect(typePredicate.isAssertsThisTypePredicate()).to.be.false;
      expect(typePredicate.isAssertsIdentifierTypePredicate()).to.be.false;
    });

    it("should identify AssertsThis type predicate with and without type", () => {
      for (
        const text of [
          "class Base { assertValid(): asserts this {} }",
          "class Base { assertSub(): asserts this is Sub {} } class Sub extends Base {}",
        ]
      ) {
        const { typePredicate } = getMethodTypePredicate(text);
        expect(typePredicate.isAssertsThisTypePredicate()).to.be.true;
        expect(typePredicate.isThisTypePredicate()).to.be.false;
        expect(typePredicate.isIdentifierTypePredicate()).to.be.false;
        expect(typePredicate.isAssertsIdentifierTypePredicate()).to.be.false;
      }
    });

    it("should identify AssertsIdentifier type predicate with and without type", () => {
      for (
        const text of [
          "function assertDefined(x: unknown): asserts x { if (!x) throw new Error(); }",
          "function assertStr(x: unknown): asserts x is string { if (typeof x !== 'string') throw new Error(); }",
        ]
      ) {
        const { typePredicate } = getTypePredicate(text);
        expect(typePredicate.isAssertsIdentifierTypePredicate()).to.be.true;
        expect(typePredicate.isIdentifierTypePredicate()).to.be.false;
        expect(typePredicate.isThisTypePredicate()).to.be.false;
        expect(typePredicate.isAssertsThisTypePredicate()).to.be.false;
      }
    });
  });

  describe(nameof<TypePredicate>("getParameterName"), () => {
    it("should get the parameter name for Identifier and AssertsIdentifier predicates", () => {
      expect(getTypePredicate("function isStr(val: unknown): val is string { return typeof val === 'string'; }").typePredicate.getParameterName())
        .to.equal("val");
      expect(
        getTypePredicate("function assertDefined(a: number, cond: unknown): asserts cond { if (!cond) throw new Error(); }").typePredicate.getParameterName(),
      )
        .to.equal("cond");
      expect(
        getTypePredicate("function assertNum(item: unknown): asserts item is number { if (typeof item !== 'number') throw new Error(); }").typePredicate
          .getParameterName(),
      ).to.equal("item");
    });

    it("should return undefined for This and AssertsThis predicates", () => {
      expect(
        getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}").typePredicate
          .getParameterName(),
      ).to.be.undefined;
      expect(getMethodTypePredicate("class Base { assertValid(): asserts this {} }").typePredicate.getParameterName()).to.be.undefined;
      expect(
        getMethodTypePredicate("class Base { assertSub(): asserts this is Sub {} } class Sub extends Base {}").typePredicate
          .getParameterName(),
      ).to.be.undefined;
    });
  });

  describe(nameof<TypePredicate>("getParameterNameOrThrow"), () => {
    it("should get the parameter name when it exists", () => {
      const { typePredicate } = getTypePredicate("function isStr(val: unknown): val is string { return typeof val === 'string'; }");
      expect(typePredicate.getParameterNameOrThrow()).to.equal("val");
    });

    it("should throw for This and AssertsThis predicates", () => {
      const thisPredicate = getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}")
        .typePredicate;
      expect(() => thisPredicate.getParameterNameOrThrow()).to.throw(
        errors.InvalidOperationError,
        "Expected type predicate to have a parameter name.",
      );
      expect(() => thisPredicate.getParameterNameOrThrow("Custom error.")).to.throw(errors.InvalidOperationError, "Custom error.");
      expect(() => thisPredicate.getParameterNameOrThrow(() => "Lazy error.")).to.throw(errors.InvalidOperationError, "Lazy error.");

      const assertsThisPredicate = getMethodTypePredicate("class Base { assertValid(): asserts this {} }").typePredicate;
      expect(() => assertsThisPredicate.getParameterNameOrThrow()).to.throw(
        errors.InvalidOperationError,
        "Expected type predicate to have a parameter name.",
      );
    });
  });

  describe(nameof<TypePredicate>("getParameterIndex"), () => {
    it("should get the parameter index for Identifier and AssertsIdentifier predicates", () => {
      expect(getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }").typePredicate.getParameterIndex()).to.equal(0);
      expect(getTypePredicate("function isSecond(a: number, b: unknown): b is string { return typeof b === 'string'; }").typePredicate.getParameterIndex())
        .to.equal(1);
      expect(getTypePredicate("function assertSecond(a: number, b: unknown): asserts b { if (!b) throw new Error(); }").typePredicate.getParameterIndex())
        .to.equal(1);
      expect(
        getTypePredicate("function withThis(this: { a: number }, x: unknown): x is string { return typeof x === 'string'; }").typePredicate.getParameterIndex(),
      ).to.equal(0);
    });

    it("should return undefined for This and AssertsThis predicates", () => {
      expect(
        getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}").typePredicate
          .getParameterIndex(),
      ).to.be.undefined;
      expect(getMethodTypePredicate("class Base { assertValid(): asserts this {} }").typePredicate.getParameterIndex()).to.be.undefined;
      expect(
        getMethodTypePredicate("class Base { assertSub(): asserts this is Sub {} } class Sub extends Base {}").typePredicate
          .getParameterIndex(),
      ).to.be.undefined;
    });
  });

  describe(nameof<TypePredicate>("getParameterIndexOrThrow"), () => {
    it("should get the parameter index when it exists including index 0", () => {
      expect(getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }").typePredicate.getParameterIndexOrThrow())
        .to.equal(0);
      expect(
        getTypePredicate("function isSecond(a: number, b: unknown): b is string { return typeof b === 'string'; }").typePredicate
          .getParameterIndexOrThrow(),
      ).to.equal(1);
    });

    it("should throw for This and AssertsThis predicates", () => {
      const thisPredicate = getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}")
        .typePredicate;
      expect(() => thisPredicate.getParameterIndexOrThrow()).to.throw(
        errors.InvalidOperationError,
        "Expected type predicate to have a parameter index.",
      );
      expect(() => thisPredicate.getParameterIndexOrThrow("Custom error.")).to.throw(errors.InvalidOperationError, "Custom error.");
      expect(() => thisPredicate.getParameterIndexOrThrow(() => "Lazy error.")).to.throw(errors.InvalidOperationError, "Lazy error.");

      const assertsThisPredicate = getMethodTypePredicate("class Base { assertValid(): asserts this {} }").typePredicate;
      expect(() => assertsThisPredicate.getParameterIndexOrThrow()).to.throw(
        errors.InvalidOperationError,
        "Expected type predicate to have a parameter index.",
      );
    });
  });

  describe(nameof<TypePredicate>("getType"), () => {
    it("should get the narrowed type when it exists", () => {
      expect(getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }").typePredicate.getType()?.getText())
        .to.equal("string");
      expect(
        getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}").typePredicate
          .getType()?.getText(),
      ).to.equal("Sub");
      expect(
        getTypePredicate("function assertStr(x: unknown): asserts x is string { if (typeof x !== 'string') throw new Error(); }").typePredicate
          .getType()?.getText(),
      ).to.equal("string");
      expect(
        getMethodTypePredicate("class Base { assertSub(): asserts this is Sub {} } class Sub extends Base {}").typePredicate
          .getType()?.getText(),
      ).to.equal("Sub");
    });

    it("should return undefined for asserts x and asserts this without a type", () => {
      expect(getTypePredicate("function assertDefined(x: unknown): asserts x { if (!x) throw new Error(); }").typePredicate.getType()).to.be.undefined;
      expect(getMethodTypePredicate("class Base { assertValid(): asserts this {} }").typePredicate.getType()).to.be.undefined;
    });

    it("should support inferred type predicates and instantiated generic predicates", () => {
      const { sourceFile, project } = getInfoFromText(
        `
const isStr = (x: string | number) => typeof x === "string";
function isT<T>(x: unknown): x is T { return true; }
declare const value: unknown;
isT<number>(value);
`,
        { compilerOptions: { strict: true } },
      );

      const inferredPredicate = sourceFile.getVariableDeclarationOrThrow("isStr").getType().getCallSignatures()[0].getTypePredicateOrThrow();
      expect(inferredPredicate.getKind()).to.equal(TypePredicateKind.Identifier);
      expect(inferredPredicate.getParameterName()).to.equal("x");
      expect(inferredPredicate.getParameterIndex()).to.equal(0);
      expect(inferredPredicate.getTypeOrThrow().getText()).to.equal("string");

      const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
      const instantiatedPredicate = project.getTypeChecker().getResolvedSignatureOrThrow(callExpr).getTypePredicateOrThrow();
      expect(instantiatedPredicate.getKind()).to.equal(TypePredicateKind.Identifier);
      expect(instantiatedPredicate.getParameterName()).to.equal("x");
      expect(instantiatedPredicate.getTypeOrThrow().getText()).to.equal("number");
    });
  });

  describe(nameof<TypePredicate>("getTypeOrThrow"), () => {
    it("should get the type when it exists", () => {
      const { typePredicate } = getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }");
      expect(typePredicate.getTypeOrThrow().getText()).to.equal("string");
    });

    it("should throw when there is no type", () => {
      const assertsId = getTypePredicate("function assertDefined(x: unknown): asserts x { if (!x) throw new Error(); }").typePredicate;
      expect(() => assertsId.getTypeOrThrow()).to.throw(errors.InvalidOperationError, "Expected type predicate to have a type.");
      expect(() => assertsId.getTypeOrThrow("Custom error.")).to.throw(errors.InvalidOperationError, "Custom error.");
      expect(() => assertsId.getTypeOrThrow(() => "Lazy error.")).to.throw(errors.InvalidOperationError, "Lazy error.");

      const assertsThis = getMethodTypePredicate("class Base { assertValid(): asserts this {} }").typePredicate;
      expect(() => assertsThis.getTypeOrThrow()).to.throw(errors.InvalidOperationError, "Expected type predicate to have a type.");
    });
  });

  describe(nameof<TypePredicate>("getText"), () => {
    it("should get the text for all type predicate forms", () => {
      expect(getTypePredicate("function isStr(x: unknown): x is string { return typeof x === 'string'; }").typePredicate.getText())
        .to.equal("x is string");
      expect(getMethodTypePredicate("class Base { isSub(): this is Sub { return this instanceof Sub; } } class Sub extends Base {}").typePredicate.getText())
        .to.equal("this is Sub");
      expect(getTypePredicate("function assertDefined(x: unknown): asserts x { if (!x) throw new Error(); }").typePredicate.getText())
        .to.equal("asserts x");
      expect(getTypePredicate("function assertStr(x: unknown): asserts x is string { if (typeof x !== 'string') throw new Error(); }").typePredicate.getText())
        .to.equal("asserts x is string");
      expect(getMethodTypePredicate("class Base { assertValid(): asserts this {} }").typePredicate.getText())
        .to.equal("asserts this");
      expect(getMethodTypePredicate("class Base { assertSub(): asserts this is Sub {} } class Sub extends Base {}").typePredicate.getText())
        .to.equal("asserts this is Sub");
    });

    it("should respect enclosingNode and flags", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      project.createSourceFile("/other.ts", "export interface Bar { b: string; }");
      const mainFile = project.createSourceFile(
        "/main.ts",
        `import { Bar } from "./other";
export function isBar(x: unknown): x is Bar { return true; }
export function isStrings(x: unknown): x is string[] { return true; }`,
      );
      const consumerFile = project.createSourceFile("/consumer.ts", "export const y = 1;");

      const barPredicate = mainFile.getFunctionOrThrow("isBar").getSignature().getTypePredicateOrThrow();
      expect(barPredicate.getText()).to.equal("x is Bar");
      expect(barPredicate.getText(mainFile, TypeFormatFlags.None)).to.equal("x is Bar");
      expect(barPredicate.getText(consumerFile, TypeFormatFlags.None)).to.equal(`x is import("./other").Bar`);
      expect(barPredicate.getText(undefined, TypeFormatFlags.UseFullyQualifiedType)).to.equal(`x is import("/other").Bar`);

      const stringsPredicate = mainFile.getFunctionOrThrow("isStrings").getSignature().getTypePredicateOrThrow();
      expect(stringsPredicate.getText()).to.equal("x is string[]");
      expect(stringsPredicate.getText(undefined, TypeFormatFlags.WriteArrayAsGenericType)).to.equal("x is Array<string>");
    });
  });
});
