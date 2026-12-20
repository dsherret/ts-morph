import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ClassDeclaration, TypeArgumentedNode } from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("TypeArgumentedNode", () => {
  describe(nameof<TypeArgumentedNode>("getTypeArguments"), () => {
    function doTest(code: string, expectedArgs: string[]) {
      const { firstChild } = getInfoFromText<ClassDeclaration>(code);
      const args = firstChild.getDecorators()[0].getCallExpressionOrThrow().getTypeArguments();
      expect(args.map(a => a.getText())).to.deep.equal(expectedArgs);
    }

    it("should get the type arguments when there are none", () => {
      doTest("@decorator()\nclass MyClass {}", []);
    });

    it("should get the type arguments when they exist", () => {
      doTest("@decorator<string, number, {}>(arg1, arg2)\nclass MyClass {}", ["string", "number", "{}"]);
    });
  });

  describe(nameof<TypeArgumentedNode>("insertTypeArguments"), () => {
    function doTest(code: string, index: number, texts: string[], expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
      const callExpr = firstChild.getDecorators()[0].getCallExpressionOrThrow();
      const result = callExpr.insertTypeArguments(index, texts);
      expect(result.map(t => t.getText())).to.deep.equal(texts);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert multiple type args when none exist", () => {
      doTest("@dec()\nclass T {}", 0, ["5", "6", "7"], "@dec<5, 6, 7>()\nclass T {}");
    });

    it("should insert multiple type args at the beginning", () => {
      doTest("@dec<3>()\nclass T {}", 0, ["1", "2"], "@dec<1, 2, 3>()\nclass T {}");
    });

    it("should insert multiple type args in the middle", () => {
      doTest("@dec<1, 4>()\nclass T {}", 1, ["2", "3"], "@dec<1, 2, 3, 4>()\nclass T {}");
    });

    it("should insert multiple type args at the end", () => {
      doTest("@dec<1>()\nclass T {}", 1, ["2", "3"], "@dec<1, 2, 3>()\nclass T {}");
    });
  });

  describe(nameof<TypeArgumentedNode>("insertTypeArgument"), () => {
    function doTest(code: string, index: number, text: string, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
      const callExpr = firstChild.getDecorators()[0].getCallExpressionOrThrow();
      const result = callExpr.insertTypeArgument(index, text);
      expect(result.getText()).to.equal(text);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert a type arg", () => {
      doTest("@dec<1, 3>()\nclass T {}", 1, "2", "@dec<1, 2, 3>()\nclass T {}");
    });
  });

  describe(nameof<TypeArgumentedNode>("addTypeArguments"), () => {
    function doTest(code: string, texts: string[], expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
      const callExpr = firstChild.getDecorators()[0].getCallExpressionOrThrow();
      const result = callExpr.addTypeArguments(texts);
      expect(result.map(t => t.getText())).to.deep.equal(texts);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add multiple type args", () => {
      doTest("@dec<1>()\nclass T {}", ["2", "3"], "@dec<1, 2, 3>()\nclass T {}");
    });

    // Issue #1615: insertTypeArguments crashes on mixins
    describe("expressions with type arguments", () => {
      function doTestExtends(code: string, texts: string[], expectedCode: string) {
        const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
        const extendsExpr = firstChild.getExtendsOrThrow();
        const result = extendsExpr.addTypeArguments(texts);
        expect(result.map(t => t.getText())).to.deep.equal(texts);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      }

      it("should add a type argument when extending a call expression", () => {
        doTestExtends("class A extends B(C) {}", ["D"], "class A extends B(C)<D> {}");
      });

      it("should add multiple type arguments when extending a call expression", () => {
        doTestExtends("class A extends B(C) {}", ["D", "E"], "class A extends B(C)<D, E> {}");
      });

      it("should add a type argument when extending a generic call expression", () => {
        doTestExtends("class A extends B<X>(C) {}", ["D"], "class A extends B<X>(C)<D> {}");
      });

      it("should add a type argument when extending a property access expression", () => {
        doTestExtends("class A extends ns.B {}", ["D"], "class A extends ns.B<D> {}");
      });

      it("should insert before a trailing comment after the expression", () => {
        doTestExtends("class A extends B(C) /* c */ {}", ["D"], "class A extends B(C)<D> /* c */ {}");
      });
    });

    describe("node kinds without existing type arguments", () => {
      function doTestCall(code: string, text: string, expectedCode: string) {
        const { sourceFile } = getInfoFromText(code);
        const callExpr = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)[0];
        const result = callExpr.addTypeArgument(text);
        expect(result.getText()).to.equal(text);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      }

      it("should insert after ?. on optional chaining call expressions", () => {
        doTestCall("foo?.();", "string", "foo?.<string>();");
        doTestCall("a.b?.();", "string", "a.b?.<string>();");
        doTestCall("a?.b();", "string", "a?.b<string>();");
        doTestCall("a?.b?.();", "string", "a?.b?.<string>();");
      });

      it("should insert on non-property-access call expressions", () => {
        doTestCall("fn()();", "string", "fn()<string>();");
        doTestCall(`obj["method"]();`, "string", `obj["method"]<string>();`);
        doTestCall("(fn)();", "string", "(fn)<string>();");
        doTestCall("fn!();", "string", "fn!<string>();");
        doTestCall("class C { #foo() {} m() { this.#foo(); } }", "string", "class C { #foo() {} m() { this.#foo<string>(); } }");
      });

      it("should insert on new expressions", () => {
        for (
          const [code, expected] of [
            ["new Foo();", "new Foo<string>();"],
            ["new ns.Foo();", "new ns.Foo<string>();"],
            ["new (getCtor())();", "new (getCtor())<string>();"],
          ]
        ) {
          const { sourceFile } = getInfoFromText(code);
          const newExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NewExpression);
          const result = newExpr.addTypeArgument("string");
          expect(result.getText()).to.equal("string");
          expect(sourceFile.getFullText()).to.equal(expected);
        }
      });

      it("should insert on type reference nodes including qualified names", () => {
        for (
          const [code, expected] of [
            ["type T = Foo;", "type T = Foo<string>;"],
            ["type T = A.B;", "type T = A.B<string>;"],
          ]
        ) {
          const { sourceFile } = getInfoFromText(code);
          const typeRef = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypeReference);
          const result = typeRef.addTypeArgument("string");
          expect(result.getText()).to.equal("string");
          expect(sourceFile.getFullText()).to.equal(expected);
        }
      });

      it("should insert on type query nodes including qualified names", () => {
        for (
          const [code, expected] of [
            ["type T = typeof Foo;", "type T = typeof Foo<string>;"],
            ["type T = typeof A.B;", "type T = typeof A.B<string>;"],
          ]
        ) {
          const { sourceFile } = getInfoFromText(code);
          const typeQuery = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypeQuery);
          const result = typeQuery.addTypeArgument("string");
          expect(result.getText()).to.equal("string");
          expect(sourceFile.getFullText()).to.equal(expected);
        }
      });

      it("should insert on import type nodes with and without qualifiers", () => {
        for (
          const [code, expected] of [
            [`type T = import("./a");`, `type T = import("./a")<string>;`],
            [`type T = import("./a", { with: { type: "json" } });`, `type T = import("./a", { with: { type: "json" } })<string>;`],
            [`type T = import("./a").Foo;`, `type T = import("./a").Foo<string>;`],
            [`type T = import("./a").A.B;`, `type T = import("./a").A.B<string>;`],
          ]
        ) {
          const { sourceFile } = getInfoFromText(code);
          const importType = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportType);
          const result = importType.addTypeArgument("string");
          expect(result.getText()).to.equal("string");
          expect(sourceFile.getFullText()).to.equal(expected);
        }
      });

      it("should insert on jsx opening elements", () => {
        for (
          const [code, expected] of [
            ["<Select></Select>;", "<Select<string>></Select>;"],
            ["<Select foo={1}></Select>;", "<Select<string> foo={1}></Select>;"],
            ["<ns.Select foo={1}></ns.Select>;", "<ns.Select<string> foo={1}></ns.Select>;"],
            ["<Select /* c */ foo={1}></Select>;", "<Select<string> /* c */ foo={1}></Select>;"],
          ]
        ) {
          const { sourceFile } = getInfoFromText(code, { isJsx: true });
          const openingElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxOpeningElement);
          const result = openingElement.addTypeArgument("string");
          expect(result.getText()).to.equal("string");
          expect(sourceFile.getFullText()).to.equal(expected);
        }
      });

      it("should insert on jsx self-closing elements", () => {
        for (
          const [code, expected] of [
            ["<Select />;", "<Select<string> />;"],
            ["<Select/>;", "<Select<string>/>;"],
            ["<Select foo={1} />;", "<Select<string> foo={1} />;"],
            ["<ns.Select foo={1} />;", "<ns.Select<string> foo={1} />;"],
            ["<Select /* c */ foo={1} />;", "<Select<string> /* c */ foo={1} />;"],
          ]
        ) {
          const { sourceFile } = getInfoFromText(code, { isJsx: true });
          const selfClosingElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxSelfClosingElement);
          const result = selfClosingElement.addTypeArgument("string");
          expect(result.getText()).to.equal("string");
          expect(sourceFile.getFullText()).to.equal(expected);
        }
      });

      it("should insert on tagged template expressions", () => {
        for (
          const [code, expected] of [
            ["tag`hello`;", "tag<string>`hello`;"],
            ["styled.div`color: red;`;", "styled.div<string>`color: red;`;"],
            [`styled["div"]\`color: red;\`;`, `styled["div"]<string>\`color: red;\`;`],
            ["styled(Button)`color: red;`;", "styled(Button)<string>`color: red;`;"],
            ["(x + 1)`hello`;", "(x + 1)<string>`hello`;"],
            ["tag /* c */ `hello`;", "tag<string> /* c */ `hello`;"],
          ]
        ) {
          const { sourceFile } = getInfoFromText(code);
          const taggedTemplate = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TaggedTemplateExpression);
          const result = taggedTemplate.addTypeArgument("string");
          expect(result.getText()).to.equal("string");
          expect(sourceFile.getFullText()).to.equal(expected);
        }
      });
    });
  });

  describe(nameof<TypeArgumentedNode>("addTypeArgument"), () => {
    function doTest(code: string, text: string, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
      const callExpr = firstChild.getDecorators()[0].getCallExpressionOrThrow();
      const result = callExpr.addTypeArgument(text);
      expect(result.getText()).to.equal(text);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add a type arg", () => {
      doTest("@dec<1, 2>()\nclass T {}", "3", "@dec<1, 2, 3>()\nclass T {}");
    });

    // Issue #1228: addTypeArgument crashes on property access expressions
    describe("property access expressions", () => {
      function doTestPropertyAccess(code: string, text: string, expectedCode: string) {
        const { sourceFile } = getInfoFromText(code);
        const callExpr = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)[0];
        const result = callExpr.addTypeArgument(text);
        expect(result.getText()).to.equal(text);
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      }

      it("should add type argument to property access on this", () => {
        doTestPropertyAccess("this.foo();", "string", "this.foo<string>();");
      });

      it("should add type argument to property access on constructor", () => {
        doTestPropertyAccess("new Test().foo();", "string", "new Test().foo<string>();");
      });

      it("should add type argument to property access on object", () => {
        doTestPropertyAccess("obj.method();", "string", "obj.method<string>();");
      });
    });
  });

  describe(nameof<TypeArgumentedNode>("removeTypeArgument"), () => {
    it("should throw when there are no current type arguments", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("@decorator(arg1, arg2)\nclass MyClass {}");
      expect(() => firstChild.getDecorators()[0].getCallExpression()!.removeTypeArgument(0)).to.throw();
    });

    it("should throw when specifying an out of range index", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("@decorator<MyClass>(arg1, arg2)\nclass MyClass {}");
      expect(() => firstChild.getDecorators()[0].getCallExpression()!.removeTypeArgument(1)).to.throw();
    });

    describe("index", () => {
      function doTest(code: string, argIndexToRemove: number, expectedText: string) {
        const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
        firstChild.getDecorators()[0].getCallExpression()!.removeTypeArgument(argIndexToRemove);
        expect(sourceFile.getFullText()).to.equal(expectedText);
      }

      it("should remove when the only type argument", () => {
        doTest("@decorator<MyClass>(arg1, arg2)\nclass MyClass {}", 0, "@decorator(arg1, arg2)\nclass MyClass {}");
      });

      it("should remove the first type argument", () => {
        doTest("@decorator<string, number, {}>(arg1, arg2)\nclass MyClass {}", 0, "@decorator<number, {}>(arg1, arg2)\nclass MyClass {}");
      });

      it("should remove the middle type argument", () => {
        doTest("@decorator<string, number, {}>(arg1, arg2)\nclass MyClass {}", 1, "@decorator<string, {}>(arg1, arg2)\nclass MyClass {}");
      });

      it("should remove the last type argument", () => {
        doTest("@decorator<string, number, {}>(arg1, arg2)\nclass MyClass {}", 2, "@decorator<string, number>(arg1, arg2)\nclass MyClass {}");
      });
    });

    describe("element", () => {
      function doTest(code: string, argIndexToRemove: number, expectedText: string) {
        const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(code);
        const callExpr = firstChild.getDecorators()[0].getCallExpression()!;
        callExpr.removeTypeArgument(callExpr.getTypeArguments()[argIndexToRemove]);
        expect(sourceFile.getFullText()).to.equal(expectedText);
      }

      it("should remove the specified type argument", () => {
        doTest("@decorator<string, number, {}>(arg1, arg2)\nclass MyClass {}", 1, "@decorator<string, {}>(arg1, arg2)\nclass MyClass {}");
      });
    });
  });
});
