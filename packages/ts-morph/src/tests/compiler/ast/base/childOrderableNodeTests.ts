import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ChildOrderableNode, EnumDeclaration, Node } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("ChildOrderableNode", () => {
  describe(nameof<ChildOrderableNode>("getOrder"), () => {
    it("should get the order for statements and comment statements", () => {
      const { sourceFile } = getInfoFromText("enum E1 {}\n// comment\nenum E2 {}");
      const statements = sourceFile.getStatements();
      expect(statements[0].getOrder()).to.equal(0);
      expect(statements[1].getOrder()).to.equal(2);
      expect(sourceFile.getStatementsWithComments().map(s => s.getOrder())).to.deep.equal([0, 1, 2]);
    });

    it("should get the order for class, interface, and type literal members including comments", () => {
      const { sourceFile } = getInfoFromText([
        "class C {",
        "    a = 1;",
        "    // note",
        "    b() {}",
        "}",
        "interface I {",
        "    // header",
        "    x: number;",
        "    y: string;",
        "}",
        "type T = {",
        "    // doc",
        "    a: string;",
        "    b: number;",
        "};",
      ].join("\n"));
      const classDec = sourceFile.getClassOrThrow("C");
      expect(classDec.getPropertyOrThrow("a").getOrder()).to.equal(0);
      expect(classDec.getMethodOrThrow("b").getOrder()).to.equal(2);
      expect(classDec.getMembersWithComments().map(m => m.getOrder())).to.deep.equal([0, 1, 2]);

      const interfaceDec = sourceFile.getInterfaceOrThrow("I");
      expect(interfaceDec.getPropertyOrThrow("x").getOrder()).to.equal(1);
      expect(interfaceDec.getPropertyOrThrow("y").getOrder()).to.equal(2);
      expect(interfaceDec.getMembersWithComments().map(m => m.getOrder())).to.deep.equal([0, 1, 2]);

      const typeLiteral = sourceFile.getTypeAliasOrThrow("T").getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.TypeLiteral);
      expect(typeLiteral.getMembersWithComments().map(m => m.getOrder())).to.deep.equal([0, 1, 2]);
    });

    it("should get the order excluding commas for parameters", () => {
      const { sourceFile } = getInfoFromText("function myFunc(p1: string, p2: number, p3: boolean) {}");
      const [p1, p2, p3] = sourceFile.getFunctionOrThrow("myFunc").getParameters();
      expect(p1.getChildIndex()).to.equal(0);
      expect(p1.getOrder()).to.equal(0);
      expect(p2.getChildIndex()).to.equal(2);
      expect(p2.getOrder()).to.equal(1);
      expect(p3.getChildIndex()).to.equal(4);
      expect(p3.getOrder()).to.equal(2);
    });

    it("should get the order for object literal properties with and without comments", () => {
      const { sourceFile } = getInfoFromText(
        "const o = {\n    a: 1,\n    // comment\n    b,\n    ...c,\n    m() {},\n    get g() { return 1; },\n    set s(v: number) {},\n};",
      );
      const obj = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
      const props = obj.getProperties();
      expect(props.map(p => p.getOrder())).to.deep.equal([0, 2, 3, 4, 5, 6]);
      expect(obj.getPropertiesWithComments().map(p => p.getOrder())).to.deep.equal([0, 1, 2, 3, 4, 5, 6]);
    });

    it("should get the order for enum members with comments including without commas", () => {
      const { sourceFile } = getInfoFromText([
        "enum E1 {",
        "    // comment",
        "    A",
        "}",
        "enum E2 {",
        "    A = 1,",
        "    // middle",
        "    B = 2,",
        "    // trailing",
        "}",
      ].join("\n"));

      expect(sourceFile.getEnumOrThrow("E1").getMembersWithComments().map(m => m.getOrder())).to.deep.equal([0, 1]);
      expect(sourceFile.getEnumOrThrow("E2").getMembersWithComments().map(m => m.getOrder())).to.deep.equal([0, 1, 2, 3]);
    });

    it("should get the order for other comma-separated nodes", () => {
      const { sourceFile } = getInfoFromText([
        `import { a, b } from "m" with { type: "json", k: "v" };`,
        `export { a as x, b as y };`,
        `enum E { A, B }`,
        `class C<T, U> implements I1, I2 {}`,
        `const v1 = 1, v2 = 2;`,
        `const { p1, p2 } = o;`,
        `const [, e1, e2] = arr;`,
      ].join("\n"));

      const importDec = sourceFile.getImportDeclarations()[0];
      expect(importDec.getNamedImports().map(n => n.getOrder())).to.deep.equal([0, 1]);
      expect(importDec.getAttributes()!.getElements().map(e => e.getOrder())).to.deep.equal([0, 1]);
      expect(sourceFile.getExportDeclarations()[0].getNamedExports().map(n => n.getOrder())).to.deep.equal([0, 1]);
      expect(sourceFile.getEnumOrThrow("E").getMembers().map(m => m.getOrder())).to.deep.equal([0, 1]);
      const classDec = sourceFile.getClassOrThrow("C");
      expect(classDec.getTypeParameters().map(t => t.getOrder())).to.deep.equal([0, 1]);
      expect(classDec.getImplements().map(i => i.getOrder())).to.deep.equal([0, 1]);
      expect(sourceFile.getVariableStatements()[0].getDeclarations().map(d => d.getOrder())).to.deep.equal([0, 1]);
      const objBinding = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectBindingPattern);
      expect(objBinding.getElements().map(e => e.getOrder())).to.deep.equal([0, 1]);
      const arrBinding = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayBindingPattern);
      expect(arrBinding.getElements().map(e => e.getOrder())).to.deep.equal([0, 1, 2]);
      const bindingElements = arrBinding.getElements().filter(e => Node.isBindingElement(e) && !e.isElision());
      expect(bindingElements.map(e => e.getOrder())).to.deep.equal([1, 2]);
    });

    it("should get the order for omitted expressions in array literals", () => {
      const { sourceFile } = getInfoFromText("const arr = [, 1, , 2];");
      const arrLit = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression);
      const omitted = arrLit.getElements().filter(Node.isOmittedExpression);
      expect(omitted.map(e => e.getOrder())).to.deep.equal([0, 2]);
    });
  });

  describe(nameof<ChildOrderableNode>("setOrder"), () => {
    describe("enum", () => {
      function doThrowTest(startCode: string, newIndex: number) {
        const { sourceFile } = getInfoFromText(startCode);
        const enumDec = sourceFile.getChildSyntaxListOrThrow().getChildren()[0] as EnumDeclaration;
        expect(() => enumDec.setOrder(newIndex)).to.throw();
      }

      it("should throw when specifying an index < 0", () => {
        doThrowTest("enum Identifier1 {}", -1);
      });

      it("should throw when specifying an index > child count - 1", () => {
        doThrowTest("enum Identifier1 {}", 1);
      });

      function doTest(startCode: string, oldIndex: number, newIndex: number, expectedCode: string) {
        const { sourceFile } = getInfoFromText(startCode);
        (sourceFile.getChildSyntaxListOrThrow().getChildren()[oldIndex] as EnumDeclaration).setOrder(newIndex);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      }

      it("should not change the order of the node when moving to the same index", () => {
        doTest("enum Identifier1 {}\n\nenum Identifier2 {}", 0, 0, "enum Identifier1 {}\n\nenum Identifier2 {}");
      });

      it("should change the order of the node when there's two moving first to last", () => {
        doTest("enum Identifier1 {}\n\nenum Identifier2 {}", 0, 1, "enum Identifier2 {}\n\nenum Identifier1 {}");
      });

      it("should change the order of the node when there's two moving last to first", () => {
        doTest("enum Identifier1 {}\n\nenum Identifier2 {}", 1, 0, "enum Identifier2 {}\n\nenum Identifier1 {}");
      });

      it("should change the order of the node when there's three moving first to last", () => {
        doTest("enum Identifier1 {}\n\nenum Identifier2 {}\n\nenum Identifier3 {}", 0, 2, "enum Identifier2 {}\n\nenum Identifier3 {}\n\nenum Identifier1 {}");
      });

      it("should change the order of the node when there's three moving last to first", () => {
        doTest("enum Identifier1 {}\n\nenum Identifier2 {}\n\nenum Identifier3 {}", 2, 0, "enum Identifier3 {}\n\nenum Identifier1 {}\n\nenum Identifier2 {}");
      });

      it("should change the order of the node moving middle to first", () => {
        doTest("enum Identifier1 {}\n\nenum Identifier2 {}\n\nenum Identifier3 {}", 1, 0, "enum Identifier2 {}\n\nenum Identifier1 {}\n\nenum Identifier3 {}");
      });

      it("should change the order of the node moving middle to last", () => {
        doTest("enum Identifier1 {}\n\nenum Identifier2 {}\n\nenum Identifier3 {}", 1, 2, "enum Identifier1 {}\n\nenum Identifier3 {}\n\nenum Identifier2 {}");
      });

      it("should change the order of the node moving the first middle node to be the second middle node", () => {
        doTest(
          "enum Identifier1 {}\n\nenum Identifier2 {}\n\nenum Identifier3 {}\n\nenum Identifier4 {}",
          1,
          2,
          "enum Identifier1 {}\n\nenum Identifier3 {}\n\nenum Identifier2 {}\n\nenum Identifier4 {}",
        );
      });

      it("should change the order of the node moving the second middle node to be the first middle node", () => {
        doTest(
          "enum Identifier1 {}\n\nenum Identifier2 {}\n\nenum Identifier3 {}\n\nenum Identifier4 {}",
          1,
          2,
          "enum Identifier1 {}\n\nenum Identifier3 {}\n\nenum Identifier2 {}\n\nenum Identifier4 {}",
        );
      });

      it("should change the order of the nodes when there's documentation going first to last", () => {
        doTest(
          "/** Docs1 */\nenum Identifier1 {}\n/** Docs2 */\nenum Identifier2 {}",
          0,
          1,
          "/** Docs2 */\nenum Identifier2 {}\n\n/** Docs1 */\nenum Identifier1 {}",
        );
      });

      it("should change the order of the nodes when there's documentation going last to first", () => {
        doTest(
          "/** Docs1 */\nenum Identifier1 {}\n/** Docs2 */\nenum Identifier2 {}",
          0,
          1,
          "/** Docs2 */\nenum Identifier2 {}\n\n/** Docs1 */\nenum Identifier1 {}",
        );
      });

      it("should preserve leading and trailing comments when reordering statements in a source file", () => {
        doTest(
          "// header\nenum Identifier1 {} // trailing\nenum Identifier2 {}",
          2,
          0,
          "enum Identifier2 {}\n\n// header\nenum Identifier1 {} // trailing",
        );
      });
    });

    describe("class member", () => {
      function doTest(startCode: string, oldIndex: number, newIndex: number, expectedCode: string) {
        const { sourceFile } = getInfoFromText(startCode);
        (sourceFile.getClasses()[0].getChildSyntaxListOrThrow().getChildren()[oldIndex] as any as ChildOrderableNode).setOrder(newIndex);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      }

      it("should keep a standalone comment in the syntax list when moving an accessor with JSDoc", () => {
        const { sourceFile } = getInfoFromText("class C {\n    constructor() {}\n    // note\n\n    /** docs */\n    get value() { return 1; }\n}");
        const classDec = sourceFile.getClassOrThrow("C");
        const accessor = classDec.getGetAccessorOrThrow("value");
        const comment = classDec.getMembersWithComments()[1];
        accessor.setOrder(0);
        expect(sourceFile.getFullText()).to.equal("class C {\n    /** docs */\n    get value() { return 1; }\n\n    constructor() {}\n    // note\n}");
        expect(classDec.getMembersWithComments()[0]).to.equal(accessor);
        expect(classDec.getMembersWithComments()[2]).to.equal(comment);
      });

      it("should move a member with its trailing comment", () => {
        doTest("class C {\n    a = 1; // note  \n    b = 2;\n}", 0, 1, "class C {\n    b = 2;\n    a = 1; // note  \n}");
      });

      it("should move a member to the start past a preceding member with a trailing comment", () => {
        doTest("class C {\n    a = 1; // note\n\n    b = 2;\n}", 1, 0, "class C {\n    b = 2;\n    a = 1; // note\n}");
      });

      it("should move the last member with its trailing comment to the start", () => {
        doTest("class C {\n    a = 1;\n    b = 2; // end\n}", 1, 0, "class C {\n    b = 2; // end\n    a = 1;\n}");
      });

      it("should keep trailing comment directives on their member's line without crashing", () => {
        for (const comment of ["// @ts-expect-error", "// @ts-ignore", "/* @ts-expect-error */", "/** @ts-expect-error */"]) {
          const { sourceFile } = getInfoFromText(`class C {\n    a = 1; ${comment}\n    b: number = "s";\n    c = 3;\n}`);
          const classDec = sourceFile.getClassOrThrow("C");
          const propB = classDec.getPropertyOrThrow("b");
          // pre-populate children cache to ensure JSDoc attachment doesn't change child counts
          propB.getChildren();
          propB.setOrder(2);
          expect(sourceFile.getFullText()).to.equal(`class C {\n    a = 1; ${comment}\n    c = 3;\n    b: number = "s";\n}`);
        }
      });

      it("should keep a member with a trailing directive when moving it", () => {
        for (const comment of ["// @ts-expect-error", "//// @ts-ignore", "/* @ts-ignore\n     ordinary */"]) {
          doTest(
            `class C {\n    a = 1; ${comment}\n    b = 2;\n}`,
            0,
            1,
            `class C {\n    b = 2;\n    a = 1; ${comment}\n}`,
          );
        }
      });

      it("should preserve the indentation of a leading block comment", () => {
        doTest("class C {\n    /* note */\n    a = 1;\n    b = 2;\n}", 2, 0, "class C {\n    b = 2;\n    /* note */\n    a = 1;\n}");
      });

      it("should handle moving past a standalone multi-line comment", () => {
        doTest(
          "class C {\n    /*\n     * multi-line\n     */\n    a = 1;\n    b = 2;\n}",
          2,
          0,
          "class C {\n    b = 2;\n    /*\n     * multi-line\n     */\n    a = 1;\n}",
        );
      });

      it("should keep trailing comments on the opening brace line when reordering members", () => {
        doTest("class C { // header\n    a = 1;\n    b = 2;\n}", 0, 1, "class C { // header\n    b = 2;\n    a = 1;\n}");
        doTest("class C { // header\n    a = 1;\n    b = 2;\n}", 1, 0, "class C { // header\n    b = 2;\n    a = 1;\n}");
        doTest("class C { /* header */\n    a = 1;\n    b = 2;\n}", 0, 1, "class C { /* header */\n    b = 2;\n    a = 1;\n}");
      });

      it("should keep JSDoc attached when it follows a standalone comment on the same line", () => {
        const { sourceFile } = getInfoFromText("class C {\n    a = 1;\n    /* note */ /** docs */\n    b = 2;\n}");
        const classDec = sourceFile.getClassOrThrow("C");
        const propB = classDec.getPropertyOrThrow("b");
        propB.getChildren();
        propB.setOrder(0);
        expect(sourceFile.getFullText()).to.equal("class C {\n /** docs */\n    b = 2;\n    a = 1;\n    /* note */\n}");
        expect(propB.getJsDocs().map(d => d.getText())).to.deep.equal(["/** docs */"]);
      });

      it("should change the order of the members when there's two, moving first to last", () => {
        doTest("class C {\n    prop: string;\n\n    method() {}\n}", 0, 1, "class C {\n    method() {}\n\n    prop: string;\n}");
      });

      it("should change the order of the members when there's two, moving last to first", () => {
        doTest("class C {\n    prop: string;\n\n    method() {}\n}", 1, 0, "class C {\n    method() {}\n\n    prop: string;\n}");
      });

      it("should change the order of the members when there's multiple, moving first to last", () => {
        doTest("class C {\n    p1: string;\n\n    m2() {}\n\n    p3: number;\n}", 0, 2, "class C {\n    m2() {}\n\n    p3: number;\n    p1: string;\n}");
      });

      it("should change the order of the members when there's multiple, moving last to first", () => {
        doTest("class C {\n    p1: string;\n\n    m2() {}\n\n    p3: number;\n}", 2, 0, "class C {\n    p3: number;\n    p1: string;\n\n    m2() {}\n}");
      });
    });

    describe("interface member", () => {
      function doTest(startCode: string, oldIndex: number, newIndex: number, expectedCode: string) {
        const { sourceFile } = getInfoFromText(startCode);
        (sourceFile.getInterfaces()[0].getChildSyntaxListOrThrow().getChildren()[oldIndex] as any as ChildOrderableNode).setOrder(newIndex);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      }

      it("should change the order of the members when there's two, moving first to last", () => {
        doTest("interface I {\n    prop: string;\n    method(): void;\n}", 0, 1, "interface I {\n    method(): void;\n    prop: string;\n}");
      });

      it("should change the order of the members when there's two, moving last to first", () => {
        doTest("interface I {\n    prop: string;\n\n    method(): void;\n}", 1, 0, "interface I {\n    method(): void;\n    prop: string;\n}");
      });

      it("should change the order of the members when there's multiple, moving first to last", () => {
        doTest(
          "interface I {\n    p1: string;\n\n    m2(): void;\n    p3: number;\n}",
          0,
          2,
          "interface I {\n    m2(): void;\n    p3: number;\n    p1: string;\n}",
        );
      });

      it("should change the order of the members when there's multiple, moving last to first", () => {
        doTest(
          "interface I {\n    p1: string;\n\n    m2(): void;\n    p3: number;\n}",
          2,
          0,
          "interface I {\n    p3: number;\n    p1: string;\n\n    m2(): void;\n}",
        );
      });
    });

    describe("parameter", () => {
      function doTest(startCode: string, oldOrder: number, newOrder: number, expectedCode: string) {
        const { sourceFile } = getInfoFromText(startCode);
        const func = sourceFile.getFunctions()[0];
        const params = func.getParameters();
        const movingParam = params[oldOrder];
        const result = movingParam.setOrder(newOrder);
        expect(result).to.equal(movingParam);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
        expect(movingParam.wasForgotten()).to.be.false;
        expect(movingParam.getOrder()).to.equal(newOrder);
        for (const param of params)
          expect(param.wasForgotten()).to.be.false;
      }

      it("should throw when specifying an out of range order", () => {
        const { sourceFile } = getInfoFromText("function f(a: string,) {}");
        const param = sourceFile.getFunctionOrThrow("f").getParameters()[0];
        expect(() => param.setOrder(-1)).to.throw();
        expect(() => param.setOrder(1)).to.throw();
      });

      it("should not change when moving to the same order", () => {
        doTest("function f(a: string, b: number) {}", 0, 0, "function f(a: string, b: number) {}");
      });

      it("should support moving using another node's getOrder()", () => {
        const { sourceFile } = getInfoFromText("function myFunc(p1: string, p2: number) {}");
        const [firstParam, secondParam] = sourceFile.getFunctionOrThrow("myFunc").getParameters();
        firstParam.setOrder(secondParam.getOrder());
        expect(sourceFile.getFullText()).to.equal("function myFunc(p2: number, p1: string) {}");
        expect(firstParam.getOrder()).to.equal(1);
        expect(secondParam.getOrder()).to.equal(0);
      });

      it("should reorder single-line parameters in all directions", () => {
        doTest("function f(a: string, b: number, c: boolean) {}", 0, 2, "function f(b: number, c: boolean, a: string) {}");
        doTest("function f(a: string, b: number, c: boolean) {}", 2, 0, "function f(c: boolean, a: string, b: number) {}");
        doTest("function f(a: string, b: number, c: boolean) {}", 0, 1, "function f(b: number, a: string, c: boolean) {}");
        doTest("function f(a: string, b: number, c: boolean) {}", 2, 1, "function f(a: string, c: boolean, b: number) {}");
        doTest("function f(a,b,c) {}", 0, 2, "function f(b,c,a) {}");
        doTest("function f(a: string, b: number, c: boolean,) {}", 0, 2, "function f(b: number, c: boolean, a: string,) {}");
        doTest("function f(a: string, b: number, c: boolean,) {}", 2, 0, "function f(c: boolean, a: string, b: number,) {}");
      });

      it("should reorder multi-line parameters preserving trailing comma presence", () => {
        doTest(
          "function f(\n    a: string,\n    b: number,\n    c: boolean,\n) {}",
          0,
          2,
          "function f(\n    b: number,\n    c: boolean,\n    a: string,\n) {}",
        );
        doTest(
          "function f(\n    a: string,\n    b: number,\n    c: boolean\n) {}",
          0,
          2,
          "function f(\n    b: number,\n    c: boolean,\n    a: string\n) {}",
        );
        doTest(
          "function f(\n    a: string,\n    b: number,\n    c: boolean\n) {}",
          2,
          0,
          "function f(\n    c: boolean,\n    a: string,\n    b: number\n) {}",
        );
      });

      it("should preserve leading, trailing, JSDoc, and header comments on parameters", () => {
        doTest(
          "function f( // header\n    // comment a\n    a: string, // trailing a\n    // comment b\n    b: number // trailing b\n) {}",
          0,
          1,
          "function f( // header\n    // comment b\n    b: number, // trailing b\n    // comment a\n    a: string // trailing a\n) {}",
        );
        doTest(
          "function f(/* a */ a: string, /* b */ b: number) {}",
          0,
          1,
          "function f(/* b */ b: number, /* a */ a: string) {}",
        );
        doTest(
          "function f(\n    /** docs a */\n    a: string,\n    /** docs b */\n    b: number,\n) {}",
          1,
          0,
          "function f(\n    /** docs b */\n    b: number,\n    /** docs a */\n    a: string,\n) {}",
        );
      });

      it("should reorder parameters in arrow functions, constructors, and function types", () => {
        const { sourceFile } = getInfoFromText([
          "const f1 = x => x;",
          "const f2 = (a: string, b: number) => a;",
          "class C { constructor(public readonly a: string, private b = 1) {} }",
          "type Fn = (a: string, b: number) => void;",
        ].join("\n"));

        const f1Param = sourceFile.getVariableDeclarationOrThrow("f1").getInitializerIfKindOrThrow(SyntaxKind.ArrowFunction).getParameters()[0];
        expect(f1Param.getOrder()).to.equal(0);
        f1Param.setOrder(0);
        expect(() => f1Param.setOrder(1)).to.throw();

        sourceFile.getVariableDeclarationOrThrow("f2").getInitializerIfKindOrThrow(SyntaxKind.ArrowFunction).getParameters()[0].setOrder(1);
        sourceFile.getClassOrThrow("C").getConstructors()[0].getParameters()[0].setOrder(1);
        sourceFile.getTypeAliasOrThrow("Fn").getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.FunctionType).getParameters()[0].setOrder(1);

        expect(sourceFile.getFullText()).to.equal([
          "const f1 = x => x;",
          "const f2 = (b: number, a: string) => a;",
          "class C { constructor(private b = 1, public readonly a: string) {} }",
          "type Fn = (b: number, a: string) => void;",
        ].join("\n"));
      });
    });

    describe("object literal", () => {
      function doTest(startCode: string, oldOrder: number, newOrder: number, expectedCode: string) {
        const { sourceFile } = getInfoFromText(startCode);
        const obj = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        // pre-populate all syntax list children (including commas) to verify node tracking
        obj.getChildSyntaxListOrThrow().getChildren();
        const items = obj.getPropertiesWithComments();
        const movingItem = items[oldOrder];
        movingItem.setOrder(newOrder);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
        expect(movingItem.wasForgotten()).to.be.false;
        expect(movingItem.getOrder()).to.equal(newOrder);
        for (const item of items)
          expect(item.wasForgotten()).to.be.false;
      }

      it("should throw when specifying an out of range order", () => {
        const { sourceFile } = getInfoFromText("const o = { a: 1, };");
        const prop = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression).getPropertyOrThrow("a");
        expect(() => prop.setOrder(-1)).to.throw();
        expect(() => prop.setOrder(1)).to.throw();
      });

      it("should reorder single-line object literal properties with and without trailing commas", () => {
        doTest("const o = { a: 1, b: 2, c: 3 };", 0, 2, "const o = { b: 2, c: 3, a: 1 };");
        doTest("const o = { a: 1, b: 2, c: 3 };", 2, 0, "const o = { c: 3, a: 1, b: 2 };");
        doTest("const o = { a: 1, b: 2, c: 3, };", 0, 2, "const o = { b: 2, c: 3, a: 1, };");
        doTest("const o = { a: 1, b: 2, c: 3, };", 2, 0, "const o = { c: 3, a: 1, b: 2, };");
        doTest("const o = {a:1,b:2,c:3};", 0, 2, "const o = {b:2,c:3,a:1};");
      });

      it("should reorder multi-line object literal properties with trailing comma", () => {
        doTest(
          "const o = {\n    a: 1,\n    b: 2,\n    c: 3,\n};",
          0,
          2,
          "const o = {\n    b: 2,\n    c: 3,\n    a: 1,\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2,\n    c: 3,\n};",
          2,
          0,
          "const o = {\n    c: 3,\n    a: 1,\n    b: 2,\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2,\n    c: 3,\n};",
          0,
          1,
          "const o = {\n    b: 2,\n    a: 1,\n    c: 3,\n};",
        );
      });

      it("should reorder multi-line object literal properties without trailing comma", () => {
        doTest(
          "const o = {\n    a: 1,\n    b: 2,\n    c: 3\n};",
          0,
          2,
          "const o = {\n    b: 2,\n    c: 3,\n    a: 1\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2,\n    c: 3\n};",
          2,
          0,
          "const o = {\n    c: 3,\n    a: 1,\n    b: 2\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2,\n    c: 3\n};",
          1,
          2,
          "const o = {\n    a: 1,\n    c: 3,\n    b: 2\n};",
        );
      });

      it("should preserve trailing inline comments with and without trailing commas", () => {
        doTest(
          "const o = {\n    a: 1, // a\n    b: 2, // b\n    c: 3, // c\n};",
          0,
          2,
          "const o = {\n    b: 2, // b\n    c: 3, // c\n    a: 1, // a\n};",
        );
        doTest(
          "const o = {\n    a: 1, // a\n    b: 2, // b\n    c: 3 // c\n};",
          0,
          2,
          "const o = {\n    b: 2, // b\n    c: 3, // c\n    a: 1 // a\n};",
        );
        doTest(
          "const o = {\n    a: 1, // a\n    b: 2, // b\n    c: 3 // c\n};",
          2,
          0,
          "const o = {\n    c: 3, // c\n    a: 1, // a\n    b: 2 // b\n};",
        );
      });

      it("should preserve standalone comments, JSDocs, and opening brace comments", () => {
        doTest(
          "const o = { // open\n    // standalone\n    a: 1,\n    /** docs */\n    b: 2,\n};",
          2,
          0,
          "const o = { // open\n    /** docs */\n    b: 2,\n    // standalone\n    a: 1,\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    // standalone\n    b: 2\n};",
          2,
          0,
          "const o = {\n    b: 2,\n    a: 1\n    // standalone\n};",
        );
        doTest(
          "const o = {\n    // only comment\n    a: 1\n};",
          1,
          0,
          "const o = {\n    a: 1\n    // only comment\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    /* note */ /** docs */\n    b: 2,\n};",
          2,
          0,
          "const o = {\n    /** docs */\n    b: 2,\n    a: 1,\n    /* note */\n};",
        );
        doTest(
          "const o = { /* a */ a: 1, /* b */ b: 2 };",
          0,
          1,
          "const o = { /* b */ b: 2, /* a */ a: 1 };",
        );
      });

      it("should insert a newline when a line comment moves before a same-line sibling or closing brace", () => {
        doTest(
          "const o = {\n    a: 1, b: 2, // b\n    c: 3, d: 4\n};",
          1,
          0,
          "const o = {\n    b: 2, // b\n    a: 1,\n    c: 3, d: 4\n};",
        );
        doTest(
          "const o = {\n    a: 1, // a\n    b: 2 };",
          0,
          1,
          "const o = {\n    b: 2,\n    a: 1 // a\n};",
        );
        doTest(
          "const o = {\n    a: 1, b: 2,\n    /* note */\n    c: 3,\n};",
          1,
          3,
          "const o = {\n    a: 1,\n    /* note */\n    c: 3,\n    b: 2,\n};",
        );
      });

      it("should handle a comment before a comma", () => {
        doTest(
          "const o = {\n    a: 1 // c\n    ,\n    b: 2 };",
          0,
          1,
          "const o = {\n    b: 2,\n    a: 1 // c\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2\n    // trailing\n    ,\n};",
          1,
          0,
          "const o = {\n    b: 2,\n    a: 1,\n    // trailing\n};",
        );
        doTest(
          "const o = {\n    a: 1 // a comment\n    , /* after comma */\n    b: 2 };",
          0,
          1,
          "const o = {\n    b: 2,\n    a: 1 // a comment\n    /* after comma */ };",
        );
        doTest(
          "const o = {\n    a: 1 // a comment\n    , /* multi\n      line */\n    b: 2\n};",
          0,
          1,
          "const o = {\n    b: 2,\n    a: 1 // a comment\n    /* multi\n      line */\n};",
        );
        doTest(
          "const o = {\n    a: 1 // a comment\n    , // after comma\n    b: 2 };",
          0,
          1,
          "const o = {\n    b: 2,\n    a: 1 // a comment\n    // after comma\n};",
        );
        doTest(
          "const o = {\n    a: 1\n    // c\n    ,\n    b: 2,\n};",
          0,
          1,
          "const o = {\n    b: 2,\n    a: 1\n    // c\n    ,\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2\n    // trailing\n    , // after comma\n};",
          1,
          0,
          "const o = {\n    b: 2,\n    a: 1,\n    // trailing\n    // after comma\n};",
        );
      });

      it("should reorder all object literal element kinds and keep references valid", () => {
        const { sourceFile } = getInfoFromText([
          "const o = {",
          "    a: 1,",
          "    b,",
          "    ...c,",
          "    m() {",
          "        return 1;",
          "    },",
          "    get g() {",
          "        return 2;",
          "    },",
          "    set s(v: number) {",
          "    },",
          "};",
        ].join("\n"));
        const obj = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        const [prop, shorthand, spread, method, getter, setter] = obj.getProperties();

        setter.setOrder(0);
        getter.setOrder(1);
        method.setOrder(2);
        spread.setOrder(3);
        shorthand.setOrder(4);
        prop.setOrder(5);

        expect(sourceFile.getFullText()).to.equal([
          "const o = {",
          "    set s(v: number) {",
          "    },",
          "    get g() {",
          "        return 2;",
          "    },",
          "    m() {",
          "        return 1;",
          "    },",
          "    ...c,",
          "    b,",
          "    a: 1,",
          "};",
        ].join("\n"));
        expect(obj.getProperties()).to.deep.equal([setter, getter, method, spread, shorthand, prop]);
        expect(obj.getProperties().map(p => p.getOrder())).to.deep.equal([0, 1, 2, 3, 4, 5]);
      });

      it("should handle CRLF newlines", () => {
        doTest(
          "const o = {\r\n    a: 1,\r\n    b: 2,\r\n    c: 3\r\n};",
          0,
          2,
          "const o = {\r\n    b: 2,\r\n    c: 3,\r\n    a: 1\r\n};",
        );
      });

      it("should handle nested object literals and computed properties with commas", () => {
        const { sourceFile } = getInfoFromText("const o = {\n    [fn(1, 2)]: { x: 1, y: 2 },\n    b: 3,\n};");
        const outer = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        const [first, second] = outer.getProperties();
        const inner = first.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        const [x, y] = inner.getProperties();

        first.setOrder(1);
        x.setOrder(1);

        expect(sourceFile.getFullText()).to.equal("const o = {\n    b: 3,\n    [fn(1, 2)]: { y: 2, x: 1 },\n};");
        expect(first.wasForgotten()).to.be.false;
        expect(second.wasForgotten()).to.be.false;
        expect(x.wasForgotten()).to.be.false;
        expect(y.wasForgotten()).to.be.false;
        expect(first.getOrder()).to.equal(1);
        expect(x.getOrder()).to.equal(1);
      });

      it("should reorder comment object literal elements", () => {
        // with trailing comma
        doTest(
          "const o = {\n    // comment\n    a: 1,\n    b: 2,\n};",
          0,
          2,
          "const o = {\n    a: 1,\n    b: 2,\n    // comment\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2,\n    // comment\n};",
          2,
          0,
          "const o = {\n    // comment\n    a: 1,\n    b: 2,\n};",
        );
        doTest(
          "const o = {\n    // comment\n    a: 1,\n    b: 2,\n};",
          0,
          1,
          "const o = {\n    a: 1,\n    // comment\n    b: 2,\n};",
        );
        // without trailing comma
        doTest(
          "const o = {\n    // comment\n    a: 1,\n    b: 2\n};",
          0,
          2,
          "const o = {\n    a: 1,\n    b: 2\n    // comment\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    b: 2\n    // comment\n};",
          2,
          0,
          "const o = {\n    // comment\n    a: 1,\n    b: 2\n};",
        );
        doTest(
          "const o = {\n    a: 1\n    // comment\n};",
          1,
          0,
          "const o = {\n    // comment\n    a: 1\n};",
        );
        // comments only
        doTest(
          "const o = {\n    // first\n    // second\n};",
          0,
          1,
          "const o = {\n    // second\n    // first\n};",
        );
        // mixed single-line and multi-line
        doTest(
          "const o = {\n    a: 1, b: 2,\n    // note\n};",
          2,
          1,
          "const o = {\n    a: 1,\n    // note\n    b: 2,\n};",
        );
        doTest(
          "const o = {\n    a: 1, b: 2,\n    /* block */\n};",
          2,
          0,
          "const o = {\n    /* block */\n    a: 1,\n    b: 2,\n};",
        );
        doTest(
          "const o = {\n    // note\n    a: 1, b: 2\n};",
          0,
          1,
          "const o = {\n    a: 1,\n    // note\n    b: 2\n};",
        );
        doTest(
          "const o = { a: 1,\n    // note\n    b: 2,\n};",
          1,
          0,
          "const o = {\n    // note\n    a: 1,\n    b: 2,\n};",
        );
        doTest(
          "const o = {\n    a: 1,\n    // note\n    b: 2 };",
          1,
          2,
          "const o = {\n    a: 1,\n    b: 2\n    // note\n};",
        );
        // orphaned trailing comma after trailing comment
        doTest(
          "const o = {\n    a: 1,\n    b: 2\n    // trailing\n    ,\n};",
          2,
          0,
          "const o = {\n    // trailing\n    a: 1,\n    b: 2,\n};",
        );
        // block comment with same-line trailing comment
        doTest(
          "const o = {\n    /* block */ // trailing\n    a: 1,\n};",
          0,
          1,
          "const o = {\n    a: 1,\n    /* block */ // trailing\n};",
        );
      });
    });

    describe("enum member", () => {
      it("should reorder enum members with and without trailing commas and comments", () => {
        const { sourceFile } = getInfoFromText("enum E {\n    A = 1,\n    // note\n    B = \"two\",\n    C\n}");
        const enumDec = sourceFile.getEnumOrThrow("E");
        const [a, b, c] = enumDec.getMembers();
        c.setOrder(0);
        expect(sourceFile.getFullText()).to.equal("enum E {\n    C,\n    A = 1,\n    // note\n    B = \"two\"\n}");
        expect(c.getOrder()).to.equal(0);
        expect(a.getOrder()).to.equal(1);
        expect(b.getOrder()).to.equal(3);
      });

      it("should reorder single-line enum members", () => {
        const { sourceFile } = getInfoFromText("enum E { A, B, C }");
        const [a, b, c] = sourceFile.getEnumOrThrow("E").getMembers();
        a.setOrder(2);
        expect(sourceFile.getFullText()).to.equal("enum E { B, C, A }");
        expect([b.getOrder(), c.getOrder(), a.getOrder()]).to.deep.equal([0, 1, 2]);
      });

      it("should reorder enum members when a newline comment precedes a comma", () => {
        const { sourceFile } = getInfoFromText("enum E {\n    A = 1\n    // c\n    ,\n    B = 2,\n}");
        const [a, b] = sourceFile.getEnumOrThrow("E").getMembers();
        b.setOrder(0);
        expect(sourceFile.getFullText()).to.equal("enum E {\n    B = 2,\n    A = 1\n    // c\n    ,\n}");
        expect(a.wasForgotten()).to.be.false;
        expect(b.wasForgotten()).to.be.false;
        expect([b.getOrder(), a.getOrder()]).to.deep.equal([0, 1]);
      });

      it("should reorder comment enum members with and without commas", () => {
        function doTest(startCode: string, oldOrder: number, newOrder: number, expectedCode: string) {
          const { sourceFile } = getInfoFromText(startCode);
          const enumDec = sourceFile.getEnumOrThrow("E");
          const items = enumDec.getMembersWithComments();
          const moving = items[oldOrder];
          moving.setOrder(newOrder);
          expect(sourceFile.getFullText()).to.equal(expectedCode);
          expect(moving.getOrder()).to.equal(newOrder);
          for (const item of items)
            expect(item.wasForgotten()).to.be.false;
        }

        // no commas present at all (exercises EnumDeclaration comment detection in isCommaSeparated)
        doTest("enum E {\n    // note\n    A\n}", 0, 1, "enum E {\n    A\n    // note\n}");
        doTest("enum E {\n    A\n    // note\n}", 1, 0, "enum E {\n    // note\n    A\n}");
        doTest("enum E {\n    // first\n    // second\n}", 0, 1, "enum E {\n    // second\n    // first\n}");

        // with commas and trailing comma
        doTest(
          "enum E {\n    // note\n    A = 1,\n    B = 2,\n}",
          0,
          2,
          "enum E {\n    A = 1,\n    B = 2,\n    // note\n}",
        );
        doTest(
          "enum E {\n    A = 1,\n    // note\n    B = 2\n}",
          1,
          2,
          "enum E {\n    A = 1,\n    B = 2\n    // note\n}",
        );
        doTest(
          "enum E {\n    A = 1,\n    B = 2\n    // note\n}",
          2,
          0,
          "enum E {\n    // note\n    A = 1,\n    B = 2\n}",
        );
      });
    });

    describe("comment container elements (statement, class, interface, type literal)", () => {
      it("should reorder CommentStatement in source files and blocks", () => {
        const { sourceFile } = getInfoFromText("// first\nconst a = 1;\n// second\nconst b = 2;");
        const items = sourceFile.getStatementsWithComments();
        items[0].setOrder(3);
        expect(sourceFile.getFullText()).to.equal("const a = 1;\n// second\nconst b = 2;\n// first");
        expect(items[0].getOrder()).to.equal(3);
        expect(items.every(i => !i.wasForgotten())).to.be.true;

        const { sourceFile: sf2 } = getInfoFromText("function f() {\n    // c1\n    const a = 1;\n    const b = 2;\n}");
        const block = sf2.getFunctionOrThrow("f").getBodyOrThrow().asKindOrThrow(SyntaxKind.Block);
        const blockItems = block.getStatementsWithComments();
        blockItems[0].setOrder(2);
        expect(sf2.getFullText()).to.equal("function f() {\n    const a = 1;\n    const b = 2;\n    // c1\n}");
        expect(blockItems[0].getOrder()).to.equal(2);
        expect(blockItems.every(i => !i.wasForgotten())).to.be.true;
      });

      it("should reorder CommentClassElement in class declarations and class expressions", () => {
        const { sourceFile } = getInfoFromText("class C {\n    // note\n    a = 1;\n    b = 2;\n}");
        const classDec = sourceFile.getClassOrThrow("C");
        const items = classDec.getMembersWithComments();
        items[0].setOrder(2);
        expect(sourceFile.getFullText()).to.equal("class C {\n    a = 1;\n    b = 2;\n    // note\n}");
        expect(items[0].getOrder()).to.equal(2);
        expect(items.every(i => !i.wasForgotten())).to.be.true;

        items[0].setOrder(1);
        expect(sourceFile.getFullText()).to.equal("class C {\n    a = 1;\n    // note\n    b = 2;\n}");
        expect(items[0].getOrder()).to.equal(1);

        const { sourceFile: sf2 } = getInfoFromText("const C = class {\n    a = 1;\n    // note\n    b = 2;\n};");
        const classExpr = sf2.getFirstDescendantByKindOrThrow(SyntaxKind.ClassExpression);
        const exprItems = classExpr.getMembersWithComments();
        exprItems[1].setOrder(0);
        expect(sf2.getFullText()).to.equal("const C = class {\n    // note\n    a = 1;\n    b = 2;\n};");
        expect(exprItems[1].getOrder()).to.equal(0);
        expect(exprItems.every(i => !i.wasForgotten())).to.be.true;
      });

      it("should reorder CommentTypeElement in interface declarations and type literals", () => {
        const { sourceFile } = getInfoFromText("interface I {\n    // note\n    a: string;\n    b: number;\n}");
        const interfaceDec = sourceFile.getInterfaceOrThrow("I");
        const items = interfaceDec.getMembersWithComments();
        items[0].setOrder(2);
        expect(sourceFile.getFullText()).to.equal("interface I {\n    a: string;\n    b: number;\n    // note\n}");
        expect(items[0].getOrder()).to.equal(2);
        expect(items.every(i => !i.wasForgotten())).to.be.true;

        items[0].setOrder(0);
        expect(sourceFile.getFullText()).to.equal("interface I {\n    // note\n    a: string;\n    b: number;\n}");
        expect(items[0].getOrder()).to.equal(0);

        const { sourceFile: sf2 } = getInfoFromText("type T = {\n    a: string;\n    /* note */\n    b: number;\n};");
        const typeLit = sf2.getTypeAliasOrThrow("T").getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.TypeLiteral);
        const litItems = typeLit.getMembersWithComments();
        litItems[1].setOrder(0);
        expect(sf2.getFullText()).to.equal("type T = {\n    /* note */\n    a: string;\n    b: number;\n};");
        expect(litItems[1].getOrder()).to.equal(0);
        expect(litItems.every(i => !i.wasForgotten())).to.be.true;
      });

      it("should handle moving a trailing JSDoc comment ahead of a member or statement", () => {
        // class member (with pre-wrapped children and existing JSDoc)
        const { sourceFile: classFile } = getInfoFromText("class C {\n    /** existing */\n    a = 1;\n    /** trailing */\n}");
        const classDec = classFile.getClassOrThrow("C");
        const propA = classDec.getPropertyOrThrow("a");
        const propAName = propA.getNameNode();
        const existingDoc = propA.getJsDocs()[0];
        propA.getChildren();
        const classTrailingComment = classDec.getMembersWithComments()[1];
        classTrailingComment.setOrder(0);
        expect(classFile.getFullText()).to.equal("class C {\n    /** trailing */\n    /** existing */\n    a = 1;\n}");
        expect(classTrailingComment.wasForgotten()).to.be.true;
        expect(propA.wasForgotten()).to.be.false;
        expect(propAName.wasForgotten()).to.be.false;
        expect(existingDoc.wasForgotten()).to.be.false;
        expect(propA.getOrder()).to.equal(0);
        expect(propA.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */", "/** existing */"]);

        // interface member
        const { sourceFile: ifaceFile } = getInfoFromText("interface I {\n    a: number;\n    /** trailing */\n}");
        const ifaceDec = ifaceFile.getInterfaceOrThrow("I");
        const ifaceProp = ifaceDec.getPropertyOrThrow("a");
        const ifaceComment = ifaceDec.getMembersWithComments()[1];
        ifaceComment.setOrder(0);
        expect(ifaceFile.getFullText()).to.equal("interface I {\n    /** trailing */\n    a: number;\n}");
        expect(ifaceComment.wasForgotten()).to.be.true;
        expect(ifaceProp.wasForgotten()).to.be.false;
        expect(ifaceProp.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);

        // type literal member
        const { sourceFile: typeLitFile } = getInfoFromText("type T = {\n    a: number;\n    /** trailing */\n};");
        const typeLit = typeLitFile.getTypeAliasOrThrow("T").getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.TypeLiteral);
        const typeLitProp = typeLit.getPropertyOrThrow("a");
        const typeLitComment = typeLit.getMembersWithComments()[1];
        typeLitComment.setOrder(0);
        expect(typeLitFile.getFullText()).to.equal("type T = {\n    /** trailing */\n    a: number;\n};");
        expect(typeLitComment.wasForgotten()).to.be.true;
        expect(typeLitProp.wasForgotten()).to.be.false;
        expect(typeLitProp.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);

        // source file and block statements
        const { sourceFile: stmtFile } = getInfoFromText("const a = 1;\n/** trailing */");
        const stmt = stmtFile.getVariableStatements()[0];
        stmt.getChildren();
        const stmtComment = stmtFile.getStatementsWithComments()[1];
        stmtComment.setOrder(0);
        expect(stmtFile.getFullText()).to.equal("/** trailing */\nconst a = 1;");
        expect(stmtComment.wasForgotten()).to.be.true;
        expect(stmt.wasForgotten()).to.be.false;
        expect(stmt.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);

        const { sourceFile: blockFile } = getInfoFromText("function f() {\n    const a = 1;\n    /** trailing */\n}");
        const block = blockFile.getFunctionOrThrow("f").getBodyOrThrow().asKindOrThrow(SyntaxKind.Block);
        const blockStmt = block.getVariableStatements()[0];
        const blockComment = block.getStatementsWithComments()[1];
        blockComment.setOrder(0);
        expect(blockFile.getFullText()).to.equal("function f() {\n    /** trailing */\n    const a = 1;\n}");
        expect(blockComment.wasForgotten()).to.be.true;
        expect(blockStmt.wasForgotten()).to.be.false;
        expect(blockStmt.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);

        // object literal and enum (with pre-wrapped children)
        const { sourceFile: objFile } = getInfoFromText("const o = {\n    a: 1,\n    /** trailing */\n};");
        const obj = objFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        const objProp = obj.getPropertyOrThrow("a");
        const objComment = obj.getPropertiesWithComments()[1];
        objComment.setOrder(0);
        expect(objFile.getFullText()).to.equal("const o = {\n    /** trailing */\n    a: 1,\n};");
        expect(objComment.wasForgotten()).to.be.true;
        expect(objProp.wasForgotten()).to.be.false;
        expect(objProp.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);

        const { sourceFile: enumFile } = getInfoFromText("enum E {\n    A = 1,\n    /** trailing */\n}");
        const enumDec = enumFile.getEnumOrThrow("E");
        const enumMember = enumDec.getMemberOrThrow("A");
        const enumComment = enumDec.getMembersWithComments()[1];
        enumComment.setOrder(0);
        expect(enumFile.getFullText()).to.equal("enum E {\n    /** trailing */\n    A = 1,\n}");
        expect(enumComment.wasForgotten()).to.be.true;
        expect(enumMember.wasForgotten()).to.be.false;
        expect(enumMember.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);
      });

      it("should reconcile comment buckets independently when one comment disappears and another appears or duplicates cross a real child", () => {
        // /** doc */ attaches to `a: 1` while `// after comma` becomes a new comment node (same total count)
        const { sourceFile: sf1 } = getInfoFromText("const o = {\n    a: 1,\n    b: 2\n    /** doc */\n    ,\n    // after comma\n};");
        const obj1 = sf1.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        const propA = obj1.getPropertyOrThrow("a");
        const propB = obj1.getPropertyOrThrow("b");
        propA.getChildren();
        const docComment = obj1.getPropertiesWithComments()[2];
        docComment.setOrder(0);
        expect(sf1.getFullText()).to.equal("const o = {\n    /** doc */\n    a: 1,\n    b: 2,\n    // after comma\n};");
        expect(docComment.wasForgotten()).to.be.true;
        expect(propA.wasForgotten()).to.be.false;
        expect(propB.wasForgotten()).to.be.false;
        expect(propA.getJsDocs().map(d => d.getText())).to.deep.equal(["/** doc */"]);
        expect(obj1.getPropertiesWithComments()[2].getText()).to.equal("// after comma");

        // newly exposed comment has the same MultiLineCommentTrivia kind
        const { sourceFile: sf1b } = getInfoFromText("const o = {\n    a: 1,\n    b: 2\n    /** doc */\n    ,\n    /* after comma */\n};");
        const obj1b = sf1b.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression);
        const docComment1b = obj1b.getPropertiesWithComments()[2];
        docComment1b.setOrder(0);
        expect(sf1b.getFullText()).to.equal("const o = {\n    /** doc */\n    a: 1,\n    b: 2,\n    /* after comma */\n};");
        expect(docComment1b.wasForgotten()).to.be.true;
        expect(obj1b.getPropertiesWithComments()[2].getText()).to.equal("/* after comma */");

        // duplicate trailing comments where moving the first forgets the moved one and preserves the unmoved trailing one
        const { sourceFile: sf2 } = getInfoFromText("class C {\n    a = 1;\n    /** dup */\n    /** dup */\n}");
        const classDec = sf2.getClassOrThrow("C");
        const [propA2, dup1, dup2] = classDec.getMembersWithComments();
        dup1.setOrder(0);
        expect(sf2.getFullText()).to.equal("class C {\n    /** dup */\n    a = 1;\n    /** dup */\n}");
        expect(dup1.wasForgotten()).to.be.true;
        expect(dup2.wasForgotten()).to.be.false;
        expect(dup2.getOrder()).to.equal(1);
        expect(propA2.wasForgotten()).to.be.false;
      });

      it("should reconcile wrapped EndOfFileToken JSDocs when reordering trailing JSDoc comments in a SourceFile", () => {
        // moving trailing JSDoc ahead of a statement after wrapping all descendants (including EOF JSDoc)
        const { sourceFile: sf1 } = getInfoFromText("const a = 1;\n/** trailing */");
        sf1.getDescendants();
        const eof1 = sf1.getFirstChildByKindOrThrow(SyntaxKind.EndOfFile);
        const eofJsDoc1 = sf1.getDescendantsOfKind(SyntaxKind.JSDoc)[0];
        const stmt1 = sf1.getVariableStatements()[0];
        const comment1 = sf1.getStatementsWithComments()[1];
        comment1.setOrder(0);
        expect(sf1.getFullText()).to.equal("/** trailing */\nconst a = 1;");
        expect(comment1.wasForgotten()).to.be.true;
        expect(eofJsDoc1.wasForgotten()).to.be.true;
        expect(eof1.wasForgotten()).to.be.false;
        expect(eof1.getChildren()).to.deep.equal([]);
        expect(stmt1.wasForgotten()).to.be.false;
        expect(stmt1.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);

        // moving the first of two EOF JSDocs ahead of a statement preserves the remaining EOF JSDoc
        const { sourceFile: sf2 } = getInfoFromText("const a = 1;\n/** first */\n/** second */");
        const [eofDocFirst, eofDocSecond] = sf2.getDescendantsOfKind(SyntaxKind.JSDoc);
        const eof2 = sf2.getFirstChildByKindOrThrow(SyntaxKind.EndOfFile);
        const stmt2 = sf2.getVariableStatements()[0];
        const [, commentFirst, commentSecond] = sf2.getStatementsWithComments();
        commentFirst.setOrder(0);
        expect(sf2.getFullText()).to.equal("/** first */\nconst a = 1;\n/** second */");
        expect(commentFirst.wasForgotten()).to.be.true;
        expect(eofDocFirst.wasForgotten()).to.be.true;
        expect(commentSecond.wasForgotten()).to.be.false;
        expect(eofDocSecond.wasForgotten()).to.be.false;
        expect(eof2.wasForgotten()).to.be.false;
        expect(eof2.getChildren()).to.deep.equal([eofDocSecond]);
        expect(stmt2.wasForgotten()).to.be.false;
        expect(stmt2.getJsDocs().map(d => d.getText())).to.deep.equal(["/** first */"]);

        // swapping two EOF JSDocs with different tag children after wrapping all descendants
        const { sourceFile: sf3 } = getInfoFromText("const a = 1;\n/** @param x */\n/** plain */");
        sf3.getDescendants();
        const eof3 = sf3.getFirstChildByKindOrThrow(SyntaxKind.EndOfFile);
        const [paramDoc, plainDoc] = eof3.getChildren();
        const [, cParam, cPlain] = sf3.getStatementsWithComments();
        cParam.setOrder(2);
        expect(sf3.getFullText()).to.equal("const a = 1;\n/** plain */\n/** @param x */");
        expect(cParam.wasForgotten()).to.be.false;
        expect(cPlain.wasForgotten()).to.be.false;
        expect(paramDoc.wasForgotten()).to.be.false;
        expect(plainDoc.wasForgotten()).to.be.false;
        expect(eof3.getChildren()).to.deep.equal([plainDoc, paramDoc]);

        // moving the statement past a trailing JSDoc comment with wrapped EndOfFileToken children
        const { sourceFile: sf4 } = getInfoFromText("const a = 1;\n/** trailing */");
        const eof4 = sf4.getFirstChildByKindOrThrow(SyntaxKind.EndOfFile);
        eof4.getChildren();
        const stmt4 = sf4.getVariableStatements()[0];
        const comment4 = sf4.getStatementsWithComments()[1];
        stmt4.setOrder(1);
        expect(sf4.getFullText()).to.equal("/** trailing */\nconst a = 1;");
        expect(stmt4.wasForgotten()).to.be.false;
        expect(comment4.wasForgotten()).to.be.true;
        expect(eof4.getChildren()).to.deep.equal([]);
        expect(stmt4.getJsDocs().map(d => d.getText())).to.deep.equal(["/** trailing */"]);
      });

      it("should preserve existing JSDoc positional identity when prepending a duplicate-text JSDoc", () => {
        const { sourceFile } = getInfoFromText("class C {\n    /** same */\n    a = 1;\n    /** same */\n}");
        const classDec = sourceFile.getClassOrThrow("C");
        const propA = classDec.getPropertyOrThrow("a");
        const existingDoc = propA.getJsDocs()[0];
        const trailingComment = classDec.getMembersWithComments()[1];
        trailingComment.setOrder(0);
        expect(sourceFile.getFullText()).to.equal("class C {\n    /** same */\n    /** same */\n    a = 1;\n}");
        expect(trailingComment.wasForgotten()).to.be.true;
        expect(existingDoc.wasForgotten()).to.be.false;
        const jsDocs = propA.getJsDocs();
        expect(jsDocs.length).to.equal(2);
        expect(jsDocs[1]).to.equal(existingDoc);
        expect(jsDocs[0]).to.not.equal(existingDoc);
      });
    });

    describe("type parameter", () => {
      it("should reorder type parameters", () => {
        const { sourceFile } = getInfoFromText("function f<T extends string, U = number, const V = boolean>() {}");
        const [t, u, v] = sourceFile.getFunctionOrThrow("f").getTypeParameters();
        t.setOrder(2);
        expect(sourceFile.getFullText()).to.equal("function f<U = number, const V = boolean, T extends string>() {}");
        expect([u.getOrder(), v.getOrder(), t.getOrder()]).to.deep.equal([0, 1, 2]);
      });
    });

    describe("import and export specifiers", () => {
      it("should reorder import specifiers preserving brace spacing", () => {
        const { sourceFile } = getInfoFromText(`import { type a as a1, "b-c" as bc, d } from "./mod";`);
        const [a, bc, d] = sourceFile.getImportDeclarations()[0].getNamedImports();
        d.setOrder(0);
        expect(sourceFile.getFullText()).to.equal(`import { d, type a as a1, "b-c" as bc } from "./mod";`);
        expect([d.getOrder(), a.getOrder(), bc.getOrder()]).to.deep.equal([0, 1, 2]);
      });

      it("should reorder export specifiers", () => {
        const { sourceFile } = getInfoFromText("export {\n    a,\n    type b as b1,\n    c,\n};");
        const [a, b, c] = sourceFile.getExportDeclarations()[0].getNamedExports();
        a.setOrder(2);
        expect(sourceFile.getFullText()).to.equal("export {\n    type b as b1,\n    c,\n    a,\n};");
        expect([b.getOrder(), c.getOrder(), a.getOrder()]).to.deep.equal([0, 1, 2]);
      });
    });

    describe("binding element", () => {
      it("should reorder object binding elements", () => {
        const { sourceFile } = getInfoFromText("const { a: x = 1, b, c } = obj;");
        const [a, b, c] = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectBindingPattern).getElements();
        c.setOrder(0);
        expect(sourceFile.getFullText()).to.equal("const { c, a: x = 1, b } = obj;");
        expect([c.getOrder(), a.getOrder(), b.getOrder()]).to.deep.equal([0, 1, 2]);
      });

      it("should reorder array binding elements including omitted expressions", () => {
        const { sourceFile: sf1 } = getInfoFromText("const [, a] = arr;");
        const a1 = sf1.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayBindingPattern).getElements()[1];
        if (!Node.isBindingElement(a1))
          throw new Error("Expected binding element.");
        a1.setOrder(0);
        expect(sf1.getFullText()).to.equal("const [a, ,] = arr;");
        expect(a1.getOrder()).to.equal(0);
        a1.setOrder(1);
        expect(sf1.getFullText()).to.equal("const [, a] = arr;");
        expect(a1.getOrder()).to.equal(1);

        const { sourceFile: sf2 } = getInfoFromText("const [a, /* skip */, b] = arr;");
        const b2 = sf2.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayBindingPattern).getElements()[2];
        if (!Node.isBindingElement(b2))
          throw new Error("Expected binding element.");
        b2.setOrder(0);
        expect(sf2.getFullText()).to.equal("const [b, a, /* skip */,] = arr;");
        expect(b2.getOrder()).to.equal(0);
      });

      it("should reorder OmittedExpression directly in array binding patterns and array literals", () => {
        const { sourceFile: sf1 } = getInfoFromText("const [, a] = arr;");
        const [omitted1, a1] = sf1.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayBindingPattern).getElements();
        omitted1.setOrder(1);
        expect(sf1.getFullText()).to.equal("const [a, ,] = arr;");
        expect(omitted1.wasForgotten()).to.be.false;
        expect([a1.getOrder(), omitted1.getOrder()]).to.deep.equal([0, 1]);
        omitted1.setOrder(0);
        expect(sf1.getFullText()).to.equal("const [, a] = arr;");
        expect([omitted1.getOrder(), a1.getOrder()]).to.deep.equal([0, 1]);

        const { sourceFile: sf2 } = getInfoFromText("const [a, /* skip */, b] = arr;");
        const [a2, omitted2, b2] = sf2.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayBindingPattern).getElements();
        omitted2.setOrder(0);
        expect(sf2.getFullText()).to.equal("const [/* skip */, a, b] = arr;");
        expect([omitted2.getOrder(), a2.getOrder(), b2.getOrder()]).to.deep.equal([0, 1, 2]);

        const { sourceFile: sf3 } = getInfoFromText("const arr = [1, , 3];");
        const arrLit = sf3.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression);
        const omitted3 = arrLit.getElements()[1].asKindOrThrow(SyntaxKind.OmittedExpression);
        omitted3.setOrder(0);
        expect(sf3.getFullText()).to.equal("const arr = [, 1, 3];");
        expect(omitted3.getOrder()).to.equal(0);
        omitted3.setOrder(2);
        expect(sf3.getFullText()).to.equal("const arr = [1, 3, ,];");
        expect(omitted3.getOrder()).to.equal(2);

        const { sourceFile: sf4 } = getInfoFromText("const arr = [1, , 3,];");
        const omitted4 = sf4.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression).getElements()[1].asKindOrThrow(SyntaxKind.OmittedExpression);
        omitted4.setOrder(2);
        expect(sf4.getFullText()).to.equal("const arr = [1, 3, ,];");
        expect(omitted4.wasForgotten()).to.be.false;
        expect(omitted4.getOrder()).to.equal(2);

        const { sourceFile: sf5 } = getInfoFromText("const arr = [1, ,];");
        const omitted5 = sf5.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression).getElements()[1].asKindOrThrow(SyntaxKind.OmittedExpression);
        omitted5.setOrder(0);
        expect(sf5.getFullText()).to.equal("const arr = [, 1];");
        expect(omitted5.wasForgotten()).to.be.false;
        expect(omitted5.getOrder()).to.equal(0);

        const { sourceFile: sf6 } = getInfoFromText("const arr = [,];");
        const omitted6 = sf6.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression).getElements()[0].asKindOrThrow(SyntaxKind.OmittedExpression);
        expect(omitted6.getOrder()).to.equal(0);
        omitted6.setOrder(0);
        expect(sf6.getFullText()).to.equal("const arr = [,];");
        expect(() => omitted6.setOrder(1)).to.throw();
        expect(() => omitted6.setOrder(-1)).to.throw();
      });
    });

    describe("variable declaration, heritage clause, and import attribute", () => {
      it("should reorder variable declarations", () => {
        const { sourceFile } = getInfoFromText("const a = 1, b = 2, c = 3;\nfor (let i = 0, j = 1; i < 10; i++) {}");
        const [a, b, c] = sourceFile.getVariableStatements()[0].getDeclarations();
        a.setOrder(2);
        const forDecls = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ForStatement).getDescendantsOfKind(SyntaxKind.VariableDeclaration);
        forDecls[0].setOrder(1);
        expect(sourceFile.getFullText()).to.equal("const b = 2, c = 3, a = 1;\nfor (let j = 1, i = 0; i < 10; i++) {}");
        expect([b.getOrder(), c.getOrder(), a.getOrder()]).to.deep.equal([0, 1, 2]);
      });

      it("should keep a space between an adjacent keyword and identifier when a leading block comment moves out of slot 0", () => {
        const { sourceFile: sf1 } = getInfoFromText("const/* c */a = 1, b = 2;");
        const [a1, b1] = sf1.getVariableStatements()[0].getDeclarations();
        a1.setOrder(1);
        expect(sf1.getFullText()).to.equal("const b = 2, /* c */a = 1;");
        expect([b1.getOrder(), a1.getOrder()]).to.deep.equal([0, 1]);

        const { sourceFile: sf2 } = getInfoFromText("class C implements/* c */A, B {}");
        const [a2, b2] = sf2.getClassOrThrow("C").getImplements();
        a2.setOrder(1);
        expect(sf2.getFullText()).to.equal("class C implements B, /* c */A {}");
        expect([b2.getOrder(), a2.getOrder()]).to.deep.equal([0, 1]);
      });

      it("should reorder heritage clause type nodes", () => {
        const { sourceFile } = getInfoFromText("class C implements A<string, number>, B, D {}");
        const [a, b, d] = sourceFile.getClassOrThrow("C").getImplements();
        a.setOrder(2);
        expect(sourceFile.getFullText()).to.equal("class C implements B, D, A<string, number> {}");
        expect([b.getOrder(), d.getOrder(), a.getOrder()]).to.deep.equal([0, 1, 2]);
      });

      it("should reorder import attributes", () => {
        const { sourceFile } = getInfoFromText(`import data from "./data.json" with { type: "json", a: "1", b: "2" };`);
        const [typeAttr, aAttr, bAttr] = sourceFile.getImportDeclarations()[0].getAttributes()!.getElements();
        bAttr.setOrder(0);
        expect(sourceFile.getFullText()).to.equal(`import data from "./data.json" with { b: "2", type: "json", a: "1" };`);
        expect([bAttr.getOrder(), typeAttr.getOrder(), aAttr.getOrder()]).to.deep.equal([0, 1, 2]);
      });
    });
  });
});
