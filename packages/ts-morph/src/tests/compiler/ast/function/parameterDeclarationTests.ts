import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { FunctionDeclaration, ParameterDeclaration, Scope } from "../../../../compiler";
import { OptionalKind, ParameterDeclarationSpecificStructure, ParameterDeclarationStructure, StructureKind } from "../../../../structures";
import { MakeRequired } from "../../../../typings";
import { getInfoFromText, getInfoFromTextWithDescendant, OptionalTrivia } from "../../testHelpers";

describe("ParameterDeclaration", () => {
  describe(nameof<ParameterDeclaration>("isRestParameter"), () => {
    function doTest(startCode: string, isRestParameter: boolean) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
      const firstParam = firstChild.getParameters()[0];
      expect(firstParam.isRestParameter()).to.be.equal(isRestParameter);
    }

    it("should be a rest parameter when is one", () => {
      doTest("function func(...param: string[]){}", true);
    });

    it("should not be a rest parameter when not one", () => {
      doTest("function func(param: string[]){}", false);
    });
  });

  describe(nameof<ParameterDeclaration>("setIsRestParameter"), () => {
    function doTest(startCode: string, isRestParameter: boolean, expectedCode: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>(startCode, SyntaxKind.Parameter);
      descendant.setIsRestParameter(isRestParameter);
      expect(sourceFile.getFullText()).to.be.equal(expectedCode);
    }

    it("should not change when not changing", () => {
      doTest("function func(...param: string[]){}", true, "function func(...param: string[]){}");
    });

    it("should set as rest parameter", () => {
      doTest("function func(param: string[]){}", true, "function func(...param: string[]){}");
    });

    it("should remove as rest parameter", () => {
      doTest("function func(...param: string[]){}", false, "function func(param: string[]){}");
    });

    it("should add parens when there isn't any in an arrow function", () => {
      doTest("const t = u => '';", true, "const t = (...u) => '';");
    });

    it("should do nothing when setting to false and there are no parens", () => {
      doTest("const t = u => '';", false, "const t = u => '';");
    });
  });

  describe(nameof<ParameterDeclaration>("isParameterProperty"), () => {
    function doTest(startCode: string, isParameterProperty: boolean) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
      const firstParam = firstChild.getParameters()[0];
      expect(firstParam.isParameterProperty()).to.be.equal(isParameterProperty);
    }

    // wow, I must have been super lazy to do this (should be on a class)...
    it("should be parameter property when has a scope", () => {
      doTest("function func(public param: any){}", true);
    });

    it("should be parameter property when has an override keyword", () => {
      doTest("function func(override param: any){}", true);
    });

    it("should be parameter property when is readonly", () => {
      doTest("function func(readonly param: any){}", true);
    });

    it("should not be parameter property when not readonly, override, or having a scope", () => {
      doTest("function func(param: any){}", false);
    });
  });

  describe(nameof<ParameterDeclaration>("isOptional"), () => {
    function doTest(startCode: string, isOptional: boolean) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startCode);
      const firstParam = firstChild.getParameters()[0];
      expect(firstParam.isOptional()).to.be.equal(isOptional);
    }

    it("should be a optional when optional", () => {
      doTest("function func(param?: string){}", true);
    });

    it("should be a optional when has a default value", () => {
      doTest("function func(param = 4){}", true);
    });

    it("should be optional when has a rest parameter", () => {
      doTest("function func(...param: string[]){}", true);
    });

    it("should not be a optional otherwise", () => {
      doTest("function func(param: string){}", false);
    });
  });

  describe(nameof<ParameterDeclaration>("set"), () => {
    function doTest(startCode: string, structure: Partial<ParameterDeclarationStructure>, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(startCode);
      const firstParam = firstChild.getParameters()[0];
      firstParam.set(structure);
      expect(sourceFile.getFullText()).to.be.equal(expectedCode);
    }

    it("should not modify when not changing", () => {
      doTest("function func(param: string) {}", {}, "function func(param: string) {}");
    });

    it("should modify when setting", () => {
      const structure: OptionalKind<MakeRequired<ParameterDeclarationSpecificStructure>> = {
        isRestParameter: true,
      };
      doTest("function func(param: string) {}", structure, "function func(...param: string) {}");
    });
  });

  describe(nameof<ParameterDeclaration>("remove"), () => {
    function doTest(code: string, nameToRemove: string, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(code);
      firstChild.getParameters().find(p => p.getName() === nameToRemove)!.remove();
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should remove when it's the only parameter", () => {
      doTest("function identifier(param) {}", "param", "function identifier() {}");
    });

    it("should remove when it's the first parameter", () => {
      doTest("function identifier(param: string, param2) {}", "param", "function identifier(param2) {}");
    });

    it("should remove when it's the last parameter", () => {
      doTest("function identifier(param: string, param2?: string = '') {}", "param2", "function identifier(param: string) {}");
    });

    it("should remove when it's the middle parameter", () => {
      doTest("function identifier(param, param2, param3) {}", "param2", "function identifier(param, param3) {}");
    });
  });

  describe(nameof<ParameterDeclaration>("getStructure"), () => {
    function doTest(code: string, expectedStructure: OptionalTrivia<MakeRequired<ParameterDeclarationStructure>>) {
      const { descendant } = getInfoFromTextWithDescendant<ParameterDeclaration>(code, SyntaxKind.Parameter);
      const structure = descendant.getStructure();
      structure.decorators = structure.decorators!.map(d => ({ name: d.name }));
      expect(structure).to.deep.include(expectedStructure);
    }

    it("should get for parameter that doesn't have anything", () => {
      doTest("function f(param) {}", {
        kind: StructureKind.Parameter,
        docs: [],
        name: "param",
        type: undefined,
        hasQuestionToken: false,
        isRestParameter: false,
        hasOverrideKeyword: false,
        scope: undefined,
        isReadonly: false,
        decorators: [],
        initializer: undefined,
      });
    });

    it("should get for parameter that has everything", () => {
      // not semantically correct, but good enough for testing
      doTest("function g(/** Test */ @dec public override readonly ...matrix?: boolean = true) {}", {
        kind: StructureKind.Parameter,
        docs: [{ kind: StructureKind.JSDoc, description: "Test", tags: [] }],
        hasQuestionToken: true,
        hasOverrideKeyword: true,
        name: "matrix",
        type: "boolean",
        scope: Scope.Public,
        initializer: "true",
        isReadonly: true,
        decorators: [{ name: "dec" }],
        isRestParameter: true,
      });
    });
  });

  describe(nameof<ParameterDeclaration>("setHasQuestionToken"), () => {
    function doTest(code: string, value: boolean, expectedCode: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>(code, SyntaxKind.Parameter);
      descendant.setHasQuestionToken(value);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set when there is no parens in an arrow function", () => {
      doTest("const t = u => '';", true, "const t = (u?) => '';");
    });

    it("should set when there is parens in an arrow function", () => {
      doTest("const t = (u) => '';", true, "const t = (u?) => '';");
    });

    it("should do nothing when setting to false and there are no parens or question token", () => {
      doTest("const t = u => '';", false, "const t = u => '';");
    });
  });

  describe(nameof<ParameterDeclaration>("setInitializer"), () => {
    function doTest(code: string, initializer: string, expectedCode: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>(code, SyntaxKind.Parameter);
      descendant.setInitializer(initializer);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set when there is no parens in an arrow function", () => {
      doTest("const t = u => '';", "5", "const t = (u = 5) => '';");
    });

    it("should set when there is parens in an arrow function", () => {
      doTest("const t = (u) => '';", "5", "const t = (u = 5) => '';");
    });
  });

  describe(nameof<ParameterDeclaration>("setType"), () => {
    function doTest(code: string, type: string, expectedCode: string) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>(code, SyntaxKind.Parameter);
      descendant.setType(type);
      expect(descendant.wasForgotten()).to.be.false;
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should set the type when there is no parens in an arrow function", () => {
      doTest("const t = u => '';", "any", "const t = (u: any) => '';");
    });

    it("should set the type when there is parens in an arrow function", () => {
      doTest("const t = (u) => '';", "any", "const t = (u: any) => '';");
    });
  });

  describe(nameof<ParameterDeclaration>("insertJsDocs"), () => {
    it("should add parens when inserting a js doc on an unparenthesized arrow function parameter", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>("const t = u => '';", SyntaxKind.Parameter);
      const doc = descendant.addJsDoc("Description");
      expect(descendant.wasForgotten()).to.be.false;
      expect(descendant.getJsDocs()).to.deep.equal([doc]);
      expect(sourceFile.getFullText()).to.equal("const t = (\n    /** Description */\n    u) => '';");
    });

    it("should add parens when inserting a js doc on an async unparenthesized arrow function parameter", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>("const t = async u => '';", SyntaxKind.Parameter);
      const arrowFunc = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction);
      const doc = descendant.addJsDoc("Description");
      expect(arrowFunc.wasForgotten()).to.be.false;
      expect(descendant.wasForgotten()).to.be.false;
      expect(descendant.getJsDocs()).to.deep.equal([doc]);
      expect(sourceFile.getFullText()).to.equal("const t = async (\n    /** Description */\n    u) => '';");
    });

    it("should preserve the arrow function's js doc when inserting a js doc on an unparenthesized arrow function parameter", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>("const t = /** fn doc */ u => '';", SyntaxKind.Parameter);
      const arrowFunc = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction);
      const fnDoc = arrowFunc.getJsDocs()[0];
      const paramDoc = descendant.addJsDoc("Param doc");
      expect(arrowFunc.wasForgotten()).to.be.false;
      expect(fnDoc.wasForgotten()).to.be.false;
      expect(descendant.wasForgotten()).to.be.false;
      expect(arrowFunc.getJsDocs()).to.deep.equal([fnDoc]);
      expect(arrowFunc.getJsDocs()[0].getDescription()).to.equal("fn doc");
      expect(descendant.getJsDocs()).to.deep.equal([paramDoc]);
      expect(sourceFile.getFullText()).to.equal("const t = /** fn doc */ (\n    /** Param doc */\n    u) => '';");
    });

    it("should keep existing parens when inserting a js doc on an arrow function parameter", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>("const t = (u) => '';", SyntaxKind.Parameter);
      const doc = descendant.addJsDoc("Description");
      expect(descendant.wasForgotten()).to.be.false;
      expect(descendant.getJsDocs()).to.deep.equal([doc]);
      expect(sourceFile.getFullText()).to.equal("const t = (\n    /** Description */\n    u) => '';");
    });

    it("should not add parens when inserting an empty js docs array", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>("const t = u => '';", SyntaxKind.Parameter);
      expect(descendant.insertJsDocs(0, [])).to.deep.equal([]);
      expect(sourceFile.getFullText()).to.equal("const t = u => '';");
    });

    it("should not add parens when index is out of range", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>("const t = u => '';", SyntaxKind.Parameter);
      expect(() => descendant.insertJsDocs(5, ["Description"])).to.throw();
      expect(sourceFile.getFullText()).to.equal("const t = u => '';");
    });

    it("should add parens when setting docs via set()", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>("const t = u => '';", SyntaxKind.Parameter);
      descendant.set({ docs: ["Description"] });
      expect(descendant.getJsDocs().length).to.equal(1);
      expect(sourceFile.getFullText()).to.equal("const t = (\n    /** Description */\n    u) => '';");
    });
  });

  describe(nameof<ParameterDeclaration>("set"), () => {
    it("should preserve formatting when replacing both docs and decorators", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>(
        "class C {\n    m(\n        /** Old doc */\n        @dec p: string,\n    ) {}\n}",
        SyntaxKind.Parameter,
      );
      descendant.set({ docs: ["New doc"], decorators: [{ name: "newDec" }] });
      expect(sourceFile.getFullText()).to.equal("class C {\n    m(\n        /** New doc */\n        @newDec p: string,\n    ) {}\n}");
      expect(descendant.getJsDocs().map(d => d.getDescription())).to.deep.equal(["New doc"]);
      expect(descendant.getDecorators().map(d => d.getName())).to.deep.equal(["newDec"]);
    });

    it("should preserve formatting when updating docs and clearing decorators", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>(
        "class C {\n    m(\n        /** Old doc */\n        @dec p: string,\n    ) {}\n}",
        SyntaxKind.Parameter,
      );
      descendant.set({ docs: ["New doc"], decorators: [] });
      expect(sourceFile.getFullText()).to.equal("class C {\n    m(\n        /** New doc */\n        p: string,\n    ) {}\n}");
      expect(descendant.getJsDocs().map(d => d.getDescription())).to.deep.equal(["New doc"]);
      expect(descendant.getDecorators()).to.deep.equal([]);
    });

    it("should round-trip getStructure() after updating docs on a decorated parameter", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ParameterDeclaration>(
        "class C {\n    m(\n        /** Old doc */\n        @dec p: string,\n    ) {}\n}",
        SyntaxKind.Parameter,
      );
      const structure = descendant.getStructure();
      structure.docs = ["Updated doc"];
      descendant.set(structure);
      expect(sourceFile.getFullText()).to.equal("class C {\n    m(\n        /** Updated doc */\n        @dec p: string,\n    ) {}\n}");
      expect(descendant.getJsDocs().map(d => d.getDescription())).to.deep.equal(["Updated doc"]);
    });
  });
});
