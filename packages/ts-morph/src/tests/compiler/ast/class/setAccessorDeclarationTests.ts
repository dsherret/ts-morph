import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ClassDeclaration, Node, Scope, SetAccessorDeclaration, TypeParameterVariance } from "../../../../compiler";
import { SetAccessorDeclarationStructure, Structure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { fillStructures, getInfoFromText, OptionalKindAndTrivia, OptionalTrivia } from "../../testHelpers";

function getSetAccessorInfo(text: string) {
  const result = getInfoFromText<ClassDeclaration>(text);
  const setAccessor = result.firstChild.getFirstDescendantByKindOrThrow(SyntaxKind.SetAccessor);
  return { ...result, setAccessor };
}

describe("SetAccessorDeclaration", () => {
  describe(nameof<SetAccessorDeclaration>("getGetAccessor"), () => {
    it("should return undefined if no corresponding set accessor exists", () => {
      const { setAccessor } = getSetAccessorInfo(`class Identifier { set identifier(val: string) {} }`);
      expect(setAccessor.getGetAccessor()).to.be.undefined;
    });

    it("should return the set accessor if a corresponding one exists", () => {
      const code = `class Identifier { get identifier() { return ""; } set identifier(val: string) {}\n`
        + `get identifier2(): string { return "" }\nset identifier2(value: string) {} }`;
      const { setAccessor } = getSetAccessorInfo(code);
      expect(setAccessor.getGetAccessor()!.getText()).to.equal(`get identifier() { return ""; }`);
    });

    it("should return the static set accessor if a corresponding one exists", () => {
      const code = `class Identifier { static get identifier() { return ""; } static set identifier(val: string) {}\n}`;
      const { setAccessor } = getSetAccessorInfo(code);
      expect(setAccessor.getGetAccessor()!.getText()).to.equal(`static get identifier() { return ""; }`);
    });

    it("should return undefined if a set accessor with the same name doesn't have the same staticness", () => {
      const code = `class Identifier { static get identifier() { return ""; } set identifier(val: string) {}\n}`;
      const { setAccessor } = getSetAccessorInfo(code);
      expect(setAccessor.getGetAccessor()).to.be.undefined;
    });

    it("should get the set accessor in an object literal", () => {
      const code = `const obj = { get identifier() { return ""; }, set identifier(val: string) {}\n};`;
      const { setAccessor } = getSetAccessorInfo(code);
      expect(setAccessor.getGetAccessor()!.getText()).to.equal(`get identifier() { return ""; }`);
    });
  });

  describe(nameof<SetAccessorDeclaration>("getGetAccessorOrThrow"), () => {
    it("should throw if no corresponding set accessor exists", () => {
      const { setAccessor } = getSetAccessorInfo(`class Identifier { set identifier(val: string) {} }`);
      expect(() => setAccessor.getGetAccessorOrThrow()).to.throw();
    });

    it("should return the set accessor if a corresponding one exists", () => {
      const code = `class Identifier { get identifier() { return ""; } set identifier(val: string) {}\n`
        + `get identifier2(): string { return "" }\nset identifier2(value: string) {} }`;
      const { setAccessor } = getSetAccessorInfo(code);
      expect(setAccessor.getGetAccessorOrThrow().getText()).to.equal(`get identifier() { return ""; }`);
    });
  });

  describe(nameof<SetAccessorDeclaration>("remove"), () => {
    function doTest(code: string, nameToRemove: string, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
      (firstChild.getInstanceProperty(nameToRemove)! as SetAccessorDeclaration).remove();
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should remove when it's the only member", () => {
      doTest("class Identifier {\n    set prop(val: string) { }\n}", "prop", "class Identifier {\n}");
    });

    it("should not remove the get accessor", () => {
      doTest(
        "class Identifier {\n    set prop(val: string) {}\n\n    get prop(): string { return ''; }\n}",
        "prop",
        "class Identifier {\n    get prop(): string { return ''; }\n}",
      );
    });

    it("should remove when it's the first member", () => {
      doTest(
        "class Identifier {\n    set prop(val: string) {}\n\n    set prop2(val: string) {}\n}",
        "prop",
        "class Identifier {\n    set prop2(val: string) {}\n}",
      );
    });

    it("should remove when it's the middle member", () => {
      doTest(
        "class Identifier {\n    set prop(val: string) {}\n\n    set prop2(val: string) {}\n\n    set prop3(val: string) {}\n}",
        "prop2",
        "class Identifier {\n    set prop(val: string) {}\n\n    set prop3(val: string) {}\n}",
      );
    });

    it("should remove when it's the last member", () => {
      doTest("class Identifier {\n    prop: string;\n    set prop2(val: string) {}\n}", "prop2", "class Identifier {\n    prop: string;\n}");
    });
  });

  describe(nameof<SetAccessorDeclaration>("set"), () => {
    function doTest(startingCode: string, structure: Partial<SetAccessorDeclarationStructure>, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(startingCode);
      firstChild.getSetAccessors()[0].set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should not modify anything if the structure doesn't change anything", () => {
      doTest("class Identifier { set prop(); }", {}, "class Identifier { set prop(); }");
    });

    it("should modify when changed", () => {
      const structure: OptionalKindAndTrivia<MakeRequired<SetAccessorDeclarationStructure>> = {
        statements: [{ kind: StructureKind.Class, name: "C" }, "console;"],
        decorators: [{ name: "dec" }],
        docs: [{ description: "d" }],
        hasOverrideKeyword: true,
        isAbstract: true,
        isStatic: true,
        name: "asdf",
        parameters: [{ name: "p" }],
        returnType: "string",
        scope: Scope.Public,
        typeParameters: [{ name: "T" }],
      };

      const expectedCode = `
class Identifier {
    /** d */
    @dec
    public static abstract override set asdf<T>(p): string {
        class C {
        }

        console;
    }
}
`;

      doTest("\nclass Identifier {\n    set prop();\n}\n", structure, expectedCode);
    });

    it("should add override keyword alongside decorators without other modifiers", () => {
      doTest(
        "class Identifier {\n    set prop(v: number) {}\n}",
        { decorators: [{ name: "dec" }], hasOverrideKeyword: true },
        "class Identifier {\n    @dec\n    override set prop(v: number) {}\n}",
      );
    });

    it("should remove override keyword when setting false", () => {
      doTest(
        "class Identifier {\n    public override set prop(v: number) {}\n}",
        { hasOverrideKeyword: false },
        "class Identifier {\n    public set prop(v: number) {}\n}",
      );
    });

    it("should remove the body when providing undefined", () => {
      doTest("class Identifier {\n    set prop(){}\n}", { statements: undefined }, "class Identifier {\n    set prop();\n}");
    });
  });

  describe("override keyword", () => {
    it("should inspect override keyword and type guards", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("class C { override set prop1(v: number) {} set prop2(v: number) {} }");
      const [overrideAccessor, normalAccessor] = firstChild.getSetAccessors();

      expect(Node.isOverrideable(overrideAccessor)).to.be.true;
      expect(Structure.isOverrideable(overrideAccessor.getStructure())).to.be.true;
      expect(overrideAccessor.hasOverrideKeyword()).to.be.true;
      expect(overrideAccessor.getOverrideKeyword()!.getText()).to.equal("override");
      expect(overrideAccessor.getOverrideKeywordOrThrow().getText()).to.equal("override");

      expect(Node.isOverrideable(normalAccessor)).to.be.true;
      expect(normalAccessor.hasOverrideKeyword()).to.be.false;
      expect(normalAccessor.getOverrideKeyword()).to.be.undefined;
      expect(() => normalAccessor.getOverrideKeywordOrThrow()).to.throw();
    });

    it("should set and unset override keyword in valid modifier order", () => {
      const { setAccessor, sourceFile } = getSetAccessorInfo("abstract class C { protected abstract set prop(v: number); }");
      setAccessor.setHasOverrideKeyword(true);
      expect(sourceFile.getFullText()).to.equal("abstract class C { protected abstract override set prop(v: number); }");

      setAccessor.setHasOverrideKeyword(false);
      expect(sourceFile.getFullText()).to.equal("abstract class C { protected abstract set prop(v: number); }");
    });

    it("should insert override after public static and after decorators", () => {
      const { setAccessor: staticAccessor, sourceFile: sf1 } = getSetAccessorInfo("class C { public static set prop(v: number) {} }");
      staticAccessor.setHasOverrideKeyword(true);
      expect(sf1.getFullText()).to.equal("class C { public static override set prop(v: number) {} }");

      const { setAccessor: decoratedAccessor, sourceFile: sf2 } = getSetAccessorInfo("class C {\n    @dec\n    set prop(v: number) {}\n}");
      decoratedAccessor.setHasOverrideKeyword(true);
      expect(sf2.getFullText()).to.equal("class C {\n    @dec\n    override set prop(v: number) {}\n}");
    });
  });

  describe(nameof<SetAccessorDeclaration>("getStructure"), () => {
    function doTest(code: string, expectedStructure: OptionalTrivia<MakeRequired<SetAccessorDeclarationStructure>>) {
      const { firstChild } = getInfoFromText<ClassDeclaration>(code);
      const structure = firstChild.getSetAccessors()[0].getStructure();
      expect(structure).to.deep.equal(fillStructures.setAccessor(expectedStructure));
    }

    it("should get structure when empty", () => {
      doTest("abstract class T { abstract set test(); }", {
        kind: StructureKind.SetAccessor,
        statements: undefined,
        docs: [],
        parameters: [],
        returnType: undefined,
        scope: undefined,
        typeParameters: [],
        decorators: [],
        hasOverrideKeyword: false,
        isAbstract: true,
        isStatic: false,
        name: "test",
      });
    });

    it("should get structure when has everything", () => {
      const code = `
class T {
    /** test */
    @dec public static override set test<T>(p): number {
        return 5;
    }
}
`;
      doTest(code, {
        kind: StructureKind.SetAccessor,
        statements: ["return 5;"],
        docs: [{ description: "test" }],
        parameters: [{ name: "p" }],
        returnType: "number",
        scope: Scope.Public,
        typeParameters: [{ name: "T", variance: TypeParameterVariance.None }],
        decorators: [{ name: "dec" }],
        hasOverrideKeyword: true,
        isAbstract: false,
        isStatic: true,
        name: "test",
      });
    });
  });
});
