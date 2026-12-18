import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import {
  CallSignatureDeclaration,
  ClassDeclaration,
  ClassExpression,
  ConstructSignatureDeclaration,
  FunctionDeclaration,
  FunctionExpression,
  MethodDeclaration,
  MethodSignature,
  TypeAliasDeclaration,
  TypeParameterDeclaration,
  TypeParameteredNode,
  TypeParameterVariance,
} from "../../../../compiler";
import { OptionalKind, TypeParameterDeclarationStructure, TypeParameteredNodeStructure } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, getInfoFromTextWithDescendant, OptionalKindAndTrivia } from "../../testHelpers";

describe("TypeParameteredNode", () => {
  describe(nameof<TypeParameteredNode>("getTypeParameter"), () => {
    const { firstChild } = getInfoFromText<FunctionDeclaration>("function func<T, U>(){}");

    it("should get the type parameter by name", () => {
      expect(firstChild.getTypeParameter("T")!.getName()).to.equal("T");
    });

    it("should get the type parameter by function", () => {
      expect(firstChild.getTypeParameter(p => p.getName() === "U")).to.equal(firstChild.getTypeParameters()[1]);
    });

    it("should return undefined when it doesn't exist", () => {
      expect(firstChild.getTypeParameter("typeParam")).to.be.undefined;
    });
  });

  describe(nameof<TypeParameteredNode>("getTypeParameterOrThrow"), () => {
    const { firstChild } = getInfoFromText<FunctionDeclaration>("function func<T, U>(){}");

    it("should get the type parameter by name", () => {
      expect(firstChild.getTypeParameterOrThrow("T").getName()).to.equal("T");
    });

    it("should get the type parameter by function", () => {
      expect(firstChild.getTypeParameterOrThrow(p => p.getName() === "U")).to.equal(firstChild.getTypeParameters()[1]);
    });

    it("should throw when it doesn't exist", () => {
      expect(() => firstChild.getTypeParameterOrThrow("typeParam")).to.throw();
    });
  });

  describe(nameof<TypeParameteredNode>("getTypeParameters"), () => {
    const { sourceFile } = getInfoFromText("function noTypeParamsFunc() {}\n function typeParamsFunc<T, U>() {}");
    const noTypeParamsFunc = sourceFile.getFunctions()[0];
    const typeParamsFunc = sourceFile.getFunctions()[1];

    describe("having no type parameters", () => {
      it("should return an empty array", () => {
        expect(noTypeParamsFunc.getTypeParameters().length).to.equal(0);
      });
    });

    describe("having type parameters", () => {
      it("should get the correct number of type parameters", () => {
        expect(typeParamsFunc.getTypeParameters().length).to.equal(2);
      });

      it("should have the right instance of", () => {
        expect(typeParamsFunc.getTypeParameters()[0]).to.be.instanceOf(TypeParameterDeclaration);
      });
    });
  });

  describe(nameof<TypeParameteredNode>("addTypeParameter"), () => {
    function doTest(startCode: string, structure: OptionalKind<TypeParameterDeclarationStructure> | string, expectedCode: string) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
      const result = firstChild.addTypeParameter(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceof(TypeParameterDeclaration);
    }

    it("should add when none exists", () => {
      doTest("function identifier() {}", { name: "T" }, "function identifier<T>() {}");
    });

    it("should add when providing a string", () => {
      doTest("function identifier() {}", "T", "function identifier<T>() {}");
    });

    it("should add when one exists", () => {
      doTest("function identifier<T>() {}", { name: "U" }, "function identifier<T, U>() {}");
    });
  });

  describe(nameof<TypeParameteredNode>("addTypeParameters"), () => {
    function doTest(startCode: string, structures: (OptionalKind<TypeParameterDeclarationStructure> | string)[], expectedCode: string) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
      const result = firstChild.addTypeParameters(structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should add multiple", () => {
      doTest("function identifier<T>() {}", [{ name: "U" }, { name: "V" }, "W"], "function identifier<T, U, V, W>() {}");
    });
  });

  describe(nameof<TypeParameteredNode>("insertTypeParameter"), () => {
    it("should insert when none exists for a call signature declaration", () => {
      const startCode = "interface Identifier {\n    (): void;\n}\n";
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<CallSignatureDeclaration>(startCode, SyntaxKind.CallSignature);
      descendant.insertTypeParameter(0, { name: "T" });
      expect(sourceFile.getFullText()).to.equal("interface Identifier {\n    <T>(): void;\n}\n");
    });

    it("should insert when none exists for a construct signature declaration", () => {
      const startCode = "interface Identifier {\n    new (): Foo;\n}\n";
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ConstructSignatureDeclaration>(startCode, SyntaxKind.ConstructSignature);
      descendant.insertTypeParameter(0, { name: "T" });
      expect(sourceFile.getFullText()).to.equal("interface Identifier {\n    new <T>(): Foo;\n}\n");
    });

    it("should insert when none exists for an anonymous function declaration", () => {
      const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>("export default function() {}");
      firstChild.insertTypeParameter(0, "T");
      expect(sourceFile.getFullText()).to.equal("export default function<T>() {}");

      const { firstChild: genFn, sourceFile: genSf } = getInfoFromText<FunctionDeclaration>("export default function*() {}");
      genFn.insertTypeParameter(0, "T");
      expect(genSf.getFullText()).to.equal("export default function*<T>() {}");
    });

    it("should insert when none exists for an anonymous function expression", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<FunctionExpression>("const f = function() {};", SyntaxKind.FunctionExpression);
      descendant.insertTypeParameter(0, "T");
      expect(sourceFile.getFullText()).to.equal("const f = function<T>() {};");

      const { descendant: genDesc, sourceFile: genSf } = getInfoFromTextWithDescendant<FunctionExpression>(
        "const f = function*() {};",
        SyntaxKind.FunctionExpression,
      );
      genDesc.insertTypeParameter(0, "T");
      expect(genSf.getFullText()).to.equal("const f = function*<T>() {};");
    });

    it("should insert when none exists for an anonymous class declaration or expression", () => {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("export default class extends Base {}");
      firstChild.insertTypeParameter(0, "T");
      expect(sourceFile.getFullText()).to.equal("export default class<T> extends Base {}");

      const { descendant, sourceFile: exprSf } = getInfoFromTextWithDescendant<ClassExpression>("const C = class {};", SyntaxKind.ClassExpression);
      descendant.insertTypeParameter(0, "T");
      expect(exprSf.getFullText()).to.equal("const C = class<T> {};");
    });

    it("should insert after the question token for an optional method signature or declaration", () => {
      const { descendant: methodSig, sourceFile: sigSf } = getInfoFromTextWithDescendant<MethodSignature>(
        "interface I { foo?(): void; }",
        SyntaxKind.MethodSignature,
      );
      methodSig.insertTypeParameter(0, "T");
      expect(sigSf.getFullText()).to.equal("interface I { foo?<T>(): void; }");

      const { descendant: methodDec, sourceFile: decSf } = getInfoFromTextWithDescendant<MethodDeclaration>(
        "class C { foo?(): void {} }",
        SyntaxKind.MethodDeclaration,
      );
      methodDec.insertTypeParameter(0, "T");
      expect(decSf.getFullText()).to.equal("class C { foo?<T>(): void {} }");
    });

    function doTest(startCode: string, insertIndex: number, structure: OptionalKind<TypeParameterDeclarationStructure> | string, expectedCode: string) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
      const result = firstChild.insertTypeParameter(insertIndex, structure);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result).to.be.instanceof(TypeParameterDeclaration);
    }

    it("should insert when none exists", () => {
      doTest("function identifier() {}", 0, { name: "T" }, "function identifier<T>() {}");
    });

    it("should insert at the start", () => {
      doTest("function identifier<T>() {}", 0, { name: "U" }, "function identifier<U, T>() {}");
    });

    it("should insert at the end", () => {
      doTest("function identifier<T>() {}", 1, { name: "U" }, "function identifier<T, U>() {}");
    });

    it("should insert in the middle", () => {
      doTest("function identifier<T, U>() {}", 1, { name: "V" }, "function identifier<T, V, U>() {}");
    });

    it("should insert with constraint", () => {
      doTest("function identifier<T, U>() {}", 1, { name: "V", constraint: "string" }, "function identifier<T, V extends string, U>() {}");
    });

    it("should insert with default", () => {
      doTest("function identifier<T, U>() {}", 1, { name: "V", default: "string" }, "function identifier<T, V = string, U>() {}");
    });

    it("should insert as a string", () => {
      doTest("function identifier<T, U>() {}", 1, "V = string", "function identifier<T, V = string, U>() {}");
    });

    it("should insert all the properties of the structure", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<TypeParameterDeclarationStructure>> = {
        name: "V",
        constraint: "string",
        default: "number",
        variance: TypeParameterVariance.InOut,
        isConst: true,
      };
      doTest("function identifier() {}", 0, structure, "function identifier<const in out V extends string = number>() {}");
    });
  });

  describe(nameof<TypeParameteredNode>("insertTypeParameters"), () => {
    function doTest(
      startCode: string,
      insertIndex: number,
      structures: (OptionalKind<TypeParameterDeclarationStructure> | string)[],
      expectedCode: string,
    ) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
      const result = firstChild.insertTypeParameters(insertIndex, structures);
      expect(firstChild.getText()).to.equal(expectedCode);
      expect(result.length).to.equal(structures.length);
    }

    it("should insert multiple", () => {
      doTest("function identifier<V>() {}", 0, [{ name: "T" }, { name: "U" }], "function identifier<T, U, V>() {}");
    });

    it("should insert multiple as a string", () => {
      doTest("function identifier<V>() {}", 0, ["T", "U extends T"], "function identifier<T, U extends T, V>() {}");
    });

    it("should do nothing if empty array", () => {
      doTest("function identifier() {}", 0, [], "function identifier() {}");
    });
  });

  describe(nameof<TypeAliasDeclaration>("set"), () => {
    function doTest(startingCode: string, structure: TypeParameteredNodeStructure, expectedCode: string) {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>(startingCode);
      firstChild.set(structure);
      expect(firstChild.getText()).to.equal(expectedCode);
    }

    it("should modify when setting", () => {
      doTest("type myAlias = string;", { typeParameters: [{ name: "T" }] }, "type myAlias<T> = string;");
    });

    it("should not modify anything if the structure doesn't change anything", () => {
      doTest("type myAlias<T> = string;", {}, "type myAlias<T> = string;");
    });

    it("should replace existing values", () => {
      doTest("type myAlias<T, U> = string;", { typeParameters: [{ name: "V" }] }, "type myAlias<V> = string;");
    });

    it("should remove when specifying an empty array", () => {
      doTest("type myAlias<T> = string;", { typeParameters: [] }, "type myAlias = string;");
    });
  });

  describe(nameof<TypeAliasDeclaration>("getStructure"), () => {
    function doTest(startingCode: string, names: string[]) {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>(startingCode);
      expect(firstChild.getStructure().typeParameters!.map(p => (p as TypeParameterDeclarationStructure).name)).to.deep.equal(names);
    }

    it("should be empty when there are none", () => {
      doTest("type myAlias = string;", []);
    });

    it("should get when one exists", () => {
      doTest("type myAlias<T> = string;", ["T"]);
    });
  });
});
