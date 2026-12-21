import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import {
  ClassDeclaration,
  ClassExpression,
  ComputedPropertyName,
  EnumDeclaration,
  GetAccessorDeclaration,
  Identifier,
  InterfaceDeclaration,
  MethodDeclaration,
  NumericLiteral,
  ObjectLiteralExpression,
  PropertyAssignment,
  PropertyNamedNode,
  QuoteKind,
  SetAccessorDeclaration,
  StringLiteral,
  TypeAliasDeclaration,
} from "../../../../../compiler";
import { MethodDeclarationStructure } from "../../../../../structures";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../../testHelpers";

function getInfoFromTextWithFirstInterfaceProperty(text: string) {
  const obj = getInfoFromText<InterfaceDeclaration>(text);
  const firstProp = obj.firstChild.getProperties()[0];
  return { ...obj, firstProp };
}

describe("PropertyNamedNode", () => {
  describe(nameof<PropertyNamedNode>("rename"), () => {
    function renameTest(startText: string, newName: string, expectedText: string) {
      const { firstProp, sourceFile, project } = getInfoFromTextWithFirstInterfaceProperty(startText);
      firstProp.rename(newName);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should set the name and rename any referenced nodes", () => {
      renameTest(
        "interface Identifier { prop: string; }\nlet myVar: Identifier;\nmyVar.prop;",
        "newProp",
        "interface Identifier { newProp: string; }\nlet myVar: Identifier;\nmyVar.newProp;",
      );
    });

    it("should rename to a string literal", () => {
      // this actually won't do too good of a job because the compiler currently doesn't support this scenario
      renameTest(
        "interface Identifier { prop: string; }\nlet myVar: Identifier;\nmyVar.prop; console.log('this');",
        "'str'",
        "interface Identifier { 'str': string; }\nlet myVar: Identifier;\nmyVar.'str'; console.log('this');",
      );
    });

    function throwTest(text: any) {
      const { firstProp } = getInfoFromTextWithFirstInterfaceProperty("interface MyInterface { prop: string; }");
      expect(() => firstProp.rename(text)).to.throw();
    }

    it("should throw if null", () => {
      throwTest(null);
    });

    it("should throw if empty string", () => {
      throwTest("");
    });

    it("should throw if whitespace", () => {
      throwTest("    ");
    });

    it("should throw if a number", () => {
      throwTest(4);
    });
  });

  describe(nameof<PropertyNamedNode>("getName"), () => {
    function doTest(sourceFileText: string, expectedName: string) {
      const { firstProp } = getInfoFromTextWithFirstInterfaceProperty(sourceFileText);
      expect(firstProp.getName()).to.equal(expectedName);
    }

    it("should get the name when regularly named", () => {
      doTest("interface identifier { prop: string; }", "prop");
    });

    it("should get the name when a string literal", () => {
      doTest("interface identifier { 'str': string; }", "'str'");
    });

    it("should get the name when a numeric literal", () => {
      doTest("interface identifier { 5: string; }", "5");
    });

    it("should throw when getting the name of a computed property", () => {
      doTest("interface identifier { [5]: string; }", "[5]");
    });

    it("should match getNameNode().getText() for non-identifier property names inside multi-line JSDoc type literals", () => {
      const { sourceFile } = getInfoFromText(
        "/**\n * @typedef {{\n *   \"my-prop\": string,\n *   [a +\n *   b]: number,\n * }} MyType\n */\nexport const x = 1;",
        { filePath: "test.js" },
      );
      const jsDoc = sourceFile.getVariableStatements()[0].getJsDocs()[0];
      const typeLiteral = jsDoc.getFirstDescendantByKindOrThrow(SyntaxKind.TypeLiteral);
      const stringProp = typeLiteral.getPropertyOrThrow("\"my-prop\"");
      expect(stringProp.getName()).to.equal(stringProp.getNameNode().getText());
      const computedProp = typeLiteral.getProperties()[1];
      expect(computedProp.getName()).to.equal(computedProp.getNameNode().getText());
      expect(typeLiteral.getProperty(computedProp.getName())).to.equal(computedProp);
    });
  });

  describe(nameof<PropertyNamedNode>("getNameNode"), () => {
    it("should get a regularly named node property", () => {
      const { firstProp } = getInfoFromTextWithFirstInterfaceProperty("interface identifier { prop: string; }");
      const nameNode = firstProp.getNameNode();
      expect(nameNode.getText()).to.equal("prop");
      expect(nameNode).to.be.instanceOf(Identifier);
    });

    it("should get a string literal property", () => {
      const { firstProp } = getInfoFromTextWithFirstInterfaceProperty("interface identifier { 'str': string; }");
      const nameNode = firstProp.getNameNode();
      expect(nameNode.getText()).to.equal("'str'");
      expect(nameNode).to.be.instanceOf(StringLiteral);
    });

    it("should get a numeric literal property", () => {
      const { firstProp } = getInfoFromTextWithFirstInterfaceProperty("interface identifier { 5: string; }");
      const nameNode = firstProp.getNameNode();
      expect(nameNode.getText()).to.equal("5");
      expect(nameNode).to.be.instanceOf(NumericLiteral);
    });

    it("should get a computed property name", () => {
      const { firstProp } = getInfoFromTextWithFirstInterfaceProperty("interface identifier { [5]: string; }");
      const nameNode = firstProp.getNameNode();
      expect(nameNode.getText()).to.equal("[5]");
      expect(nameNode).to.be.instanceOf(ComputedPropertyName);
    });
  });

  describe("set", () => {
    it("should auto-quote invalid property names on class members while allowing private identifiers", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<ClassDeclaration>(
        "class C {\n    prop: string;\n    method() {}\n    get acc() { return 1; }\n    set acc(v: number) {}\n}",
      );
      const prop = firstChild.getProperties()[0];
      const method = firstChild.getMethods()[0];
      const getAcc = firstChild.getGetAccessors()[0];
      const setAcc = firstChild.getSetAccessors()[0];

      prop.set({ name: "a-b" });
      method.set({ name: "#privMethod" });
      getAcc.set({ name: "#privAcc" });
      setAcc.set({ name: "#privAcc" });
      expect(sourceFile.getFullText()).to.equal(
        `class C {\n    "a-b": string;\n    #privMethod() {}\n    get #privAcc() { return 1; }\n    set #privAcc(v: number) {}\n}`,
      );

      prop.set({ name: "#privProp" });
      method.set({ name: "method-1" });
      getAcc.set({ name: "default" });
      setAcc.set({ name: "[key]" });
      expect(sourceFile.getFullText()).to.equal(
        `class C {\n    #privProp: string;\n    "method-1"() {}\n    get default() { return 1; }\n    set [key](v: number) {}\n}`,
      );

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      prop.set({ name: "single-prop" });
      expect(prop.getName()).to.equal(`'single-prop'`);

      // round-trip without double-quoting
      prop.set(prop.getStructure());
      method.set(method.getStructure() as MethodDeclarationStructure);
      expect(prop.getName()).to.equal(`'single-prop'`);
      expect(method.getName()).to.equal(`"method-1"`);
    });

    it("should allow private identifiers on class expression members", () => {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant<ClassExpression>(
        "const C = class { m() {} get g() { return 1; } set s(v) {} };",
        SyntaxKind.ClassExpression,
      );
      descendant.getMethods()[0].set({ name: "#m" });
      descendant.getGetAccessors()[0].set({ name: "#g" });
      descendant.getSetAccessors()[0].set({ name: "#s" });
      expect(sourceFile.getFullText()).to.equal(
        "const C = class { #m() {} get #g() { return 1; } set #s(v) {} };",
      );
    });

    it("should quote private identifiers on interface, type literal, and object literal members", () => {
      {
        const { firstChild, sourceFile } = getInfoFromText<InterfaceDeclaration>(
          "interface I {\n    prop: string;\n    method(): void;\n    get acc(): number;\n    set acc(v: number);\n}",
        );
        firstChild.getProperties()[0].set({ name: "#prop" });
        firstChild.getMethods()[0].set({ name: "#method" });
        firstChild.getGetAccessors()[0].set({ name: "#acc" });
        firstChild.getSetAccessors()[0].set({ name: "#acc" });
        expect(sourceFile.getFullText()).to.equal(
          `interface I {\n    "#prop": string;\n    "#method"(): void;\n    get "#acc"(): number;\n    set "#acc"(v: number);\n}`,
        );
      }
      {
        const { firstChild, sourceFile } = getInfoFromText<TypeAliasDeclaration>(
          "type T = { get acc(): number; set acc(v: number); };",
        );
        const typeLiteral = firstChild.getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.TypeLiteral);
        typeLiteral.getGetAccessors()[0].set({ name: "#acc" });
        typeLiteral.getSetAccessors()[0].set({ name: "#acc" });
        expect(sourceFile.getFullText()).to.equal(
          `type T = { get "#acc"(): number; set "#acc"(v: number); };`,
        );
      }
      {
        const { descendant, sourceFile, project } = getInfoFromTextWithDescendant<ObjectLiteralExpression>(
          "const obj = { a: 1, m() {}, get g() { return 1; }, set s(v) {} };",
          SyntaxKind.ObjectLiteralExpression,
        );
        const props = descendant.getProperties();
        (props[0] as PropertyAssignment).set({ name: "#a" });
        (props[1] as MethodDeclaration).set({ name: "#m" });
        (props[2] as GetAccessorDeclaration).set({ name: "#g" });
        (props[3] as SetAccessorDeclaration).set({ name: "#s" });
        expect(sourceFile.getFullText()).to.equal(
          `const obj = { "#a": 1, "#m"() {}, get "#g"() { return 1; }, set "#s"(v) {} };`,
        );

        project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
        (props[0] as PropertyAssignment).set({ name: "a-b" });
        (props[1] as MethodDeclaration).set({ name: "123" });
        expect(sourceFile.getFullText()).to.equal(
          `const obj = { 'a-b': 1, 123() {}, get "#g"() { return 1; }, set "#s"(v) {} };`,
        );
      }
    });

    it("should preserve valid property names and quote invalid names on interface signatures", () => {
      const { firstProp, sourceFile, project } = getInfoFromTextWithFirstInterfaceProperty("interface I { prop: string; }");
      firstProp.set({ name: "a-b" });
      expect(sourceFile.getFullText()).to.equal(`interface I { "a-b": string; }`);
      firstProp.set({ name: "default" });
      expect(sourceFile.getFullText()).to.equal(`interface I { default: string; }`);
      firstProp.set({ name: "123" });
      expect(sourceFile.getFullText()).to.equal(`interface I { 123: string; }`);
      firstProp.set({ name: "[Symbol.iterator]" });
      expect(sourceFile.getFullText()).to.equal(`interface I { [Symbol.iterator]: string; }`);
      firstProp.set({ name: `"a-b"` });
      expect(sourceFile.getFullText()).to.equal(`interface I { "a-b": string; }`);

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      firstProp.set({ name: "c-d" });
      expect(sourceFile.getFullText()).to.equal(`interface I { 'c-d': string; }`);
    });

    it("should quote invalid enum member names including numeric literals and private identifiers", () => {
      const { firstChild, sourceFile, project } = getInfoFromText<EnumDeclaration>("enum E { A = 1 }");
      const member = firstChild.getMembers()[0];
      member.set({ name: "a-b" });
      expect(sourceFile.getFullText()).to.equal(`enum E { "a-b" = 1 }`);
      member.set({ name: "123" });
      expect(sourceFile.getFullText()).to.equal(`enum E { "123" = 1 }`);
      member.set({ name: "#foo" });
      expect(sourceFile.getFullText()).to.equal(`enum E { "#foo" = 1 }`);
      member.set({ name: "[foo]" });
      expect(sourceFile.getFullText()).to.equal(`enum E { "[foo]" = 1 }`);
      member.set({ name: "do" });
      expect(sourceFile.getFullText()).to.equal(`enum E { "do" = 1 }`);
      member.set({ name: "type" });
      expect(sourceFile.getFullText()).to.equal(`enum E { type = 1 }`);
      member.set({ name: "𐐀" });
      expect(sourceFile.getFullText()).to.equal(`enum E { 𐐀 = 1 }`);

      project.manipulationSettings.set({ quoteKind: QuoteKind.Single });
      member.set({ name: "c-d" });
      expect(sourceFile.getFullText()).to.equal(`enum E { 'c-d' = 1 }`);
      member.set(member.getStructure());
      expect(sourceFile.getFullText()).to.equal(`enum E { 'c-d' = 1 }`);
    });

    it("should not auto-quote NamedNode declarations such as classes", () => {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("class Foo {}");
      firstChild.set({ name: "Bar" });
      expect(sourceFile.getFullText()).to.equal("class Bar {}");
    });
  });
});
