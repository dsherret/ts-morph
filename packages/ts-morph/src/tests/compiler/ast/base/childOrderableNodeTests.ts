import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ChildOrderableNode, EnumDeclaration, Node } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("ChildOrderableNode", () => {
  describe(nameof<ChildOrderableNode>("getOrder"), () => {
    it("should get the order for statements in a source file", () => {
      const { sourceFile } = getInfoFromText("enum E1 {}\n// comment\nenum E2 {}");
      const statements = sourceFile.getStatements();
      expect(statements[0].getOrder()).to.equal(0);
      expect(statements[1].getOrder()).to.equal(2);
    });

    it("should get the order for class and interface members", () => {
      const { sourceFile } = getInfoFromText("class C {\n    a = 1;\n    // note\n    b() {}\n}\ninterface I {\n    x: number;\n    y: string;\n}");
      const classDec = sourceFile.getClassOrThrow("C");
      expect(classDec.getPropertyOrThrow("a").getOrder()).to.equal(0);
      expect(classDec.getMethodOrThrow("b").getOrder()).to.equal(2);

      const interfaceDec = sourceFile.getInterfaceOrThrow("I");
      expect(interfaceDec.getPropertyOrThrow("x").getOrder()).to.equal(0);
      expect(interfaceDec.getPropertyOrThrow("y").getOrder()).to.equal(1);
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
      const bindingElements = arrBinding.getElements().filter(e => Node.isBindingElement(e) && !e.isElision());
      expect(bindingElements.map(e => e.getOrder())).to.deep.equal([1, 2]);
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
        const movingItem = items[oldOrder] as unknown as ChildOrderableNode;
        movingItem.setOrder(newOrder);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
        expect((movingItem as unknown as Node).wasForgotten()).to.be.false;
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
