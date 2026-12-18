import { nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ArrowFunction, Node, VariableDeclarationKind } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { StructureKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { getInfoFromTextWithDescendant } from "../../testHelpers";

function getInfoFromTextWithExpression(text: string) {
  const info = getInfoFromTextWithDescendant<ArrowFunction>(text, SyntaxKind.ArrowFunction);
  return { ...info, expression: info.descendant };
}

describe("ArrowFunction", () => {
  describe(nameof<ArrowFunction>("addTypeParameters"), () => {
    for (
      const [text, expectedText] of [
        ["(value) => value", "<T>(value) => value"],
        ["() => 1", "<T>() => 1"],
        ["async (value) => value", "async <T>(value) => value"],
        ["value => value", "<T>(value) => value"],
        ["async value => value", "async <T>(value) => value"],
        ["value /* comment */ => value", "<T>(value) /* comment */ => value"],
      ]
    ) {
      it(`should add type parameters to ${text}`, () => {
        const { expression } = getInfoFromTextWithExpression(text);
        const parameter = expression.getParameters()[0];
        const name = parameter?.getNameNode();
        const result = expression.addTypeParameters(["T"]);
        expect(expression.getText()).to.equal(expectedText);
        expect(result.map(p => p.getName())).to.deep.equal(["T"]);
        expect(expression.getTypeParameters()[0]).to.equal(result[0]);
        if (parameter != null) {
          expect(expression.getParameters()[0]).to.equal(parameter);
          expect(parameter.getNameNode()).to.equal(name);
          expect(parameter.getText()).to.equal("value");
        }
      });
    }

    for (const prefix of ["", "async "]) {
      it(`should preserve a cached parameter name in ${prefix}value => value`, () => {
        const { expression } = getInfoFromTextWithExpression(`${prefix}value => value`);
        const name = expression.getParameters()[0].getNameNode().asKindOrThrow(SyntaxKind.Identifier);
        expression.addTypeParameters(["T"]);
        name.rename("item");
        expect(expression.getText()).to.equal(`${prefix}<T>(item) => item`);
      });
    }

    it("should disambiguate a single type parameter from JSX", () => {
      const { descendant } = getInfoFromTextWithDescendant<ArrowFunction>("value => value", SyntaxKind.ArrowFunction, { isJsx: true });
      descendant.addTypeParameters(["T"]);
      expect(descendant.getText()).to.equal("<T,>(value) => value");
      expect(descendant.getTypeParameters()[0].getName()).to.equal("T");
    });

    it("should add multiple type parameters in JSX", () => {
      const { descendant } = getInfoFromTextWithDescendant<ArrowFunction>("(value) => value", SyntaxKind.ArrowFunction, { isJsx: true });
      descendant.addTypeParameters(["T", "U extends T"]);
      expect(descendant.getText()).to.equal("<T, U extends T>(value) => value");
    });

    it("should append to existing type parameters", () => {
      const { expression } = getInfoFromTextWithExpression("<T>(value: T) => value");
      expression.addTypeParameters(["U extends T"]);
      expect(expression.getText()).to.equal("<T, U extends T>(value: T) => value");
    });

    it("should leave an unparenthesized parameter unchanged when no type parameters are added", () => {
      const { expression } = getInfoFromTextWithExpression("value => value");
      expect(expression.addTypeParameters([])).to.deep.equal([]);
      expect(expression.getText()).to.equal("value => value");
    });

    for (
      const [text, typeParameter] of [
        ["x => x", ""],
        ["async x => x", "1"],
      ]
    ) {
      it(`should leave ${text} unchanged when inserting the invalid type parameter '${typeParameter}'`, () => {
        const { expression } = getInfoFromTextWithExpression(text);
        const sourceFile = expression.getSourceFile();
        const fullText = sourceFile.getFullText();
        expect(() => expression.addTypeParameter(typeParameter)).to.throw();
        expect(sourceFile.getFullText()).to.equal(fullText);
      });
    }

    it("should leave an unparenthesized parameter unchanged when the index is invalid", () => {
      const { expression } = getInfoFromTextWithExpression("value => value");
      expect(() => expression.insertTypeParameter(1, "T")).to.throw();
      expect(expression.getText()).to.equal("value => value");
    });
  });

  describe("unparenthesized parameter", () => {
    for (const prefix of ["", "async "]) {
      it(`should add parens when setting the return type of ${prefix}x => x`, () => {
        const { expression } = getInfoFromTextWithExpression(`${prefix}x => x`);
        const parameter = expression.getParameters()[0];
        const name = parameter.getNameNode();
        expression.setReturnType("number");
        expect(expression.getText()).to.equal(`${prefix}(x): number => x`);
        expect(expression.getParameters()[0]).to.equal(parameter);
        expect(parameter.getNameNode()).to.equal(name);
      });

      it(`should add parens when appending a parameter to ${prefix}x => x`, () => {
        const { expression } = getInfoFromTextWithExpression(`${prefix}x => x`);
        const parameter = expression.getParameters()[0];
        const name = parameter.getNameNode();
        const added = expression.addParameter({ name: "y" });
        expect(expression.getText()).to.equal(`${prefix}(x, y) => x`);
        expect(expression.getParameters()).to.deep.equal([parameter, added]);
        expect(parameter.getNameNode()).to.equal(name);
      });

      it(`should add parens when removing the parameter of ${prefix}x => 1`, () => {
        const { expression } = getInfoFromTextWithExpression(`${prefix}x => 1`);
        expression.getParameters()[0].remove();
        expect(expression.getText()).to.equal(`${prefix}() => 1`);
        expect(expression.getParameters()).to.deep.equal([]);
      });
    }

    it("should keep the existing parameter when inserting multiple parameters at the start", () => {
      const { expression } = getInfoFromTextWithExpression("x => x");
      const parameter = expression.getParameters()[0];
      const added = expression.insertParameters(0, [{ name: "a" }, { name: "b", type: "string" }]);
      expect(expression.getText()).to.equal("(a, b: string, x) => x");
      expect(expression.getParameters()).to.deep.equal([...added, parameter]);
      expect(parameter.getName()).to.equal("x");
    });

    for (
      const [description, edit, expectedText, expectedListText] of [
        ["setting the return type", (f: ArrowFunction) => f.setReturnType("number"), "async (x): number => 1", "x"],
        ["appending a parameter", (f: ArrowFunction) => f.addParameter({ name: "y" }), "async (x, y) => 1", "x, y"],
        ["prepending a parameter", (f: ArrowFunction) => f.insertParameter(0, { name: "y" }), "async (y, x) => 1", "y, x"],
        ["adding a type parameter", (f: ArrowFunction) => f.addTypeParameter("T"), "async <T>(x) => 1", "x"],
        ["setting the parameter type", (f: ArrowFunction) => f.getParameters()[0].setType("string"), "async (x: string) => 1", "x: string"],
        ["removing the parameter", (f: ArrowFunction) => f.getParameters()[0].remove(), "async () => 1", ""],
      ] as const
    ) {
      it(`should keep a held parameter syntax list when ${description}`, () => {
        const { expression } = getInfoFromTextWithExpression("async x => 1");
        const syntaxList = expression.getParameters()[0].getParentSyntaxListOrThrow();
        edit(expression);
        expect(expression.getText()).to.equal(expectedText);
        expect(syntaxList.wasForgotten()).to.equal(false);
        expect(syntaxList.getText()).to.equal(expectedListText);
        expect(syntaxList.getPreviousSiblingOrThrow().getKind()).to.equal(SyntaxKind.OpenParenToken);
      });
    }

    for (
      const [description, edit] of [
        ["a return type", (f: ArrowFunction) => f.setReturnType("number => y")],
        ["an appended parameter", (f: ArrowFunction) => f.addParameter({ name: "y) => (z" })],
        ["a prepended parameter", (f: ArrowFunction) => f.insertParameter(0, { name: "y) => (z" })],
        ["a type parameter", (f: ArrowFunction) => f.addTypeParameter("T>(a) => <U")],
      ] as const
    ) {
      for (const prefix of ["", "async "]) {
        it(`should keep held nodes valid when ${description} changes the structure of ${prefix}x => x`, () => {
          const { expression } = getInfoFromTextWithExpression(`const f = ${prefix}x => x;`);
          const sourceFile = expression.getSourceFile();
          const fullText = sourceFile.getFullText();
          const parameter = expression.getParameters()[0];
          const name = parameter.getNameNode();
          const syntaxList = parameter.getParentSyntaxListOrThrow();
          expect(() => edit(expression)).to.throw();
          expect(sourceFile.getFullText()).to.equal(fullText);
          expect(syntaxList.wasForgotten()).to.equal(false);
          expect(syntaxList.getText()).to.equal("x");
          expect(parameter.getText()).to.equal("x");
          expect(name.getText()).to.equal("x");
          expression.setReturnType("string");
          expect(sourceFile.getFullText()).to.equal(`const f = ${prefix}(x): string => x;`);
          expect(syntaxList.getText()).to.equal("x");
          expect(parameter.getText()).to.equal("x");
        });
      }
    }

    it("should keep a comment after the parameter", () => {
      const { expression } = getInfoFromTextWithExpression("x /* c */ => x");
      expression.setReturnType("number");
      expect(expression.getText()).to.equal("(x): number /* c */ => x");
    });

    it("should not change the text when no parameters are added", () => {
      const { expression } = getInfoFromTextWithExpression("x => x");
      expect(expression.addParameters([])).to.deep.equal([]);
      expect(expression.getText()).to.equal("x => x");
    });

    it("should not change the text when the parameter index is invalid", () => {
      const { expression } = getInfoFromTextWithExpression("x => x");
      expect(() => expression.insertParameter(2, { name: "y" })).to.throw();
      expect(expression.getText()).to.equal("x => x");
    });

    it("should not change the text when the return type is invalid", () => {
      const { expression } = getInfoFromTextWithExpression("const f = x => x;");
      const sourceFile = expression.getSourceFile();
      const fullText = sourceFile.getFullText();
      expect(() => expression.setReturnType(")")).to.throw();
      expect(sourceFile.getFullText()).to.equal(fullText);
    });

    it("should not change the text when the new parameter is invalid", () => {
      const { expression } = getInfoFromTextWithExpression("x => x");
      const sourceFile = expression.getSourceFile();
      const fullText = sourceFile.getFullText();
      expect(() => expression.addParameter({ name: "1" })).to.throw();
      expect(sourceFile.getFullText()).to.equal(fullText);
    });
  });

  describe(nameof<ArrowFunction>("getEqualsGreaterThan"), () => {
    function doTest(text: string, expectedText: string) {
      const { expression } = getInfoFromTextWithExpression(text);
      expect(expression.getEqualsGreaterThan().getText()).to.equal(expectedText);
    }

    it("should get the correct equals greater than token", () => {
      doTest("(x) => {}", "=>");
    });
  });

  describe("concise body", () => {
    describe(nameof<ArrowFunction>("addStatements"), () => {
      for (
        const [text, expectedText] of [
          ["const f = () => 5;", "const f = () => {\n    return 5;\n    console.log(1);\n};"],
          ["const f = ()=>5;", "const f = ()=> {\n    return 5;\n    console.log(1);\n};"],
          ["const f = () => foo(1);", "const f = () => {\n    return foo(1);\n    console.log(1);\n};"],
          ["const f = () => ({ a: 1 });", "const f = () => {\n    return ({ a: 1 });\n    console.log(1);\n};"],
          ["const f = () => [1, 2];", "const f = () => {\n    return [1, 2];\n    console.log(1);\n};"],
          ["const f = () => class { a = 1; };", "const f = () => {\n    return class { a = 1; };\n    console.log(1);\n};"],
          ["const f = () => () => { return 1; };", "const f = () => {\n    return () => { return 1; };\n    console.log(1);\n};"],
          ["const f = () => function() { return 1; };", "const f = () => {\n    return function() { return 1; };\n    console.log(1);\n};"],
          ["const f = async () => await foo();", "const f = async () => {\n    return await foo();\n    console.log(1);\n};"],
          ["const f = x => x;", "const f = x => {\n    return x;\n    console.log(1);\n};"],
          ["const f = async x => x;", "const f = async x => {\n    return x;\n    console.log(1);\n};"],
          ["const f = <T>(x: T): T => x;", "const f = <T>(x: T): T => {\n    return x;\n    console.log(1);\n};"],
        ]
      ) {
        it(`should convert ${text} to a block when adding a statement`, () => {
          const { expression, sourceFile } = getInfoFromTextWithExpression(text);
          const added = expression.addStatements("console.log(1);");
          expect(sourceFile.getFullText()).to.equal(expectedText);
          expect(added.map(s => s.getText())).to.deep.equal(["console.log(1);"]);
          expect(Node.isBlock(expression.getBody())).to.equal(true);
        });
      }

      it("should support adding multiple statements, writers, and structures", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const added = expression.addStatements([
          "const a = 1;",
          writer => writer.writeLine("const b = 2;"),
          {
            kind: StructureKind.VariableStatement,
            declarationKind: VariableDeclarationKind.Const,
            declarations: [{ name: "c", initializer: "3" }],
          },
        ]);
        expect(sourceFile.getFullText()).to.equal(
          "const f = () => {\n    return 5;\n    const a = 1;\n    const b = 2;\n    const c = 3;\n};",
        );
        expect(added.map(s => s.getText())).to.deep.equal(["const a = 1;", "const b = 2;", "const c = 3;"]);
      });

      it("should strip a trailing newline when writing at the end", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const added = expression.addStatements(writer => writer.writeLine("console.log(1);"));
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    return 5;\n    console.log(1);\n};");
        expect(added.map(s => s.getText())).to.deep.equal(["console.log(1);"]);
      });

      it("should leave the arrow function unchanged when adding empty statements", () => {
        const emptyWriter: WriterFunction = writer => {
          writer.write("");
        };
        for (const input of ["", [], [""], () => {}, emptyWriter] as const) {
          const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
          expect(expression.addStatements(input)).to.deep.equal([]);
          expect(sourceFile.getFullText()).to.equal("const f = () => 5;");
          expect(Node.isBlock(expression.getBody())).to.equal(false);
        }
      });

      it("should support subsequent statement additions and removals after conversion", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        expression.addStatements("console.log(1);");
        expression.addStatements("console.log(2);");
        expression.removeStatement(0);
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    console.log(1);\n    console.log(2);\n};");
      });

      for (
        const [text, badStatement] of [
          ["const f = () => 5;", "}; const evil = 1;"],
          ["() => 5", "} /*"],
          ["const f = () => 5;", "} + { a: 1"],
          ["() => 5", "if (true) {"],
          ["const f = () => 5;", "if (true) {"],
        ]
      ) {
        it(`should leave ${text} and held nodes unchanged when adding invalid statement '${badStatement}'`, () => {
          const { expression, sourceFile } = getInfoFromTextWithExpression(text);
          const body = expression.getBody();
          expect(() => expression.addStatements(badStatement)).to.throw();
          expect(sourceFile.getFullText()).to.equal(text);
          expect(expression.wasForgotten()).to.equal(false);
          expect(body.wasForgotten()).to.equal(false);
        });
      }
    });

    describe(nameof<ArrowFunction>("insertStatements"), () => {
      it("should insert before the implicit return at index 0", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const inserted = expression.insertStatements(0, "console.log(1);");
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    console.log(1);\n    return 5;\n};");
        expect(inserted.map(s => s.getText())).to.deep.equal(["console.log(1);"]);
        expect(expression.getStatements().map(s => s.getText())).to.deep.equal(["console.log(1);", "return 5;"]);
      });

      it("should insert after the implicit return at index 1", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const inserted = expression.insertStatements(1, "console.log(1);");
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    return 5;\n    console.log(1);\n};");
        expect(inserted.map(s => s.getText())).to.deep.equal(["console.log(1);"]);
      });

      it("should support negative index -1 to insert before the implicit return", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const inserted = expression.insertStatements(-1, "console.log(1);");
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    console.log(1);\n    return 5;\n};");
        expect(inserted.map(s => s.getText())).to.deep.equal(["console.log(1);"]);
      });

      it("should insert multiple statements at index 0", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => foo(1);");
        const inserted = expression.insertStatements(0, "const a = 1;\nconst b = 2;");
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    const a = 1;\n    const b = 2;\n    return foo(1);\n};");
        expect(inserted.map(s => s.getText())).to.deep.equal(["const a = 1;", "const b = 2;"]);
      });

      it("should match block behavior when writing a trailing newline at index 0", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const inserted = expression.insertStatements(0, writer => writer.writeLine("const a = 1;"));
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    const a = 1;\n\n    return 5;\n};");
        expect(inserted.map(s => s.getText())).to.deep.equal(["const a = 1;"]);
      });

      it("should insert comment statements", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const inserted = expression.insertStatements(0, "// comment");
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    // comment\n    return 5;\n};");
        expect(inserted.map(s => s.getText())).to.deep.equal(["// comment"]);
      });

      it("should throw and leave the arrow function unchanged for out-of-range indices", () => {
        for (const index of [2, -2]) {
          const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
          expect(() => expression.insertStatements(index, "console.log(1);")).to.throw();
          expect(sourceFile.getFullText()).to.equal("const f = () => 5;");
        }
      });

      it("should preserve indentation for multiline expressions and blank lines", () => {
        const startCode = [
          "function outer() {",
          "    const f = () => ({",
          "        a: 1,",
          "",
          "        b: 2,",
          "    });",
          "}",
        ].join("\n");
        const expectedCode = [
          "function outer() {",
          "    const f = () => {",
          "        const x = 1;",
          "        return ({",
          "            a: 1,",
          "",
          "            b: 2,",
          "        });",
          "    };",
          "}",
        ].join("\n");
        const { expression, sourceFile } = getInfoFromTextWithExpression(startCode);
        expression.insertStatements(0, "const x = 1;");
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      });

      it("should not over-indent a multiline expression starting on the next line", () => {
        const startCode = [
          "const f = () =>",
          "    ({",
          "        a: 1,",
          "    });",
        ].join("\n");
        const expectedCode = [
          "const f = () => {",
          "    const x = 1;",
          "    return ({",
          "        a: 1,",
          "    });",
          "};",
        ].join("\n");
        const { expression, sourceFile } = getInfoFromTextWithExpression(startCode);
        expression.insertStatements(0, "const x = 1;");
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      });

      it("should not indent interior lines of multiline template literals", () => {
        const startCode = "function outer() {\n    const f = () => `hello\nworld\n${(\n        1\n    )}`;\n}";
        const expectedCode =
          "function outer() {\n    const f = () => {\n        const x = 1;\n        return `hello\nworld\n${(\n            1\n        )}`;\n    };\n}";
        const { expression, sourceFile } = getInfoFromTextWithExpression(startCode);
        expression.insertStatements(0, "const x = 1;");
        expect(sourceFile.getFullText()).to.equal(expectedCode);
      });

      for (
        const [description, startCode, expectedCode] of [
          [
            "no-substitution template literal ending with closing backtick on a new line",
            "const f = () => `hello\n`;",
            "const f = () => {\n    const x = 1;\n    return `hello\n`;\n};",
          ],
          [
            "CRLF template literal ending with closing backtick on a new line",
            "const f = () => `hello\r\n`;",
            "const f = () => {\n    const x = 1;\n    return `hello\r\n`;\n};",
          ],
          [
            "template tail ending with closing backtick on a new line",
            "const f = () => `a${1}\n`;",
            "const f = () => {\n    const x = 1;\n    return `a${1}\n`;\n};",
          ],
          [
            "line-continued string literal ending with closing quote on a new line",
            "const f = () => \"hello\\\n\";",
            "const f = () => {\n    const x = 1;\n    return \"hello\\\n\";\n};",
          ],
          [
            "template literal followed by binary operator on closing line",
            "const f = () => `hello\n` + 1;",
            "const f = () => {\n    const x = 1;\n    return `hello\n` + 1;\n};",
          ],
          [
            "code continuation line after a closed template literal",
            "const f = () => `hello` +\n    1;",
            "const f = () => {\n    const x = 1;\n    return `hello` +\n        1;\n};",
          ],
          [
            "multiline expression inside template substitution",
            "const f = () => `${\n    1\n}`;",
            "const f = () => {\n    const x = 1;\n    return `${\n        1\n    }`;\n};",
          ],
        ]
      ) {
        it(`should preserve string value for ${description}`, () => {
          const { expression, sourceFile } = getInfoFromTextWithExpression(startCode);
          expression.insertStatements(0, "const x = 1;");
          expect(sourceFile.getFullText()).to.equal(expectedCode);
        });
      }

      it("should handle JSX concise arrow functions", () => {
        const { descendant, sourceFile } = getInfoFromTextWithDescendant<ArrowFunction>(
          "const Comp = () => (\n    <div>hello</div>\n);",
          SyntaxKind.ArrowFunction,
          { isJsx: true },
        );
        descendant.insertStatements(0, "const x = 1;");
        expect(sourceFile.getFullText()).to.equal(
          "const Comp = () => {\n    const x = 1;\n    return (\n        <div>hello</div>\n    );\n};",
        );
      });

      for (
        const [description, startCode, expectedCode] of [
          [
            "whitespace-only newline after =>",
            "const f = () =>\n    5;",
            "const f = () => {\n    const x = 1;\n    return 5;\n};",
          ],
          [
            "inline block comment with space",
            "const f = () => /* c */ 5;",
            "const f = () => /* c */ {\n    const x = 1;\n    return 5;\n};",
          ],
          [
            "inline block comment without space",
            "const f = () => /* c */5;",
            "const f = () => /* c */ {\n    const x = 1;\n    return 5;\n};",
          ],
          [
            "line comment before newline",
            "const f = () => // c\n    5;",
            "const f = () => // c\n{\n    const x = 1;\n    return 5;\n};",
          ],
          [
            "indented line comment before newline",
            "function outer() {\n    const f = () => // c\n        5;\n}",
            "function outer() {\n    const f = () => // c\n    {\n        const x = 1;\n        return 5;\n    };\n}",
          ],
          [
            "block comment on expression line",
            "const f = () =>\n    /* c */ 5;",
            "const f = () =>\n    /* c */ {\n        const x = 1;\n        return 5;\n    };",
          ],
          [
            "trailing comment after expression",
            "const f = () => 5 /* c */;",
            "const f = () => {\n    const x = 1;\n    return 5;\n} /* c */;",
          ],
          [
            "arrow function inside call expression",
            "foo(\n    () => 5\n);",
            "foo(\n    () => {\n        const x = 1;\n        return 5;\n    }\n);",
          ],
          [
            "arrow function with multiline parameters",
            "const f = (\n    a: number,\n) => a;",
            "const f = (\n    a: number,\n) => {\n    const x = 1;\n    return a;\n};",
          ],
        ]
      ) {
        it(`should handle ${description}`, () => {
          const { expression, sourceFile } = getInfoFromTextWithExpression(startCode);
          expression.insertStatements(0, "const x = 1;");
          expect(sourceFile.getFullText()).to.equal(expectedCode);
        });
      }

      it("should respect custom indentation and newline settings", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("foo(\n  () => (\n    {\n      a: 1,\n    }\n  )\n);");
        sourceFile.getProject().manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
        expression.insertStatements(0, "const x = 1;");
        expect(sourceFile.getFullText()).to.equal(
          "foo(\n  () => {\n    const x = 1;\n    return (\n      {\n        a: 1,\n      }\n    );\n  }\n);",
        );

        const tabInfo = getInfoFromTextWithExpression("function f() {\n\tconst fn = () => 5;\n}");
        tabInfo.sourceFile.getProject().manipulationSettings.set({ indentationText: IndentationText.Tab });
        tabInfo.expression.insertStatements(0, "const x = 1;");
        expect(tabInfo.sourceFile.getFullText()).to.equal("function f() {\n\tconst fn = () => {\n\t\tconst x = 1;\n\t\treturn 5;\n\t};\n}");

        const crlfInfo = getInfoFromTextWithExpression("const f = () => 5;\r\n");
        crlfInfo.sourceFile.getProject().manipulationSettings.set({ newLineKind: NewLineKind.CarriageReturnLineFeed });
        crlfInfo.expression.addStatements(writer => writer.writeLine("const x = 1;"));
        expect(crlfInfo.sourceFile.getFullText()).to.equal("const f = () => {\r\n    return 5;\r\n    const x = 1;\r\n};\r\n");
      });

      it("should preserve held arrow function and signature nodes across conversion", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = async <T>(x: T): T => x;");
        const typeParam = expression.getTypeParameters()[0];
        const param = expression.getParameters()[0];
        const paramName = param.getNameNode().asKindOrThrow(SyntaxKind.Identifier);
        const paramSyntaxList = param.getParentSyntaxListOrThrow();
        const returnType = expression.getReturnTypeNodeOrThrow();
        const eqToken = expression.getEqualsGreaterThan();
        const oldBody = expression.getBody();

        expression.insertStatements(0, "console.log(x);");

        expect(expression.wasForgotten()).to.equal(false);
        expect(typeParam.wasForgotten()).to.equal(false);
        expect(param.wasForgotten()).to.equal(false);
        expect(paramName.wasForgotten()).to.equal(false);
        expect(paramSyntaxList.wasForgotten()).to.equal(false);
        expect(returnType.wasForgotten()).to.equal(false);
        expect(eqToken.wasForgotten()).to.equal(false);
        expect(oldBody.wasForgotten()).to.equal(true);
        expect(expression.getTypeParameters()[0]).to.equal(typeParam);
        expect(expression.getParameters()[0]).to.equal(param);
        expect(param.getNameNode()).to.equal(paramName);
        expect(expression.getReturnTypeNode()).to.equal(returnType);
        expect(expression.getEqualsGreaterThan()).to.equal(eqToken);

        paramName.rename("item");
        expect(sourceFile.getFullText()).to.equal("const f = async <T>(item: T): T => {\n    console.log(item);\n    return item;\n};");
      });

      it("should preserve a held unparenthesized parameter and allow renaming it", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = x => x;");
        const param = expression.getParameters()[0];
        const paramName = param.getNameNode().asKindOrThrow(SyntaxKind.Identifier);
        expression.insertStatements(0, "console.log(x);");
        expect(expression.getParameters()[0]).to.equal(param);
        paramName.rename("item");
        expect(sourceFile.getFullText()).to.equal("const f = item => {\n    console.log(item);\n    return item;\n};");
      });
    });

    describe("structured statement insertion", () => {
      it("should add a variable statement after the implicit return", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const statement = expression.addVariableStatement({
          declarationKind: VariableDeclarationKind.Const,
          declarations: [{ name: "a", initializer: "1" }],
        });
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    return 5;\n\n    const a = 1;\n};");
        expect(statement.getText()).to.equal("const a = 1;");
      });

      it("should insert a variable statement before the implicit return", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const statement = expression.insertVariableStatement(0, {
          declarationKind: VariableDeclarationKind.Const,
          declarations: [{ name: "a", initializer: "1" }],
        });
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    const a = 1;\n\n    return 5;\n};");
        expect(statement.getText()).to.equal("const a = 1;");
      });

      it("should insert a function declaration before the implicit return", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        const func = expression.insertFunction(0, { name: "helper" });
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    function helper() {\n    }\n\n    return 5;\n};");
        expect(func.getName()).to.equal("helper");
      });

      it("should leave the arrow function unchanged when adding no structures or using an invalid index", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        expect(expression.addVariableStatements([])).to.deep.equal([]);
        expect(sourceFile.getFullText()).to.equal("const f = () => 5;");
        expect(() => expression.insertVariableStatement(2, { declarations: [{ name: "a" }] })).to.throw();
        expect(sourceFile.getFullText()).to.equal("const f = () => 5;");
      });
    });

    describe(nameof<ArrowFunction>("setBodyText"), () => {
      it("should convert a concise expression into a block with the new body text", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => 5;");
        expression.setBodyText("return 10;");
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    return 10;\n};");
      });

      it("should replace a class expression body instead of editing the class body", () => {
        const { expression, sourceFile } = getInfoFromTextWithExpression("const f = () => class { a = 1; };");
        expression.setBodyText("return 10;");
        expect(sourceFile.getFullText()).to.equal("const f = () => {\n    return 10;\n};");
      });

      it("should support setting empty body text and writer functions", () => {
        const emptyInfo = getInfoFromTextWithExpression("const f = () => 5;");
        emptyInfo.expression.setBodyText("");
        expect(emptyInfo.sourceFile.getFullText()).to.equal("const f = () => {\n};");

        const indentedInfo = getInfoFromTextWithExpression("foo(\n    () => 5\n);");
        indentedInfo.expression.setBodyText(writer => writer.writeLine("const a = 1;").write("return a;"));
        expect(indentedInfo.sourceFile.getFullText()).to.equal("foo(\n    () => {\n        const a = 1;\n        return a;\n    }\n);");
      });

      it("should leave the arrow function unchanged when setBodyText inserts invalid structure", () => {
        for (const badText of ["} /*", "if (true) {", "/* unclosed"]) {
          const { expression, sourceFile } = getInfoFromTextWithExpression("() => 5");
          const body = expression.getBody();
          expect(() => expression.setBodyText(badText)).to.throw();
          expect(sourceFile.getFullText()).to.equal("() => 5");
          expect(expression.wasForgotten()).to.equal(false);
          expect(body.wasForgotten()).to.equal(false);
        }
      });
    });

    describe("inspection and removal without a block", () => {
      for (
        const [text, expectedBodyText] of [
          ["const f = () => 5;", "5"],
          ["const f = () => foo(1);", "foo(1)"],
          ["const f = () => [1, 2];", "[1, 2]"],
          ["const f = () => class { a = 1; };", "class { a = 1; }"],
          ["const f = () => () => { return 1; };", "() => { return 1; }"],
          ["const f = () => function() { return 1; };", "function() { return 1; }"],
        ]
      ) {
        it(`should report no statements or child syntax list for ${text}`, () => {
          const { expression, sourceFile } = getInfoFromTextWithExpression(text);
          expect(expression.getStatements()).to.deep.equal([]);
          expect(expression.getStatementsWithComments()).to.deep.equal([]);
          expect(expression.getChildSyntaxList()).to.be.undefined;
          expect(expression.getBodyText()).to.equal(expectedBodyText);
          expect(() => expression.removeStatement(0)).to.throw();
          expect(() => expression.removeStatements([0, 1])).to.throw();
          expression.removeStatements([0, 0]);
          expect(sourceFile.getFullText()).to.equal(text);
        });
      }

      it("should get the full JSX expression from getBodyText on a concise JSX arrow function", () => {
        const { descendant } = getInfoFromTextWithDescendant<ArrowFunction>(
          "const Comp = () => <div>a</div>;",
          SyntaxKind.ArrowFunction,
          { isJsx: true },
        );
        expect(descendant.getBodyText()).to.equal("<div>a</div>");
      });
    });
  });
});
