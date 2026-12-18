import { nameof, NewLineKind, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { ClassDeclaration, FunctionDeclaration, JSDocableNode, Node, VariableStatement } from "../../../../compiler";
import { IndentationText } from "../../../../options";
import { JSDocableNodeStructure, JSDocStructure, OptionalKind } from "../../../../structures";
import { WriterFunction } from "../../../../types";
import { getInfoFromText, getInfoFromTextWithDescendant } from "../../testHelpers";

describe("JSDocableNode", () => {
  describe("VariableStatement", () => {
    const { sourceFile } = getInfoFromText("/** Text */\nvar docedComment;\n/** First */\n/** Second */var multiCommented;\nvar nonDocedComment;");
    const statements = sourceFile.getVariableStatements();
    const docedStatement = statements[0];
    const multiDocedStatement = statements[1];
    const nonDocedStatement = statements[2];

    describe(nameof<JSDocableNode>("getJsDocs"), () => {
      describe("documentationed node", () => {
        const nodes = docedStatement.getJsDocs();
        it("should have the right number of nodes", () => {
          expect(nodes.length).to.equal(1);
        });

        it("should have the right node", () => {
          expect(nodes[0].getText()).to.equal("/** Text */");
        });

        it("should have the right node kind", () => {
          expect(nodes[0].getKind()).to.equal(SyntaxKind.JSDoc);
        });
      });

      describe("multi documentationed node", () => {
        it("should have the right number of nodes", () => {
          expect(multiDocedStatement.getJsDocs().length).to.equal(2);
        });
      });

      describe("not documentationed node", () => {
        it("should not have any doc comment nodes", () => {
          expect(nonDocedStatement.getJsDocs().length).to.equal(0);
        });
      });
    });
  });

  describe("FunctionDeclaration", () => {
    const { firstChild } = getInfoFromText<FunctionDeclaration>("/**\n * Test.\n * @name - Test\n */\nfunction myFunction(name: string) {}");
    const doc = firstChild.getJsDocs()[0];

    it("should have the right node kind", () => {
      expect(doc.getKind()).to.equal(SyntaxKind.JSDoc);
    });
  });

  describe(nameof<JSDocableNode>("insertJsDocs"), () => {
    function doTest(
      startCode: string,
      insertIndex: number,
      structures: (OptionalKind<JSDocStructure> | string | WriterFunction)[],
      expectedCode: string,
      syntaxKind = SyntaxKind.FunctionDeclaration,
    ) {
      const { descendant, sourceFile } = getInfoFromTextWithDescendant(startCode, syntaxKind);
      const result = (descendant as any as JSDocableNode).insertJsDocs(insertIndex, structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert when none exist as single line", () => {
      doTest("function identifier() {}", 0, [{ description: "Description" }], "/** Description */\nfunction identifier() {}");
    });

    it("should insert when none exist as multi-line line when adding a newline at the start", () => {
      doTest("function identifier() {}", 0, [{ description: "\nDescription" }], "/**\n * Description\n */\nfunction identifier() {}");
    });

    it("should insert when none exist as multi-line line when adding a \\r\\n newline at the start", () => {
      doTest("function identifier() {}", 0, [{ description: "\r\nDescription" }], "/**\n * Description\n */\nfunction identifier() {}");
    });

    it("should insert when none exist as multi-line line when multiple lines", () => {
      doTest(
        "function identifier() {}",
        0,
        [{ description: "Description\nOther" }],
        "/**\n * Description\n * Other\n */\nfunction identifier() {}",
      );
    });

    it("should insert at start when indentation is different", () => {
      doTest(
        "namespace N {\n    /**\n     * Desc2\n     */\n    function identifier() {}\n}",
        0,
        [{ description: "\nDesc1" }],
        "namespace N {\n    /**\n     * Desc1\n     */\n    /**\n     * Desc2\n     */\n    function identifier() {}\n}",
      );
    });

    it("should insert multiple at end", () => {
      doTest(
        "/**\n * Desc1\n */\nfunction identifier() {}",
        1,
        [{ description: writer => writer.newLine().write("Desc2") }, "Desc3"],
        "/**\n * Desc1\n */\n/**\n * Desc2\n */\n/** Desc3 */\nfunction identifier() {}",
      );
    });

    it("should insert in the middle", () => {
      doTest(
        "/**\n * Desc1\n */\n/**\n * Desc3\n */\nfunction identifier() {}",
        1,
        [writer => writer.write("\nDesc2")],
        "/**\n * Desc1\n */\n/**\n * Desc2\n */\n/**\n * Desc3\n */\nfunction identifier() {}",
      );
    });

    it("should do nothing if empty array", () => {
      doTest("function identifier() {}", 0, [], "function identifier() {}");
    });

    it("should not have trailing whitespace when a line is blank", () => {
      doTest("function identifier() {}", 0, [{ description: "t\n\nu" }], "/**\n * t\n *\n * u\n */\nfunction identifier() {}");
    });

    describe("PropertyDeclaration", () => {
      it("should add a js doc to a property declaration", () => {
        doTest(
          "class C {\n    prop;\n}",
          0,
          [{ description: "\nTesting" }],
          "class C {\n    /**\n     * Testing\n     */\n    prop;\n}",
          SyntaxKind.PropertyDeclaration,
        );
      });
    });
  });

  describe(nameof<JSDocableNode>("insertJsDoc"), () => {
    function doTest(startCode: string, index: number, structure: OptionalKind<JSDocStructure>, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(startCode);
      const result = firstChild.insertJsDoc(index, structure);
      expect(result).to.be.instanceOf(Node);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should insert", () => {
      doTest(
        "/**\n * Desc2\n */\nfunction identifier() {}",
        0,
        { description: "Desc1" },
        "/** Desc1 */\n/**\n * Desc2\n */\nfunction identifier() {}",
      );
    });
  });

  describe(nameof<JSDocableNode>("addJsDocs"), () => {
    function doTest(startCode: string, structures: (OptionalKind<JSDocStructure> | string)[], expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(startCode);
      const result = firstChild.addJsDocs(structures);
      expect(result.length).to.equal(structures.length);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add multiple at end", () => {
      doTest(
        "/**\n * Desc1\n */\nfunction identifier() {}",
        [{ description: "Desc2" }, "\nDesc3"],
        "/**\n * Desc1\n */\n/** Desc2 */\n/**\n * Desc3\n */\nfunction identifier() {}",
      );
    });
  });

  describe(nameof<JSDocableNode>("addJsDoc"), () => {
    function doTest(startCode: string, structure: OptionalKind<JSDocStructure>, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>(startCode);
      const result = firstChild.addJsDoc(structure);
      expect(result).to.be.instanceOf(Node);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should add at the end", () => {
      doTest("/**\n * Desc1\n */\nfunction identifier() {}", { description: "\nDesc2" }, "/**\n * Desc1\n */\n/**\n * Desc2\n */\nfunction identifier() {}");
    });

    it("should indent a js doc and its inline member on separate lines without leaving trailing whitespace", () => {
      const { sourceFile } = getInfoFromText("interface I { value: string; }");
      sourceFile.getInterfaceOrThrow("I").getPropertyOrThrow("value").addJsDoc("Description");
      expect(sourceFile.getFullText()).to.equal("interface I {\n    /** Description */\n    value: string; }");
    });

    it("should handle an inline member with no space before it", () => {
      const { sourceFile } = getInfoFromText("interface I {value: string;}");
      sourceFile.getInterfaceOrThrow("I").getPropertyOrThrow("value").addJsDoc("Description");
      expect(sourceFile.getFullText()).to.equal("interface I {\n    /** Description */\n    value: string;}");
    });

    it("should use the configured newline and indentation for an inline member", () => {
      const { sourceFile, project } = getInfoFromText("interface I { value: string; }");
      project.manipulationSettings.set({
        newLineKind: NewLineKind.CarriageReturnLineFeed,
        indentationText: IndentationText.Tab,
      });
      sourceFile.getInterfaceOrThrow("I").getPropertyOrThrow("value").addJsDoc("Description");
      expect(sourceFile.getFullText()).to.equal("interface I {\r\n\t/** Description */\r\n\tvalue: string; }");
    });

    it("should indent a js doc within a nested inline type", () => {
      const { sourceFile } = getInfoFromText("interface I {\n    nested: { value: string }\n}");
      const node = sourceFile.getDescendantsOfKind(SyntaxKind.PropertySignature).pop()!;
      node.addJsDoc("Description");
      expect(sourceFile.getFullText()).to.equal("interface I {\n    nested: {\n        /** Description */\n        value: string }\n}");
    });

    it("should indent inline members inside already-indented non-list containers", () => {
      {
        const { sourceFile } = getInfoFromText("namespace N {\n    interface I { value: string; }\n}");
        sourceFile.getModuleOrThrow("N").getInterfaceOrThrow("I").getPropertyOrThrow("value").addJsDoc("Description");
        expect(sourceFile.getFullText()).to.equal("namespace N {\n    interface I {\n        /** Description */\n        value: string; }\n}");
      }
      {
        const { sourceFile } = getInfoFromText("namespace N {\n    class C { method() {} }\n}");
        sourceFile.getModuleOrThrow("N").getClassOrThrow("C").getMethodOrThrow("method").addJsDoc("Description");
        expect(sourceFile.getFullText()).to.equal("namespace N {\n    class C {\n        /** Description */\n        method() {} }\n}");
      }
      {
        const { sourceFile } = getInfoFromText("namespace N {\n    enum E { A, B }\n}");
        sourceFile.getModuleOrThrow("N").getEnumOrThrow("E").getMemberOrThrow("A").addJsDoc("Description");
        expect(sourceFile.getFullText()).to.equal("namespace N {\n    enum E {\n        /** Description */\n        A, B }\n}");
      }
      {
        const { sourceFile } = getInfoFromText("class C {\n    method() { const x = 1; }\n}");
        sourceFile.getClassOrThrow("C").getMethodOrThrow("method").getVariableStatements()[0].addJsDoc("Description");
        expect(sourceFile.getFullText()).to.equal("class C {\n    method() {\n        /** Description */\n        const x = 1; }\n}");
      }
      {
        const { sourceFile } = getInfoFromText("function f() {\n    const fn = () => 1;\n}");
        sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction).addJsDoc("Description");
        expect(sourceFile.getFullText()).to.equal("function f() {\n    const fn =\n        /** Description */\n        () => 1;\n}");
      }
    });

    it("should handle same-line siblings in multiline containers and at top level", () => {
      {
        const { sourceFile } = getInfoFromText("interface I {\n    first: string; value: number;\n}");
        sourceFile.getInterfaceOrThrow("I").getPropertyOrThrow("value").addJsDoc("Description");
        expect(sourceFile.getFullText()).to.equal("interface I {\n    first: string;\n    /** Description */\n    value: number;\n}");
      }
      {
        const { sourceFile } = getInfoFromText("class A {} class B {}");
        sourceFile.getClassOrThrow("B").addJsDoc("Description");
        expect(sourceFile.getFullText()).to.equal("class A {}\n/** Description */\nclass B {}");
      }
    });

    it("should check the insertion position when a node already has a js doc", () => {
      {
        const { sourceFile } = getInfoFromText("const fn = /** First */\n    () => 1;");
        const fn = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction);
        fn.addJsDoc("Second");
        expect(sourceFile.getFullText()).to.equal("const fn = /** First */\n    /** Second */\n    () => 1;");
        fn.insertJsDoc(0, "Zero");
        expect(sourceFile.getFullText()).to.equal("const fn =\n    /** Zero */\n    /** First */\n    /** Second */\n    () => 1;");
      }
      {
        const { sourceFile } = getInfoFromText("class C {\n    /** First */ method() {}\n}");
        const method = sourceFile.getClassOrThrow("C").getMethodOrThrow("method");
        method.addJsDoc("Second");
        expect(sourceFile.getFullText()).to.equal("class C {\n    /** First */\n    /** Second */\n    method() {}\n}");
      }
      {
        const { sourceFile } = getInfoFromText("class C {\n    /** First */ method() {}\n}");
        const method = sourceFile.getClassOrThrow("C").getMethodOrThrow("method");
        method.insertJsDoc(0, "Zero");
        expect(sourceFile.getFullText()).to.equal("class C {\n    /** Zero */\n    /** First */ method() {}\n}");
      }
    });

    it("should recognize js doc added to a 2-space nested inline type literal", () => {
      const { sourceFile, project } = getInfoFromText("interface Foo {\n  someLitral: { someString: string }\n}");
      project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
      const prop = sourceFile.getDescendantsOfKind(SyntaxKind.PropertySignature).pop()!;
      const doc = prop.addJsDoc("Description");
      expect(doc).to.be.instanceOf(Node);
      expect(prop.getJsDocs()).to.deep.equal([doc]);
      expect(prop.print()).to.contain("/** Description */");
      expect(sourceFile.getFullText()).to.equal("interface Foo {\n  someLitral: {\n    /** Description */\n    someString: string }\n}");
    });

    for (
      const { name, code, kind } of [
        { name: "inline type literal", code: "interface I { nested: { value: string } }", kind: SyntaxKind.PropertySignature },
        { name: "inline interface", code: "interface I { value: string; }", kind: SyntaxKind.PropertySignature },
        { name: "same-line member", code: "interface I { first: string; value: number; }", kind: SyntaxKind.PropertySignature },
        { name: "inline class method", code: "class C { method() {} }", kind: SyntaxKind.MethodDeclaration },
      ]
    ) {
      it(`should recognize the first js doc: ${name}`, () => {
        const { sourceFile } = getInfoFromText(code);
        const node = sourceFile.getDescendantsOfKind(kind).pop()! as Node & JSDocableNode;
        const doc = node.addJsDoc("Description");

        expect(doc).to.be.instanceOf(Node);
        expect(node.getJsDocs()).to.deep.equal([doc]);
        expect(node.print()).to.contain("/** Description */");

        const secondDoc = node.addJsDoc("Second");
        expect(node.getJsDocs()).to.deep.equal([doc, secondDoc]);
      });
    }
  });

  describe(nameof<ClassDeclaration>("set"), () => {
    function doTest(startingCode: string, structure: JSDocableNodeStructure, expectedCode: string) {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>(startingCode);
      firstChild.set(structure);
      expect(sourceFile.getFullText()).to.equal(expectedCode);
    }

    it("should modify when setting", () => {
      doTest("class Identifier {}", { docs: [{ description: "Desc1" }, "\nDesc2"] }, "/** Desc1 */\n/**\n * Desc2\n */\nclass Identifier {}");
    });

    it("should not modify anything if the structure doesn't specify a value", () => {
      doTest("/** Test */\nclass Identifier {}", {}, "/** Test */\nclass Identifier {}");
    });

    it("should replace existing", () => {
      doTest("/** Test */\nclass Identifier {}", { docs: [{ description: "New" }] }, "/** New */\nclass Identifier {}");
    });

    it("should remove existing when structure specifies a value", () => {
      doTest("/** Test */\nclass Identifier {}", { docs: [] }, "class Identifier {}");
    });
  });

  describe(nameof<ClassDeclaration>("getStructure"), () => {
    function doTest(startingCode: string, docTexts: string[]) {
      const { firstChild } = getInfoFromText<ClassDeclaration>(startingCode);
      expect((firstChild.getStructure().docs! as JSDocStructure[]).map(d => d.description)).to.deep.equal(docTexts);
    }

    it("should return empty array when doesn't have one", () => {
      doTest("class Identifier {}", []);
    });

    it("should get the js docs when they exist", () => {
      // js docs that are multi-line, but a single line will have a newline at the start
      doTest("/** Test *//**\n * Test2\n */class Identifier {}", ["Test", "\nTest2"]);
    });
  });

  describe("supported JSDocable node kinds", () => {
    const cases: { name: string; docCode: string; bareCode: string; kind: SyntaxKind; pickLast?: boolean }[] = [
      {
        name: "PropertyAssignment",
        docCode: "const o = {\n    /** Doc */\n    a: 1,\n};",
        bareCode: "const o = { a: 1 };",
        kind: SyntaxKind.PropertyAssignment,
      },
      {
        name: "ShorthandPropertyAssignment",
        docCode: "const o = {\n    /** Doc */\n    a,\n};",
        bareCode: "const o = { a };",
        kind: SyntaxKind.ShorthandPropertyAssignment,
      },
      {
        name: "SpreadAssignment",
        docCode: "const o = {\n    /** Doc */\n    ...a,\n};",
        bareCode: "const o = { ...a };",
        kind: SyntaxKind.SpreadAssignment,
      },
      {
        name: "ImportDeclaration",
        docCode: "/** Doc */\nimport { a } from 'b';",
        bareCode: "import { a } from 'b';",
        kind: SyntaxKind.ImportDeclaration,
      },
      {
        name: "ExportDeclaration",
        docCode: "/** Doc */\nexport { a } from 'b';",
        bareCode: "export { a } from 'b';",
        kind: SyntaxKind.ExportDeclaration,
      },
      {
        name: "ExportSpecifier",
        docCode: "export {\n    /** Doc */\n    a,\n};",
        bareCode: "export { a, b };",
        kind: SyntaxKind.ExportSpecifier,
      },
      {
        name: "ParameterDeclaration",
        docCode: "function f(\n    /** Doc */\n    a: number,\n) {}",
        bareCode: "function f(a: number) {}",
        kind: SyntaxKind.Parameter,
      },
      {
        name: "VariableDeclaration",
        docCode: "const a = 1,\n    /** Doc */\n    b = 2;",
        bareCode: "const a = 1, b = 2;",
        kind: SyntaxKind.VariableDeclaration,
        pickLast: true,
      },
      {
        name: "Block",
        docCode: "{\n    /** Doc */\n    { const x = 1; }\n}",
        bareCode: "{ { const x = 1; } }",
        kind: SyntaxKind.Block,
        pickLast: true,
      },
      {
        name: "BreakStatement",
        docCode: "while (true) {\n    /** Doc */\n    break;\n}",
        bareCode: "while (true) { break; }",
        kind: SyntaxKind.BreakStatement,
      },
      {
        name: "ContinueStatement",
        docCode: "while (true) {\n    /** Doc */\n    continue;\n}",
        bareCode: "while (true) { continue; }",
        kind: SyntaxKind.ContinueStatement,
      },
      {
        name: "DebuggerStatement",
        docCode: "/** Doc */\ndebugger;",
        bareCode: "debugger;",
        kind: SyntaxKind.DebuggerStatement,
      },
      {
        name: "DoStatement",
        docCode: "/** Doc */\ndo {} while (false);",
        bareCode: "do {} while (false);",
        kind: SyntaxKind.DoStatement,
      },
      {
        name: "EmptyStatement",
        docCode: "/** Doc */\n;",
        bareCode: ";",
        kind: SyntaxKind.EmptyStatement,
      },
      {
        name: "ForInStatement",
        docCode: "/** Doc */\nfor (const k in o) {}",
        bareCode: "for (const k in o) {}",
        kind: SyntaxKind.ForInStatement,
      },
      {
        name: "ForOfStatement",
        docCode: "/** Doc */\nfor (const k of o) {}",
        bareCode: "for (const k of o) {}",
        kind: SyntaxKind.ForOfStatement,
      },
      {
        name: "ForStatement",
        docCode: "/** Doc */\nfor (;;) {}",
        bareCode: "for (;;) {}",
        kind: SyntaxKind.ForStatement,
      },
      {
        name: "IfStatement",
        docCode: "/** Doc */\nif (true) {}",
        bareCode: "if (true) {}",
        kind: SyntaxKind.IfStatement,
      },
      {
        name: "ReturnStatement",
        docCode: "function f() {\n    /** Doc */\n    return 1;\n}",
        bareCode: "function f() { return 1; }",
        kind: SyntaxKind.ReturnStatement,
      },
      {
        name: "SwitchStatement",
        docCode: "/** Doc */\nswitch (x) {}",
        bareCode: "switch (x) {}",
        kind: SyntaxKind.SwitchStatement,
      },
      {
        name: "ThrowStatement",
        docCode: "/** Doc */\nthrow new Error();",
        bareCode: "throw new Error();",
        kind: SyntaxKind.ThrowStatement,
      },
      {
        name: "TryStatement",
        docCode: "/** Doc */\ntry {} catch {}",
        bareCode: "try {} catch {}",
        kind: SyntaxKind.TryStatement,
      },
      {
        name: "WhileStatement",
        docCode: "/** Doc */\nwhile (true) {}",
        bareCode: "while (true) {}",
        kind: SyntaxKind.WhileStatement,
      },
      {
        name: "WithStatement",
        docCode: "/** Doc */\nwith (x) {}",
        bareCode: "with (x) {}",
        kind: SyntaxKind.WithStatement,
      },
      {
        name: "ParenthesizedExpression",
        docCode: "const x = /** Doc */ (1);",
        bareCode: "const x = (1);",
        kind: SyntaxKind.ParenthesizedExpression,
      },
      {
        name: "FunctionTypeNode",
        docCode: "type T =\n    /** Doc */\n    () => void;",
        bareCode: "type T = () => void;",
        kind: SyntaxKind.FunctionType,
      },
      {
        name: "ConstructorTypeNode",
        docCode: "type T =\n    /** Doc */\n    new () => void;",
        bareCode: "type T = new () => void;",
        kind: SyntaxKind.ConstructorType,
      },
    ];

    for (const { name, docCode, bareCode, kind, pickLast } of cases) {
      it(`should support Node.isJSDocable, getJsDocs, and addJsDoc for ${name}`, () => {
        {
          const { sourceFile } = getInfoFromText(docCode);
          const descendants = sourceFile.getDescendantsOfKind(kind);
          const node = pickLast ? descendants[descendants.length - 1] : descendants[0];
          expect(Node.isJSDocable(node)).to.be.true;
          if (Node.isJSDocable(node)) {
            const docs = node.getJsDocs();
            expect(docs.length).to.equal(1);
            expect(docs[0].getDescription()).to.equal("Doc");
          }
        }
        {
          const { sourceFile } = getInfoFromText(bareCode);
          const descendants = sourceFile.getDescendantsOfKind(kind);
          const node = pickLast ? descendants[descendants.length - 1] : descendants[0];
          expect(Node.isJSDocable(node)).to.be.true;
          if (Node.isJSDocable(node)) {
            expect(node.getJsDocs()).to.deep.equal([]);
            const doc = node.addJsDoc("Description");
            expect(doc).to.be.instanceOf(Node);
            expect(node.getJsDocs()).to.deep.equal([doc]);
            const secondDoc = node.addJsDoc("Second");
            expect(node.getJsDocs()).to.deep.equal([doc, secondDoc]);
          }
        }
      });
    }

    it("should format inline property assignments when adding js docs", () => {
      const { sourceFile } = getInfoFromText("const o = { a: 1, b: 2 };");
      const props = sourceFile.getDescendantsOfKind(SyntaxKind.PropertyAssignment);
      props[1].addJsDoc("Second");
      expect(sourceFile.getFullText()).to.equal("const o = { a: 1,\n    /** Second */\n    b: 2 };");
      props[0].addJsDoc("First");
      expect(sourceFile.getFullText()).to.equal("const o = {\n    /** First */\n    a: 1,\n    /** Second */\n    b: 2 };");
    });

    it("should handle variable declarations in catch clauses and for-of loops", () => {
      {
        const { sourceFile } = getInfoFromText("try {} catch (e) {}");
        const varDecl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
        const doc = varDecl.addJsDoc("Error");
        expect(varDecl.getJsDocs()).to.deep.equal([doc]);
      }
      {
        const { sourceFile } = getInfoFromText("for (const item of items) {}");
        const varDecl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.VariableDeclaration);
        const doc = varDecl.addJsDoc("Item");
        expect(varDecl.getJsDocs()).to.deep.equal([doc]);
      }
    });

    it("should return false from Node.isJSDocable for non-JSDocable nodes", () => {
      const { sourceFile } = getInfoFromText("import { a } from 'b'; const { c } = obj; function f<T>() { const x = a + c; switch (x) { default: break; } }");
      expect(Node.isJSDocable(undefined)).to.be.false;
      expect(Node.isJSDocable(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportSpecifier))).to.be.false;
      expect(Node.isJSDocable(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BindingElement))).to.be.false;
      expect(Node.isJSDocable(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypeParameter))).to.be.false;
      expect(Node.isJSDocable(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BinaryExpression))).to.be.false;
      expect(Node.isJSDocable(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.Identifier))).to.be.false;
      expect(Node.isJSDocable(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.DefaultClause))).to.be.false;
    });
  });
});
