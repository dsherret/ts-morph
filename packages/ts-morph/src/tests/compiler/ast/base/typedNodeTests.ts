import { errors, nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import {
  AsExpression,
  ClassDeclaration,
  FunctionDeclaration,
  InterfaceDeclaration,
  NamedTupleMember,
  Node,
  PropertyDeclaration,
  SatisfiesExpression,
  TypeAliasDeclaration,
  TypeAssertion,
  TypedNode,
  VariableStatement,
} from "../../../../compiler";
import { TypedNodeStructure } from "../../../../structures";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("TypedNode", () => {
  const { sourceFile: mainSourceFile } = getInfoFromText("var myImplicitVar = 1; var myExplicitVar: string; type TypeAlias1 = string;");
  const implicitVarDeclaration = mainSourceFile.getVariableStatements()[0].getDeclarations()[0];
  const explicitVarDeclaration = mainSourceFile.getVariableStatements()[1].getDeclarations()[0];
  const typeAliasDeclaration = mainSourceFile.getTypeAliases()[0];

  describe(nameof<Node>("getType"), () => {
    it("should get the expected implicit type", () => {
      expect(implicitVarDeclaration.getType().getText()).to.equal("number");
    });

    it("should get the expected explicit type", () => {
      expect(explicitVarDeclaration.getType().getText()).to.equal("string");
    });

    it("should get the expected type for a type alias", () => {
      expect(typeAliasDeclaration.getType().getText()).to.equal("string");
    });
  });

  describe(nameof<TypedNode>("getTypeNode"), () => {
    it("should return undefined when no type node exists", () => {
      expect(implicitVarDeclaration.getTypeNode()).to.be.undefined;
    });

    it("should get the type node when it exists", () => {
      expect(explicitVarDeclaration.getTypeNode()!.getText()).to.equal("string");
    });

    it("should get the type node for a type alias", () => {
      expect(typeAliasDeclaration.getTypeNode()!.getText()).to.equal("string");
    });
  });

  describe(nameof<TypedNode>("getTypeNodeOrThrow"), () => {
    it("should get the type node when it exists", () => {
      expect(explicitVarDeclaration.getTypeNodeOrThrow().getText()).to.equal("string");
    });

    it("should return undefined when no type node exists", () => {
      expect(() => implicitVarDeclaration.getTypeNodeOrThrow()).to.throw();
    });
  });

  describe(nameof<TypedNode>("setType"), () => {
    describe("class properties", () => {
      function doTest(startText: string, type: string, expectedText: string) {
        const { firstChild } = getInfoFromText<ClassDeclaration>(startText);
        const prop = firstChild.getInstanceProperties()[0] as PropertyDeclaration;
        prop.setType(type);
        expect(firstChild.getText()).to.equal(expectedText);
      }

      it("should set when implicit, with a semi-colon, and initializer", () => {
        doTest(`class Identifier { prop = ""; }`, "any", `class Identifier { prop: any = ""; }`);
      });

      it("should set when explicit, with a semi-colon, no initializer", () => {
        doTest("class Identifier { prop: string; }", "number", "class Identifier { prop: number; }");
      });

      it("should set when explicit, without a semi-colon, no initializer", () => {
        doTest("class Identifier { prop: string }", "number", "class Identifier { prop: number }");
      });

      it("should set when explicit, with a semi-colon, with initializer", () => {
        doTest(`class Identifier { prop: string = ""; }`, "any", `class Identifier { prop: any = ""; }`);
      });

      it("should set when only has a question token", () => {
        doTest(`class Identifier { prop?; }`, "any", `class Identifier { prop?: any; }`);
      });

      it("should set when only has an exclamation token", () => {
        doTest(`class Identifier { prop!; }`, "any", `class Identifier { prop!: any; }`);
      });

      it("should remove when the type is empty", () => {
        doTest(`class Identifier { prop: string = ""; }`, "", `class Identifier { prop = ""; }`);
      });

      it("should set on private, string, numeric, and computed property names", () => {
        doTest(`class Identifier { #prop = foo; }`, "number", `class Identifier { #prop: number = foo; }`);
        doTest(`class Identifier { #prop?; }`, "number", `class Identifier { #prop?: number; }`);
        doTest(`class Identifier { "prop-name" = foo; }`, "number", `class Identifier { "prop-name": number = foo; }`);
        doTest(`class Identifier { 123 = foo; }`, "number", `class Identifier { 123: number = foo; }`);
        doTest(`class Identifier { [key] = foo; }`, "number", `class Identifier { [key]: number = foo; }`);
      });
    });

    describe("interface properties", () => {
      it("should set on non-identifier property signatures", () => {
        const { firstChild } = getInfoFromText<InterfaceDeclaration>(`interface I { "a-b"?; [key]; 123; }`);
        for (const prop of firstChild.getProperties())
          prop.setType("number");
        expect(firstChild.getText()).to.equal(`interface I { "a-b"?: number; [key]: number; 123: number; }`);
      });
    });

    describe("type expressions", () => {
      it("should set the type of an as expression", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<AsExpression>(`const x = a as string;`, SyntaxKind.AsExpression);
        descendant.setType("number");
        expect(sourceFile.getFullText()).to.equal(`const x = a as number;`);
      });

      it("should set the type of an as expression with a non-identifier operand", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<AsExpression>(`const x = 1 as string;`, SyntaxKind.AsExpression);
        descendant.setType("number");
        expect(sourceFile.getFullText()).to.equal(`const x = 1 as number;`);
      });

      it("should set the type of a satisfies expression", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<SatisfiesExpression>(`const x = a satisfies string;`, SyntaxKind.SatisfiesExpression);
        descendant.setType("number");
        expect(sourceFile.getFullText()).to.equal(`const x = a satisfies number;`);
      });

      it("should set the type of a type assertion expression", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<TypeAssertion>(
          `const x = <string>a; const y = 1;`,
          SyntaxKind.TypeAssertionExpression,
        );
        descendant.setType("number | undefined");
        expect(descendant.wasForgotten()).to.be.false;
        expect(sourceFile.getFullText()).to.equal(`const x = <number | undefined>a; const y = 1;`);
      });

      it("should throw NotSupportedError when setting empty type on type expressions", () => {
        const { descendant: asExpr } = getInfoFromTextWithDescendant<AsExpression>(`const x = a as string;`, SyntaxKind.AsExpression);
        expect(() => asExpr.setType("")).to.throw(errors.NotSupportedError);

        const { descendant: satisfiesExpr } = getInfoFromTextWithDescendant<SatisfiesExpression>(
          `const x = a satisfies string;`,
          SyntaxKind.SatisfiesExpression,
        );
        expect(() => satisfiesExpr.setType("")).to.throw(errors.NotSupportedError);

        const { descendant: assertionExpr } = getInfoFromTextWithDescendant<TypeAssertion>(`const x = <string>a;`, SyntaxKind.TypeAssertionExpression);
        expect(() => assertionExpr.setType("")).to.throw(errors.NotSupportedError);
      });
    });

    describe("named tuple member", () => {
      it("should set the type of a named tuple member", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<NamedTupleMember>(`type T = [a: string];`, SyntaxKind.NamedTupleMember);
        descendant.setType("number");
        expect(sourceFile.getFullText()).to.equal(`type T = [a: number];`);
      });

      it("should set the type of a rest named tuple member", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<NamedTupleMember>(`type T = [...a: string[]];`, SyntaxKind.NamedTupleMember);
        descendant.setType("number[]");
        expect(sourceFile.getFullText()).to.equal(`type T = [...a: number[]];`);
      });
    });

    describe("function parameters", () => {
      function doTest(startText: string, type: string, expectedText: string) {
        const { firstChild } = getInfoFromText<FunctionDeclaration>(startText);
        const param = firstChild.getParameters()[0];
        param.setType(type);
        expect(firstChild.getText()).to.equal(expectedText);
      }

      it("should set when implicit", () => {
        doTest(`function Identifier(param) {}`, "number", `function Identifier(param: number) {}`);
      });

      it("should set when implicit and multiple parameters", () => {
        doTest(`function Identifier(param, param2) {}`, "number", `function Identifier(param: number, param2) {}`);
      });

      it("should set with object binding pattern", () => {
        doTest(`function Identifier({ foo }) {}`, "Record<string, any>", `function Identifier({ foo }: Record<string, any>) {}`);
      });

      it("should set with array binding pattern", () => {
        doTest(`function Identifier([foo]) {}`, "number[]", `function Identifier([foo]: number[]) {}`);
      });

      it("should set on a rest parameter", () => {
        doTest(`function Identifier(...args) {}`, "string[]", `function Identifier(...args: string[]) {}`);
      });

      it("should set when explicit", () => {
        doTest(`function Identifier(param: string) {}`, "number", `function Identifier(param: number) {}`);
      });

      it("should set when explicit and with an initializer", () => {
        doTest(`function Identifier(param: string = "") {}`, "any", `function Identifier(param: any = "") {}`);
      });

      it("should remove when the type is empty", () => {
        doTest(`function Identifier(param: string = "") {}`, "", `function Identifier(param = "") {}`);
      });
    });

    describe("type alias", () => {
      // todo: support this scenario
      /*
            it("should set when no type exists", () => {
                const {firstChild} = getInfoFromText<TypeAliasDeclaration>(`type Identifier;`);
                firstChild.setType("number");
                expect(firstChild.getText()).to.equal(`type Identifier = number;`);
            });
            */

      it("should set when type exists", () => {
        const { firstChild } = getInfoFromText<TypeAliasDeclaration>(`type Identifier = string;`);
        firstChild.setType("number");
        expect(firstChild.getText()).to.equal(`type Identifier = number;`);
      });

      it("should throw an error when providing nothing", () => {
        const { firstChild } = getInfoFromText<TypeAliasDeclaration>(`type Identifier = string;`);
        expect(() => firstChild.setType("")).to.throw();
      });
    });

    describe("variable declaration", () => {
      function doTest(startText: string, type: string, expectedText: string) {
        const { firstChild } = getInfoFromText<VariableStatement>(startText);
        const declaration = firstChild.getDeclarations()[0];
        declaration.setType(type);
        expect(firstChild.getText()).to.equal(expectedText);
      }

      it("should set when no type exists", () => {
        doTest(`var identifier;`, "number", `var identifier: number;`);
      });

      it("should set with binding pattern and exclamation token", () => {
        doTest(`const { a } = foo;`, "{ a: number }", `const { a }: { a: number } = foo;`);
        doTest(`let x!;`, "number", `let x!: number;`);
      });

      it("should set when type exists", () => {
        doTest(`var identifier: string;`, "number", `var identifier: number;`);
      });

      it("should set when type exists and initializer", () => {
        doTest(`var identifier: string = "";`, "number", `var identifier: number = "";`);
      });

      it("should set for other declaration in list", () => {
        const { firstChild } = getInfoFromText<VariableStatement>(`var var1, var2, var3;`);
        const declaration = firstChild.getDeclarations()[1];
        declaration.setType("number");
        expect(firstChild.getText()).to.equal(`var var1, var2: number, var3;`);
      });

      it("should remove when the type is empty", () => {
        doTest(`var identifier: string = "";`, "", `var identifier = "";`);
      });
    });
  });

  describe(nameof<TypedNode>("removeType"), () => {
    function doTest(startText: string, expectedText: string) {
      const { firstChild } = getInfoFromText<ClassDeclaration>(startText);
      const prop = firstChild.getInstanceProperties()[0] as PropertyDeclaration;
      prop.removeType();
      expect(firstChild.getText()).to.equal(expectedText);
    }

    it("should remove when exists", () => {
      doTest(`class Identifier { prop: string = ""; }`, `class Identifier { prop = ""; }`);
    });

    it("should do nothing when not exists", () => {
      doTest(`class Identifier { prop = ""; }`, `class Identifier { prop = ""; }`);
    });

    it("should throw an error when removing a type alias", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>(`type Identifier = string;`);
      expect(() => firstChild.removeType()).to.throw(errors.NotSupportedError);
    });

    it("should throw NotSupportedError when removing the type of type expressions", () => {
      const { descendant: asExpr } = getInfoFromTextWithDescendant<AsExpression>(`const x = a as string;`, SyntaxKind.AsExpression);
      expect(() => asExpr.removeType()).to.throw(errors.NotSupportedError);

      const { descendant: satisfiesExpr } = getInfoFromTextWithDescendant<SatisfiesExpression>(
        `const x = a satisfies string;`,
        SyntaxKind.SatisfiesExpression,
      );
      expect(() => satisfiesExpr.removeType()).to.throw(errors.NotSupportedError);

      const { descendant: assertionExpr } = getInfoFromTextWithDescendant<TypeAssertion>(`const x = <string>a;`, SyntaxKind.TypeAssertionExpression);
      expect(() => assertionExpr.removeType()).to.throw(errors.NotSupportedError);
    });
  });

  describe(nameof<TypeAliasDeclaration>("set"), () => {
    function doTest(startingCode: string, structure: TypedNodeStructure, expectedCode: string) {
      const { sourceFile } = getInfoFromText(startingCode);
      const firstTyped = sourceFile.getFirstDescendant(Node.isTyped);
      (firstTyped as TypeAliasDeclaration).set(structure);
      expect(sourceFile.getText()).to.equal(expectedCode);
    }

    it("should modify when setting", () => {
      doTest("type myAlias = string;", { type: "number" }, "type myAlias = number;");
    });

    it("should modify when setting as a writer function", () => {
      doTest("type myAlias = string;", { type: writer => writer.write("number") }, "type myAlias = number;");
    });

    it("should not modify anything if the structure doesn't change anything", () => {
      doTest("type myAlias = string;", {}, "type myAlias = string;");
    });

    it("should remove when specifying undefined", () => {
      doTest("var s: string;", { type: undefined }, "var s;");
    });

    it("should throw if specifying undefined for a type alias", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type myAlias = string;");
      expect(() => firstChild.set({ type: undefined })).to.throw(errors.NotSupportedError);
    });
  });

  describe(nameof<FunctionDeclaration>("getStructure"), () => {
    function doTest(startingCode: string, typeText: string | undefined) {
      const { firstChild } = getInfoFromText<FunctionDeclaration>(startingCode);
      expect(firstChild.getParameters()[0].getStructure().type).to.deep.equal(typeText);
    }

    it("should return undefined when it doesn't exist", () => {
      doTest("function test(param) {}", undefined);
    });

    it("should return the type text when it exists", () => {
      doTest("function test(param: string) {}", "string");
    });

    it("should get the type text without leading indentation", () => {
      const text = "function f() {\n    let a: {\n        b: string;\n    }}";
      const expected = "{\n    b: string;\n}";
      const { firstChild } = getInfoFromText<FunctionDeclaration>(text);
      expect(firstChild.getStatements().find(Node.isVariableStatement)!.getDeclarations()[0].getStructure().type).to.deep.equal(expected);
    });
  });
});
