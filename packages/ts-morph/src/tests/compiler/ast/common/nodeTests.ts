import { errors, nameof, NewLineKind, SymbolFlags, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact, IsNullable } from "conditional-type-checks";
import { CodeBlockWriter } from "../../../../codeBlockWriter";
import {
  CallExpression,
  ClassDeclaration,
  ClassElement,
  EnumDeclaration,
  Expression,
  ExpressionStatement,
  ForEachDescendantTraversalControl,
  ForInStatement,
  FormatCodeSettings,
  ForOfStatement,
  ForStatement,
  FunctionDeclaration,
  Identifier,
  InterfaceDeclaration,
  JsxOpeningElement,
  JsxSelfClosingElement,
  NamespaceExportDeclaration,
  Node,
  NodeParentType,
  NodeTransformerFactory,
  NumericLiteral,
  PropertyAccessExpression,
  PropertySignature,
  SourceFile,
  Statement,
  StringLiteral,
  TemplateLiteralTypeNode,
  TemplateLiteralTypeSpan,
  TransformRemoveResult,
  TransformTraversalControl,
  TreeOrder,
  TypeElement,
  TypeNode,
  TypeParameterDeclaration,
  VariableStatement,
} from "../../../../compiler";
import { ExtendedParser } from "../../../../compiler/ast/utils";
import { TreeOrder as MainTreeOrder } from "../../../../main";
import { IndentationText } from "../../../../options";
import { Project } from "../../../../Project";
import { WriterFunction } from "../../../../types";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromText } from "../../testHelpers";

const { hasParsedTokens } = ExtendedParser;

describe("Node", () => {
  describe("constructor", () => {
    it("should throw if constructing a node outside the library", () => {
      const ctor = Node as any;
      expect(() => new ctor()).to.throw(errors.InvalidOperationError);
    });

    it("should throw if constructing a node outside the library with other arguments", () => {
      const ctor = Node as any;
      expect(() => new ctor(1, 2, 3)).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Node>("compilerNode"), () => {
    it("should get the underlying compiler node", () => {
      const { sourceFile } = getInfoFromText("enum MyEnum {}\n");
      // just compare that the texts are the same
      expect(sourceFile.getFullText()).to.equal(sourceFile.compilerNode.getFullText());
    });

    it("should throw an error when using a removed node", () => {
      const { firstChild } = getInfoFromText<EnumDeclaration>("enum MyEnum { member }");
      const member = firstChild.getMembers()[0];
      member.remove();
      expect(() => member.compilerNode).to.throw(errors.InvalidOperationError, getExpectedForgottenMessage("member"));
    });

    it("should throw an error when using a removed node and trim the message's node text when it's sufficiently long", () => {
      const trimLength = 100;
      const nodeText = getTestNodeText();
      const { firstChild } = getInfoFromText<EnumDeclaration>(nodeText);
      firstChild.remove();
      expect(() => firstChild.compilerNode).to.throw(errors.InvalidOperationError, getExpectedForgottenMessage(nodeText.substr(0, trimLength) + "..."));

      function getTestNodeText() {
        let result = "enum MyEnum { ";
        while (result.length < trimLength)
          result += `member, `;
        result += "}";
        return result;
      }
    });
  });

  describe(nameof<Node>("getKind"), () => {
    it("should return the syntax kind", () => {
      const { firstChild } = getInfoFromText("enum MyEnum {}");
      expect(firstChild.getKind()).to.equal(SyntaxKind.EnumDeclaration);
    });
  });

  describe(nameof<Node>("getKindName"), () => {
    it("should return the syntax kind name", () => {
      const { firstChild } = getInfoFromText("enum MyEnum {}");
      expect(firstChild.getKindName()).to.equal("EnumDeclaration");
    });
  });

  describe(nameof<Node>("containsRange"), () => {
    const { firstChild } = getInfoFromText("enum MyEnum {}");
    it("should contain the range when equal to the pos and end", () => {
      expect(firstChild.containsRange(firstChild.getPos(), firstChild.getEnd())).to.be.true;
    });

    it("should contain the range when inside", () => {
      expect(firstChild.containsRange(firstChild.getPos() + 1, firstChild.getEnd() - 1)).to.be.true;
    });

    it("should not contain the range when the position is outside", () => {
      expect(firstChild.containsRange(firstChild.getPos() - 1, firstChild.getEnd())).to.be.false;
    });

    it("should not contain the range when the end is outside", () => {
      expect(firstChild.containsRange(firstChild.getPos(), firstChild.getEnd() + 1)).to.be.false;
    });
  });

  describe(nameof<Node>("isInStringAtPos"), () => {
    function doTest(text: string, isInStringAtPos: boolean[]) {
      expect(text.length + 1).to.equal(isInStringAtPos.length);
      const { sourceFile } = getInfoFromText(text);
      for (let i = 0; i < isInStringAtPos.length; i++)
        expect(sourceFile.isInStringAtPos(i)).to.equal(isInStringAtPos[i], `should be equal at index ${i}`);
    }

    it("should be within a double quote string when it is", () => {
      doTest(`"t"`, [false, true, false, false]);
    });

    it("should be within a single quote string when it is", () => {
      doTest(`'t'`, [false, true, false, false]);
    });

    it("should be within a mix of double and single quotes when it is", () => {
      doTest(`"t";'t'`, [false, true, false, false, false, true, false, false]);
    });

    it("should be within a tagged template string when it is", () => {
      doTest("`t${v}" + "t${u}t`", [
        false,
        true,
        true,
        false,
        false,
        false,
        true,
        true,
        false,
        false,
        false,
        true,
        false,
        false,
      ]);
    });

    it("should throw when specifying a pos less than 0", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.isInStringAtPos(-1)).to.throw();
    });

    it("should throw when specifying a pos greater than the length of the file", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.isInStringAtPos(1)).to.throw();
    });

    it("should clear the list of cached nodes after manipulating", () => {
      const { sourceFile } = getInfoFromText(`"t"`);
      expect(sourceFile.isInStringAtPos(3)).to.be.false;
      sourceFile.replaceText([1, 1], "new text");
      expect(sourceFile.isInStringAtPos(3)).to.be.true;
    });
  });

  describe(nameof<Node>("getText"), () => {
    it("should get without jsdoc text when not specifying to", () => {
      const { firstChild } = getInfoFromText("/**\n * Testing\n */\nclass MyClass {}");
      const expectedText = "class MyClass {}";
      expect(firstChild.getText()).to.equal(expectedText);
      expect(firstChild.getText({ includeJsDocComments: false })).to.equal(expectedText);
      expect(firstChild.getText({})).to.equal(expectedText);
    });

    it("should get with jsdoc text when specifying to", () => {
      const classCode = "/**\n * Testing\n */\nclass MyClass {}";
      const { firstChild } = getInfoFromText(classCode);
      expect(firstChild.getText(true)).to.equal(classCode);
      expect(firstChild.getText({ includeJsDocComments: true })).to.equal(classCode);
    });

    it("should get with jsdoc text when there are multiple", () => {
      const classCode = "/** Multiple */\n/**\n * Testing\n */\nclass MyClass {}";
      const { firstChild } = getInfoFromText(classCode);
      expect(firstChild.getText(true)).to.equal(classCode);
      expect(firstChild.getText({ includeJsDocComments: true })).to.equal(classCode);
    });

    it("should get with leading indentation when trimLeadingIndentation not specified or false", () => {
      const classCode = "class T {\n    /** Test */\n    method() {\n    }\n}";
      const { firstChild } = getInfoFromText<ClassDeclaration>(classCode);
      const method = firstChild.getMethodOrThrow("method");
      const expectedCode = "method() {\n    }";
      expect(method.getText({})).to.equal(expectedCode);
      expect(method.getText({ trimLeadingIndentation: false })).to.equal(expectedCode);
      expect(method.getText({ includeJsDocComments: true })).to.equal("/** Test */\n    " + expectedCode);
    });

    it("should get without leading indentation when trimLeadingIndentation specified", () => {
      const classCode = "class T {\n    /** Test */\n    method() {\n    }\n}";
      const { firstChild } = getInfoFromText<ClassDeclaration>(classCode);
      const method = firstChild.getMethodOrThrow("method");
      const expectedCode = "method() {\n}";
      expect(method.getText({ trimLeadingIndentation: true })).to.equal(expectedCode);
      expect(method.getText({ trimLeadingIndentation: true, includeJsDocComments: true })).to.equal("/** Test */\n" + expectedCode);
    });
  });

  describe(nameof<Node>("_hasWrappedChildren"), () => {
    it("should have wrapped children after calling getChildren()", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/test.ts", "class C { prop: string; }");
      expect(sourceFile._hasWrappedChildren()).to.be.false;
      sourceFile.getChildren();
      expect(sourceFile._hasWrappedChildren()).to.be.true;
      sourceFile.forgetDescendants();
      expect(sourceFile._hasWrappedChildren()).to.be.false;
    });

    it("should have wrapped children after calling forEachChild()", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("/test.ts", "class C { prop: string; }");
      sourceFile.forEachChild(_ => {});
      expect(sourceFile._hasWrappedChildren()).to.be.true;
      sourceFile.forgetDescendants();
      expect(sourceFile._hasWrappedChildren()).to.be.false;
    });
  });

  describe(nameof<Node>("getParentSyntaxList"), () => {
    it("should return undefined for an end of file token", () => {
      const { sourceFile } = getInfoFromText("class C {}");
      const endOfFileToken = sourceFile.getFirstChildByKindOrThrow(SyntaxKind.EndOfFile);
      expect(endOfFileToken.getParentSyntaxList()).to.be.undefined;
    });
  });

  describe(nameof<Node>("_getParentSyntaxListIfWrapped"), () => {
    it("should return undefined when not wrapped", () => {
      const { firstChild } = getInfoFromText("class C {}");
      expect(firstChild._getParentSyntaxListIfWrapped()).to.be.undefined;
    });

    it("should return the syntax list when wrapped", () => {
      const { firstChild } = getInfoFromText("class C {}");
      const syntaxList = firstChild.getParentSyntaxListOrThrow();
      expect(firstChild._getParentSyntaxListIfWrapped()).to.equal(syntaxList);
    });
  });

  describe(nameof<Node>("getFirstChildIfKind"), () => {
    const { firstChild } = getInfoFromText("enum MyEnum {}");

    it("should return the first node if its the specified syntax kind", () => {
      expect(firstChild.getFirstChildIfKind(SyntaxKind.EnumKeyword)!.getText()).to.equal("enum");
    });

    it("should return undefined when the specified syntax kind isn't the first child", () => {
      expect(firstChild.getFirstChildIfKind(SyntaxKind.AbstractKeyword)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getFirstChildIfKindOrThrow"), () => {
    const { firstChild } = getInfoFromText("enum MyEnum {}");

    it("should return the first node if its the specified syntax kind", () => {
      expect(firstChild.getFirstChildIfKindOrThrow(SyntaxKind.EnumKeyword).getText()).to.equal("enum");
    });

    it("should return undefined when the specified syntax kind isn't the first child", () => {
      expect(() => firstChild.getFirstChildIfKindOrThrow(SyntaxKind.AbstractKeyword)).to.throw();
    });
  });

  describe(nameof<Node>("getFirstChildByKind"), () => {
    const { sourceFile, firstChild } = getInfoFromText("enum MyEnum {}");

    it("should return the first node of the specified syntax kind for a token", () => {
      expect(firstChild.getFirstChildByKind(SyntaxKind.OpenBraceToken)!.getText()).to.equal("{");
    });

    it("should return the first node of the specified syntax kind for a parsed node", () => {
      expect(sourceFile.getFirstChildByKind(SyntaxKind.EnumDeclaration)!.getText()).to.equal("enum MyEnum {}");
    });

    it("should return undefined when the specified syntax kind doesn't exist", () => {
      expect(sourceFile.getFirstChildByKind(SyntaxKind.ClassDeclaration)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getChildSyntaxList"), () => {
    it("should get class members rather than type parameters", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("class C<T> { value: T; }");
      expect(firstChild.getChildSyntaxList()!.getChildren()).to.deep.equal(firstChild.getMembers());
    });

    it("should get function statements rather than parameters", () => {
      const { firstChild } = getInfoFromText<FunctionDeclaration>("function f(value: string) { return value; }");
      expect(firstChild.getChildSyntaxList()!.getChildren()).to.deep.equal(firstChild.getStatements());
    });

    it("should return undefined for a node without a syntax list", () => {
      const { firstChild } = getInfoFromText<FunctionDeclaration>("declare function f(value: string): void;");
      expect(firstChild.getChildSyntaxList()).to.be.undefined;
    });
  });

  describe(nameof<Node>("getChildSyntaxListOrThrow"), () => {
    it("should throw for a node without a child syntax list", () => {
      const { firstChild } = getInfoFromText<FunctionDeclaration>("declare function f(): void;");
      expect(() => firstChild.getChildSyntaxListOrThrow()).to.throw("A child syntax list was expected.");
    });
  });

  describe(nameof<Node>("getChildAtPos"), () => {
    const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>("function myFunction() { const v = 5; }");
    const syntaxList = sourceFile.getChildSyntaxList()!;
    const variableStatement = firstChild.getVariableStatements()[0];

    it("should return undefined when providing a value less than the node pos", () => {
      expect(syntaxList.getChildAtPos(sourceFile.getPos() - 1)).to.be.undefined;
    });

    it("should return undefined when providing a value equal to the end", () => {
      expect(syntaxList.getChildAtPos(sourceFile.getEnd())).to.be.undefined;
    });

    it("should return the child at the specified position", () => {
      expect(syntaxList.getChildAtPos(1)!.getKind()).to.equal(SyntaxKind.FunctionDeclaration);
    });

    it("should return only a child and not a descendant", () => {
      expect(syntaxList.getChildAtPos(variableStatement.getPos())!.getKind()).to.equal(SyntaxKind.FunctionDeclaration);
    });
  });

  describe(nameof<Node>("getChildAtIndex"), () => {
    const { sourceFile } = getInfoFromText("class Class { } interface Interface {}");
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    it("should throw when specifying a negative index", () => {
      expect(() => syntaxList.getChildAtIndex(-1)).to.throw();
    });

    it("should throw when specifying an index too high", () => {
      expect(() => syntaxList.getChildAtIndex(2)).to.throw();
    });

    it("should get the first child", () => {
      expect(syntaxList.getChildAtIndex(0).getKind()).to.equal(SyntaxKind.ClassDeclaration);
    });

    it("should get the last child", () => {
      expect(syntaxList.getChildAtIndex(1).getKind()).to.equal(SyntaxKind.InterfaceDeclaration);
    });
  });

  describe(nameof<Node>("getChildAtIndexIfKind"), () => {
    const { sourceFile } = getInfoFromText("class Class { }");
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    it("should get the child at the specified index when the kind", () => {
      expect(syntaxList.getChildAtIndexIfKind(0, SyntaxKind.ClassDeclaration)!.getKind()).to.equal(SyntaxKind.ClassDeclaration);
    });

    it("should be undefined when specifying the wrong kind", () => {
      expect(syntaxList.getChildAtIndexIfKind(0, SyntaxKind.InterfaceDeclaration)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getChildAtIndexIfKindOrThrow"), () => {
    const { sourceFile } = getInfoFromText("class Class { }");
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    it("should get the child at the specified index when the kind", () => {
      expect(syntaxList.getChildAtIndexIfKindOrThrow(0, SyntaxKind.ClassDeclaration).getKind()).to.equal(SyntaxKind.ClassDeclaration);
    });

    it("should be undefined when specifying the wrong kind", () => {
      expect(() => syntaxList.getChildAtIndexIfKindOrThrow(0, SyntaxKind.InterfaceDeclaration)).to.throw();
    });
  });

  describe(nameof<Node>("getDescendantAtPos"), () => {
    const { firstChild, sourceFile } = getInfoFromText<FunctionDeclaration>("function myFunction() { const v = 5; }");
    const variableStatement = firstChild.getVariableStatements()[0];

    it("should return undefined when providing a value less than the pos", () => {
      expect(sourceFile.getDescendantAtPos(sourceFile.getPos() - 1)).to.be.undefined;
    });

    it("should return undefined when providing a value equal to the end", () => {
      expect(sourceFile.getDescendantAtPos(sourceFile.getEnd())).to.be.undefined;
    });

    it("should return the descendant at the specified position", () => {
      expect(sourceFile.getDescendantAtPos(1)!.getKind()).to.equal(SyntaxKind.FunctionKeyword);
    });

    it("should return a very descendant descendant", () => {
      expect(sourceFile.getDescendantAtPos(variableStatement.getPos())!.getKind()).to.equal(SyntaxKind.ConstKeyword);
    });

    it("should return a the node at the specified pos when specifying a space", () => {
      expect(sourceFile.getDescendantAtPos(variableStatement.getPos() - 1)!.getKind()).to.equal(SyntaxKind.OpenBraceToken);
    });

    it("should find descendants accurately in large containers with comments and jsdocs", () => {
      const lines: string[] = [];
      for (let i = 0; i < 20; i++) {
        if (i % 5 === 0)
          lines.push(`  // comment ${i}`);
        if (i % 4 === 0)
          lines.push(`  /** doc ${i} */`);
        lines.push(`  const v${i} = ${i};`);
      }
      const text = lines.join("\n");
      const { sourceFile: sf } = getInfoFromText(text);
      const commentPos = text.indexOf("// comment 5");
      expect(sf.getDescendantAtPos(commentPos)?.getText()).to.equal("// comment 5");
      // whitespace preceding a comment still resolves to the following statement
      expect(sf.getDescendantAtPos(commentPos - 1)?.getKind()).to.equal(SyntaxKind.ConstKeyword);
      const jsDocPos = text.indexOf("/** doc 8 */");
      expect(sf.getDescendantAtPos(jsDocPos)?.getKind()).to.equal(SyntaxKind.JSDocText);
      expect(sf.getDescendantAtPos(jsDocPos)?.getParent()?.getKind()).to.equal(SyntaxKind.JSDoc);
      expect(sf.getDescendantAtPos(jsDocPos - 1)?.getKind()).to.equal(SyntaxKind.ConstKeyword);
      const v17Pos = text.indexOf("v17");
      expect(sf.getDescendantAtPos(v17Pos)?.getText()).to.equal("v17");
      expect(sf.getDescendantAtStartWithWidth(v17Pos, 3)?.getText()).to.equal("v17");
    });
  });

  describe(nameof<Node>("getDescendantStatements"), () => {
    function doTest(text: string, expectedStatements: string[], order?: TreeOrder) {
      const { sourceFile } = getInfoFromText(text);
      const statements = order == null ? sourceFile.getDescendantStatements() : sourceFile.getDescendantStatements(order);
      expect(statements.map(s => s.getText())).to.deep.equal(expectedStatements);
    }

    const nestedText = `//1
/*2*/
const a = () => {
    const b = "";
};
const c = 5;
function d() {
    function e() {
        //3
        const f = "";
    }
}
class MyClass {
    prop = () => console.log("here");
}
`;

    const expectedPreOrder = [
      `const a = () => {\n    const b = "";\n};`,
      `const b = "";`,
      `const c = 5;`,
      `function d() {\n    function e() {\n        //3\n        const f = "";\n    }\n}`,
      `function e() {\n        //3\n        const f = "";\n    }`,
      `const f = "";`,
      `class MyClass {\n    prop = () => console.log("here");\n}`,
      `console.log("here")`,
    ];

    it("should get the descendant statements not including comment nodes", () => {
      doTest(nestedText, expectedPreOrder);
    });

    it("should support TreeOrder.Pre explicitly", () => {
      doTest(nestedText, expectedPreOrder, TreeOrder.Pre);
    });

    it("should get descendant statements in post-order when TreeOrder.Post is passed", () => {
      doTest(
        nestedText,
        [
          `const b = "";`,
          `const a = () => {\n    const b = "";\n};`,
          `const c = 5;`,
          `const f = "";`,
          `function e() {\n        //3\n        const f = "";\n    }`,
          `function d() {\n    function e() {\n        //3\n        const f = "";\n    }\n}`,
          `console.log("here")`,
          `class MyClass {\n    prop = () => console.log("here");\n}`,
        ],
        TreeOrder.Post,
      );
    });

    it("should get nested control-flow and namespace statements in post-order", () => {
      doTest(
        `if (a) {
    if (b) {
        c();
    }
} else {
    d();
}
try {
    e();
} catch {
    f();
} finally {
    g();
}
switch (x) {
    case 1:
        h();
        break;
    default:
        i();
}
namespace N {
    const j = 1;
}
`,
        [
          `c();`,
          `if (b) {\n        c();\n    }`,
          `d();`,
          `if (a) {\n    if (b) {\n        c();\n    }\n} else {\n    d();\n}`,
          `e();`,
          `f();`,
          `g();`,
          `try {\n    e();\n} catch {\n    f();\n} finally {\n    g();\n}`,
          `h();`,
          `break;`,
          `i();`,
          `switch (x) {\n    case 1:\n        h();\n        break;\n    default:\n        i();\n}`,
          `const j = 1;`,
          `namespace N {\n    const j = 1;\n}`,
        ],
        TreeOrder.Post,
      );
    });

    it("should get nested expression-bodied arrows, nested statements in expression bodies, and arrow parameter initializers in both orders", () => {
      const nestedArrows = `const f = () => () => 1;`;
      doTest(nestedArrows, [`const f = () => () => 1;`, `() => 1`, `1`], TreeOrder.Pre);
      doTest(nestedArrows, [`1`, `() => 1`, `const f = () => () => 1;`], TreeOrder.Post);

      const statementsInExprBody = `const f = () => items.map(x => {\n    const y = 1;\n    return y;\n});`;
      doTest(
        statementsInExprBody,
        [
          statementsInExprBody,
          `items.map(x => {\n    const y = 1;\n    return y;\n})`,
          `const y = 1;`,
          `return y;`,
        ],
        TreeOrder.Pre,
      );
      doTest(
        statementsInExprBody,
        [
          `const y = 1;`,
          `return y;`,
          `items.map(x => {\n    const y = 1;\n    return y;\n})`,
          statementsInExprBody,
        ],
        TreeOrder.Post,
      );

      const arrowParamInitializer = `const f = (x = () => {\n    const a = 1;\n}) => {\n    const b = 2;\n};`;
      doTest(
        arrowParamInitializer,
        [
          arrowParamInitializer,
          `const a = 1;`,
          `const b = 2;`,
        ],
        TreeOrder.Pre,
      );
      doTest(
        arrowParamInitializer,
        [
          `const a = 1;`,
          `const b = 2;`,
          arrowParamInitializer,
        ],
        TreeOrder.Post,
      );

      const conciseArrowParamAndBody = `const f = (x = () => 1) => () => 2;`;
      doTest(conciseArrowParamAndBody, [conciseArrowParamAndBody, `1`, `() => 2`, `2`], TreeOrder.Pre);
      doTest(conciseArrowParamAndBody, [`1`, `2`, `() => 2`, conciseArrowParamAndBody], TreeOrder.Post);
    });

    it("should get direct child statements of nested Block statements and block-scoped switch clauses in both orders", () => {
      const blockSwitch = `switch (x) {\n    case 1: {\n        const a = 1;\n        break;\n    }\n    default: {\n        const b = 2;\n    }\n}`;
      doTest(
        blockSwitch,
        [
          blockSwitch,
          `{\n        const a = 1;\n        break;\n    }`,
          `const a = 1;`,
          `break;`,
          `{\n        const b = 2;\n    }`,
          `const b = 2;`,
        ],
        TreeOrder.Pre,
      );
      doTest(
        blockSwitch,
        [
          `const a = 1;`,
          `break;`,
          `{\n        const a = 1;\n        break;\n    }`,
          `const b = 2;`,
          `{\n        const b = 2;\n    }`,
          blockSwitch,
        ],
        TreeOrder.Post,
      );

      const nestedBlocks = `function f() {\n    {\n        const a = 1;\n    }\n}\n{\n    const b = 2;\n}`;
      doTest(
        nestedBlocks,
        [
          `function f() {\n    {\n        const a = 1;\n    }\n}`,
          `{\n        const a = 1;\n    }`,
          `const a = 1;`,
          `{\n    const b = 2;\n}`,
          `const b = 2;`,
        ],
        TreeOrder.Pre,
      );
      doTest(
        nestedBlocks,
        [
          `const a = 1;`,
          `{\n        const a = 1;\n    }`,
          `function f() {\n    {\n        const a = 1;\n    }\n}`,
          `const b = 2;`,
          `{\n    const b = 2;\n}`,
        ],
        TreeOrder.Post,
      );
    });

    it("should get descendant statements in post-order from a non-source-file node", () => {
      const { sourceFile } = getInfoFromText(`function outer() {\n    function inner() {\n        const x = 1;\n    }\n}`);
      const outer = sourceFile.getFunctionOrThrow("outer");
      expect(outer.getDescendantStatements(TreeOrder.Post).map(s => s.getText())).to.deep.equal([
        `const x = 1;`,
        `function inner() {\n        const x = 1;\n    }`,
      ]);
    });

    it("should allow safely removing nested statements while iterating in TreeOrder.Post", () => {
      const { sourceFile } = getInfoFromText(`function outer() {\n    function inner() {\n        const x = 1;\n    }\n}\nconst keep = 2;`);
      for (const stmt of sourceFile.getDescendantStatements(TreeOrder.Post)) {
        if (Node.isFunctionDeclaration(stmt))
          stmt.remove();
      }
      expect(sourceFile.getFullText()).to.equal("const keep = 2;");
    });

    it("should return an empty array for an empty source file in both orders", () => {
      doTest("", [], TreeOrder.Pre);
      doTest("", [], TreeOrder.Post);
    });

    it("should throw NotImplementedError for an invalid TreeOrder", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.getDescendantStatements("invalid" as TreeOrder)).to.throw(errors.NotImplementedError);
    });
  });

  describe(nameof<Node>("getStartLinePos"), () => {
    function doTest(text: string, expectedPos: number, includeJsDocComment?: boolean) {
      const { firstChild } = getInfoFromText(text);
      expect(firstChild.getStartLinePos(includeJsDocComment)).to.equal(expectedPos);
    }

    it("should return the start of the file when it's on the first line", () => {
      doTest("enum MyEnum {\n}\n", 0);
    });

    it("should return the start of the file when it's on the first line", () => {
      doTest("    enum MyEnum {\n}\n", 0);
    });

    it("should return the start of the line when it's not on the first line", () => {
      const { firstChild } = getInfoFromText<EnumDeclaration>("enum MyEnum {\n    myMember = 1\n}\n");
      const memberDeclaration = firstChild.getMembers()[0];
      expect(memberDeclaration.getStartLinePos()).to.equal(14);
    });

    it("should return the start of the line when the past line is a \\r\\n", () => {
      doTest("\n  \t  \r\nenum MyEnum {\n}\n", 8);
    });

    it("should get the start line position of the JS doc when specified", () => {
      doTest("/**\n * Test\n */\nenum MyEnum {\n}\n", 0, true);
    });

    it("should get the start line position of not the JS doc when not specified", () => {
      doTest("/**\n * Test\n */\nenum MyEnum {\n}\n", 16);
    });
  });

  describe(nameof<Node>("getStartLineNumber"), () => {
    it("should get the start line number of the node", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("\n\nclass MyClass {\n\n    prop: string;\n}");
      expect(firstChild.getInstanceProperties()[0].getStartLineNumber()).to.equal(5);
    });

    it("should get the start line number of the node including js docs", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("\n\n/** Testing*/\nclass MyClass {}");
      expect(firstChild.getStartLineNumber(true)).to.equal(3);
    });

    it("should get the start line number of the node not including js docs", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("\n\n/** Testing*/\nclass MyClass {}");
      expect(firstChild.getStartLineNumber()).to.equal(4);
    });

    it("should handle CRLF, standalone CR, unicode line separators, and source file edits", () => {
      const { sourceFile } = getInfoFromText("const a = 1;\r\nconst b = 2;\rconst c = 3;\nconst d = \"\u2028\";\nconst e = 5;");
      const stmts = sourceFile.getStatements();
      expect(stmts.map(s => s.getStartLineNumber())).to.deep.equal([1, 2, 2, 3, 4]);
      expect(stmts.map(s => s.getEndLineNumber())).to.deep.equal([1, 2, 2, 3, 4]);

      sourceFile.insertStatements(0, "const z = 0;");
      expect(sourceFile.getStatements().map(s => s.getStartLineNumber())).to.deep.equal([1, 2, 3, 3, 4, 5]);
    });
  });

  describe(nameof<Node>("getEndLineNumber"), () => {
    it("should get the end line number of the node", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("\n\nclass MyClass {\n\n    prop: string;\n}");
      expect(firstChild.getEndLineNumber()).to.equal(6);
    });
  });

  describe(nameof<Node>("getStart"), () => {
    function doTest(text: string, expectedPos: number, includeJsDocComment?: boolean) {
      const { firstChild } = getInfoFromText(text);
      expect(firstChild.getStart(includeJsDocComment)).to.equal(expectedPos);
    }

    it("should return the pos without trivia", () => {
      doTest("\n  \t  /* comment */ //comment  \r\n  \t enum MyEnum {\n}\n", 37);
    });

    it("should return the pos at the start of the js doc comment if specified", () => {
      doTest("/**\n * Test\n */\nenum MyEnum {\n}\n", 0, true);
    });
  });

  describe(nameof<Node>("getWidth"), () => {
    function doTest(text: string, expectedWidth: number, includeJsDocComment?: boolean) {
      const { firstChild } = getInfoFromText(text);
      expect(firstChild.getWidth(includeJsDocComment)).to.equal(expectedWidth);
    }

    it("should return the width without trivia", () => {
      doTest("\n  \t  /* comment */ //comment  \r\n  \t enum MyEnum {\n}\n", 15);
    });

    it("should return the width at the start of the js doc comment if specified", () => {
      const text = "/**\n * Test\n */\nenum MyEnum {\n}\n";
      doTest(text, text.length - 1, true);
    });
  });

  describe(nameof<Node>("getCombinedModifierFlags"), () => {
    const { firstChild } = getInfoFromText<ClassDeclaration>("export class Identifier {}");
    it("should get the combined modifier flags", () => {
      expect(firstChild.getCombinedModifierFlags()).to.equal(ts.ModifierFlags.Export);
    });
  });

  describe("NodeParentType", () => {
    it("should have the correct type when it will have a parent", () => {
      assert<IsExact<NodeParentType<ts.VariableDeclarationList>, VariableStatement | ForStatement | ForOfStatement | ForInStatement>>(true);
    });

    it("should have the correct type when it might not have a parent", () => {
      assert<IsExact<NodeParentType<ts.Node>, Node | undefined>>(true);
    });

    it("should have the correct type when it's a source file", () => {
      assert<IsExact<NodeParentType<ts.SourceFile>, undefined>>(true);
    });
  });

  describe(nameof<Node>("getParentIf"), () => {
    const { firstChild } = getInfoFromText<ClassDeclaration>("export class Identifier { prop: string; }");
    const child = firstChild.getInstanceProperty("prop")!;

    it("should get the parent when it matches the condition", () => {
      expect(child.getParentIf(n => n !== undefined && n.getKind() === SyntaxKind.ClassDeclaration)).to.not.be.undefined;
    });

    it("should not get the parent when doesn't match the condition", () => {
      expect(child.getParentIf(n => n !== undefined && n.getKind() === SyntaxKind.InterfaceDeclaration)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getParentIfOrThrow"), () => {
    const { firstChild } = getInfoFromText<ClassDeclaration>("export class Identifier { prop: string; }");
    const child = firstChild.getInstanceProperty("prop")!;

    it("should get the parent when it matches the condition", () => {
      expect(child.getParentIfOrThrow(n => n !== undefined && n.getKind() === SyntaxKind.ClassDeclaration)).to.not.be.undefined;
    });

    it("should throw when the parent doesn't match the condition", () => {
      expect(() => child.getParentIfOrThrow(n => n !== undefined && n.getKind() === SyntaxKind.InterfaceDeclaration)).to.throw();
    });
  });

  describe(nameof<Node>("getParentIfKind"), () => {
    const { firstChild } = getInfoFromText<ClassDeclaration>("export class Identifier { prop: string; }");
    const child = firstChild.getInstanceProperty("prop")!;

    it("should get the parent when it's the right kind", () => {
      expect(child.getParentIfKind(SyntaxKind.ClassDeclaration)).to.not.be.undefined;
    });

    it("should not get the parent when it's not the right kind", () => {
      expect(child.getParentIfKind(SyntaxKind.InterfaceDeclaration)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getParentIfKindOrThrow"), () => {
    const { firstChild } = getInfoFromText<ClassDeclaration>("export class Identifier { prop: string; }");
    const child = firstChild.getInstanceProperty("prop")!;

    it("should get the parent when it's the right kind", () => {
      expect(child.getParentIfKindOrThrow(SyntaxKind.ClassDeclaration)).to.not.be.undefined;
    });

    it("should throw when the parent is not the right kind", () => {
      expect(() => child.getParentIfKindOrThrow(SyntaxKind.InterfaceDeclaration)).to.throw();
    });
  });

  describe(nameof<Node>("getParentWhile"), () => {
    it("should keep getting the parent until a condition is no longer matched", () => {
      const { sourceFile } = getInfoFromText("const t = Test.Test2.Test3.Test4;");
      const deepestNode = sourceFile.getFirstDescendantOrThrow(n => n.getText() === "Test");
      const topParent = deepestNode.getParentWhile(n => n.getKind() === SyntaxKind.PropertyAccessExpression)!;
      expect(topParent.getText()).to.equal("Test.Test2.Test3.Test4");
    });

    it("should return undefined when the initial parent doesn't match the condition", () => {
      const { sourceFile } = getInfoFromText("const t;");
      const child = sourceFile.getVariableStatements()[0];
      expect(child.getParentWhile(() => false)).to.be.undefined;
    });

    it("should get by a type guard", () => {
      const { sourceFile } = getInfoFromText("const t = Test.Test2.Test3.Test4;");
      const node = sourceFile.getFirstDescendantOrThrow(n => n.getText() === "Test4");
      const result = node.getParentWhile(Node.isPropertyAccessExpression);
      assert<IsExact<typeof result, PropertyAccessExpression | undefined>>(true);
      expect(result).to.be.instanceOf(PropertyAccessExpression);
      expect(result!.getText()).to.equal("Test.Test2.Test3.Test4");
    });

    it("should work with the second parameter", () => {
      const { sourceFile } = getInfoFromText("const t = Test.Test2.Test3.Test4;");
      const node = sourceFile.getFirstDescendantOrThrow(n => n.getText() === "Test2");
      const result = node.getParentWhile((parent, child) => parent.getText() !== "Test.Test2.Test3.Test4" && child.getText() !== "Test.Test2.Test3");
      expect(result!.getText()).to.equal("Test.Test2.Test3");
    });
  });

  describe(nameof<Node>("getParentWhileOrThrow"), () => {
    it("should keep getting the parent until a condition is no longer matched", () => {
      const { sourceFile } = getInfoFromText("const t = Test.Test2.Test3.Test4;");
      const deepestNode = sourceFile.getFirstDescendantOrThrow(n => n.getText() === "Test");
      const topParent = deepestNode.getParentWhileOrThrow(n => n.getKind() === SyntaxKind.PropertyAccessExpression);
      expect(topParent.getText()).to.equal("Test.Test2.Test3.Test4");
    });

    it("should return undefined when the initial parent doesn't match the condition", () => {
      const { sourceFile } = getInfoFromText("const t;");
      const child = sourceFile.getVariableStatements()[0];
      expect(() => child.getParentWhileOrThrow(() => false)).to.throw();
    });

    it("should get by a type guard", () => {
      const { sourceFile } = getInfoFromText("const t = Test.Test2.Test3.Test4;");
      const node = sourceFile.getFirstDescendantOrThrow(n => n.getText() === "Test4");
      const result = node.getParentWhileOrThrow(Node.isPropertyAccessExpression);
      assert<IsExact<typeof result, PropertyAccessExpression>>(true);
      expect(result).to.be.instanceOf(PropertyAccessExpression);
      expect(result.getText()).to.equal("Test.Test2.Test3.Test4");
    });
  });

  describe(nameof<Node>("getParentWhileKind"), () => {
    it("should keep getting the parent until a condition is no longer matched", () => {
      const { sourceFile } = getInfoFromText("const t = Test.Test2.Test3.Test4;");
      const deepestNode = sourceFile.getFirstDescendantOrThrow(n => n.getText() === "Test");
      const topParent = deepestNode.getParentWhileKind(SyntaxKind.PropertyAccessExpression)!;
      expect(topParent.getText()).to.equal("Test.Test2.Test3.Test4");
    });

    it("should return undefined when the initial parent doesn't match the condition", () => {
      const { sourceFile } = getInfoFromText("const t;");
      const child = sourceFile.getVariableStatements()[0];
      expect(child.getParentWhileKind(SyntaxKind.PrivateKeyword)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getParentWhileKindOrThrow"), () => {
    it("should keep getting the parent until a condition is no longer matched", () => {
      const { sourceFile } = getInfoFromText("const t = Test.Test2.Test3.Test4;");
      const deepestNode = sourceFile.getFirstDescendantOrThrow(n => n.getText() === "Test");
      const topParent = deepestNode.getParentWhileKindOrThrow(SyntaxKind.PropertyAccessExpression);
      expect(topParent.getText()).to.equal("Test.Test2.Test3.Test4");
    });

    it("should return undefined when the initial parent doesn't match the condition", () => {
      const { sourceFile } = getInfoFromText("const t;");
      const child = sourceFile.getVariableStatements()[0];
      expect(() => child.getParentWhileKindOrThrow(SyntaxKind.PrivateKeyword)).to.throw();
    });
  });

  describe(nameof<Node>("getFirstChild"), () => {
    const { sourceFile, firstChild } = getInfoFromText<ClassDeclaration>("class Identifier { prop: string; }\ninterface MyInterface {}");
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    it("should get the first child by a condition", () => {
      expect(syntaxList.getFirstChild(n => n.getKind() === SyntaxKind.InterfaceDeclaration)).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should get the first child by a type guard", () => {
      const result = syntaxList.getFirstChild(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration | undefined>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should return undefined when it can't find the child", () => {
      expect(syntaxList.getFirstChild(n => n.getKind() === SyntaxKind.IsKeyword)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getFirstChildOrThrow"), () => {
    const { sourceFile } = getInfoFromText<ClassDeclaration>("class Identifier { prop: string; }\ninterface MyInterface {}");
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    it("should get the first child by a condition", () => {
      expect(syntaxList.getFirstChildOrThrow(n => n.getKind() === SyntaxKind.InterfaceDeclaration)).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should get the first child by a type guard", () => {
      const result = syntaxList.getFirstChildOrThrow(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should throw when it can't find the child", () => {
      expect(() => syntaxList.getFirstChildOrThrow(n => n.getKind() === SyntaxKind.IsKeyword)).to.throw();
    });
  });

  describe(nameof<Node>("getLastChild"), () => {
    const { sourceFile } = getInfoFromText<ClassDeclaration>("interface Identifier { prop: string; }\ninterface MyInterface {}");
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    it("should get the last child by a condition", () => {
      const interfaceDec = syntaxList.getLastChild(n => n.getKind() === SyntaxKind.InterfaceDeclaration) as InterfaceDeclaration;
      expect(interfaceDec.getName()).to.equal("MyInterface");
    });

    it("should get the last child by a type guard", () => {
      const result = syntaxList.getLastChild(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration | undefined>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should return undefined when it can't find the child", () => {
      expect(syntaxList.getLastChild(n => n.getKind() === SyntaxKind.IsKeyword)).to.be.undefined;
    });
  });

  describe(nameof<Node>("getLastChildOrThrow"), () => {
    const { sourceFile } = getInfoFromText<ClassDeclaration>("interface Identifier { prop: string; }\ninterface MyInterface {}");
    const syntaxList = sourceFile.getChildSyntaxListOrThrow();

    it("should get the last child by a condition", () => {
      const interfaceDec = syntaxList.getLastChildOrThrow(n => n.getKind() === SyntaxKind.InterfaceDeclaration) as InterfaceDeclaration;
      expect(interfaceDec.getName()).to.equal("MyInterface");
    });

    it("should get the last child by a type guard", () => {
      const result = syntaxList.getLastChildOrThrow(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should throw when it can't find the child", () => {
      expect(() => syntaxList.getLastChildOrThrow(n => n.getKind() === SyntaxKind.IsKeyword)).to.throw();
    });
  });

  describe(nameof<Node>("getFirstAncestor"), () => {
    const { sourceFile } = getInfoFromText<ClassDeclaration>("interface Identifier { prop: string; }\n");
    const interfaceDec = sourceFile.getInterfaceOrThrow("Identifier");
    const propDec = interfaceDec.getPropertyOrThrow("prop");

    it("should get the first ancestor by a condition", () => {
      const result = propDec.getFirstAncestor(n => n.getKind() === SyntaxKind.SourceFile);
      expect(result).to.be.instanceOf(SourceFile);
    });

    it("should get by a type guard", () => {
      const result = propDec.getFirstAncestor(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration | undefined>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should return undefined when it can't find it", () => {
      const privateKeyword = propDec.getFirstAncestor(n => n.getKind() === SyntaxKind.PrivateKeyword);
      expect(privateKeyword).to.be.undefined;
    });
  });

  describe(nameof<Node>("getFirstAncestorOrThrow"), () => {
    const { sourceFile } = getInfoFromText<ClassDeclaration>("interface Identifier { prop: string; }\n");
    const interfaceDec = sourceFile.getInterfaceOrThrow("Identifier");
    const propDec = interfaceDec.getPropertyOrThrow("prop");

    it("should get the first ancestor by a condition", () => {
      const result = propDec.getFirstAncestorOrThrow(n => n.getKind() === SyntaxKind.SourceFile);
      expect(result).to.be.instanceOf(SourceFile);
    });

    it("should get by a type guard", () => {
      const result = propDec.getFirstAncestorOrThrow(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });

    it("should throw when it can't find it", () => {
      expect(() => propDec.getFirstAncestorOrThrow(n => n.getKind() === SyntaxKind.PrivateKeyword)).to.throw();
    });
  });

  describe(nameof<Node>("getFirstDescendant"), () => {
    const { sourceFile } = getInfoFromText<ClassDeclaration>("interface Identifier { prop: string; }\ninterface MyInterface { nextProp: string; }");

    it("should get the first descendant by a condition", () => {
      const prop = sourceFile.getFirstDescendant(n => n.getKind() === SyntaxKind.PropertySignature);
      expect(prop).to.be.instanceOf(PropertySignature);
      expect((prop as PropertySignature).getName()).to.equal("prop");
    });

    it("should get by a type guard", () => {
      const result = sourceFile.getFirstDescendant(Node.isPropertySignature);
      assert<IsExact<typeof result, PropertySignature | undefined>>(true);
      expect(result).to.be.instanceOf(PropertySignature);
    });

    it("should return undefined when it can't find it", () => {
      const privateKeyword = sourceFile.getFirstDescendant(n => n.getKind() === SyntaxKind.PrivateKeyword);
      expect(privateKeyword).to.be.undefined;
    });
  });

  describe(nameof<Node>("getFirstDescendantOrThrow"), () => {
    const { sourceFile } = getInfoFromText<ClassDeclaration>("interface Identifier { prop: string; }\ninterface MyInterface { nextProp: string; }");

    it("should get the first descendant by a condition", () => {
      const prop = sourceFile.getFirstDescendantOrThrow(n => n.getKind() === SyntaxKind.PropertySignature);
      expect(prop).to.be.instanceOf(PropertySignature);
      expect((prop as PropertySignature).getName()).to.equal("prop");
    });

    it("should get by a type guard", () => {
      const result = sourceFile.getFirstDescendantOrThrow(Node.isPropertySignature);
      assert<IsExact<typeof result, PropertySignature>>(true);
      expect(result).to.be.instanceOf(PropertySignature);
    });

    it("should return undefined when it can't find it", () => {
      expect(() => sourceFile.getFirstDescendantOrThrow(n => n.getKind() === SyntaxKind.PrivateKeyword)).to.throw();
    });
  });

  describe(nameof<Node>("getChildrenOfKind"), () => {
    function doTest(text: string, selectNode: (sourceFile: SourceFile) => Node, kind: SyntaxKind, childTexts: string[]) {
      const { sourceFile } = getInfoFromText(text);
      const node = selectNode(sourceFile);
      const children = node.getChildrenOfKind(kind);
      expect(children.map(c => c.getText())).to.deep.equal(childTexts);
    }

    it("should get children using .forEachChild when specifying a parsed kind node while not on a syntax list", () => {
      doTest("class C {} interface I {}", sourceFile => sourceFile, SyntaxKind.ClassDeclaration, ["class C {}"]);
    });

    it("should get children using .getChildren() when on a syntax list", () => {
      doTest("class C {} interface I {}", sourceFile => sourceFile.getChildSyntaxListOrThrow(), SyntaxKind.ClassDeclaration, ["class C {}"]);
    });

    it("should get string literal children of an array literal", () => {
      doTest(
        "[\"abc\", \"def\"];",
        sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression),
        SyntaxKind.StringLiteral,
        ["\"abc\"", "\"def\""],
      );
    });

    it("should get string literal children of a call expression", () => {
      doTest(
        "fn(\"abc\", \"def\");",
        sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression),
        SyntaxKind.StringLiteral,
        ["\"abc\"", "\"def\""],
      );
    });

    it("should get string literal children of a syntax list", () => {
      doTest(
        "[\"abc\", \"def\"];",
        sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression).getFirstChildByKindOrThrow(SyntaxKind.SyntaxList),
        SyntaxKind.StringLiteral,
        ["\"abc\"", "\"def\""],
      );
    });

    it("should get the first and last string literal children by kind", () => {
      const { sourceFile } = getInfoFromText("[\"abc\", \"def\"];");
      const arrayLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression);
      expect(arrayLiteral.getFirstChildByKindOrThrow(SyntaxKind.StringLiteral).getLiteralValue()).to.equal("abc");
      expect(arrayLiteral.getLastChildByKindOrThrow(SyntaxKind.StringLiteral).getLiteralValue()).to.equal("def");
    });

    it("should get other literal token children inside array literals and new expressions", () => {
      const { sourceFile } = getInfoFromText("[1, 2n, `a`, /b/, true, false, null]; new Foo(\"a\", 1);");
      const arrayLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayLiteralExpression);
      expect(arrayLiteral.getChildrenOfKind(SyntaxKind.NumericLiteral).map(n => n.getText())).to.deep.equal(["1"]);
      expect(arrayLiteral.getChildrenOfKind(SyntaxKind.BigIntLiteral).map(n => n.getText())).to.deep.equal(["2n"]);
      expect(arrayLiteral.getChildrenOfKind(SyntaxKind.NoSubstitutionTemplateLiteral).map(n => n.getText())).to.deep.equal(["`a`"]);
      expect(arrayLiteral.getChildrenOfKind(SyntaxKind.RegularExpressionLiteral).map(n => n.getText())).to.deep.equal(["/b/"]);
      expect(arrayLiteral.getChildrenOfKind(SyntaxKind.TrueKeyword).map(n => n.getText())).to.deep.equal(["true"]);
      expect(arrayLiteral.getChildrenOfKind(SyntaxKind.FalseKeyword).map(n => n.getText())).to.deep.equal(["false"]);
      expect(arrayLiteral.getChildrenOfKind(SyntaxKind.NullKeyword).map(n => n.getText())).to.deep.equal(["null"]);

      const newExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NewExpression);
      expect(newExpr.getChildrenOfKind(SyntaxKind.StringLiteral).map(n => n.getText())).to.deep.equal(["\"a\""]);
      expect(newExpr.getChildrenOfKind(SyntaxKind.NumericLiteral).map(n => n.getText())).to.deep.equal(["1"]);
    });

    it("should get jsx text children of jsx elements and fragments", () => {
      const { sourceFile } = getInfoFromText("<div>hello<span>world</span>bye</div>; <>frag</>;", { isJsx: true });
      const jsxElement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
      expect(jsxElement.getChildrenOfKind(SyntaxKind.JsxText).map(n => n.getText())).to.deep.equal(["hello", "bye"]);

      const jsxFragment = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxFragment);
      expect(jsxFragment.getChildrenOfKind(SyntaxKind.JsxText).map(n => n.getText())).to.deep.equal(["frag"]);
    });

    it("should get direct string literal children on imports, exports, and jsdoc tags", () => {
      doTest("import \"foo\";", sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ImportDeclaration), SyntaxKind.StringLiteral, ["\"foo\""]);
      doTest(
        "export { a } from \"foo\";",
        sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ExportDeclaration),
        SyntaxKind.StringLiteral,
        ["\"foo\""],
      );
      doTest(
        "/** @import { Foo } from \"./foo\" */\nconst x = 1;",
        sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImportTag),
        SyntaxKind.StringLiteral,
        ["\"./foo\""],
      );
    });

    it("should not include argument identifiers when querying identifier children of a call expression", () => {
      doTest("fn(a, b);", sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression), SyntaxKind.Identifier, ["fn"]);
    });

    it("should get children using .getChildren() when specifying a token kind", () => {
      doTest("class C {}", sourceFile => sourceFile.getClassOrThrow("C"), SyntaxKind.OpenBraceToken, ["{"]);
    });

    it("should get comments", () => {
      doTest("//1", sourceFile => sourceFile.getChildSyntaxListOrThrow(), SyntaxKind.SingleLineCommentTrivia, ["//1"]);
    });
  });

  describe(nameof<Node>("getDescendantsOfKind"), () => {
    it("should get nested string literals once in source order", () => {
      const { sourceFile } = getInfoFromText("fn(\"abc\", [\"def\", \"ghi\"]);");
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.StringLiteral).map(node => node.getLiteralValue())).to.deep.equal(["abc", "def", "ghi"]);
    });

    it("should get the descendant by a kind", () => {
      const { sourceFile } = getInfoFromText("interface Identifier { prop: string; }\ninterface MyInterface { nextProp: string; }");
      const properties = sourceFile.getDescendantsOfKind(SyntaxKind.PropertySignature);
      expect(properties.length).to.equal(2);
      expect(properties[0]).to.be.instanceOf(PropertySignature);
      expect(properties[1]).to.be.instanceOf(PropertySignature);
    });

    function doTest(
      text: string,
      selectNode: (sourceFile: SourceFile) => Node,
      kind: SyntaxKind,
      descendantTexts: string[],
      additionalChecks?: (sourceFile: SourceFile) => void,
    ) {
      const { sourceFile } = getInfoFromText(text);
      const node = selectNode(sourceFile);
      const descendants = node.getDescendantsOfKind(kind);
      expect(descendants.map(c => c.getText())).to.deep.equal(descendantTexts);

      if (additionalChecks)
        additionalChecks(sourceFile);
    }

    it("should get descendants using .forEachChild when specifying a parsed kind node while not on a syntax list", () => {
      doTest("class C1 {} class C2 {}", sourceFile => sourceFile, SyntaxKind.ClassDeclaration, ["class C1 {}", "class C2 {}"], sourceFile => {
        expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
        expect(hasParsedTokens(sourceFile.getClassOrThrow("C1").compilerNode)).to.be.false;
      });
    });

    it("should get descendants using .getChildren() for the initial syntax list and then forEachChild afterwards when specifying a parsed kind node", () => {
      doTest(
        "class C {} interface I {}",
        sourceFile => sourceFile.getChildSyntaxListOrThrow(),
        SyntaxKind.ClassDeclaration,
        ["class C {}"],
        sourceFile => {
          expect(hasParsedTokens(sourceFile.compilerNode)).to.be.true;
          expect(hasParsedTokens(sourceFile.getClassOrThrow("C").compilerNode)).to.be.false;
        },
      );
    });

    it("should get descendants using .getChildren() when specifying a token while on a syntax list", () => {
      doTest("class C {} interface I {}", sourceFile => sourceFile.getChildSyntaxListOrThrow(), SyntaxKind.OpenBraceToken, ["{", "{"]);
    });

    it("should get descendants using .getChildren() when specifying a token kind", () => {
      doTest("class C {} interface I {}", sourceFile => sourceFile, SyntaxKind.OpenBraceToken, ["{", "{"], sourceFile => {
        expect(hasParsedTokens(sourceFile.compilerNode)).to.be.true;
      });
    });

    it("should get comments", () => {
      doTest("//1", sourceFile => sourceFile, SyntaxKind.SingleLineCommentTrivia, ["//1"]);
    });

    it("should get identifiers including those in jsdoc and eof jsdoc without parsing tokens", () => {
      const text = "/** @param {Foo} a */\nfunction fn(a: number) { return a; }\n/** @see Bar */";
      doTest(text, sourceFile => sourceFile, SyntaxKind.Identifier, ["param", "Foo", "a", "fn", "a", "a", "see", "Bar"], sourceFile => {
        expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
      });
      const { sourceFile } = getInfoFromText(text);
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.Identifier, TreeOrder.Post).map(id => id.getText()))
        .to.deep.equal(["param", "Foo", "a", "fn", "a", "a", "see", "Bar"]);
      expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
      expect(sourceFile.getChildSyntaxListOrThrow().getDescendantsOfKind(SyntaxKind.Identifier).map(id => id.getText()))
        .to.deep.equal(["param", "Foo", "a", "fn", "a", "a"]);
    });

    it("should include string literals inside jsdoc comments", () => {
      doTest("/** @import { Foo } from \"./foo\" */\nconst x = \"bar\";", sourceFile => sourceFile, SyntaxKind.StringLiteral, ["\"./foo\"", "\"bar\""]);
      doTest("/** @type {\"abc\"} */\nconst x = \"def\";", sourceFile => sourceFile, SyntaxKind.StringLiteral, ["\"abc\"", "\"def\""]);
      doTest("/** @type {import(\"./foo\").Bar} */\nconst x = 1;", sourceFile => sourceFile, SyntaxKind.StringLiteral, ["\"./foo\""]);
      doTest("/** @param {\"a\" | \"b\"} x */\nfunction f(x) {}", sourceFile => sourceFile, SyntaxKind.StringLiteral, ["\"a\"", "\"b\""]);
    });

    it("should narrow TemplateLiteralTypeSpan and NamespaceExportDeclaration to their wrapper classes", () => {
      const { sourceFile: templateFile } = getInfoFromText("type T = `a${string}b${number}`;");
      const spans = templateFile.getDescendantsOfKind(SyntaxKind.TemplateLiteralTypeSpan);
      assert<IsExact<typeof spans, TemplateLiteralTypeSpan[]>>(true);
      expect(spans.map(s => s.getText())).to.deep.equal(["string}b${", "number}`"]);
      expect(spans[0]).to.be.instanceOf(TemplateLiteralTypeSpan);
      expect(spans[0]).to.be.instanceOf(TypeNode);
      expect(spans[0].getTypeNode().getKind()).to.equal(SyntaxKind.StringKeyword);
      assert<IsExact<NodeParentType<ts.TemplateLiteralTypeSpan>, Node>>(true);
      const templateType = templateFile.getFirstDescendantByKindOrThrow(SyntaxKind.TemplateLiteralType);
      const templateSpans = templateType.getTemplateSpans();
      assert<IsExact<typeof templateSpans, TemplateLiteralTypeSpan[]>>(true);
      expect(templateSpans).to.deep.equal(spans);

      const { sourceFile: nsExportFile } = getInfoFromText("export as namespace Foo;\nconst x = 1;");
      const nsExports = nsExportFile.getDescendantsOfKind(SyntaxKind.NamespaceExportDeclaration);
      assert<IsExact<typeof nsExports, NamespaceExportDeclaration[]>>(true);
      expect(nsExports.length).to.equal(1);
      expect(nsExports[0]).to.be.instanceOf(NamespaceExportDeclaration);
      expect(nsExports[0]).to.be.instanceOf(Statement);
      expect(nsExports[0].getName()).to.equal("Foo");
      const nsExportStmt = nsExportFile.getStatementByKind(SyntaxKind.NamespaceExportDeclaration);
      assert<IsExact<typeof nsExportStmt, NamespaceExportDeclaration | undefined>>(true);
      expect(nsExportStmt).to.equal(nsExports[0]);
      nsExports[0].remove();
      expect(nsExportFile.getFullText()).to.equal("const x = 1;");
    });

    it("should narrow unwrapped AST node kinds to their specific node types", () => {
      const { sourceFile: jsxFile } = getInfoFromText(`<div a="1" {...b}></div><span c="2" />`, { isJsx: true });
      const jsxAttributes = jsxFile.getDescendantsOfKind(SyntaxKind.JsxAttributes);
      assert<IsExact<typeof jsxAttributes, Node<ts.JsxAttributes>[]>>(true);
      expect(jsxAttributes.map(n => n.getText())).to.deep.equal([`a="1" {...b}`, `c="2"`]);
      expect(jsxAttributes[0].compilerNode.properties.length).to.equal(2);

      const firstJsxAttrs = jsxFile.getFirstDescendantByKind(SyntaxKind.JsxAttributes);
      assert<IsExact<typeof firstJsxAttrs, Node<ts.JsxAttributes> | undefined>>(true);
      expect(firstJsxAttrs?.getText()).to.equal(`a="1" {...b}`);

      const firstJsxAttrsOrThrow = jsxFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxAttributes);
      assert<IsExact<typeof firstJsxAttrsOrThrow, Node<ts.JsxAttributes>>>(true);
      expect(firstJsxAttrsOrThrow.getParent()).to.be.instanceOf(JsxOpeningElement);

      const jsxAttrParent = jsxFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxAttribute).getParent();
      assert<IsExact<NodeParentType<ts.JsxAttribute>, Node>>(true);
      assert<IsExact<NodeParentType<ts.JsxAttributes>, Node>>(true);
      const jsxOpeningElement = jsxFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxOpeningElement);
      const attrProp = jsxOpeningElement.getNodeProperty("attributes");
      assert<IsExact<typeof attrProp, Node<ts.JsxAttributes>>>(true);
      expect(attrProp).to.equal(jsxAttrParent);

      const { sourceFile: classFile } = getInfoFromText("class C {\n  ;\n  prop: string;\n}");
      const semis = classFile.getDescendantsOfKind(SyntaxKind.SemicolonClassElement);
      assert<IsExact<typeof semis, ClassElement<ts.SemicolonClassElement>[]>>(true);
      expect(semis.length).to.equal(1);
      expect(semis[0]).to.be.instanceOf(ClassElement);
      expect(semis[0].getText()).to.equal(";");
      semis[0].remove();
      expect(classFile.getFullText()).to.equal("class C {\n  prop: string;\n}");

      const { sourceFile: missingFile } = getInfoFromText("@dec\n");
      const missingDecls = missingFile.getDescendantsOfKind(SyntaxKind.MissingDeclaration);
      assert<IsExact<typeof missingDecls, Node<ts.MissingDeclaration>[]>>(true);
      expect(missingDecls.length).to.equal(1);
      expect(missingDecls[0].getKind()).to.equal(SyntaxKind.MissingDeclaration);

      const notEmittedTypeElements = jsxFile.getDescendantsOfKind(SyntaxKind.NotEmittedTypeElement);
      assert<IsExact<typeof notEmittedTypeElements, TypeElement<ts.NotEmittedTypeElement>[]>>(true);
      expect(notEmittedTypeElements).to.deep.equal([]);
      const wrappedNotEmitted = createWrappedNode(ts.factory.createNotEmittedTypeElement(), { sourceFile: jsxFile.compilerNode });
      assert<IsExact<typeof wrappedNotEmitted, TypeElement<ts.NotEmittedTypeElement>>>(true);
      expect(wrappedNotEmitted).to.be.instanceOf(TypeElement);
      const notEmittedAsKind = (wrappedNotEmitted as Node).asKind(SyntaxKind.NotEmittedTypeElement);
      assert<IsExact<typeof notEmittedAsKind, TypeElement<ts.NotEmittedTypeElement> | undefined>>(true);
      expect(notEmittedAsKind).to.equal(wrappedNotEmitted);

      const syntheticExprs = jsxFile.getDescendantsOfKind(SyntaxKind.SyntheticExpression);
      assert<IsExact<typeof syntheticExprs, Expression<ts.SyntheticExpression>[]>>(true);
      expect(syntheticExprs).to.deep.equal([]);
      const synthAsKind = (jsxFile as Node).asKind(SyntaxKind.SyntheticExpression);
      assert<IsExact<typeof synthAsKind, Expression<ts.SyntheticExpression> | undefined>>(true);
      expect(synthAsKind).to.be.undefined;
    });

    it("should support TreeOrder.Pre explicitly", () => {
      const { sourceFile } = getInfoFromText("foo(a(), b(c()));");
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression, TreeOrder.Pre).map(n => n.getText())).to.deep.equal([
        "foo(a(), b(c()))",
        "a()",
        "b(c())",
        "c()",
      ]);
    });

    it("should get descendants of kind in post-order (left-to-right children before parent)", () => {
      const { sourceFile } = getInfoFromText("foo(a(), b(c()));");
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression, TreeOrder.Post).map(n => n.getText())).to.deep.equal([
        "a()",
        "c()",
        "b(c())",
        "foo(a(), b(c()))",
      ]);
    });

    it("should get nested class declarations in post-order without parsing tokens", () => {
      const { sourceFile } = getInfoFromText("class A { m() { class B {} } } class C {}");
      const classes = sourceFile.getDescendantsOfKind(SyntaxKind.ClassDeclaration, TreeOrder.Post);
      expect(classes.map(c => c.getName())).to.deep.equal(["B", "A", "C"]);
      expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
    });

    it("should get descendants of kind in post-order when starting from a syntax list", () => {
      const { sourceFile } = getInfoFromText("class A { m() { class B {} } } interface I {}");
      const classes = sourceFile.getChildSyntaxListOrThrow().getDescendantsOfKind(SyntaxKind.ClassDeclaration, TreeOrder.Post);
      expect(classes.map(c => c.getName())).to.deep.equal(["B", "A"]);
    });

    it("should get token and syntax list descendants of kind in post-order", () => {
      const { sourceFile } = getInfoFromText("if (a) { if (b) {} }");
      const syntaxLists = sourceFile.getDescendantsOfKind(SyntaxKind.SyntaxList, TreeOrder.Post);
      // inner block syntax lists come before outer block syntax list and top-level syntax list
      expect(syntaxLists[syntaxLists.length - 1]).to.equal(sourceFile.getChildSyntaxListOrThrow());
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.OpenBraceToken, TreeOrder.Post).map(t => t.getText())).to.deep.equal(["{", "{"]);
    });

    it("should get string literals including jsdoc comments in post-order", () => {
      const { sourceFile } = getInfoFromText("/** @type {\"a\"} */\nconst x = fn(\"b\", [\"c\"]);");
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.StringLiteral, TreeOrder.Post).map(s => s.getLiteralValue())).to.deep.equal(["a", "b", "c"]);
    });

    it("should safely mutate nested nodes in post-order without forgetting subsequent nodes", () => {
      const { sourceFile } = getInfoFromText("foo(bar(baz()));");
      for (const callExpr of sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression, TreeOrder.Post))
        callExpr.replaceWithText(`wrapped(${callExpr.getText()})`);

      expect(sourceFile.getFullText()).to.equal("wrapped(foo(wrapped(bar(wrapped(baz())))));");
    });

    it("should safely remove nested class declarations in post-order", () => {
      const { sourceFile } = getInfoFromText("class A { m() { class B {} } }");
      for (const cls of sourceFile.getDescendantsOfKind(SyntaxKind.ClassDeclaration, TreeOrder.Post))
        cls.remove();

      expect(sourceFile.getFullText()).to.equal("");
    });

    it("should not suggest TreeOrder.Post when a node is removed or forgotten after a completed getDescendantsOfKind call", () => {
      const { sourceFile } = getInfoFromText("class A {}");
      sourceFile.getDescendantsOfKind(SyntaxKind.ClassDeclaration);
      const classDec = sourceFile.getClassOrThrow("A");
      classDec.remove();
      let caughtError: unknown;
      try {
        classDec.getText();
      } catch (err) {
        caughtError = err;
      }

      expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
      expect((caughtError as Error).message).to.equal(getExpectedForgottenMessage("class A {}"));
    });

    it("should throw NotImplementedError for an invalid TreeOrder", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.getDescendantsOfKind(SyntaxKind.Identifier, "invalid" as TreeOrder)).to.throw(errors.NotImplementedError);
    });
  });

  describe(nameof<Node>("getDescendants"), () => {
    it("should export TreeOrder from the public entry point", () => {
      expect(MainTreeOrder).to.equal(TreeOrder);
      expect(TreeOrder.Pre).to.equal("pre");
      expect(TreeOrder.Post).to.equal("post");
    });

    it("should get descendants in pre-order by default and when explicitly specified", () => {
      const { sourceFile } = getInfoFromText("class T {} interface I {}");
      const expectedKinds = [
        SyntaxKind.SyntaxList,
        SyntaxKind.ClassDeclaration,
        SyntaxKind.ClassKeyword,
        SyntaxKind.Identifier,
        SyntaxKind.OpenBraceToken,
        SyntaxKind.SyntaxList,
        SyntaxKind.CloseBraceToken,
        SyntaxKind.InterfaceDeclaration,
        SyntaxKind.InterfaceKeyword,
        SyntaxKind.Identifier,
        SyntaxKind.OpenBraceToken,
        SyntaxKind.SyntaxList,
        SyntaxKind.CloseBraceToken,
        SyntaxKind.EndOfFile,
      ];
      expect(sourceFile.getDescendants().map(n => n.getKind())).to.deep.equal(expectedKinds);
      expect(sourceFile.getDescendants(TreeOrder.Pre).map(n => n.getKind())).to.deep.equal(expectedKinds);
    });

    it("should get descendants in post-order (left-to-right children before parent)", () => {
      const { sourceFile } = getInfoFromText("class T {} interface I {}");
      expect(sourceFile.getDescendants(TreeOrder.Post).map(n => n.getKind())).to.deep.equal([
        SyntaxKind.ClassKeyword,
        SyntaxKind.Identifier,
        SyntaxKind.OpenBraceToken,
        SyntaxKind.SyntaxList,
        SyntaxKind.CloseBraceToken,
        SyntaxKind.ClassDeclaration,
        SyntaxKind.InterfaceKeyword,
        SyntaxKind.Identifier,
        SyntaxKind.OpenBraceToken,
        SyntaxKind.SyntaxList,
        SyntaxKind.CloseBraceToken,
        SyntaxKind.InterfaceDeclaration,
        SyntaxKind.SyntaxList,
        SyntaxKind.EndOfFile,
      ]);
    });

    it("should safely mutate nested nodes in post-order", () => {
      const { sourceFile } = getInfoFromText("foo(bar());");
      for (const node of sourceFile.getDescendants(TreeOrder.Post)) {
        if (Node.isCallExpression(node))
          node.replaceWithText(`wrapped(${node.getText()})`);
      }

      expect(sourceFile.getFullText()).to.equal("wrapped(foo(wrapped(bar())));");
    });

    it("should not suggest TreeOrder.Post when a node is removed or forgotten after a completed getDescendants call", () => {
      const { sourceFile } = getInfoFromText("class A {}");
      sourceFile.getDescendants();
      const classDec = sourceFile.getClassOrThrow("A");
      classDec.forget();
      let caughtError: unknown;
      try {
        classDec.getText();
      } catch (err) {
        caughtError = err;
      }

      expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
      expect((caughtError as Error).message).to.equal(getExpectedForgottenMessage("class A {}"));
    });

    it("should throw NotImplementedError for an invalid TreeOrder", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.getDescendants("invalid" as TreeOrder)).to.throw(errors.NotImplementedError);
    });
  });

  describe(nameof<Node>("getFirstDescendantByKind"), () => {
    function getSourceFile() {
      return getInfoFromText<ClassDeclaration>("interface Identifier { prop: string; }\ninterface MyInterface { nextProp: string; }").sourceFile;
    }

    it("should get a string literal inside a jsdoc comment", () => {
      const { sourceFile } = getInfoFromText("/** @import { Foo } from \"./foo\" */\nconst x = 1;");
      expect(sourceFile.getFirstDescendantByKind(SyntaxKind.StringLiteral)?.getText()).to.equal("\"./foo\"");
    });

    it("should get the first descendant by a condition", () => {
      const prop = getSourceFile().getFirstDescendantByKind(SyntaxKind.PropertySignature);
      expect(prop).to.be.instanceOf(PropertySignature);
      expect((prop as PropertySignature).getName()).to.equal("prop");
    });

    it("should return undefined when it can't find it", () => {
      const privateKeyword = getSourceFile().getFirstDescendantByKind(SyntaxKind.PrivateKeyword);
      expect(privateKeyword).to.be.undefined;
    });

    function doTest(
      text: string,
      selectNode: (sourceFile: SourceFile) => Node,
      kind: SyntaxKind,
      descendantText: string | undefined,
      additionalChecks?: (sourceFile: SourceFile) => void,
    ) {
      const { sourceFile } = getInfoFromText(text);
      const node = selectNode(sourceFile);
      const descendant = node.getFirstDescendantByKind(kind);
      expect(descendant?.getText()).to.equal(descendantText);

      if (additionalChecks)
        additionalChecks(sourceFile);
    }

    it("should get descendant using .forEachChild when specifying a parsed kind node while not on a syntax list", () => {
      doTest("class C1 {} class C2 {}", sourceFile => sourceFile, SyntaxKind.ClassDeclaration, "class C1 {}", sourceFile => {
        expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
        expect(hasParsedTokens(sourceFile.getClassOrThrow("C1").compilerNode)).to.be.false;
      });
    });

    it("should get descendants using .getChildren() for the initial syntax list and then forEachChild afterwards when specifying a parsed kind node", () => {
      doTest(
        "class C {} interface I {}",
        sourceFile => sourceFile.getChildSyntaxListOrThrow(),
        SyntaxKind.InterfaceDeclaration,
        "interface I {}",
        sourceFile => {
          expect(hasParsedTokens(sourceFile.compilerNode)).to.be.true;
          expect(hasParsedTokens(sourceFile.getClassOrThrow("C").compilerNode)).to.be.false;
          expect(hasParsedTokens(sourceFile.getInterfaceOrThrow("I").compilerNode)).to.be.false;
        },
      );
    });

    it("should get descendants using .getChildren() when specifying a token while on a syntax list", () => {
      doTest("class C {} interface I {}", sourceFile => sourceFile.getChildSyntaxListOrThrow(), SyntaxKind.OpenBraceToken, "{");
    });

    it("should get descendants using .getChildren() when specifying a token kind", () => {
      doTest("class C {} interface I {}", sourceFile => sourceFile, SyntaxKind.OpenBraceToken, "{", sourceFile => {
        expect(hasParsedTokens(sourceFile.compilerNode)).to.be.true;
      });
    });

    it("should get js doc descendants", () => {
      doTest(
        "/**\n * @return {string}\n */\nfunction test() {}",
        sourceFile => sourceFile,
        SyntaxKind.JSDocReturnTag,
        "@return {string}\n ",
        sourceFile => {
          expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
        },
      );
    });

    it("should get identifier descendants including jsdoc without parsing tokens", () => {
      doTest(
        "/** @param {Foo} a */\nfunction test(a: number) {}",
        sourceFile => sourceFile,
        SyntaxKind.Identifier,
        "param",
        sourceFile => {
          expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
        },
      );
      const { sourceFile } = getInfoFromText("/** @see Bar */", { filePath: "test.js" });
      expect(sourceFile.getFirstDescendantByKind(SyntaxKind.Identifier)?.getText()).to.equal("see");
      expect(hasParsedTokens(sourceFile.compilerNode)).to.be.false;
    });

    it("should narrow keyword type tokens to their specific token types", () => {
      const { sourceFile } = getInfoFromText("type T = bigint | never | unknown | void;\ntype I = intrinsic;");

      const bigIntKeyword = sourceFile.getFirstDescendantByKind(SyntaxKind.BigIntKeyword);
      assert<IsExact<typeof bigIntKeyword, Node<ts.Token<SyntaxKind.BigIntKeyword>> | undefined>>(true);
      expect(bigIntKeyword?.getText()).to.equal("bigint");

      const intrinsicKeyword = sourceFile.getFirstDescendantByKind(SyntaxKind.IntrinsicKeyword);
      assert<IsExact<typeof intrinsicKeyword, Node<ts.Token<SyntaxKind.IntrinsicKeyword>> | undefined>>(true);
      expect(intrinsicKeyword?.getText()).to.equal("intrinsic");

      const neverKeyword = sourceFile.getFirstDescendantByKind(SyntaxKind.NeverKeyword);
      assert<IsExact<typeof neverKeyword, Node<ts.Token<SyntaxKind.NeverKeyword>> | undefined>>(true);
      expect(neverKeyword?.getText()).to.equal("never");

      const unknownKeyword = sourceFile.getFirstDescendantByKind(SyntaxKind.UnknownKeyword);
      assert<IsExact<typeof unknownKeyword, Node<ts.Token<SyntaxKind.UnknownKeyword>> | undefined>>(true);
      expect(unknownKeyword?.getText()).to.equal("unknown");

      const voidKeyword = sourceFile.getFirstDescendantByKind(SyntaxKind.VoidKeyword);
      assert<IsExact<typeof voidKeyword, Node<ts.Token<SyntaxKind.VoidKeyword>> | undefined>>(true);
      expect(voidKeyword?.getText()).to.equal("void");

      const bigIntKeywords = sourceFile.getDescendantsOfKind(SyntaxKind.BigIntKeyword);
      assert<IsExact<typeof bigIntKeywords, Node<ts.Token<SyntaxKind.BigIntKeyword>>[]>>(true);
      expect(bigIntKeywords.map(k => k.getText())).to.deep.equal(["bigint"]);

      const bigIntOrThrow = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.BigIntKeyword);
      assert<IsExact<typeof bigIntOrThrow, Node<ts.Token<SyntaxKind.BigIntKeyword>>>>(true);
      expect(bigIntOrThrow.getText()).to.equal("bigint");

      const asUnknown = (unknownKeyword as Node | undefined)?.asKind(SyntaxKind.UnknownKeyword);
      assert<IsExact<typeof asUnknown, Node<ts.Token<SyntaxKind.UnknownKeyword>> | undefined>>(true);
      expect(asUnknown?.getText()).to.equal("unknown");
    });

    it("should support TreeOrder.Pre explicitly", () => {
      const { sourceFile } = getInfoFromText("outer(inner(leaf()));");
      const call = sourceFile.getFirstDescendantByKind(SyntaxKind.CallExpression, TreeOrder.Pre);
      assert<IsExact<typeof call, CallExpression | undefined>>(true);
      expect(call?.getText()).to.equal("outer(inner(leaf()))");
    });

    it("should get the first descendant in post-order when TreeOrder.Post is passed", () => {
      const { sourceFile } = getInfoFromText("outer(inner(leaf()), sibling());");
      const call = sourceFile.getFirstDescendantByKind(SyntaxKind.CallExpression, TreeOrder.Post);
      assert<IsExact<typeof call, CallExpression | undefined>>(true);
      expect(call?.getText()).to.equal("leaf()");
    });

    it("should get the innermost nested class in TreeOrder.Post", () => {
      const { sourceFile } = getInfoFromText("class Outer { m() { class Inner {} } }");
      expect(sourceFile.getFirstDescendantByKind(SyntaxKind.ClassDeclaration, TreeOrder.Pre)?.getName()).to.equal("Outer");
      expect(sourceFile.getFirstDescendantByKind(SyntaxKind.ClassDeclaration, TreeOrder.Post)?.getName()).to.equal("Inner");
      expect(sourceFile.getChildSyntaxListOrThrow().getFirstDescendantByKind(SyntaxKind.ClassDeclaration, TreeOrder.Post)?.getName()).to.equal("Inner");
    });

    it("should get token and SyntaxList descendants in TreeOrder.Post", () => {
      const { sourceFile } = getInfoFromText("class Outer { m() { class Inner {} } }");
      const firstSyntaxListPre = sourceFile.getFirstDescendantByKind(SyntaxKind.SyntaxList, TreeOrder.Pre);
      const firstSyntaxListPost = sourceFile.getFirstDescendantByKind(SyntaxKind.SyntaxList, TreeOrder.Post);
      expect(firstSyntaxListPre).to.equal(sourceFile.getChildSyntaxListOrThrow());
      expect(firstSyntaxListPost).to.not.equal(firstSyntaxListPre);
      expect(sourceFile.getFirstDescendantByKind(SyntaxKind.OpenBraceToken, TreeOrder.Post)?.getText()).to.equal("{");
    });

    it("should return undefined when not found in TreeOrder.Post", () => {
      const { sourceFile } = getInfoFromText("const a = 1;");
      expect(sourceFile.getFirstDescendantByKind(SyntaxKind.ClassDeclaration, TreeOrder.Post)).to.be.undefined;
    });

    it("should throw NotImplementedError for an invalid TreeOrder", () => {
      const { sourceFile } = getInfoFromText("const a = 1;");
      expect(() => sourceFile.getFirstDescendantByKind(SyntaxKind.Identifier, "invalid" as TreeOrder)).to.throw(errors.NotImplementedError);
    });
  });

  describe(nameof<Node>("getFirstDescendantByKindOrThrow"), () => {
    const { sourceFile } = getInfoFromText("interface Identifier { prop: string; }\ninterface MyInterface { nextProp: string; }");

    it("should get the first descendant by a condition", () => {
      const prop = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertySignature);
      expect(prop).to.be.instanceOf(PropertySignature);
      expect((prop as PropertySignature).getName()).to.equal("prop");
    });

    it("should throw when it can't find it", () => {
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword))
        .to.throw(errors.InvalidOperationError, "A descendant of kind PrivateKeyword was expected to be found.");
    });

    it("should throw with a custom string or function message when not found", () => {
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword, "Custom error"))
        .to.throw(errors.InvalidOperationError, "Custom error");
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword, () => "Lazy error"))
        .to.throw(errors.InvalidOperationError, "Lazy error");

      let called = false;
      const prop = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertySignature, () => {
        called = true;
        return "Should not be called";
      });
      expect(prop.getName()).to.equal("prop");
      expect(called).to.be.false;
    });

    it("should support TreeOrder.Pre and TreeOrder.Post", () => {
      const { sourceFile: nestedFile } = getInfoFromText("outer(inner(leaf()));");

      const preCall = nestedFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression, TreeOrder.Pre);
      assert<IsExact<typeof preCall, CallExpression>>(true);
      expect(preCall.getText()).to.equal("outer(inner(leaf()))");

      const postCall = nestedFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression, TreeOrder.Post);
      assert<IsExact<typeof postCall, CallExpression>>(true);
      expect(postCall.getText()).to.equal("leaf()");
    });

    it("should throw with default or custom message when not found in TreeOrder.Post", () => {
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword, TreeOrder.Post))
        .to.throw(errors.InvalidOperationError, "A descendant of kind PrivateKeyword was expected to be found.");
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword, TreeOrder.Post, "Missing in post-order"))
        .to.throw(errors.InvalidOperationError, "Missing in post-order");
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword, TreeOrder.Post, () => "Lazy post-order error"))
        .to.throw(errors.InvalidOperationError, "Lazy post-order error");

      let called = false;
      const { sourceFile: nestedFile } = getInfoFromText("outer(inner());");
      const postCall = nestedFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression, TreeOrder.Post, () => {
        called = true;
        return "Should not be called";
      });
      expect(postCall.getText()).to.equal("inner()");
      expect(called).to.be.false;
    });

    it("should allow undefined order with an explicit error message including 'pre' or 'post'", () => {
      const { sourceFile: nestedFile } = getInfoFromText("outer(inner());");
      const maybeOrder: TreeOrder | undefined = undefined;
      expect(nestedFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression, maybeOrder).getText()).to.equal("outer(inner())");
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword, undefined, "post"))
        .to.throw(errors.InvalidOperationError, "post");
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PrivateKeyword, TreeOrder.Pre, "pre"))
        .to.throw(errors.InvalidOperationError, "pre");
    });

    it("should throw NotImplementedError for an invalid TreeOrder passed with a message argument", () => {
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.Identifier, "invalid" as TreeOrder, "Custom error"))
        .to.throw(errors.NotImplementedError);
      expect(() => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.Identifier, "invalid" as TreeOrder, undefined))
        .to.throw(errors.NotImplementedError);
    });
  });

  describe(nameof<Node>("getPreviousSibling"), () => {
    const { sourceFile } = getInfoFromText("interface Interface1 {}\ninterface Interface2 {}\ninterface Interface3 {}");

    it("should get the previous sibling based on a condition", () => {
      expect(sourceFile.getInterfaces()[2].getPreviousSibling(s => Node.isInterfaceDeclaration(s) && s.getName() === "Interface1")!.getText())
        .to.equal("interface Interface1 {}");
    });

    it("should get the previous sibling when not supplying a condition", () => {
      expect(sourceFile.getInterfaces()[2].getPreviousSibling()!.getText()).to.equal("interface Interface2 {}");
    });

    it("should return undefined when it can't find the sibling based on a condition", () => {
      expect(sourceFile.getInterfaces()[2].getPreviousSibling(s => false)).to.be.undefined;
    });

    it("should return undefined when there isn't a previous sibling", () => {
      expect(sourceFile.getInterfaces()[0].getPreviousSibling()).to.be.undefined;
    });

    it("should get by a type guard", () => {
      const result = sourceFile.getInterfaces()[1].getPreviousSibling(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration | undefined>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });
    it("should get previous and next siblings accurately in large containers", () => {
      const text = Array.from({ length: 25 }, (_, i) => `const v${i} = ${i};`).join("\n");
      const { sourceFile } = getInfoFromText(text);
      const stmts = sourceFile.getStatements();
      expect(stmts[0].getChildIndex()).to.equal(0);
      expect(stmts[0].getPreviousSibling()).to.be.undefined;
      expect(stmts[12].getChildIndex()).to.equal(12);
      expect(stmts[12].getPreviousSibling()).to.equal(stmts[11]);
      expect(stmts[12].getNextSibling()).to.equal(stmts[13]);
      expect(stmts[24].getChildIndex()).to.equal(24);
      expect(stmts[24].getNextSibling()).to.be.undefined;
    });
  });

  describe(nameof<Node>("getPreviousSiblingOrThrow"), () => {
    const { sourceFile } = getInfoFromText("interface Interface1 {}\ninterface Interface2 {}\ninterface Interface3 {}");

    it("should get the previous sibling based on a condition", () => {
      expect(
        sourceFile.getInterfaces()[2]
          .getPreviousSiblingOrThrow(s => Node.isInterfaceDeclaration(s) && s.getName() === "Interface1")
          .getText(),
      ).to.equal("interface Interface1 {}");
    });

    it("should get the previous sibling when not supplying a condition", () => {
      expect(sourceFile.getInterfaces()[2].getPreviousSiblingOrThrow().getText()).to.equal("interface Interface2 {}");
    });

    it("should throw when it can't find the sibling based on a condition", () => {
      expect(() => sourceFile.getInterfaces()[2].getPreviousSiblingOrThrow(s => false)).to.throw();
    });

    it("should throw when there isn't a previous sibling", () => {
      expect(() => sourceFile.getInterfaces()[0].getPreviousSiblingOrThrow()).to.throw();
    });

    it("should get by a type guard", () => {
      const result = sourceFile.getInterfaces()[1].getPreviousSiblingOrThrow(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });
  });

  describe(nameof<Node>("getNextSibling"), () => {
    const { sourceFile } = getInfoFromText("interface Interface1 {}\ninterface Interface2 {}\ninterface Interface3 {}");

    it("should get the next sibling based on a condition", () => {
      expect(sourceFile.getInterfaces()[0].getNextSibling(s => Node.isInterfaceDeclaration(s) && s.getName() === "Interface3")!.getText())
        .to.equal("interface Interface3 {}");
    });

    it("should get the next sibling when not supplying a condition", () => {
      expect(sourceFile.getInterfaces()[0].getNextSibling()!.getText()).to.equal("interface Interface2 {}");
    });

    it("should return undefined when it can't find the sibling based on a condition", () => {
      expect(sourceFile.getInterfaces()[0].getNextSibling(s => false)).to.be.undefined;
    });

    it("should return undefined when there isn't a next sibling", () => {
      expect(sourceFile.getInterfaces()[2].getNextSibling()).to.be.undefined;
    });

    it("should get by a type guard", () => {
      const result = sourceFile.getInterfaces()[1].getNextSibling(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration | undefined>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });
  });

  describe(nameof<Node>("getNextSiblingOrThrow"), () => {
    const { sourceFile } = getInfoFromText("interface Interface1 {}\ninterface Interface2 {}\ninterface Interface3 {}");

    it("should get the next sibling based on a condition", () => {
      expect(sourceFile.getInterfaces()[0].getNextSiblingOrThrow(s => Node.isInterfaceDeclaration(s) && s.getName() === "Interface3").getText())
        .to.equal("interface Interface3 {}");
    });

    it("should get the next sibling when not supplying a condition", () => {
      expect(sourceFile.getInterfaces()[0].getNextSiblingOrThrow().getText()).to.equal("interface Interface2 {}");
    });

    it("should throw when it can't find the sibling based on a condition", () => {
      expect(() => sourceFile.getInterfaces()[0].getNextSiblingOrThrow(s => false)).to.throw();
    });

    it("should throw when there isn't a next sibling", () => {
      expect(() => sourceFile.getInterfaces()[2].getNextSiblingOrThrow()).to.throw();
    });

    it("should get by a type guard", () => {
      const result = sourceFile.getInterfaces()[1].getNextSiblingOrThrow(Node.isInterfaceDeclaration);
      assert<IsExact<typeof result, InterfaceDeclaration>>(true);
      expect(result).to.be.instanceOf(InterfaceDeclaration);
    });
  });

  describe(nameof<Node>("getPreviousSiblings"), () => {
    const { sourceFile } = getInfoFromText("interface Interface1 {}\ninterface Interface2 {}\ninterface Interface3 {}");

    it("should get the previous siblings going away in order", () => {
      expect(sourceFile.getInterfaces()[2].getPreviousSiblings().map(s => (s as InterfaceDeclaration).getName()))
        .to.deep.equal(["Interface2", "Interface1"]);
    });
  });

  describe(nameof<Node>("getNextSiblings"), () => {
    const { sourceFile } = getInfoFromText("interface Interface1 {}\ninterface Interface2 {}\ninterface Interface3 {}");

    it("should get the previous siblings going away in order", () => {
      expect(sourceFile.getInterfaces()[0].getNextSiblings().map(s => (s as InterfaceDeclaration).getName()))
        .to.deep.equal(["Interface2", "Interface3"]);
    });
  });

  describe(nameof<Node>("isFirstNodeOnLine"), () => {
    function doTest(text: string, index: number, expected: boolean) {
      const { sourceFile } = getInfoFromText(text);
      expect(sourceFile.getFirstChildIfKindOrThrow(SyntaxKind.SyntaxList).getChildren()[index].isFirstNodeOnLine()).to.equal(expected);
    }

    it("should be true if it is and it's on the first line", () => {
      doTest("    interface MyTest {}", 0, true);
    });

    it("should be true if it is and on a line within the file", () => {
      doTest("interface MyTest {}\n    \tclass Test {}", 1, true);
    });

    it("should be false if there's something else and it's the first line", () => {
      doTest("    interface MyTest {} class Test {}", 1, false);
    });

    it("should be false if there's something else and it's on a line within the file", () => {
      doTest("\n\ninterface MyTest {\n} class Test {}", 1, false);
    });
  });

  describe(nameof<Node>("replaceWithText"), () => {
    function doTest(startText: string, replaceText: string | WriterFunction, expectedText: string) {
      const { sourceFile } = getInfoFromText(startText);
      const varDeclaration = sourceFile.getVariableDeclarations()[0];
      const propAccess = varDeclaration.getInitializerOrThrow() as PropertyAccessExpression;
      let newNode: Node;
      if (typeof replaceText === "string")
        newNode = propAccess.replaceWithText(replaceText);
      else
        newNode = propAccess.replaceWithText(replaceText);
      expect(newNode.getText()).to.equal(getReplaceTextAsString());
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(propAccess.wasForgotten()).to.be.true;

      function getReplaceTextAsString() {
        if (typeof replaceText === "string")
          return replaceText;

        const writer = new CodeBlockWriter();
        replaceText(writer);
        return writer.toString();
      }
    }

    it("should replace when using a string", () => {
      doTest("var t = Some.Prop.Access.Expression;", "NewText", "var t = NewText;");
    });

    it("should replace when using a writer", () => {
      doTest("var t = Some.Prop.Access.Expression;", writer => writer.write("NewText"), "var t = NewText;");
    });

    it("should replace the text for a source file", () => {
      const { sourceFile } = getInfoFromText("var t = Some.Prop.Access;");
      const result = sourceFile.replaceWithText("var t;");
      expect(sourceFile.getFullText()).to.equal("var t;"); // in this case, it will not forget the source file
      expect(result).to.equal(sourceFile);
    });

    it("should not replace the jsdoc text", () => {
      const { firstChild, sourceFile } = getInfoFromText("/**\n * Testing\n */\nclass MyClass {}");
      const result = firstChild.replaceWithText("var t;");
      expect(sourceFile.getFullText()).to.equal("var t;");
      expect(result).to.equal(sourceFile.getStatements()[0]);
    });

    it("should replace midway through a prop access expression", () => {
      const { sourceFile } = getInfoFromText("var t = this.writer.space();");
      const varDeclaration = sourceFile.getVariableDeclarations()[0];
      const propAccess = ((varDeclaration.getInitializerOrThrow() as CallExpression).getExpression() as PropertyAccessExpression).getExpression();
      propAccess.replaceWithText("writer");
      expect(sourceFile.getFullText()).to.equal("var t = writer.space();");
    });

    it("should throw when replacing with more than one node", () => {
      const { sourceFile } = getInfoFromText("var t = Some.Prop.Access;");
      const varDeclaration = sourceFile.getVariableDeclarations()[0];
      const propAccess = varDeclaration.getInitializerOrThrow() as PropertyAccessExpression;
      expect(() => {
        propAccess.replaceWithText("SomeTest; Test");
      }).to.throw();
    });

    it("should replace identifier in property access expression with a call expression", () => {
      const { sourceFile } = getInfoFromText("Some.Prop.Access.Expr;");
      const someIdentifier = sourceFile.getFirstDescendantOrThrow(d => d.getKind() === SyntaxKind.Identifier && d.getText() === "Some");
      someIdentifier.replaceWithText("Some()");
      expect(sourceFile.getFullText()).to.equal("Some().Prop.Access.Expr;");
    });

    it("should replace call expression identifier deep in a property access expression", () => {
      const { sourceFile } = getInfoFromText("Some().Prop.Access.Expr;");
      const someIdentifier = sourceFile.getFirstDescendantOrThrow(d => d.getKind() === SyntaxKind.Identifier && d.getText() === "Some");
      someIdentifier.replaceWithText("Some()");
      expect(sourceFile.getFullText()).to.equal("Some()().Prop.Access.Expr;");
    });

    describe("template literals", () => {
      function doTemplateTest(
        startText: string,
        kind: SyntaxKind,
        replaceText: string | WriterFunction,
        expectedNodeText: string,
        expectedText: string,
      ) {
        const { sourceFile } = getInfoFromText(startText);
        const node = sourceFile.getFirstDescendantByKindOrThrow(kind);
        const newNode = typeof replaceText === "string" ? node.replaceWithText(replaceText) : node.replaceWithText(replaceText);
        expect(newNode.getText()).to.equal(expectedNodeText);
        expect(sourceFile.getFullText()).to.equal(expectedText);
      }

      const startText = "function f() {\n      const s = `a ${1}\nb ${2} c`;\n}";

      it("should not indent newlines when replacing a template span", () => {
        doTemplateTest(startText, SyntaxKind.TemplateSpan, "1}\nnew ${", "1}\nnew ${", "function f() {\n      const s = `a ${1}\nnew ${2} c`;\n}");
      });

      it("should not indent newlines when replacing a template span with a writer", () => {
        doTemplateTest(
          startText,
          SyntaxKind.TemplateSpan,
          writer => writer.write("1}\nnew ${"),
          "1}\nnew ${",
          "function f() {\n      const s = `a ${1}\nnew ${2} c`;\n}",
        );
      });

      it("should not indent newlines when replacing a template middle", () => {
        doTemplateTest(startText, SyntaxKind.TemplateMiddle, "}\nnew ${", "}\nnew ${", "function f() {\n      const s = `a ${1}\nnew ${2} c`;\n}");
      });

      it("should not indent newlines when replacing a template tail", () => {
        doTemplateTest(startText, SyntaxKind.TemplateTail, "}\nnew`", "}\nnew`", "function f() {\n      const s = `a ${1}\nb ${2}\nnew`;\n}");
      });

      it("should not indent newlines when replacing a template literal type span", () => {
        doTemplateTest(
          "namespace N {\n    type T = `a ${string}\nb ${number} c`;\n}",
          SyntaxKind.TemplateLiteralTypeSpan,
          "string}\nnew ${",
          "string}\nnew ${",
          "namespace N {\n    type T = `a ${string}\nnew ${number} c`;\n}",
        );
      });

      it("should keep whitespace that's in the replacement text", () => {
        doTemplateTest(startText, SyntaxKind.TemplateSpan, "1}\n  new ${", "1}\n  new ${", "function f() {\n      const s = `a ${1}\n  new ${2} c`;\n}");
      });
    });
  });

  describe(nameof<Node>("print"), () => {
    const nodeText = "class MyClass {\n    // comment\n    prop: string;\n}";
    const { sourceFile, firstChild } = getInfoFromText(nodeText);

    it("should print the source file", () => {
      expect(sourceFile.print()).to.equal(nodeText + "\n");
    });

    it("should print the node", () => {
      expect(firstChild.print()).to.equal(nodeText);
    });

    it("should print the node with different newlines", () => {
      expect(firstChild.print({ newLineKind: NewLineKind.CarriageReturnLineFeed })).to.equal(nodeText.replace(/\n/g, "\r\n"));
    });

    it("should not mutate the provided options object", () => {
      const options = Object.freeze({ removeComments: true });
      expect(firstChild.print(options)).to.equal("class MyClass {\n    prop: string;\n}");
    });
  });

  describe(nameof<Node>("formatText"), () => {
    function doTest(text: string, getNode: (sourceFile: SourceFile) => Node, expectedText: string, settings: FormatCodeSettings = {}) {
      const { sourceFile } = getInfoFromText(text);
      getNode(sourceFile).formatText(settings);
      expect(sourceFile.getFullText()).to.equal(expectedText);
    }

    it("should format only the provided node", () => {
      doTest(
        "class Test{\n   prop:string;\n  }\nclass Test2{\n   prop:string;\n  }\n",
        f => f.getClassOrThrow("Test2"),
        "class Test{\n   prop:string;\n  }\nclass Test2 {\n    prop: string;\n}\n",
      );
    });

    it("should format only the provided node with the specified settings", () => {
      doTest(
        "class Test{\n\tprop:string;\n}\n       /** Testing */\nclass Test2{\n\t prop:string;\n\t}\n",
        f => f.getClassOrThrow("Test2"),
        "class Test{\n\tprop:string;\n}\n/** Testing */\nclass Test2 {\n  prop: string;\n}\n",
        {
          convertTabsToSpaces: true,
          indentSize: 2,
        },
      );
    });
  });

  describe(nameof<Node>("prependWhitespace"), () => {
    function doTest(text: string, getNode: (sourceFile: SourceFile) => Node, newText: string | WriterFunction, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const node = getNode(sourceFile);
      node.prependWhitespace(newText);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(node.wasForgotten()).to.be.false;
    }

    it("should prepend whitespace", () => {
      doTest(
        "class Test{\n  prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        "  \t\n ",
        "class Test{\n    \t\n prop:string;\n}",
      );
    });

    it("should prepend whitespace when using a writer", () => {
      doTest(
        "class Test{\n  prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        writer => writer.space(),
        "class Test{\n   prop:string;\n}",
      );
    });

    it("should not add extra indentation after newlines when prepending whitespace with a writer", () => {
      doTest(
        "class Test{\n  prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        writer => writer.newLine().write("  "),
        "class Test{\n  \n  prop:string;\n}",
      );
      doTest(
        "class Test{\n  prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        writer => writer.newLine().indent(() => writer.space()),
        "class Test{\n  \n     prop:string;\n}",
      );
    });

    it("should not indent newlines when prepending whitespace to a jsx attribute", () => {
      function doJsxTest(whitespace: string | WriterFunction, expectedPrefix: string) {
        const { sourceFile } = getInfoFromText(
          `const MyComponent = () => {\n    return (\n        <div\n            className="my-class"\n        >\n            Text\n        </div>\n    );\n};\n`,
          { isJsx: true },
        );
        const jsxEl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxOpeningElement);
        const newAttr = jsxEl.addAttribute({ name: "align", initializer: `"center"` }, { useNewLines: false });
        newAttr.prependWhitespace(whitespace);
        expect(sourceFile.getFullText()).to.equal(
          `const MyComponent = () => {\n    return (\n        <div\n            className="my-class" ${expectedPrefix}align="center"\n        >\n            Text\n        </div>\n    );\n};\n`,
        );
        expect(newAttr.wasForgotten()).to.be.false;
      }

      doJsxTest("\n    ", "\n    ");
      doJsxTest("\n ", "\n ");
      doJsxTest("\n", "\n");
      doJsxTest("\n\n    ", "\n\n    ");
      doJsxTest("\n            ", "\n            ");
      doJsxTest(writer => writer.newLine().write("    "), "\n    ");
    });

    it("should normalize newlines using manipulation settings", () => {
      const { project, sourceFile } = getInfoFromText("class Test {\r\n    prop: string;\r\n}");
      project.manipulationSettings.set({ newLineKind: NewLineKind.CarriageReturnLineFeed });
      const prop = sourceFile.getClassOrThrow("Test").getProperties()[0];
      prop.prependWhitespace("\n    ");
      expect(sourceFile.getFullText()).to.equal("class Test {\r\n    \r\n    prop: string;\r\n}");
    });

    it("should throw if providing non-whitespace text", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.prependWhitespace("testing")).to.throw(errors.InvalidOperationError);
      expect(() => sourceFile.prependWhitespace(writer => writer.write("testing"))).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Node>("appendWhitespace"), () => {
    function doTest(text: string, getNode: (sourceFile: SourceFile) => Node, newText: string | WriterFunction, expectedText: string) {
      const { sourceFile } = getInfoFromText(text);
      const node = getNode(sourceFile);
      node.appendWhitespace(newText);
      expect(sourceFile.getFullText()).to.equal(expectedText);
      expect(node.wasForgotten()).to.be.false;
    }

    it("should append whitespace", () => {
      doTest(
        "class Test{\n  prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        "  \t\n ",
        "class Test{\n  prop:string;  \t\n \n}",
      );
    });

    it("should append whitespace when using a writer", () => {
      doTest(
        "class Test{\n  prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        writer => writer.space(),
        "class Test{\n  prop:string; \n}",
      );
    });

    it("should not add extra indentation after newlines when appending whitespace", () => {
      doTest(
        "class Test{\n    prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        "\n    ",
        "class Test{\n    prop:string;\n    \n}",
      );
      doTest(
        "class Test{\n    prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        writer => writer.newLine(),
        "class Test{\n    prop:string;\n\n}",
      );
      doTest(
        "class Test{\n    prop:string;\n}",
        f => f.getClassOrThrow("Test").getProperties()[0],
        writer => writer.newLine().write("  "),
        "class Test{\n    prop:string;\n  \n}",
      );
    });

    it("should normalize newlines using manipulation settings", () => {
      const { project, sourceFile } = getInfoFromText("class Test {\r\n    prop: string;\r\n}");
      project.manipulationSettings.set({ newLineKind: NewLineKind.CarriageReturnLineFeed });
      const prop = sourceFile.getClassOrThrow("Test").getProperties()[0];
      prop.appendWhitespace("\n    ");
      expect(sourceFile.getFullText()).to.equal("class Test {\r\n    prop: string;\r\n    \r\n}");
    });

    it("should throw if providing non-whitespace text", () => {
      const { sourceFile } = getInfoFromText("");
      expect(() => sourceFile.appendWhitespace("testing")).to.throw(errors.InvalidOperationError);
      expect(() => sourceFile.appendWhitespace(writer => writer.write("testing"))).to.throw(errors.InvalidOperationError);
    });
  });

  describe(nameof<Node>("getLeadingCommentRanges"), () => {
    it("should return nothing for a source file", () => {
      const { sourceFile } = getInfoFromText("// before1\nvar t = 5;");
      expect(sourceFile.getLeadingCommentRanges().length).to.equal(0);
    });

    it("should get the leading comment ranges", () => {
      const { firstChild } = getInfoFromText("// before1\n// before2\n/* before3 */var t = 5; // after");
      expect(firstChild.getLeadingCommentRanges().map(r => r.getText())).to.deep.equal(["// before1", "// before2", "/* before3 */"]);
    });

    it("should forget the leading comment range after forgetting the node", () => {
      const { firstChild } = getInfoFromText("// before\nvar t = 5;");
      const commentRange = firstChild.getLeadingCommentRanges()[0];
      expect(commentRange).to.not.be.undefined;
      firstChild.forget();
      expect(commentRange.wasForgotten()).to.be.true;
      expect(() => commentRange.getText()).to.throw(errors.InvalidOperationError);
    });

    it("should forget a leading comment range after a manipulation", () => {
      const { firstChild, sourceFile } = getInfoFromText("// before\nvar t = 5;");
      const commentRange = firstChild.getLeadingCommentRanges()[0];
      expect(commentRange).to.not.be.undefined;
      sourceFile.addEnum({ name: "Enum" });
      expect(commentRange.wasForgotten()).to.be.true;
      expect(() => commentRange.getText()).to.throw(errors.InvalidOperationError);
      expect(firstChild.getLeadingCommentRanges()[0].getText()).to.equal("// before");
    });
  });

  describe(nameof<Node>("getTrailingCommentRanges"), () => {
    it("should get the trailing comment ranges", () => {
      const { firstChild } = getInfoFromText("// before\nvar t = 5; // after1\n// after2\n/* after3 */");
      expect(firstChild.getTrailingCommentRanges().map(r => r.getText())).to.deep.equal(["// after1"]);
    });

    it("should return the comment ranges for syntax kinds", () => {
      const { sourceFile } = getInfoFromText("var t = 5; /* testing */");
      expect(sourceFile.getChildSyntaxListOrThrow().getTrailingCommentRanges().map(r => r.getText())).to.deep.equal(["/* testing */"]);
    });

    it("should get the trailing comment ranges when there are multiple", () => {
      const { firstChild } = getInfoFromText("// before\nvar t = 5; /* after1 *//* after2 *//* after3 */");
      expect(firstChild.getTrailingCommentRanges().map(r => r.getText())).to.deep.equal(["/* after1 */", "/* after2 */", "/* after3 */"]);
    });

    it("should forget the trailing comment range after forgetting the node", () => {
      const { firstChild } = getInfoFromText("var t = 5; // after");
      const commentRange = firstChild.getTrailingCommentRanges()[0];
      expect(commentRange).to.not.be.undefined;
      firstChild.forget();
      expect(commentRange.wasForgotten()).to.be.true;
      expect(() => commentRange.getText()).to.throw(errors.InvalidOperationError);
    });

    it("should forget a trailing comment range after a manipulation", () => {
      const { firstChild, sourceFile } = getInfoFromText("var t = 5; // after");
      const commentRange = firstChild.getTrailingCommentRanges()[0];
      expect(commentRange).to.not.be.undefined;
      sourceFile.insertEnum(0, { name: "Enum" });
      expect(commentRange.wasForgotten()).to.be.true;
      expect(() => commentRange.getText()).to.throw(errors.InvalidOperationError);
      expect(firstChild.getTrailingCommentRanges()[0].getText()).to.equal("// after");
    });
  });

  describe(nameof<Node>("getTrailingTriviaEnd"), () => {
    function doTest(text: string, expected: number) {
      const { firstChild } = getInfoFromText(text);
      expect(firstChild.getTrailingTriviaEnd()).to.equal(expected);
    }

    it("should get the trailing trivia end at a new line", () => {
      const startText = "   var t = 5; // testing";
      doTest(startText + "\n //next", startText.length);
    });

    it("should get the trailing trivia end at the next significant token", () => {
      const startText = "   var t = 5; /* testing */ /* next */ \t ";
      doTest(startText + "var m = 4;", startText.length);
    });

    it("should get the trailing trivia end at the end of a file", () => {
      const startText = "var t = 5; \t  \t";
      doTest(startText, startText.length);
    });

    it("should return the end of the file for a source file", () => {
      const { sourceFile } = getInfoFromText("var t = 5; \t\n\n\n");
      expect(sourceFile.getTrailingTriviaEnd()).to.equal(sourceFile.getEnd());
    });
  });

  describe(nameof<Node>("getTrailingTriviaWidth"), () => {
    function doTest(text: string, expected: number) {
      const { firstChild } = getInfoFromText(text);
      expect(firstChild.getTrailingTriviaWidth()).to.equal(expected);
    }

    it("should get the trailing trivia width", () => {
      const startText = "var t = 5;";
      const triviaText = "\t  \t /* testing */  \t";
      doTest(startText + triviaText, triviaText.length);
    });
  });

  describe(nameof<Node>("forEachChild"), () => {
    function doNodeCbSyntaxKindTest(node: Node, expectedKinds: SyntaxKind[], callback?: (child: Node) => unknown, expectedReturnValue?: Node) {
      const foundKinds: SyntaxKind[] = [];
      const returnValue = node.forEachChild<unknown>(child => {
        foundKinds.push(child.getKind());
        if (callback)
          return callback(child);
        else
          return undefined;
      });
      expect(foundKinds).to.deep.equal(expectedKinds);
      expect(returnValue).to.deep.equal(expectedReturnValue);
    }

    it("should iterate over all the children of a source file", () => {
      const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
      doNodeCbSyntaxKindTest(sourceFile, [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration, SyntaxKind.EndOfFile]);
    });

    it("should iterate over all the children when it includes an array", () => {
      const { firstChild } = getInfoFromText("class Test { prop: string; method() {} }");
      doNodeCbSyntaxKindTest(firstChild, [SyntaxKind.Identifier, SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration]);
    });

    it("should stop iteration when returning a node in a callback and return it", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("class Test { prop: string; method() {} }");
      doNodeCbSyntaxKindTest(firstChild, [SyntaxKind.Identifier, SyntaxKind.PropertyDeclaration], node => {
        if (node.getKind() === SyntaxKind.PropertyDeclaration)
          return node;
        return undefined;
      }, firstChild.getProperties()[0]);
    });

    function doNodeArrayCbSyntaxKindTest(node: Node, expectedNodeKinds: SyntaxKind[], expectedArrayKinds: SyntaxKind[][], forceStop = false) {
      const foundNodeKinds: SyntaxKind[] = [];
      const foundArrayKinds: SyntaxKind[][] = [];
      node.forEachChild<number>(child => {
        foundNodeKinds.push(child.getKind());
        return undefined;
      }, childArray => {
        foundArrayKinds.push(childArray.map(c => c.getKind()));
        if (forceStop)
          return 1; // return truthy value
        return undefined;
      });

      expect(foundNodeKinds).to.deep.equal(expectedNodeKinds);
      expect(foundArrayKinds).to.deep.equal(expectedArrayKinds);
    }

    it("should iterate over all the children when it includes an array when using an array callback", () => {
      const { firstChild } = getInfoFromText("export class Test { prop: string; method() {} }");
      doNodeArrayCbSyntaxKindTest(firstChild, [SyntaxKind.Identifier], [
        [SyntaxKind.ExportKeyword],
        [SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration],
      ]);
    });

    it("should stop iteration when returning a value in an array callback", () => {
      const { firstChild } = getInfoFromText("export class Test { prop: string; method() {} }");
      doNodeArrayCbSyntaxKindTest(firstChild, [], [[SyntaxKind.ExportKeyword]], true);
    });

    it("should return the value in an array callback", () => {
      const { firstChild } = getInfoFromText("class Test { prop: string; method() {} }");
      const value = firstChild.forEachChild(() => {
        return undefined as any as boolean;
      }, () => {
        return true;
      });
      expect(value).to.equal(true);
    });

    it("should not stop when both callbacks don't return values", () => {
      const { firstChild } = getInfoFromText("class Test { prop: string; method() {} }");
      const foundNodeKinds: SyntaxKind[] = [];
      const foundArrayKinds: SyntaxKind[][] = [];
      firstChild.forEachChild(node => {
        foundNodeKinds.push(node.getKind());
      }, nodeArray => {
        foundArrayKinds.push(nodeArray.map(n => n.getKind()));
      });
      expect(foundNodeKinds).to.deep.equal([SyntaxKind.Identifier]);
      expect(foundArrayKinds).to.deep.equal([[SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration]]);
    });

    it("should be able to modify nodes midway through", () => {
      const { sourceFile } = getInfoFromText("const t = 5;");
      const variable = sourceFile.getVariableDeclarationOrThrow("t");
      const nodeTexts: string[] = [];
      variable.forEachChild(node => {
        if (Node.isIdentifier(node))
          variable.setType("any");
        nodeTexts.push(node.getText());
      });

      expect(nodeTexts).to.deep.equal([
        "t",
        "5",
      ]);
    });

    it("should not go over a node that was deleted on a previous iteration", () => {
      const { sourceFile } = getInfoFromText("const t = 5;");
      const variable = sourceFile.getVariableDeclarationOrThrow("t");
      const nodeTexts: string[] = [];
      variable.forEachChild(node => {
        if (Node.isIdentifier(node))
          variable.removeInitializer();
        nodeTexts.push(node.getText());
      });

      expect(nodeTexts).to.deep.equal([
        "t",
      ]);
    });
  });

  describe(nameof<Node>("forEachDescendant"), () => {
    function doNodeCbSyntaxKindTest(
      node: Node,
      expectedKinds: SyntaxKind[],
      callback?: (node: Node, stop: ForEachDescendantTraversalControl) => unknown,
      expectedReturnValue?: Node,
    ) {
      const foundKinds: SyntaxKind[] = [];
      const returnValue = node.forEachDescendant<unknown>((child, traversal) => {
        foundKinds.push(child.getKind());
        if (callback) {
          const result = callback(child, traversal);
          if (result)
            return result;
        }
        return undefined;
      });
      expect(foundKinds).to.deep.equal(expectedKinds);
      expect(returnValue).to.deep.equal(expectedReturnValue);
    }

    it("should iterate over all the descendants of a source file", () => {
      const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
      doNodeCbSyntaxKindTest(sourceFile, [
        SyntaxKind.ClassDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.InterfaceDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.EndOfFile,
      ]);
    });

    it("should iterate until stop is called when at the child level", () => {
      const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
      doNodeCbSyntaxKindTest(sourceFile, [
        SyntaxKind.ClassDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.InterfaceDeclaration,
      ], (node, traversal) => {
        if (node.getKind() === SyntaxKind.InterfaceDeclaration)
          traversal.stop();
      });
    });

    it("should iterate until stop is called when at the grandchild level", () => {
      const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
      doNodeCbSyntaxKindTest(sourceFile, [
        SyntaxKind.ClassDeclaration,
        SyntaxKind.Identifier,
      ], (node, traversal) => {
        if (node.getKind() === SyntaxKind.Identifier)
          traversal.stop();
      });
    });

    it("should iterate until a node is returned", () => {
      const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
      doNodeCbSyntaxKindTest(sourceFile, [
        SyntaxKind.ClassDeclaration,
        SyntaxKind.Identifier,
      ], node => {
        if (node.getKind() === SyntaxKind.Identifier)
          return node;
        return undefined;
      }, sourceFile.getClasses()[0].getNameNodeOrThrow());
    });

    it("should skip looking at the descendants when calling skip", () => {
      const { sourceFile } = getInfoFromText("class Test { prop: string; } interface Interface {}");
      doNodeCbSyntaxKindTest(sourceFile, [
        SyntaxKind.ClassDeclaration,
        SyntaxKind.InterfaceDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.EndOfFile,
      ], (node, traversal) => {
        if (node.getKind() === SyntaxKind.ClassDeclaration)
          traversal.skip();
      });
    });

    it("should go up to the parent when calling up", () => {
      const { sourceFile } = getInfoFromText("class Test { prop: string; prop2: string; } interface Interface {}");
      doNodeCbSyntaxKindTest(sourceFile, [
        SyntaxKind.ClassDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.PropertyDeclaration,
        SyntaxKind.InterfaceDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.EndOfFile,
      ], (node, traversal) => {
        if (node.getKind() === SyntaxKind.PropertyDeclaration)
          traversal.up();
      });
    });

    function doNodeArrayCbSyntaxKindTest(
      node: Node,
      expectedNodeKinds: SyntaxKind[],
      expectedArrayKinds: SyntaxKind[][],
      arrayCallback?: (children: Node[], traversal: ForEachDescendantTraversalControl) => unknown,
      nodeCallback?: (node: Node, traversal: ForEachDescendantTraversalControl) => unknown,
      expectedReturnValue?: Node,
    ) {
      const foundNodeKinds: SyntaxKind[] = [];
      const foundArrayKinds: SyntaxKind[][] = [];
      const returnValue = node.forEachDescendant<unknown>((child, traversal) => {
        foundNodeKinds.push(child.getKind());
        if (nodeCallback) {
          const result = nodeCallback(child, traversal);
          if (result)
            return result;
        }
        return undefined;
      }, (childArray, traversal) => {
        foundArrayKinds.push(childArray.map(c => c.getKind()));
        if (arrayCallback) {
          const result = arrayCallback(childArray, traversal);
          if (result)
            return result;
        }
        return undefined;
      });

      expect(foundNodeKinds).to.deep.equal(expectedNodeKinds);
      expect(foundArrayKinds).to.deep.equal(expectedArrayKinds);
      expect(returnValue).to.deep.equal(expectedReturnValue);
    }

    it("should iterate all the descendants when using an array callback", () => {
      const { sourceFile } = getInfoFromText("export class Test { prop; method() {} } interface Test { prop; }");
      doNodeArrayCbSyntaxKindTest(
        sourceFile,
        [
          SyntaxKind.Identifier,
          SyntaxKind.Identifier,
          SyntaxKind.Identifier,
          SyntaxKind.Block,
          SyntaxKind.Identifier,
          SyntaxKind.Identifier,
          SyntaxKind.EndOfFile,
        ],
        [
          [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          [SyntaxKind.ExportKeyword],
          [SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration],
          [SyntaxKind.PropertySignature],
        ],
      );
    });

    it("should stop iteration when calling stop in an array callback at the child level", () => {
      const { sourceFile } = getInfoFromText("export class Test { prop: string; method() {} } interface Test { prop: string; }");
      doNodeArrayCbSyntaxKindTest(sourceFile, [], [
        [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
      ], (nodes, traversal) => {
        if (nodes.some(n => n.getKind() === SyntaxKind.ClassDeclaration))
          traversal.stop();
      });
    });

    it("should stop iteration when calling stop in an array callback at the grandchild level", () => {
      const { sourceFile } = getInfoFromText("export class Test { prop: string; method() {} } interface Test { prop: string; }");
      doNodeArrayCbSyntaxKindTest(sourceFile, [SyntaxKind.Identifier], [
        [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
        [SyntaxKind.ExportKeyword],
        [SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration],
      ], (nodes, traversal) => {
        if (nodes.some(n => n.getKind() === SyntaxKind.PropertyDeclaration))
          traversal.stop();
      });
    });

    it("should return a value from the array callback", () => {
      const { sourceFile } = getInfoFromText("export class Test { prop: string; method() {} } interface Test { prop: string; }");
      doNodeArrayCbSyntaxKindTest(
        sourceFile,
        [SyntaxKind.Identifier],
        [
          [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          [SyntaxKind.ExportKeyword],
          [SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration],
        ],
        nodes => {
          return nodes.find(n => n.getKind() === SyntaxKind.PropertyDeclaration);
        },
        undefined,
        sourceFile.getClassOrThrow("Test").getPropertyOrThrow("prop"),
      );
    });

    it("should skip looking at the descendants when calling skip on an array callback", () => {
      const { sourceFile } = getInfoFromText("class Test { prop: string; prop2: string; } interface Interface { prop: string; }");
      doNodeArrayCbSyntaxKindTest(
        sourceFile,
        [SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.StringKeyword, SyntaxKind.EndOfFile],
        [
          [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          [SyntaxKind.PropertyDeclaration, SyntaxKind.PropertyDeclaration],
          [SyntaxKind.PropertySignature],
        ],
        (nodes, traversal) => {
          if (nodes.some(n => n.getKind() === SyntaxKind.PropertyDeclaration))
            traversal.skip();
        },
      );
    });

    it("should go up to the parent when calling up", () => {
      const { sourceFile } = getInfoFromText("class Test { prop: string; prop2: string; } interface Interface { prop: string; }");
      doNodeArrayCbSyntaxKindTest(
        sourceFile,
        [SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.StringKeyword, SyntaxKind.EndOfFile],
        [
          [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          [SyntaxKind.PropertySignature],
        ],
        undefined,
        (node, traversal) => {
          if (node.getText() === "Test")
            traversal.up();
        },
      );
    });

    it("should be able to modify nodes midway through", () => {
      const { sourceFile } = getInfoFromText("const t = 5;");
      const nodeTexts: string[] = [];
      sourceFile.forEachDescendant(node => {
        if (Node.isTyped(node))
          node.setType("any");
        nodeTexts.push(node.getText());
      });

      expect(nodeTexts).to.deep.equal([
        "const t = 5;",
        "const t = 5",
        "t: any = 5",
        "t",
        "any",
        "5",
        "", // end of file token
      ]);
    });

    it("should not go over a node that was deleted on a previous iteration", () => {
      const { sourceFile } = getInfoFromText("let t: any = 5;");
      const nodeTexts: string[] = [];
      sourceFile.forEachDescendant(node => {
        if (Node.isInitializerExpressionable(node))
          node.removeInitializer();
        if (Node.isTyped(node))
          node.removeType();
        nodeTexts.push(node.getText());
      });

      expect(nodeTexts).to.deep.equal([
        "let t: any = 5;",
        "let t: any = 5",
        "t",
        "t",
        "", // end of file token
      ]);
    });

    it("should not error when the current node is forgotten/removed", () => {
      const { sourceFile } = getInfoFromText("class Test {} interface Test2 {}");
      const nodeTexts: string[] = [];
      sourceFile.forEachDescendant(node => {
        nodeTexts.push(node.getText());
        if (Node.isClassDeclaration(node))
          node.remove();
      });

      expect(nodeTexts).to.deep.equal([
        "class Test {}",
        "interface Test2 {}",
        "Test2",
        "", // end of file token
      ]);
    });

    it("should iterate in pre-order when TreeOrder.Pre is explicitly passed", () => {
      const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
      const foundKinds: SyntaxKind[] = [];
      const result = sourceFile.forEachDescendant(TreeOrder.Pre, node => {
        foundKinds.push(node.getKind());
        return undefined;
      });
      assert<IsExact<typeof result, undefined>>(true);
      expect(foundKinds).to.deep.equal([
        SyntaxKind.ClassDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.InterfaceDeclaration,
        SyntaxKind.Identifier,
        SyntaxKind.EndOfFile,
      ]);
    });

    describe("post-order", () => {
      function doPostOrderNodeCbSyntaxKindTest(
        node: Node,
        expectedKinds: SyntaxKind[],
        callback?: (node: Node, traversal: ForEachDescendantTraversalControl) => unknown,
        expectedReturnValue?: Node,
      ) {
        const foundKinds: SyntaxKind[] = [];
        const returnValue = node.forEachDescendant<unknown>(TreeOrder.Post, (child, traversal) => {
          foundKinds.push(child.getKind());
          if (callback) {
            const result = callback(child, traversal);
            if (result)
              return result;
          }
          return undefined;
        });
        expect(foundKinds).to.deep.equal(expectedKinds);
        expect(returnValue).to.deep.equal(expectedReturnValue);
      }

      it("should iterate over all descendants in post-order (left-to-right children before parent)", () => {
        const { sourceFile } = getInfoFromText("class Test { prop: string; } interface Interface {}");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier, // Test
          SyntaxKind.Identifier, // prop
          SyntaxKind.StringKeyword, // string
          SyntaxKind.PropertyDeclaration,
          SyntaxKind.ClassDeclaration,
          SyntaxKind.Identifier, // Interface
          SyntaxKind.InterfaceDeclaration,
          SyntaxKind.EndOfFile,
        ]);
      });

      it("should infer return type cleanly for overloads with TreeOrder", () => {
        const { sourceFile } = getInfoFromText("class Test {}");
        const found = sourceFile.forEachDescendant(TreeOrder.Post, node => {
          if (Node.isIdentifier(node))
            return node;
          return undefined;
        });
        assert<IsExact<typeof found, Identifier | undefined>>(true);
        expect(found?.getText()).to.equal("Test");
      });

      it("should iterate until stop is called at the child level", () => {
        const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier,
          SyntaxKind.ClassDeclaration,
        ], (node, traversal) => {
          if (node.getKind() === SyntaxKind.ClassDeclaration)
            traversal.stop();
        });
      });

      it("should iterate until stop is called at the grandchild level without visiting parent", () => {
        const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier,
        ], (node, traversal) => {
          if (node.getKind() === SyntaxKind.Identifier)
            traversal.stop();
        });
      });

      it("should stop and return a truthy value without visiting parent or remaining siblings", () => {
        const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier,
        ], node => {
          if (node.getKind() === SyntaxKind.Identifier)
            return node;
          return undefined;
        }, sourceFile.getClasses()[0].getNameNodeOrThrow());
      });

      it("should treat skip as a safe no-op in post-order", () => {
        const { sourceFile } = getInfoFromText("class Test { prop: string; } interface Interface {}");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier,
          SyntaxKind.Identifier,
          SyntaxKind.StringKeyword,
          SyntaxKind.PropertyDeclaration,
          SyntaxKind.ClassDeclaration,
          SyntaxKind.Identifier,
          SyntaxKind.InterfaceDeclaration,
          SyntaxKind.EndOfFile,
        ], (node, traversal) => {
          if (node.getKind() === SyntaxKind.PropertyDeclaration || node.getKind() === SyntaxKind.ClassDeclaration)
            traversal.skip();
        });
      });

      it("should skip remaining siblings and continue to the parent when calling up", () => {
        const { sourceFile } = getInfoFromText("class Test { prop: string; prop2: string; } interface Interface {}");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier, // Test
          SyntaxKind.Identifier, // prop
          SyntaxKind.StringKeyword, // string
          SyntaxKind.PropertyDeclaration, // prop: string; -> calls up(), skipping prop2
          SyntaxKind.ClassDeclaration, // parent is still visited
          SyntaxKind.Identifier, // Interface
          SyntaxKind.InterfaceDeclaration,
          SyntaxKind.EndOfFile,
        ], (node, traversal) => {
          if (node.getKind() === SyntaxKind.PropertyDeclaration)
            traversal.up();
        });
      });

      it("should skip remaining siblings at the great-grandchild level and visit parent property", () => {
        const { sourceFile } = getInfoFromText("class Test { prop: string; prop2: number; }");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier, // Test
          SyntaxKind.Identifier, // prop -> calls up(), skipping string
          SyntaxKind.PropertyDeclaration, // prop: string;
          SyntaxKind.Identifier, // prop2
          SyntaxKind.NumberKeyword, // number
          SyntaxKind.PropertyDeclaration, // prop2: number;
          SyntaxKind.ClassDeclaration,
          SyntaxKind.EndOfFile,
        ], (node, traversal) => {
          if (Node.isIdentifier(node) && node.getText() === "prop")
            traversal.up();
        });
      });

      it("should skip remaining top-level siblings when calling up on a direct child", () => {
        const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
        doPostOrderNodeCbSyntaxKindTest(sourceFile, [
          SyntaxKind.Identifier,
          SyntaxKind.ClassDeclaration,
        ], (node, traversal) => {
          if (node.getKind() === SyntaxKind.ClassDeclaration)
            traversal.up();
        });
      });

      function doPostOrderNodeArrayCbSyntaxKindTest(
        node: Node,
        expectedNodeKinds: SyntaxKind[],
        expectedArrayKinds: SyntaxKind[][],
        arrayCallback?: (children: Node[], traversal: ForEachDescendantTraversalControl) => unknown,
        nodeCallback?: (node: Node, traversal: ForEachDescendantTraversalControl) => unknown,
        expectedReturnValue?: Node,
      ) {
        const foundNodeKinds: SyntaxKind[] = [];
        const foundArrayKinds: SyntaxKind[][] = [];
        const returnValue = node.forEachDescendant<unknown>(TreeOrder.Post, (child, traversal) => {
          foundNodeKinds.push(child.getKind());
          if (nodeCallback) {
            const result = nodeCallback(child, traversal);
            if (result)
              return result;
          }
          return undefined;
        }, (childArray, traversal) => {
          foundArrayKinds.push(childArray.map(c => c.getKind()));
          if (arrayCallback) {
            const result = arrayCallback(childArray, traversal);
            if (result)
              return result;
          }
          return undefined;
        });

        expect(foundNodeKinds).to.deep.equal(expectedNodeKinds);
        expect(foundArrayKinds).to.deep.equal(expectedArrayKinds);
        expect(returnValue).to.deep.equal(expectedReturnValue);
      }

      it("should iterate all descendants in post-order when using an array callback", () => {
        const { sourceFile } = getInfoFromText("export class Test { prop; method() {} } interface Test { prop; }");
        doPostOrderNodeArrayCbSyntaxKindTest(
          sourceFile,
          [
            SyntaxKind.Identifier, // Test (class)
            SyntaxKind.Identifier, // prop
            SyntaxKind.Identifier, // method
            SyntaxKind.Block,
            SyntaxKind.Identifier, // Test (interface)
            SyntaxKind.Identifier, // prop
            SyntaxKind.EndOfFile,
          ],
          [
            [SyntaxKind.ExportKeyword],
            [SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration],
            [SyntaxKind.PropertySignature],
            [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          ],
        );
      });

      it("should stop iteration when calling stop in an array callback", () => {
        const { sourceFile } = getInfoFromText("export class Test { prop: string; method() {} } interface Test { prop: string; }");
        doPostOrderNodeArrayCbSyntaxKindTest(
          sourceFile,
          [SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.StringKeyword, SyntaxKind.Identifier, SyntaxKind.Block],
          [
            [SyntaxKind.ExportKeyword],
            [SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration],
          ],
          (nodes, traversal) => {
            if (nodes.some(n => n.getKind() === SyntaxKind.PropertyDeclaration))
              traversal.stop();
          },
        );
      });

      it("should return a value from an array callback", () => {
        const { sourceFile } = getInfoFromText("export class Test { prop: string; method() {} } interface Test { prop: string; }");
        doPostOrderNodeArrayCbSyntaxKindTest(
          sourceFile,
          [SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.StringKeyword, SyntaxKind.Identifier, SyntaxKind.Block],
          [
            [SyntaxKind.ExportKeyword],
            [SyntaxKind.PropertyDeclaration, SyntaxKind.MethodDeclaration],
          ],
          nodes => nodes.find(n => n.getKind() === SyntaxKind.PropertyDeclaration),
          undefined,
          sourceFile.getClassOrThrow("Test").getPropertyOrThrow("prop"),
        );
      });

      it("should skip remaining siblings when calling up with an array callback", () => {
        const { sourceFile } = getInfoFromText("class Test { prop: string; prop2: string; } interface Interface { prop: string; }");
        doPostOrderNodeArrayCbSyntaxKindTest(
          sourceFile,
          [SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.StringKeyword, SyntaxKind.EndOfFile],
          [
            [SyntaxKind.PropertySignature],
            [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          ],
          undefined,
          (node, traversal) => {
            if (node.getText() === "Test")
              traversal.up();
          },
        );
      });

      it("should treat skip as a no-op in an array callback", () => {
        const { sourceFile } = getInfoFromText("class Test { prop: string; }");
        doPostOrderNodeArrayCbSyntaxKindTest(
          sourceFile,
          [SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.StringKeyword, SyntaxKind.EndOfFile],
          [
            [SyntaxKind.PropertyDeclaration],
            [SyntaxKind.ClassDeclaration],
          ],
          (nodes, traversal) => {
            if (nodes.some(n => n.getKind() === SyntaxKind.PropertyDeclaration))
              traversal.skip();
          },
        );
      });

      it("should visit array element descendants via cbNode before calling cbNodeArray for that array", () => {
        const { sourceFile } = getInfoFromText("export class Test { prop: string; } interface I {}");
        const events: string[] = [];
        sourceFile.forEachDescendant(
          TreeOrder.Post,
          node => {
            events.push(`node:${node.getKindName()}:${node.getText()}`);
          },
          nodes => {
            events.push(`array:[${nodes.map(n => n.getKindName()).join(",")}]`);
          },
        );

        expect(events).to.deep.equal([
          "array:[ExportKeyword]",
          "node:Identifier:Test",
          "node:Identifier:prop",
          "node:StringKeyword:string",
          "array:[PropertyDeclaration]",
          "node:Identifier:I",
          "array:[ClassDeclaration,InterfaceDeclaration]",
          "node:EndOfFile:",
        ]);
      });

      it("should skip remaining siblings when calling up from inside an array callback", () => {
        const { sourceFile } = getInfoFromText("export class Test { prop: string; } interface Interface { prop: string; }");
        doPostOrderNodeArrayCbSyntaxKindTest(
          sourceFile,
          [SyntaxKind.Identifier, SyntaxKind.Identifier, SyntaxKind.StringKeyword, SyntaxKind.EndOfFile],
          [
            [SyntaxKind.ExportKeyword],
            [SyntaxKind.PropertySignature],
            [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          ],
          (nodes, traversal) => {
            if (nodes.some(n => n.getKind() === SyntaxKind.ExportKeyword))
              traversal.up();
          },
        );
      });

      it("should skip remaining top-level siblings when calling up from a top-level array callback", () => {
        const { sourceFile } = getInfoFromText("class Test {} interface Interface {}");
        doPostOrderNodeArrayCbSyntaxKindTest(
          sourceFile,
          [SyntaxKind.Identifier, SyntaxKind.Identifier],
          [
            [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration],
          ],
          (nodes, traversal) => {
            if (nodes.some(n => n.getKind() === SyntaxKind.ClassDeclaration))
              traversal.up();
          },
        );
      });

      it("should filter forgotten nodes from array callbacks after child mutations", () => {
        const { sourceFile } = getInfoFromText("class A {} class B {}");
        const seenArrays: string[][] = [];
        sourceFile.forEachDescendant(
          TreeOrder.Post,
          node => {
            if (Node.isIdentifier(node) && node.getText() === "A")
              node.getParentIfKindOrThrow(SyntaxKind.ClassDeclaration).remove();
          },
          nodes => {
            seenArrays.push(nodes.map(n => n.getText()));
          },
        );

        expect(seenArrays).to.deep.equal([["class B {}"]]);
      });

      it("should skip calling cbNodeArray when all nodes in the array are forgotten during child traversal", () => {
        const { sourceFile } = getInfoFromText("class A {} class B {}");
        const seenArrays: string[][] = [];
        sourceFile.forEachDescendant(
          TreeOrder.Post,
          node => {
            if (Node.isIdentifier(node))
              node.getParentIfKindOrThrow(SyntaxKind.ClassDeclaration).remove();
          },
          nodes => {
            seenArrays.push(nodes.map(n => n.getText()));
          },
        );

        expect(seenArrays).to.deep.equal([]);
      });

      it("should cleanly skip a later sibling and its descendants removed while visiting an earlier sibling", () => {
        const { sourceFile } = getInfoFromText("class A { prop: string; } interface B { prop2: number; }");
        const visited: string[] = [];
        sourceFile.forEachDescendant(TreeOrder.Post, node => {
          visited.push(node.getText());
          if (Node.isClassDeclaration(node))
            sourceFile.getInterfaceOrThrow("B").remove();
        });

        expect(visited).to.deep.equal([
          "A",
          "prop",
          "string",
          "prop: string;",
          "class A { prop: string; }",
          "", // end of file token
        ]);
      });

      it("should safely mutate nested expressions bottom-up", () => {
        const { sourceFile } = getInfoFromText("foo(bar(baz()));");
        sourceFile.forEachDescendant(TreeOrder.Post, node => {
          if (Node.isCallExpression(node))
            node.replaceWithText(`wrapped(${node.getText()})`);
        });

        expect(sourceFile.getFullText()).to.equal("wrapped(foo(wrapped(bar(wrapped(baz())))));");
      });

      it("should safely remove nested class declarations bottom-up", () => {
        const { sourceFile } = getInfoFromText("class A { m() { class B {} } }");
        const removedNames: (string | undefined)[] = [];
        sourceFile.forEachDescendant(TreeOrder.Post, node => {
          if (Node.isClassDeclaration(node)) {
            removedNames.push(node.getName());
            node.remove();
          }
        });

        expect(removedNames).to.deep.equal(["B", "A"]);
        expect(sourceFile.getFullText()).to.equal("");
      });

      it("should not visit a parent node that was forgotten while visiting its child", () => {
        const { sourceFile } = getInfoFromText("class A {} interface B {}");
        const visited: string[] = [];
        sourceFile.forEachDescendant(TreeOrder.Post, node => {
          visited.push(node.getText());
          if (Node.isIdentifier(node) && node.getText() === "A")
            node.getParentIfKindOrThrow(SyntaxKind.ClassDeclaration).remove();
        });

        expect(visited).to.deep.equal([
          "A",
          "B",
          "interface B {}",
          "", // end of file token
        ]);
      });
    });

    describe("forgotten node error suggestion", () => {
      it("should suggest TreeOrder.Post when a forgotten-node error occurs during default pre-order traversal", () => {
        const { sourceFile } = getInfoFromText("class A {}");
        let caughtError: unknown;
        try {
          sourceFile.forEachDescendant(node => {
            if (Node.isClassDeclaration(node)) {
              node.remove();
              node.getText();
            }
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
        expect((caughtError as Error).message).to.equal(getExpectedPreOrderForgottenMessage("class A {}"));
      });

      it("should suggest TreeOrder.Post when a forgotten-node error occurs during explicit TreeOrder.Pre traversal", () => {
        const { sourceFile } = getInfoFromText("foo(bar());");
        let caughtError: unknown;
        try {
          sourceFile.forEachDescendant(TreeOrder.Pre, node => {
            if (Node.isCallExpression(node)) {
              const arg = node.getArguments()[0];
              node.replaceWithText("baz()");
              arg.getText();
            }
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
        expect((caughtError as Error).message).to.equal(getExpectedPreOrderForgottenMessage("bar()"));
      });

      it("should not suggest TreeOrder.Post when a forgotten-node error occurs during TreeOrder.Post traversal", () => {
        const { sourceFile } = getInfoFromText("class A {}");
        let caughtError: unknown;
        try {
          sourceFile.forEachDescendant(TreeOrder.Post, node => {
            if (Node.isClassDeclaration(node)) {
              node.remove();
              node.getText();
            }
          });
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
        expect((caughtError as Error).message).to.equal(getExpectedForgottenMessage("class A {}"));
      });

      it("should track nested traversal orders independently and clean up after errors", () => {
        const { sourceFile } = getInfoFromText("class A { prop: string; } class B {}");
        let innerError: unknown;
        let outerError: unknown;

        try {
          sourceFile.forEachDescendant(TreeOrder.Pre, node => {
            if (Node.isClassDeclaration(node) && node.getName() === "A") {
              try {
                node.forEachDescendant(TreeOrder.Post, inner => {
                  if (Node.isPropertyDeclaration(inner)) {
                    inner.remove();
                    inner.getText();
                  }
                });
              } catch (err) {
                innerError = err;
              }
            } else if (Node.isClassDeclaration(node) && node.getName() === "B") {
              node.remove();
              node.getText();
            }
          });
        } catch (err) {
          outerError = err;
        }

        expect(innerError).to.be.instanceOf(errors.InvalidOperationError);
        expect((innerError as Error).message).to.equal(getExpectedForgottenMessage("prop: string;"));
        expect(outerError).to.be.instanceOf(errors.InvalidOperationError);
        expect((outerError as Error).message).to.equal(getExpectedPreOrderForgottenMessage("class B {}"));

        // traversal stack is cleaned up after outerError, so subsequent non-traversal forgotten errors on the same project omit the suggestion
        const member = sourceFile.addEnum({ name: "MyEnum", members: [{ name: "member" }] }).getMembers()[0];
        member.remove();
        let afterError: unknown;
        try {
          member.getText();
        } catch (err) {
          afterError = err;
        }
        expect(afterError).to.be.instanceOf(errors.InvalidOperationError);
        expect((afterError as Error).message).to.equal(getExpectedForgottenMessage("member"));
      });

      it("should not suggest TreeOrder.Post when calling forEachDescendant on a node forgotten before traversal", () => {
        const { sourceFile, firstChild } = getInfoFromText<ClassDeclaration>("class A {}");
        // even after an earlier completed read-only traversal, the pre-traversal forgotten error omits the hint
        sourceFile.forEachDescendant(() => {});
        firstChild.remove();
        let caughtError: unknown;
        try {
          firstChild.forEachDescendant(() => {});
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
        expect((caughtError as Error).message).to.equal(getExpectedForgottenMessage("class A {}"));
      });

      it("should not suggest TreeOrder.Post when a node is removed or forgotten after a completed read-only forEachDescendant", () => {
        const { sourceFile } = getInfoFromText("class A {}");
        sourceFile.forEachDescendant(() => {});
        const classDec = sourceFile.getClassOrThrow("A");
        classDec.remove();
        let caughtError: unknown;
        try {
          classDec.getText();
        } catch (err) {
          caughtError = err;
        }

        expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
        expect((caughtError as Error).message).to.equal(getExpectedForgottenMessage("class A {}"));
      });

      it("should throw NotImplementedError for an invalid TreeOrder", () => {
        const { sourceFile } = getInfoFromText("class A {}");
        expect(() => sourceFile.forEachDescendant("invalid" as TreeOrder, () => {})).to.throw(errors.NotImplementedError);
      });
    });
  });

  describe(nameof<Node>("forEachChildAsArray"), () => {
    function runTest(startText: string, selectNode: (sourceFile: SourceFile) => Node, expectedKinds: SyntaxKind[]) {
      const { sourceFile } = getInfoFromText(startText);
      const node = selectNode(sourceFile);
      const foundKinds = node.forEachChildAsArray().map(c => c.getKind());
      expect(foundKinds).to.deep.equal(expectedKinds);
    }

    it("should iterate over all the children of a source file", () => {
      runTest(
        "class T {} interface I {}",
        sourceFile => sourceFile,
        [SyntaxKind.ClassDeclaration, SyntaxKind.InterfaceDeclaration, SyntaxKind.EndOfFile],
      );
    });

    it("should not return comment nodes", () => {
      runTest(
        "// testing\nclass T {}",
        sourceFile => sourceFile,
        [SyntaxKind.ClassDeclaration, SyntaxKind.EndOfFile],
      );
    });

    it("should iterate over all the children of a class declaration", () => {
      runTest(
        "class T { prop1: string; prop2: number; }",
        sourceFile => sourceFile.getClassOrThrow("T"),
        [SyntaxKind.Identifier, SyntaxKind.PropertyDeclaration, SyntaxKind.PropertyDeclaration],
      );
    });
  });

  describe(nameof<Node>("forEachDescendantAsArray"), () => {
    function runTest(startText: string, selectNode: (sourceFile: SourceFile) => Node, expectedKinds: SyntaxKind[], order?: TreeOrder) {
      const { sourceFile } = getInfoFromText(startText);
      const node = selectNode(sourceFile);
      const foundKinds = (order == null ? node.forEachDescendantAsArray() : node.forEachDescendantAsArray(order)).map(c => c.getKind());
      expect(foundKinds).to.deep.equal(expectedKinds);
    }

    it("should iterate over all the descendants of a source file", () => {
      runTest(
        "class T {} interface I {}",
        sourceFile => sourceFile,
        [SyntaxKind.ClassDeclaration, SyntaxKind.Identifier, SyntaxKind.InterfaceDeclaration, SyntaxKind.Identifier, SyntaxKind.EndOfFile],
      );
    });

    it("should iterate in pre-order when TreeOrder.Pre is explicitly passed", () => {
      runTest(
        "class T {} interface I {}",
        sourceFile => sourceFile,
        [SyntaxKind.ClassDeclaration, SyntaxKind.Identifier, SyntaxKind.InterfaceDeclaration, SyntaxKind.Identifier, SyntaxKind.EndOfFile],
        TreeOrder.Pre,
      );
    });

    it("should iterate in post-order when TreeOrder.Post is passed", () => {
      runTest(
        "class T {} interface I {}",
        sourceFile => sourceFile,
        [SyntaxKind.Identifier, SyntaxKind.ClassDeclaration, SyntaxKind.Identifier, SyntaxKind.InterfaceDeclaration, SyntaxKind.EndOfFile],
        TreeOrder.Post,
      );
    });

    it("should safely mutate nested nodes when traversing in post-order", () => {
      const { sourceFile } = getInfoFromText("foo(bar());");
      for (const node of sourceFile.forEachDescendantAsArray(TreeOrder.Post)) {
        if (Node.isCallExpression(node))
          node.replaceWithText(`wrapped(${node.getText()})`);
      }

      expect(sourceFile.getFullText()).to.equal("wrapped(foo(wrapped(bar())));");
    });

    it("should not suggest TreeOrder.Post when a node is removed or forgotten after a completed forEachDescendantAsArray call", () => {
      const { sourceFile } = getInfoFromText("class A {}");
      sourceFile.forEachDescendantAsArray();
      const classDec = sourceFile.getClassOrThrow("A");
      classDec.remove();
      let caughtError: unknown;
      try {
        classDec.getText();
      } catch (err) {
        caughtError = err;
      }

      expect(caughtError).to.be.instanceOf(errors.InvalidOperationError);
      expect((caughtError as Error).message).to.equal(getExpectedForgottenMessage("class A {}"));
    });
  });

  describe(nameof<Node>("getNodeProperty"), () => {
    const fileText = "class MyClass<T, U> { prop: string; otherProp: number; } interface MyInterface {} export default class { prop: Date; }";
    const { firstChild: classDec, sourceFile } = getInfoFromText<ClassDeclaration>(fileText);
    const interfaceDec = sourceFile.getInterfaceOrThrow("MyInterface");
    const noNameClassDec = sourceFile.getClassOrThrow(c => c.getName() == null);

    it("should possibly return undefined for a nullable node property", () => {
      const result = classDec.getNodeProperty("name");
      assert<IsNullable<typeof result>>(true);
    });

    it("should not possibly return undefined for a non-nullable node property", () => {
      const result = interfaceDec.getNodeProperty("name");
      assert<IsExact<typeof result, Identifier>>(true);
      assert<IsNullable<typeof result>>(false);
    });

    it("should return a wrapped nullable node property of a node", () => {
      const name = classDec.getNodeProperty("name");
      assert<IsExact<typeof name, Identifier | undefined>>(true);
      expect(name!.getText()).to.equal("MyClass");
    });

    it("should return undefined when it's undefined", () => {
      const name = noNameClassDec.getNodeProperty("name");
      expect(name).to.be.undefined;
    });

    it("should return the property value when not a node", () => {
      const kind = classDec.getNodeProperty("kind");
      assert<IsExact<typeof kind, SyntaxKind.ClassDeclaration>>(true);
      expect(kind).to.equal(SyntaxKind.ClassDeclaration);
    });

    it("should return the node array wrapped", () => {
      const typeParameters = classDec.getNodeProperty("typeParameters");
      assert<IsNullable<typeof typeParameters>>(true);
      assert<IsExact<typeof typeParameters, TypeParameterDeclaration[] | undefined>>(true);
      expect(typeParameters![0].getDescendants().length).to.equal(1); // try a wrapped node property
    });
  });

  describe(nameof<Node>("_getTrailingTriviaNonWhitespaceEnd"), () => {
    it("should get the non whitespace end for a jsx child syntax list", () => {
      let code = "const v = (<div>\n    <div />";
      const expectedNonWhitepsaceEnd = code.length;
      code += "  \n";
      const expectedTriviaEnd = code.length;
      code += "</div>)";
      const { sourceFile } = getInfoFromText<VariableStatement>(code, { isJsx: true });
      const element = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
      const syntaxList = element.getChildSyntaxListOrThrow();

      expect(syntaxList._getTrailingTriviaNonWhitespaceEnd()).to.equal(expectedNonWhitepsaceEnd);
      expect(syntaxList.getTrailingTriviaEnd()).to.equal(expectedTriviaEnd);
    });
  });

  describe(nameof<Node>("forget"), () => {
    it("should throw an error when using a forgotten node", () => {
      const { firstChild } = getInfoFromText<EnumDeclaration>("enum MyEnum { member }");
      const member = firstChild.getMembers()[0];
      member.forget();
      expect(member.wasForgotten()).to.be.true;
      expect(() => member.compilerNode).to.throw(errors.InvalidOperationError, getExpectedForgottenMessage("member"));
    });
  });

  describe(nameof<Node>("forgetDescendants"), () => {
    it("should only forget the descendants", () => {
      const { firstChild } = getInfoFromText<EnumDeclaration>("enum MyEnum { member }");
      const member = firstChild.getMembers()[0];
      firstChild.forgetDescendants();
      expect(member.wasForgotten()).to.be.true;
      expect(firstChild.wasForgotten()).to.be.false;
      expect(() => member.compilerNode).to.throw(errors.InvalidOperationError, getExpectedForgottenMessage("member"));
    });
  });

  function getExpectedForgottenMessage(nodeText: string) {
    return `Attempted to get information from a node that was removed or forgotten.\n\nNode text: ${nodeText}`;
  }

  function getExpectedPreOrderForgottenMessage(nodeText: string) {
    return `${getExpectedForgottenMessage(nodeText)}\n\nNote: If this occurred while manipulating nodes during a pre-order tree traversal, `
      + "consider traversing in post-order using TreeOrder.Post.";
  }

  describe(nameof<Node>("getIndentationLevel"), () => {
    function doTest(text: string, selectNode: (sourceFile: SourceFile) => Node, expected: number) {
      const { sourceFile } = getInfoFromText(text);
      expect(selectNode(sourceFile).getIndentationLevel()).to.equal(expected);
    }

    const fourSpaceClass = "class C {\n    m() {\n        const x = 1;\n    }\n}\n";
    const twoSpaceClass = "class C {\n  m() {\n    a();\n  }\n}\n";
    const allmanClass = "class C\n{\n    m()\n    {\n        const x = 1;\n    }\n}\n";

    function getCloseBraces(sourceFile: SourceFile) {
      return sourceFile.getDescendantsOfKind(SyntaxKind.CloseBraceToken);
    }

    it("should get the level of a node that starts its own line", () => {
      doTest(fourSpaceClass, sourceFile => sourceFile.getClassOrThrow("C"), 0);
      doTest(fourSpaceClass, sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m"), 1);
      doTest(fourSpaceClass, sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getStatements()[0], 2);
    });

    it("should not indent a closing brace past the block it closes", () => {
      const { sourceFile } = getInfoFromText(fourSpaceClass);
      expect(getCloseBraces(sourceFile).map(b => b.getIndentationLevel())).to.deep.equal([1, 0]);
    });

    it("should not indent a closing brace past the block it closes when nested", () => {
      const { sourceFile } = getInfoFromText("function f() {\n    if (true) {\n        a();\n    }\n}\n");
      expect(getCloseBraces(sourceFile).map(b => b.getIndentationLevel())).to.deep.equal([1, 0]);
    });

    it("should not indent braces past their block when using allman style", () => {
      const { sourceFile } = getInfoFromText(allmanClass);
      expect(getCloseBraces(sourceFile).map(b => b.getIndentationLevel())).to.deep.equal([1, 0]);
      expect(sourceFile.getDescendantsOfKind(SyntaxKind.OpenBraceToken).map(b => b.getIndentationLevel())).to.deep.equal([0, 1]);
      doTest(allmanClass, sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getBodyOrThrow(), 1);
    });

    it("should get a fractional level when the file's indentation is not a whole number of levels", () => {
      // the default setting is four spaces, so a two space file sits at half a level
      doTest(twoSpaceClass, sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getBodyOrThrow(), 0.5);
      doTest(twoSpaceClass, sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getStatements()[0], 1.5);
      doTest("class C {\n   m() {\n      a();\n   }\n}\n", sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getBodyOrThrow(), 0.75);
    });

    it("should use the indentation of the line for a node that starts partway through one", () => {
      doTest(twoSpaceClass, sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getStatements()[0].getLastChildOrThrow(), 1);
    });

    it("should treat a tab as a tab stop", () => {
      doTest("class C {\n\tm() {\n\t\ta();\n\t}\n}\n", sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getBodyOrThrow(), 1);
    });

    it("should line a doc comment's contents up under its asterisks", () => {
      doTest("/**\n * @example\n */\nfunction test() {}", sourceFile => sourceFile.getFunctions()[0].getJsDocs()[0].getTags()[0], 0);
      doTest(
        "class C {\n    /**\n     * @example\n     */\n    m() {}\n}",
        sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getJsDocs()[0].getTags()[0],
        1,
      );
    });

    it("should indent a node written between a list's brackets a level past the line they opened on", () => {
      // the entries of a list are a level in even when they share the line their bracket is on
      doTest(`import { a } from "./b";`, sourceFile => sourceFile.getImportDeclarations()[0].getNamedImports()[0], 1);
      doTest(`import { a } from "./b";`, sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CloseBraceToken)[0], 1);
      doTest("function f(a: string) {}", sourceFile => sourceFile.getFunctionOrThrow("f").getParameters()[0], 1);
      doTest("function f() {}", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CloseParenToken)[0], 1);
      doTest("foo(a);", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CloseParenToken)[0], 1);
      doTest("const x = 1;", sourceFile => sourceFile.getVariableDeclarationOrThrow("x"), 1);
      // ... but only where an entry could begin, so the rest of an entry is not
      doTest("const x = 1;", sourceFile => sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow(), 0);
    });

    it("should keep a function written as a list entry at the list's own level", () => {
      // so that `run(() => {` opens its block at the level `run` is at
      doTest("run(() => {\n    a();\n});\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.ArrowFunction)[0], 0);
      doTest("const f = () => {\n    a();\n};\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CloseParenToken)[0], 0);
    });

    it("should line a wrapped list's separators and closing bracket up under its entries", () => {
      const wrapped = "foo(\n    a,\n    b,\n);\n";
      doTest(wrapped, sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CommaToken)[1], 1);
      doTest(wrapped, sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CloseParenToken)[0], 1);
      doTest("enum E {\n    A,\n    B,\n}\n", sourceFile => getCloseBraces(sourceFile)[0], 1);
    });

    it("should indent a node trailing a construct that wrapped a level past that construct", () => {
      doTest("const x = {\n    a: 1,\n};\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.SemicolonToken)[0], 1);
      doTest(`import {\n    a,\n} from "./b";\n`, sourceFile => sourceFile.getImportDeclarations()[0].getModuleSpecifier(), 1);
    });

    it("should keep a keyword that resumes a construct after its brace at that construct's level", () => {
      doTest("if (a) {\n    b();\n} else {\n    c();\n}\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.ElseKeyword)[0], 0);
      doTest("try {\n    a();\n} catch (e) {\n    b();\n}\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CatchClause)[0], 0);
      doTest("do {\n    a();\n} while (b);\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.WhileKeyword)[0], 0);
      // the brace is what it resumes from, wherever that brace was written
      doTest("if (a)\n{\n    b();\n}\nelse\n{\n    c();\n}\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.ElseKeyword)[0], 0);
      doTest("if (a) {\n    b();\n} /* x */ else {\n    c();\n}\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.ElseKeyword)[0], 0);
      // ... and without one there is nothing to resume from, so it indents
      doTest("if (a)\n    b();\nelse\n    c();\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.ElseKeyword)[0], 1);
      // a member is not resuming anything, whichever line the brace before it is on
      doTest("class C {\n    m() {}\n    static x = 1;\n}\n", sourceFile => sourceFile.getClassOrThrow("C").getPropertyOrThrow("x"), 1);
      doTest("class C {\n    m() {} static x = 1;\n}\n", sourceFile => sourceFile.getClassOrThrow("C").getPropertyOrThrow("x"), 1);
    });

    it("should not let a type argument list stand in for the parameters or arguments it precedes", () => {
      doTest("function f<T>(a: string) {}", sourceFile => sourceFile.getFunctionOrThrow("f").getParameters()[0], 1);
      doTest("function f<T>(a: string) {}", sourceFile => sourceFile.getFunctionOrThrow("f").getTypeParameters()[0], 1);
      doTest("class C {\n    m<T>(a: T) {}\n}\n", sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m").getParameters()[0], 2);
      doTest("foo<number>(a, b);", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)[0].getArguments()[0], 1);
    });

    it("should handle a file with nothing in it", () => {
      doTest("", sourceFile => sourceFile, 0);
      doTest("", sourceFile => sourceFile.getLastChildByKindOrThrow(SyntaxKind.EndOfFile), 0);
      doTest("// just a comment\n", sourceFile => sourceFile.getLastChildByKindOrThrow(SyntaxKind.EndOfFile), 0);
    });

    it("should take an object literal's brace from its own line", () => {
      // the brace is written wherever the expression holding it already is
      doTest("foo({\n    a: 1,\n});\n", sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.ObjectLiteralExpression)[0], 0);
      doTest(
        "const x = {\n    a: 1,\n    b: {\n        c: 2,\n    },\n};\n",
        sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.ObjectLiteralExpression)[1],
        1,
      );
    });

    it("should report the level a node would be written at rather than the one it has", () => {
      doTest("class C {\n        m() {\n            a();\n        }\n}\n", sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m"), 1);
      doTest("class C {\nm() {\na();\n}\n}\n", sourceFile => sourceFile.getClassOrThrow("C").getMethodOrThrow("m"), 1);
    });

    it("should count one level per tab when the indentation text is a tab", () => {
      const project = new Project({ useInMemoryFileSystem: true, manipulationSettings: { indentationText: IndentationText.Tab } });
      const sourceFile = project.createSourceFile("/a.ts", "class C {\n\tm() {\n\t\ta();\n\t}\n}\n");
      const method = sourceFile.getClassOrThrow("C").getMethodOrThrow("m");
      expect(method.getBodyOrThrow().getIndentationLevel()).to.equal(1);
      expect(method.getStatements()[0].getIndentationLevel()).to.equal(2);
      method.setBodyText("b();");
      expect(sourceFile.getFullText()).to.equal("class C {\n\tm() {\n\t\tb();\n\t}\n}\n");
    });
  });

  describe(nameof<Node>("getIndentationText"), () => {
    it("should get the text of a closing brace's own line", () => {
      const { sourceFile } = getInfoFromText("class C {\n    m() {\n        const x = 1;\n    }\n}\n");
      const closeBraces = sourceFile.getDescendantsOfKind(SyntaxKind.CloseBraceToken);
      expect(closeBraces.map(b => b.getIndentationText())).to.deep.equal(["    ", ""]);
      expect(closeBraces.map(b => b.getChildIndentationText())).to.deep.equal(["        ", "    "]);
      expect(closeBraces.map(b => b.getChildIndentationLevel())).to.deep.equal([2, 1]);
    });
  });

  describe(nameof<Node>("getNonWhitespaceStart"), () => {
    function doTest(text: string, selectNode: (sourceFile: SourceFile) => Node, expected: number) {
      const { sourceFile } = getInfoFromText(text);
      const node = selectNode(sourceFile);
      expect(node.getNonWhitespaceStart()).to.equal(expected);
    }

    // todo: more tests

    it("should include the jsdocs if a node with jsdocs", () => {
      doTest("/** test */declare function test() {}", sourceFile => sourceFile.getFunctions()[0], 0);
    });

    it("should not include jsdocs when the pos is before and the start is after", () => {
      doTest("/** test */declare function test() {}", sourceFile => sourceFile.getFunctions()[0].getModifiers()[0], 11);
    });

    it("should not include the comment when for a child with the same pos as the parent", () => {
      doTest("// testing\ndeclare function test() {}", sourceFile => sourceFile.getFunctions()[0].getModifiers()[0], 11);
    });

    it("should not include a comment node", () => {
      doTest("// testing\ndeclare function test() {}", sourceFile => sourceFile.getFunctions()[0], 11);
    });

    it("should include a comment on the same line", () => {
      doTest("/* a */ declare function test() {}", sourceFile => sourceFile.getFunctions()[0], 0);
    });
  });

  describe(nameof<Node>("transform"), () => {
    function doTest(
      text: string,
      selectNode: (sourceFile: SourceFile) => Node,
      visitNode: (traversal: TransformTraversalControl) => ts.Node | readonly ts.Node[] | TransformRemoveResult,
      expectedText: string,
      additionalChecks?: (sourceFile: SourceFile) => void,
      opts?: { isJsx?: boolean },
    ) {
      const { sourceFile } = getInfoFromText(text, opts);
      const node = selectNode(sourceFile);

      node.transform(visitNode);

      expect(sourceFile.getFullText()).to.equal(expectedText);

      if (additionalChecks)
        additionalChecks(sourceFile);
    }

    it("should transform a node to the same kind", () => {
      let firstNumericLiteral: NumericLiteral;
      doTest(
        "1; 2; 3;",
        sourceFile => {
          sourceFile.getDescendants(); // force wrapping all the children
          firstNumericLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node))
            return traversal.factory.createNumericLiteral((parseInt(node.text, 10) + 1).toString());
          return node;
        },
        `2; 3; 4;`,
        sourceFile => {
          const literalValues = sourceFile.getStatements().map(s => ((s as ExpressionStatement).getExpression() as NumericLiteral).getLiteralValue());
          expect(literalValues).to.deep.equal([2, 3, 4]);
          expect(firstNumericLiteral!.wasForgotten()).to.be.false;
        },
      );
    });

    it("should transform node to a different kind and forget the past nodes", () => {
      let firstNumericLiteral: NumericLiteral;
      doTest(
        "1; 2; 3;",
        sourceFile => {
          sourceFile.getDescendants(); // force wrapping all the children
          firstNumericLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node))
            return traversal.factory.createStringLiteral((parseInt(node.text, 10) + 1).toString());
          return node;
        },
        `"2"; "3"; "4";`,
        sourceFile => {
          const literalValues = sourceFile.getStatements().map(s => ((s as ExpressionStatement).getExpression() as StringLiteral).getLiteralValue());
          expect(literalValues).to.deep.equal(["2", "3", "4"]);
          expect(firstNumericLiteral!.wasForgotten()).to.be.true;
        },
      );
    });

    it("should allow updating the node", () => {
      let throwStatement: Node;
      let newExpression: Node;
      doTest(
        "throw new Error();",
        sourceFile => {
          sourceFile.getDescendants(); // force wrapping all the children
          throwStatement = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ThrowStatement);
          newExpression = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NewExpression);
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isThrowStatement(node))
            return traversal.factory.updateThrowStatement(node, traversal.factory.createStringLiteral("test"));
          return node;
        },
        `throw "test";`,
        () => {
          expect(throwStatement!.wasForgotten()).to.be.false;
          expect(newExpression!.wasForgotten()).to.be.true;
        },
      );
    });

    it("should allow transforming only a portion of the ast", () => {
      doTest("class C {} class B {}", sourceFile => sourceFile.getClassOrThrow("C"), traversal => {
        const node = traversal.visitChildren();
        if (ts.isClassDeclaration(node))
          return traversal.factory.createInterfaceDeclaration(undefined, "A", undefined, undefined, []);
        return node;
      }, `interface A {\n} class B {}`);
    });

    it("should not forget StringLiterals", () => {
      const parseCode = (code: string) =>
        new Project()
          .createSourceFile("test.ts", code, { overwrite: true })
          .getStatement(Node.isVariableStatement)
          ?.getDeclarationList()
          .getDeclarations()[0]
          .getInitializer()!;

      const replaceWith = parseCode("const y = console.log(\"test\")");

      doTest("const y = 1", sourceFile => sourceFile, traversal => {
        const node = traversal.visitChildren();

        if (ts.isNumericLiteral(node))
          return replaceWith.compilerNode;

        return node;
      }, "const y = console.log(\"test\")");
    });

    it("should handle comments", () => {
      doTest("// test\nclass C {}\n// test2\nclass B {}", sourceFile => sourceFile, traversal => {
        const node = traversal.visitChildren();
        if (ts.isClassDeclaration(node))
          return traversal.factory.createInterfaceDeclaration(undefined, "A", undefined, undefined, []);
        return node;
      }, `// test\ninterface A {\n}\n// test2\ninterface A {\n}`);
    });

    it("should handle jsdocs when replacing", () => {
      doTest("/** Testing */\nclass C {}", sourceFile => sourceFile, traversal => {
        const node = traversal.visitChildren();
        if (ts.isClassDeclaration(node))
          return traversal.factory.createInterfaceDeclaration(undefined, "A", undefined, undefined, []);
        return node;
      }, `interface A {\n}`);
    });

    it("should handle jsdocs when updating", () => {
      doTest("/** Testing */\nexport class C {}", sourceFile => sourceFile, traversal => {
        const node = traversal.visitChildren();
        if (ts.isClassDeclaration(node))
          return traversal.factory.updateClassDeclaration(node, undefined, traversal.factory.createIdentifier("A"), undefined, undefined, []);
        return node;
      }, `/** Testing */\nclass A {\n}`);
    });

    it("should handle nested sibling transformations", () => {
      doTest("foo(bar(), baz())", sourceFile => sourceFile, traversal => {
        const node = traversal.visitChildren();
        if (ts.isCallExpression(node))
          return traversal.factory.createIdentifier("hello");
        return node;
      }, "hello");
    });

    it("should handle changing the node", () => {
      const { sourceFile } = getInfoFromText("export class C {}");
      const node = sourceFile.getClassOrThrow("C");

      const newNode = node.transform(traversal => {
        return traversal.factory.createFunctionDeclaration(
          undefined,
          undefined,
          "test",
          undefined,
          [],
          undefined,
          traversal.factory.createBlock([]),
        );
      });
      expect(newNode.getText()).to.equal(`function test() { }`);
      expect(sourceFile.getText()).to.equal(`function test() { }`);
      expect(node.wasForgotten()).to.be.true;
    });

    it("should remember the node when not changing kind", () => {
      const { sourceFile } = getInfoFromText("function original() {}");
      const node = sourceFile.getFunctionOrThrow("original");

      const newNode = node.transform(traversal => {
        return traversal.factory.createFunctionDeclaration(
          undefined,
          undefined,
          "test",
          undefined,
          [],
          undefined,
          traversal.factory.createBlock([]),
        );
      });
      expect(newNode.getText()).to.equal(`function test() { }`);
      expect(sourceFile.getText()).to.equal(`function test() { }`);
      expect(node.wasForgotten()).to.be.false;
      expect(node === newNode).to.be.true;
    });

    it("should handle nested transformations sharing the same start position", () => {
      let outerCall: Node;
      doTest(
        `a(); fetch("http://example.com").json().data.x;`,
        sourceFile => {
          sourceFile.getDescendants();
          outerCall = sourceFile.getDescendantsOfKind(SyntaxKind.CallExpression)[1];
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isCallExpression(node))
            return traversal.factory.createParenthesizedExpression(traversal.factory.createAwaitExpression(node));
          return node;
        },
        `(await a()); (await (await fetch("http://example.com")).json()).data.x;`,
        () => {
          expect(outerCall!.wasForgotten()).to.be.true;
        },
      );
    });

    it("should handle nested same-start transformations on a child node", () => {
      let targetNode: Node;
      doTest(
        `export default fetch("http://example.com").json().data.x;`,
        sourceFile => {
          targetNode = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.PropertyAccessExpression);
          return targetNode;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isCallExpression(node))
            return traversal.factory.createParenthesizedExpression(traversal.factory.createAwaitExpression(node));
          return node;
        },
        `export default (await (await fetch("http://example.com")).json()).data.x;`,
        () => {
          expect(targetNode!.wasForgotten()).to.be.false;
        },
      );
    });

    it("should transform jsx text starting with whitespace without duplicating whitespace", () => {
      let targetJsxText: Node;
      doTest(
        "<Text><Text>Foo</Text> is great</Text>",
        sourceFile => {
          targetJsxText = sourceFile.getDescendantsOfKind(SyntaxKind.JsxText)[1];
          return sourceFile;
        },
        traversal => {
          if (ts.isJsxText(traversal.currentNode) && traversal.currentNode.text !== "Foo")
            return traversal.factory.createJsxText(" is NOT great", false);
          return traversal.visitChildren();
        },
        "<Text><Text>Foo</Text> is NOT great</Text>",
        () => {
          expect(targetJsxText!.wasForgotten()).to.be.false;
          expect(targetJsxText!.asKindOrThrow(SyntaxKind.JsxText).getLiteralText()).to.equal(" is NOT great");
        },
        { isJsx: true },
      );
    });

    it("should transform a jsx text node directly including its leading whitespace", () => {
      let targetJsxText: Node;
      doTest(
        "<Text><Text>Foo</Text> is great</Text>",
        sourceFile => {
          targetJsxText = sourceFile.getDescendantsOfKind(SyntaxKind.JsxText)[1];
          return targetJsxText;
        },
        traversal => traversal.factory.createJsxText(" is NOT great", false),
        "<Text><Text>Foo</Text> is NOT great</Text>",
        () => {
          expect(targetJsxText!.wasForgotten()).to.be.false;
        },
        { isJsx: true },
      );

      doTest(
        "<Text><Text>Foo</Text> is great</Text>",
        sourceFile => sourceFile.getDescendantsOfKind(SyntaxKind.JsxText)[1],
        traversal => traversal.factory.createJsxText("is NOT great", false),
        "<Text><Text>Foo</Text>is NOT great</Text>",
        undefined,
        { isJsx: true },
      );
    });

    it("should transform jsx text starting with whitespace into a jsx expression", () => {
      let targetJsxText: Node;
      doTest(
        "<Text><Text>Foo</Text> is great</Text>",
        sourceFile => {
          sourceFile.getDescendants();
          targetJsxText = sourceFile.getDescendantsOfKind(SyntaxKind.JsxText)[1];
          return sourceFile;
        },
        traversal => {
          if (ts.isJsxText(traversal.currentNode) && traversal.currentNode.text !== "Foo")
            return traversal.factory.createJsxExpression(undefined, traversal.factory.createStringLiteral(" is NOT great"));
          return traversal.visitChildren();
        },
        `<Text><Text>Foo</Text>{" is NOT great"}</Text>`,
        () => {
          expect(targetJsxText!.wasForgotten()).to.be.true;
        },
        { isJsx: true },
      );
    });

    it("should transform whitespace-only jsx text nodes", () => {
      doTest(
        "<Text><Foo /> <Bar /></Text>",
        sourceFile => sourceFile,
        traversal => {
          if (ts.isJsxText(traversal.currentNode))
            return traversal.factory.createJsxText(" - ", false);
          return traversal.visitChildren();
        },
        "<Text><Foo /> - <Bar /></Text>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<Text>\n  <Foo />\n</Text>",
        sourceFile => sourceFile,
        traversal => {
          if (ts.isJsxText(traversal.currentNode) && traversal.currentNode.text === "\n  ")
            return traversal.factory.createJsxText("\n  Hello\n  ", false);
          return traversal.visitChildren();
        },
        "<Text>\n  Hello\n  <Foo />\n</Text>",
        undefined,
        { isJsx: true },
      );
    });

    it("should update jsx text inside a jsx fragment", () => {
      doTest(
        "const x = <>\n  hello\n</>;",
        sourceFile => sourceFile,
        traversal => {
          if (ts.isJsxText(traversal.currentNode))
            return traversal.factory.createJsxText("\n  world\n", false);
          return traversal.visitChildren();
        },
        "const x = <>\n  world\n</>;",
        undefined,
        { isJsx: true },
      );
    });

    it("should remove statements in a source file by returning traversal.remove()", () => {
      let removedStmt: Node;
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => {
          sourceFile.getDescendants();
          removedStmt = sourceFile.getStatements()[1];
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "const a = 1;\nconst c = 3;",
        sourceFile => {
          expect(sourceFile.wasForgotten()).to.be.false;
          expect(removedStmt!.wasForgotten()).to.be.true;
          expect(sourceFile.getStatements().length).to.equal(2);
        },
      );

      // first statement
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a")
            return traversal.remove();
          return node;
        },
        "const b = 2;\nconst c = 3;",
      );

      // last statement without trailing newline
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "c")
            return traversal.remove();
          return node;
        },
        "const a = 1;\nconst b = 2;",
      );

      // last statement with trailing newline
      doTest(
        "const a = 1;\nconst b = 2;\n",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "const a = 1;\n",
      );

      // only statement
      doTest(
        "debugger;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isDebuggerStatement(node))
            return traversal.remove();
          return node;
        },
        "",
      );

      // crlf newlines
      doTest(
        "const a = 1;\r\nconst b = 2;\r\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "const a = 1;\r\nconst c = 3;",
      );
    });

    it("should preserve formatting of untouched code when removing statements in a source file", () => {
      doTest(
        `import { foo } from './foo';\nimport { debug } from './debug';\n\nfunction keepMe() {\n  const x = 'hello';\n\n  return x;\n}\n\ndebug('loaded');\n`,
        sourceFile => sourceFile,
        traversal => {
          if (
            ts.isImportDeclaration(traversal.currentNode)
            && ts.isStringLiteral(traversal.currentNode.moduleSpecifier)
            && traversal.currentNode.moduleSpecifier.text === "./debug"
          ) {
            return traversal.remove();
          }
          if (
            ts.isExpressionStatement(traversal.currentNode)
            && ts.isCallExpression(traversal.currentNode.expression)
            && ts.isIdentifier(traversal.currentNode.expression.expression)
            && traversal.currentNode.expression.expression.text === "debug"
          ) {
            return traversal.remove();
          }
          return traversal.visitChildren();
        },
        `import { foo } from './foo';\n\nfunction keepMe() {\n  const x = 'hello';\n\n  return x;\n}\n`,
      );
    });

    it("should remove multiple statements in a single transform pass", () => {
      // adjacent at end of file
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() !== "a")
            return traversal.remove();
          return node;
        },
        "const a = 1;",
      );

      // adjacent at start of file with blank lines
      doTest(
        "const a = 1;\n\nconst b = 2;\n\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() !== "c")
            return traversal.remove();
          return node;
        },
        "const c = 3;",
      );

      // middle with blank lines on both sides
      doTest(
        "const a = 1;\n\nconst b = 2;\n\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "const a = 1;\n\nconst c = 3;",
      );

      // all statements
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node))
            return traversal.remove();
          return node;
        },
        "",
      );

      // inline statements
      doTest(
        "1; 2; 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node) && ts.isNumericLiteral(node.expression) && node.expression.text === "2")
            return traversal.remove();
          return node;
        },
        "1; 3;",
      );

      doTest(
        "1; 2; 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node) && ts.isNumericLiteral(node.expression) && node.expression.text !== "1")
            return traversal.remove();
          return node;
        },
        "1;",
      );

      // two inline statements on a line followed by another line
      doTest(
        "const a = 1; const b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() !== "c")
            return traversal.remove();
          return node;
        },
        "const c = 3;",
      );
    });

    it("should handle comments when removing statements", () => {
      // non-jsdoc leading comment stays, jsdoc is removed with node
      doTest(
        "// keep\nconst a = 1;\n/** doc */\nconst b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() !== "c")
            return traversal.remove();
          return node;
        },
        "// keep\nconst c = 3;",
      );

      // trailing comment on same line is preserved
      doTest(
        "const a = 1; // trailing\nconst b = 2;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a")
            return traversal.remove();
          return node;
        },
        "// trailing\nconst b = 2;",
      );

      // comment between two removed statements is preserved
      doTest(
        "const a = 1;\n// middle\nconst b = 2;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node))
            return traversal.remove();
          return node;
        },
        "// middle",
      );
    });

    it("should combine statement removal with sibling and descendant transformations", () => {
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node))
            return traversal.factory.createNumericLiteral((parseInt(node.text, 10) * 10).toString());
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "const a = 10;\nconst c = 30;",
      );

      // transforming first statement completely and removing last statement
      doTest(
        "const a = 1;\nconst b = 2;\n",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node)) {
            const name = node.declarationList.declarations[0].name.getText();
            if (name === "a")
              return traversal.factory.createExpressionStatement(traversal.factory.createNumericLiteral("10"));
            if (name === "b")
              return traversal.remove();
          }
          return node;
        },
        "10;\n",
      );

      // removing statement and explicitly updating sourceFile (preserving top comment without duplication)
      doTest(
        "// top\nconst a = 1;\nconst b = 2;\n",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          if (ts.isSourceFile(node)) {
            return traversal.factory.updateSourceFile(node, [
              ...node.statements,
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("done")),
            ], node.endOfFileToken);
          }
          return node;
        },
        "// top\nconst a = 1;\ndone;\n",
      );
    });

    it("should remove statements inside blocks, classes, namespaces, and switch clauses", () => {
      let otherFunc: Node;
      let targetFunc: Node;
      let targetBlock: Node;
      doTest(
        "function keep() {\n  return 1;\n}\n\nclass A {\n  foo() {\n    const a = 1;\n    debugger;\n    return a;\n  }\n}",
        sourceFile => {
          sourceFile.getDescendants();
          otherFunc = sourceFile.getFunctionOrThrow("keep");
          targetFunc = sourceFile.getClassOrThrow("A").getMethodOrThrow("foo");
          targetBlock = targetFunc.asKindOrThrow(SyntaxKind.MethodDeclaration).getBodyOrThrow();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isDebuggerStatement(node))
            return traversal.remove();
          return node;
        },
        "function keep() {\n  return 1;\n}\n\nclass A {\n  foo() {\n    const a = 1;\n    return a;\n  }\n}",
        () => {
          expect(otherFunc!.wasForgotten()).to.be.false;
          expect(targetFunc!.wasForgotten()).to.be.false;
          expect(targetBlock!.wasForgotten()).to.be.false;
        },
      );

      // inline block removing single and all statements
      doTest(
        "function f() { const a = 1; const b = 2; }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "function f() { const a = 1; }",
      );

      doTest(
        "function f() { const a = 1; const b = 2; }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node))
            return traversal.remove();
          return node;
        },
        "function f() {}",
      );

      // class member removal preserves other members' indentation
      doTest(
        "class C {\n  a = 1;\n  b = 2;\n  c() {\n    return 3;\n  }\n}",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertyDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "class C {\n  a = 1;\n  c() {\n    return 3;\n  }\n}",
      );

      // namespace block
      doTest(
        "namespace N {\n  const a = 1;\n  const b = 2;\n}",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a")
            return traversal.remove();
          return node;
        },
        "namespace N {\n  const b = 2;\n}",
      );

      // switch case clause and transforming a case clause directly
      doTest(
        "switch (x) {\n  case 1:\n    a();\n    b();\n  case 2:\n    c();\n}",
        sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CaseClause),
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node) && node.getText() === "b();")
            return traversal.remove();
          return node;
        },
        "switch (x) {\n  case 1:\n    a();\n  case 2:\n    c();\n}",
      );

      // transforming a block directly
      doTest(
        "function f() {\n  const a = 1;\n  const b = 2;\n}",
        sourceFile => sourceFile.getFunctionOrThrow("f").getBodyOrThrow(),
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "function f() {\n  const a = 1;\n}",
      );

      // blank lines around first and last statement in block, and removing all statements in block
      doTest(
        "function f() {\n  const a = 1;\n\n  const b = 2;\n}",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a")
            return traversal.remove();
          return node;
        },
        "function f() {\n  const b = 2;\n}",
      );

      doTest(
        "function f() {\n  const a = 1;\n\n  const b = 2;\n}",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return traversal.remove();
          return node;
        },
        "function f() {\n  const a = 1;\n}",
      );

      doTest(
        "function f() {\n  const a = 1;\n  const b = 2;\n}",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node))
            return traversal.remove();
          return node;
        },
        "function f() {\n}",
      );

      // removing a case clause from a switch case block
      doTest(
        "switch (x) {\n  case 1:\n    a();\n  case 2:\n    b();\n}",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isCaseClause(node) && ts.isNumericLiteral(node.expression) && node.expression.text === "1")
            return traversal.remove();
          return node;
        },
        "switch (x) {\n  case 2:\n    b();\n}",
      );
    });

    it("should remove non-statement nodes cleanly via parent transformation", () => {
      // array literal element + sibling transformation
      doTest(
        "const arr = [1, 2, 3];",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node)) {
            if (node.text === "2")
              return traversal.remove();
            if (node.text === "1")
              return traversal.factory.createNumericLiteral("10");
          }
          return node;
        },
        "const arr = [10, 3];",
      );

      // object literal property
      doTest(
        "const obj = { a: 1, b: 2 };",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertyAssignment(node) && ts.isIdentifier(node.name) && node.name.text === "a")
            return traversal.remove();
          return node;
        },
        "const obj = { b: 2 };",
      );

      // function parameter (both on sourceFile and directly on function declaration)
      doTest(
        "function foo(a: number, b: string, c: boolean) { return a; }",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isParameterDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "function foo(a: number, c: boolean) { return a; }",
      );

      doTest(
        "function foo(a: number, b: string) { return a; }",
        sourceFile => sourceFile.getFunctionOrThrow("foo"),
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isParameterDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "function foo(a: number) { return a; }",
      );

      // optional type annotation on variable declaration
      doTest(
        "const x: number = 1;\nconst y: string = 'a';",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.NumberKeyword)
            return traversal.remove();
          return node;
        },
        "const x = 1;\nconst y: string = 'a';",
      );

      // optional else statement
      doTest(
        "if (cond) { a(); } else { b(); }",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isBlock(node) && node.statements.length === 1 && node.getText().includes("b()"))
            return traversal.remove();
          return node;
        },
        "if (cond) {\n    a();\n}",
      );

      // export modifier and class member removed together
      doTest(
        "export class C {\n  a = 1;\n  b = 2;\n}",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.ExportKeyword)
            return traversal.remove();
          if (ts.isPropertyDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "a")
            return traversal.remove();
          return node;
        },
        "class C {\n    b = 2;\n}",
      );

      // import specifier
      doTest(
        `import { a, b, c } from "mod";`,
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isImportSpecifier(node) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        `import { a, c } from "mod";`,
      );

      // union type collapsing to single type (on sourceFile and directly on union node)
      let unionNode: Node;
      doTest(
        "type T = string | number;",
        sourceFile => {
          sourceFile.getDescendants();
          unionNode = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.UnionType);
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.NumberKeyword)
            return traversal.remove();
          return node;
        },
        "type T = string;",
        () => {
          expect(unionNode!.wasForgotten()).to.be.true;
        },
      );

      {
        const { sourceFile } = getInfoFromText("type T = string | number;");
        const directUnion = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.UnionType);
        const result = directUnion.transform(traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.NumberKeyword)
            return traversal.remove();
          return node;
        });
        expect(sourceFile.getFullText()).to.equal("type T = string;");
        expect(directUnion.wasForgotten()).to.be.true;
        expect(result.getText()).to.equal("string");
      }

      // jsx attribute and child
      doTest(
        "const el = <Foo a={1} b={2}><A /><B /></Foo>;",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === "a")
            return traversal.remove();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "A")
            return traversal.remove();
          return node;
        },
        "const el = <Foo b={2}><B /></Foo>;",
        undefined,
        { isJsx: true },
      );
    });

    it("should support returning arrays of nodes like ts.Visitor", () => {
      // empty array removes statements
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return [];
          return node;
        },
        "const a = 1;\nconst c = 3;",
      );

      // single-element array replaces node (including root)
      doTest(
        "const a = 1;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node))
            return [traversal.factory.createNumericLiteral("2")];
          return [node];
        },
        "const a = 2;",
      );

      // multiple statements spliced in indented block
      doTest(
        "function f() {\n  const a = 1;\n  const b = 2;\n}",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a") {
            return [
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("x")),
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("y")),
            ];
          }
          return node;
        },
        "function f() {\n  x;\n  y;\n  const b = 2;\n}",
      );

      // multiple statements spliced inline
      doTest(
        "1; 2; 3;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node) && ts.isNumericLiteral(node.expression) && node.expression.text === "2") {
            return [
              traversal.factory.createExpressionStatement(traversal.factory.createNumericLiteral("20")),
              traversal.factory.createExpressionStatement(traversal.factory.createNumericLiteral("21")),
            ];
          }
          return node;
        },
        "1; 20; 21; 3;",
      );

      // multiple elements spliced in array literal
      doTest(
        "const arr = [1, 2];",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "2")
            return [traversal.factory.createNumericLiteral("20"), traversal.factory.createNumericLiteral("21")];
          return node;
        },
        "const arr = [1, 20, 21];",
      );

      // multiple statements and empty array in if branch lifted to block
      doTest(
        "if (cond) a();",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node)) {
            return [
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("x")),
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("y")),
            ];
          }
          return node;
        },
        "if (cond) {\n    x;\n    y;\n}",
      );

      doTest(
        "if (cond) a();",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node))
            return [];
          return node;
        },
        "if (cond) { }",
      );
    });

    it("should throw when removing or replacing the root node with multiple nodes without mutating state", () => {
      const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
      const firstStmt = sourceFile.getStatements()[0];
      const firstNum = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);

      expect(() => {
        sourceFile.transform(traversal => traversal.remove());
      }).to.throw(errors.InvalidOperationError);
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;

      expect(() => {
        sourceFile.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node))
            return traversal.factory.createStringLiteral(node.text);
          if (ts.isSourceFile(node))
            return traversal.remove();
          return node;
        });
      }).to.throw(errors.InvalidOperationError);
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(firstNum.wasForgotten()).to.be.false;

      expect(() => {
        sourceFile.transform(() => []);
      }).to.throw(errors.InvalidOperationError);

      expect(() => {
        sourceFile.transform(traversal => [traversal.currentNode, traversal.currentNode]);
      }).to.throw(errors.InvalidOperationError);

      expect(() => {
        firstStmt.transform(traversal => traversal.remove());
      }).to.throw(errors.InvalidOperationError);
      expect(firstStmt.wasForgotten()).to.be.false;

      expect(() => {
        firstStmt.transform(traversal => [
          traversal.factory.createEmptyStatement(),
          traversal.factory.createEmptyStatement(),
        ]);
      }).to.throw(errors.InvalidOperationError);
      expect(firstStmt.wasForgotten()).to.be.false;
    });

    it("should enforce transform callback return types and reject nullish or invalid return values at runtime", () => {
      type VisitNodeReturnType = ReturnType<Parameters<Node["transform"]>[0]>;
      assert<IsExact<VisitNodeReturnType, ts.Node | readonly ts.Node[] | TransformRemoveResult>>(true);
      assert<IsExact<ReturnType<TransformTraversalControl["remove"]>, TransformRemoveResult>>(true);
      assert<IsNullable<VisitNodeReturnType>>(false);
      assert<undefined extends VisitNodeReturnType ? true : false>(false);
      assert<void extends VisitNodeReturnType ? true : false>(false);
      assert<ts.Node extends VisitNodeReturnType ? true : false>(true);
      assert<readonly ts.Node[] extends VisitNodeReturnType ? true : false>(true);
      assert<TransformRemoveResult extends VisitNodeReturnType ? true : false>(true);

      const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
      sourceFile.getDescendants();
      const firstStmt = sourceFile.getStatements()[0];
      const firstNum = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);

      expect(() => {
        sourceFile.transform(() => undefined as any);
      }).to.throw(
        errors.InvalidOperationError,
        "Expected the transform callback to return a node, an array of nodes, or traversal.remove().",
      );
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;

      expect(() => {
        sourceFile.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createStringLiteral("changed");
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return undefined as any;
          return node;
        });
      }).to.throw(
        errors.InvalidOperationError,
        "Expected the transform callback to return a node, an array of nodes, or traversal.remove().",
      );
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;
      expect(firstNum.wasForgotten()).to.be.false;

      expect(() => {
        sourceFile.transform(() => null as any);
      }).to.throw(
        errors.InvalidOperationError,
        "Expected the transform callback to return a node, an array of nodes, or traversal.remove().",
      );
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;

      expect(() => {
        sourceFile.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return [traversal.remove() as any];
          return node;
        });
      }).to.throw(errors.InvalidOperationError, "Expected the transform callback array to only contain nodes.");
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;

      expect(() => {
        sourceFile.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return [node, undefined as any];
          return node;
        });
      }).to.throw(errors.InvalidOperationError, "Expected the transform callback array to only contain nodes.");
      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;
    });

    it("should not remove a node when traversal.remove() is called without returning its result", () => {
      let secondStmt: Node;
      doTest(
        "const a = 1;\nconst b = 2;",
        sourceFile => {
          sourceFile.getDescendants();
          secondStmt = sourceFile.getStatements()[1];
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          traversal.remove();
          return node;
        },
        "const a = 1;\nconst b = 2;",
        () => {
          expect(secondStmt!.wasForgotten()).to.be.false;
        },
      );

      // destructured remove works without binding to traversal
      doTest(
        "const a = 1;\nconst b = 2;",
        sourceFile => sourceFile,
        traversal => {
          const { remove } = traversal;
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "b")
            return remove();
          return node;
        },
        "const a = 1;",
      );
    });

    it("should not forget wrapped nodes when transform throws on removing a required child", () => {
      const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 1 + 2;");
      const firstNum = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);

      expect(() => {
        sourceFile.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1") {
            if (ts.isBinaryExpression(node.parent))
              return traversal.remove();
            return traversal.factory.createNumericLiteral("99");
          }
          return node;
        });
      }).to.throw();

      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 1 + 2;");
      expect(firstNum.wasForgotten()).to.be.false;
    });

    it("should not duplicate leading or trailing source comments when re-printing updated or spliced nodes", () => {
      // leading comment on function with parameter removal and wrapped descendants
      let fooFunc: Node;
      doTest(
        "// comment on func\nfunction foo(a: number, b: string) {\n  return a;\n}",
        sourceFile => {
          sourceFile.getDescendants();
          fooFunc = sourceFile.getFunctionOrThrow("foo");
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isParameterDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "// comment on func\nfunction foo(a: number) {\n    return a;\n}",
        () => {
          expect(fooFunc!.wasForgotten()).to.be.false;
        },
      );

      // trailing comment on function with parameter removal
      doTest(
        "function foo(a: number, b: string) { return a; } // trail\nconst x = 1;",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isParameterDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "function foo(a: number) { return a; } // trail\nconst x = 1;",
      );

      // leading comment on export const with modifier removal
      doTest(
        "// comment\nexport const x = 1;",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.ExportKeyword)
            return traversal.remove();
          return node;
        },
        "// comment\nconst x = 1;",
      );

      // leading comment on interface, enum, and class
      doTest(
        "// comment\ninterface Foo { a: number; b: string; }",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "// comment\ninterface Foo { a: number; }",
      );

      doTest(
        "// comment\nexport interface Foo { a: number; b: string; }",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.ExportKeyword)
            return traversal.remove();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "// comment\ninterface Foo {\n    a: number;\n}",
      );

      doTest(
        "// comment\nenum E { A, B }",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isEnumMember(node) && ts.isIdentifier(node.name) && node.name.text === "B")
            return traversal.remove();
          return node;
        },
        "// comment\nenum E {\n    A\n}",
      );

      doTest(
        "// class comment\nexport class C { a = 1; b = 2; }",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.ExportKeyword)
            return traversal.remove();
          if (ts.isPropertyDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "a")
            return traversal.remove();
          return node;
        },
        "// class comment\nclass C {\n    b = 2;\n}",
      );

      // inline leading comment before union type collapsing to single member
      doTest(
        "type T = /* lead */ string | number;",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.NumberKeyword)
            return traversal.remove();
          return node;
        },
        "type T = /* lead */ string;",
      );

      // regular leading comment + jsdoc + trailing comment on updated class
      doTest(
        "// regular\n/** Testing */\nexport class C {} // trail",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (node.kind === ts.SyntaxKind.ExportKeyword)
            return traversal.remove();
          return node;
        },
        "// regular\n/** Testing */\nclass C {\n} // trail",
      );

      // direct fn.transform with leading comment returns the function declaration, not the comment
      {
        const { sourceFile } = getInfoFromText("// comment\nfunction foo(a: number, b: string) { return a; }");
        const fn = sourceFile.getFunctionOrThrow("foo");
        const returned = fn.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isParameterDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        });
        expect(sourceFile.getFullText()).to.equal("// comment\nfunction foo(a: number) { return a; }");
        expect(returned).to.equal(fn);
        expect(fn.wasForgotten()).to.be.false;
      }

      // multi-node splice preserving leading, trailing, and jsdoc comments without duplication
      doTest(
        "// comment\nconst a = 1;\nconst b = 2;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a") {
            return [
              node,
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("extra")),
            ];
          }
          return node;
        },
        "// comment\nconst a = 1;\nextra;\nconst b = 2;",
      );

      doTest(
        "const a = 1; // trail\nconst b = 2;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a") {
            return [
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("extra")),
              node,
            ];
          }
          return node;
        },
        "extra;\nconst a = 1; // trail\nconst b = 2;",
      );

      doTest(
        "/** doc */\nconst a = 1;\nconst b = 2;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "a") {
            return [
              node,
              traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("extra")),
            ];
          }
          return node;
        },
        "/** doc */\nconst a = 1;\nextra;\nconst b = 2;",
      );

      // synthetic leading/trailing comments preserved alongside existing source comments
      doTest(
        "const /*orig*/ x = 1; // trail",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isIdentifier(node) && node.text === "x")
            return ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "S", false);
          return node;
        },
        "const /*orig*/ /*S*/ x = 1; // trail",
      );

      doTest(
        "// lead\nconst /*orig*/ x = 1; // trail",
        sourceFile => sourceFile.getStatements()[0],
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isIdentifier(node) && node.text === "x") {
            ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "L", false);
            return ts.addSyntheticTrailingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "T", false);
          }
          return node;
        },
        "// lead\nconst /*orig*/ /*L*/ x /*T*/ = 1; // trail",
      );
    });

    it("should not leave a blank line when removing across parent boundaries in a switch statement", () => {
      doTest(
        "switch (x) {\n  case 1:\n    a();\n  case 2:\n    b();\n  case 3:\n    c();\n}",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node) && node.getText() === "a();")
            return traversal.remove();
          if (ts.isCaseClause(node) && ts.isNumericLiteral(node.expression) && node.expression.text === "2")
            return traversal.remove();
          return node;
        },
        "switch (x) {\n  case 1:\n  case 3:\n    c();\n}",
      );
    });

    it("should preserve line breaks when removing adjacent mid-line statements across lines", () => {
      doTest(
        "const a = 1; const b = 2;\nconst c = 3; const d = 4;",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node)) {
            const name = node.declarationList.declarations[0].name.getText();
            if (name === "b" || name === "c")
              return traversal.remove();
          }
          return node;
        },
        "const a = 1;\nconst d = 4;",
      );

      doTest(
        "function f() { a();\n  b(); c(); }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node) && (node.getText() === "a();" || node.getText() === "b();"))
            return traversal.remove();
          return node;
        },
        "function f() {\n  c(); }",
      );

      doTest(
        "class C {} b()\nc(); d()",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isExpressionStatement(node) && (node.getText() === "b()" || node.getText() === "c();"))
            return traversal.remove();
          return node;
        },
        "class C {}\nd()",
      );

      doTest(
        "function f() {\n  const a = 1;\n  const b = 2; const c = 3;\n}",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node)) {
            const name = node.declarationList.declarations[0].name.getText();
            if (name === "a" || name === "b")
              return traversal.remove();
          }
          return node;
        },
        "function f() {\n  const c = 3;\n}",
      );
    });

    it("should handle interface/type literal/enum member removal, combined removal with multi-node splice, and node forgetting boundaries", () => {
      // type literal member removal (including comma-separated members)
      doTest(
        "type T = { a: number, b: string, c: boolean };",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "type T = { a: number, c: boolean };",
      );

      // interface and enum member removal
      doTest(
        "interface I { a: string; b: number; }\nenum E { A, B, C }",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "a")
            return traversal.remove();
          if (ts.isEnumMember(node) && ts.isIdentifier(node.name) && node.name.text === "B")
            return traversal.remove();
          return node;
        },
        "interface I { b: number; }\nenum E {\n    A,\n    C\n}",
      );

      // adjacent removal combined with multi-node splice in the same pass
      doTest(
        "const a = 1;\nconst b = 2;\nconst c = 3;",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node)) {
            const name = node.declarationList.declarations[0].name.getText();
            if (name === "a")
              return traversal.remove();
            if (name === "b") {
              return [
                traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("s1")),
                traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("s2")),
              ];
            }
            if (name === "c")
              return traversal.remove();
          }
          return node;
        },
        "s1;\ns2;",
      );

      // untouched sibling nodes outside a modified block stay valid while removed/collapsed nodes are forgotten
      let untouchedBefore: Node;
      let untouchedAfter: Node;
      let removedInBlock: Node;
      let collapsedUnion: Node;
      doTest(
        "const before = 1;\nfunction f() {\n  const inner = 2;\n  debugger;\n}\ntype U = string | number;\nconst after = 3;",
        sourceFile => {
          sourceFile.getDescendants();
          untouchedBefore = sourceFile.getVariableStatementOrThrow("before");
          untouchedAfter = sourceFile.getVariableStatementOrThrow("after");
          removedInBlock = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.DebuggerStatement);
          collapsedUnion = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.UnionType);
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isDebuggerStatement(node) || node.kind === ts.SyntaxKind.NumberKeyword)
            return traversal.remove();
          return node;
        },
        "const before = 1;\nfunction f() {\n  const inner = 2;\n}\ntype U = string;\nconst after = 3;",
        () => {
          expect(untouchedBefore!.wasForgotten()).to.be.false;
          expect(untouchedBefore!.getText()).to.equal("const before = 1;");
          expect(untouchedAfter!.wasForgotten()).to.be.false;
          expect(untouchedAfter!.getText()).to.equal("const after = 3;");
          expect(removedInBlock!.wasForgotten()).to.be.true;
          expect(collapsedUnion!.wasForgotten()).to.be.true;
        },
      );
    });

    it("should remove and splice members in InterfaceDeclaration and TypeLiteralNode while preserving sibling formatting and comments", () => {
      // single-line interface: remove last, remove all, splice multiple
      let iface: Node;
      doTest(
        "interface A { a: string; b: number; }",
        sourceFile => {
          sourceFile.getDescendants();
          iface = sourceFile.getInterfaceOrThrow("A");
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "interface A { a: string; }",
        () => {
          expect(iface!.wasForgotten()).to.be.false;
        },
      );

      doTest(
        "interface A { a: string; b: number; }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node))
            return traversal.remove();
          return node;
        },
        "interface A {}",
      );

      doTest(
        "interface A { a: string; b: number; }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "a") {
            return [
              traversal.factory.createPropertySignatureDeclaration(undefined, "x", undefined, traversal.factory.createKeywordTypeNode(ts.SyntaxKind.BooleanKeyword)),
              traversal.factory.createPropertySignatureDeclaration(undefined, "y", undefined, traversal.factory.createKeywordTypeNode(ts.SyntaxKind.SymbolKeyword)),
            ];
          }
          return node;
        },
        "interface A { x: boolean; y: symbol; b: number; }",
      );

      // multi-line interface preserves 2-space indent, blank lines, and sibling comments on removal and splice
      doTest(
        "interface A {\n  // keep a\n  a: string;\n  /** doc b */\n  b: number;\n  // keep c\n  c: boolean;\n}",
        sourceFile => {
          sourceFile.getDescendants();
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "interface A {\n  // keep a\n  a: string;\n  // keep c\n  c: boolean;\n}",
      );

      doTest(
        "interface A {\n  // keep a\n  a: string;\n  b: number;\n  // keep c\n  c: boolean;\n}",
        sourceFile => sourceFile.getInterfaceOrThrow("A"),
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b") {
            return [
              traversal.factory.createPropertySignatureDeclaration(undefined, "x", undefined, traversal.factory.createKeywordTypeNode(ts.SyntaxKind.NumberKeyword)),
              traversal.factory.createPropertySignatureDeclaration(undefined, "y", undefined, traversal.factory.createKeywordTypeNode(ts.SyntaxKind.StringKeyword)),
            ];
          }
          return node;
        },
        "interface A {\n  // keep a\n  a: string;\n  x: number;\n  y: string;\n  // keep c\n  c: boolean;\n}",
      );

      // removing a full-line member followed by multiple same-line members consumes the preceding blank line
      doTest(
        "interface A {\n  x: number;\n\n  a: string;\n  b: number; c: boolean;\n}",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text !== "x")
            return traversal.remove();
          return node;
        },
        "interface A {\n  x: number;\n}",
      );

      // single-line type literal (semicolons and commas)
      doTest(
        "type T = { a: string, b: number }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "type T = { a: string, }",
      );

      doTest(
        "type T = { a: string; b: number }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "a")
            return traversal.remove();
          return node;
        },
        "type T = { b: number }",
      );

      doTest(
        "type T = { a: string; b: number }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node))
            return traversal.remove();
          return node;
        },
        "type T = {}",
      );

      doTest(
        "type T = { a: string; b: number }",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b") {
            return [
              node,
              traversal.factory.createPropertySignatureDeclaration(undefined, "c", undefined, traversal.factory.createKeywordTypeNode(ts.SyntaxKind.BooleanKeyword)),
            ];
          }
          return node;
        },
        "type T = { a: string; b: number; c: boolean; }",
      );

      // multi-line type literal preserves comments and formatting on removal and splice
      let typeLiteral: Node;
      doTest(
        "type T = {\n  a: string;\n\n  b: number;\n  // keep c\n  c: boolean;\n};",
        sourceFile => {
          sourceFile.getDescendants();
          typeLiteral = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.TypeLiteral);
          return typeLiteral;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "a")
            return traversal.remove();
          return node;
        },
        "type T = {\n  b: number;\n  // keep c\n  c: boolean;\n};",
        () => {
          expect(typeLiteral!.wasForgotten()).to.be.false;
        },
      );

      doTest(
        "type T = {\n  // keep a\n  a: string;\n  b: number;\n  // keep c\n  c: boolean;\n};",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b")
            return traversal.remove();
          return node;
        },
        "type T = {\n  // keep a\n  a: string;\n  // keep c\n  c: boolean;\n};",
      );

      doTest(
        "type T = {\n  // keep a\n  a: string\n  b: number\n  // keep c\n  c: boolean\n};",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isPropertySignatureDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === "b") {
            return [
              traversal.factory.createPropertySignatureDeclaration(undefined, "x", undefined, traversal.factory.createKeywordTypeNode(ts.SyntaxKind.NumberKeyword)),
              traversal.factory.createPropertySignatureDeclaration(undefined, "y", undefined, traversal.factory.createKeywordTypeNode(ts.SyntaxKind.StringKeyword)),
            ];
          }
          return node;
        },
        "type T = {\n  // keep a\n  a: string\n  x: number;\n  y: string;\n  // keep c\n  c: boolean\n};",
      );
    });

    it("should remove and splice children in JsxElement and JsxFragment cleanly", () => {
      // multi-line JsxElement: remove first, last, all, and blank lines while preserving indentation and comments
      let jsxEl: Node;
      doTest(
        "const x = (\n  <div>\n    {/* keep */}\n    <a />\n    <b />\n  </div>\n);",
        sourceFile => {
          sourceFile.getDescendants();
          jsxEl = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement);
          return sourceFile;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a")
            return traversal.remove();
          return node;
        },
        "const x = (\n  <div>\n    {/* keep */}\n    <b />\n  </div>\n);",
        () => {
          expect(jsxEl!.wasForgotten()).to.be.false;
        },
        { isJsx: true },
      );

      doTest(
        "<div>\n    <a />\n    <b />\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node))
            return traversal.remove();
          return node;
        },
        "<div>\n</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>\n    <a />\n\n    <b />\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a")
            return traversal.remove();
          return node;
        },
        "<div>\n    <b />\n</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>\n    <a />\n\n    <b />\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "b")
            return traversal.remove();
          return node;
        },
        "<div>\n    <a />\n</div>",
        undefined,
        { isJsx: true },
      );

      // removing a full-line JSX child followed by multiple same-line children consumes adjacent blank lines
      doTest(
        "<div>\n    <a />\n    <b /> <c />\n\n    <d />\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text !== "d")
            return traversal.remove();
          return node;
        },
        "<div>\n    <d />\n</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>\n    <x />\n\n    <a />\n    <b /> <c />\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text !== "x")
            return traversal.remove();
          return node;
        },
        "<div>\n    <x />\n</div>",
        undefined,
        { isJsx: true },
      );

      // CRLF JSX child removal with blank lines
      doTest(
        "<div>\r\n    <a />\r\n\r\n    <b />\r\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a")
            return traversal.remove();
          return node;
        },
        "<div>\r\n    <b />\r\n</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>\r\n    <a />\r\n\r\n    <b />\r\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "b")
            return traversal.remove();
          return node;
        },
        "<div>\r\n    <a />\r\n</div>",
        undefined,
        { isJsx: true },
      );

      // single-line JsxElement: adjacent, space-separated, and padded children
      doTest(
        "<div><a /><b /></div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a")
            return traversal.remove();
          return node;
        },
        "<div><b /></div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div><a /> <b /></div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "b")
            return traversal.remove();
          return node;
        },
        "<div><a /></div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>  <a />  </div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node))
            return traversal.remove();
          return node;
        },
        "<div></div>",
        undefined,
        { isJsx: true },
      );

      // inline mixed text and JSX elements
      doTest(
        "<div>hello <b /> world</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node))
            return traversal.remove();
          return node;
        },
        "<div>hello world</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>hello <a /> <b /> world</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node))
            return traversal.remove();
          return node;
        },
        "<div>hello world</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>hello <b /></div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node))
            return traversal.remove();
          return node;
        },
        "<div>hello</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div><b /> world</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node))
            return traversal.remove();
          return node;
        },
        "<div>world</div>",
        undefined,
        { isJsx: true },
      );

      // removing JsxText in multi-line JSX preserves sibling indentation
      doTest(
        "<div>\n    hello\n    <b />\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxText(node) && node.text.includes("hello"))
            return traversal.remove();
          return node;
        },
        "<div>\n    <b />\n</div>",
        undefined,
        { isJsx: true },
      );

      // removing a JSX child and transforming the adjacent JsxText in the same pass does not overlap
      doTest(
        "<div><b /> world</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node))
            return traversal.remove();
          if (ts.isJsxText(node))
            return traversal.factory.createJsxText(" universe", false);
          return node;
        },
        "<div> universe</div>",
        undefined,
        { isJsx: true },
      );

      // preserving line break when removing mid-line JSX children across lines
      doTest(
        "<div>\n    <a /> <b />\n    <c /> <d />\n</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && (node.tagName.text === "b" || node.tagName.text === "c"))
            return traversal.remove();
          return node;
        },
        "<div>\n    <a />\n    <d />\n</div>",
        undefined,
        { isJsx: true },
      );

      // multi-node splicing in multi-line, single-line, and mixed-text JsxElement
      doTest(
        "<div>\n    <a />\n    <b />\n</div>",
        sourceFile => sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxElement),
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a") {
            return [
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("x"), undefined, traversal.factory.createJsxAttributes([])),
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("y"), undefined, traversal.factory.createJsxAttributes([])),
            ];
          }
          return node;
        },
        "<div>\n    <x />\n    <y />\n    <b />\n</div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div><a /><b /></div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a") {
            return [
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("x"), undefined, traversal.factory.createJsxAttributes([])),
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("y"), undefined, traversal.factory.createJsxAttributes([])),
            ];
          }
          return node;
        },
        "<div><x /><y /><b /></div>",
        undefined,
        { isJsx: true },
      );

      doTest(
        "<div>hello <b /> world</div>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node)) {
            return [
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("x"), undefined, traversal.factory.createJsxAttributes([])),
              traversal.factory.createJsxText(" ", false),
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("y"), undefined, traversal.factory.createJsxAttributes([])),
            ];
          }
          return node;
        },
        "<div>hello <x /> <y /> world</div>",
        undefined,
        { isJsx: true },
      );

      // JsxFragment removal and splicing (multi-line and single-line)
      let fragment: Node;
      doTest(
        "<>\n  {/* comment */}\n  <a />\n  <b />\n</>",
        sourceFile => {
          sourceFile.getDescendants();
          fragment = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxFragment);
          return fragment;
        },
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a")
            return traversal.remove();
          return node;
        },
        "<>\n  {/* comment */}\n  <b />\n</>",
        () => {
          expect(fragment!.wasForgotten()).to.be.false;
        },
        { isJsx: true },
      );

      doTest(
        "<><a /><b /></>",
        sourceFile => sourceFile,
        traversal => {
          const node = traversal.visitChildren();
          if (ts.isJsxSelfClosingElement(node) && ts.isIdentifier(node.tagName) && node.tagName.text === "a") {
            return [
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("x"), undefined, traversal.factory.createJsxAttributes([])),
              traversal.factory.createJsxSelfClosingElement(traversal.factory.createIdentifier("y"), undefined, traversal.factory.createJsxAttributes([])),
            ];
          }
          return node;
        },
        "<><x /><y /><b /></>",
        undefined,
        { isJsx: true },
      );
    });

    it("should expose the compiler TransformationContext on TransformTraversalControl", () => {
      assert<IsExact<TransformTraversalControl["context"], ts.TransformationContext>>(true);

      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2020,
          strict: true,
        },
      });
      const sourceFile = project.createSourceFile("test.ts", "const x = 1;\n");

      let sawMatchingFactory = false;
      let capturedOptions: ts.CompilerOptions | undefined;
      sourceFile.transform(traversal => {
        if (ts.isSourceFile(traversal.currentNode)) {
          sawMatchingFactory = traversal.context.factory === traversal.factory;
          capturedOptions = traversal.context.getCompilerOptions();
        }
        return traversal.visitChildren();
      });

      expect(sawMatchingFactory).to.be.true;
      expect(capturedOptions?.target).to.equal(ts.ScriptTarget.ES2020);
      expect(capturedOptions?.strict).to.be.true;
    });

    it("should support running a ts.TransformerFactory and lexical hoisting via traversal.context", () => {
      const hoistTransformer: ts.TransformerFactory<ts.SourceFile> = context => {
        return sf => {
          context.startLexicalEnvironment();
          const visitor: ts.Visitor = node => {
            if (ts.isIdentifier(node) && node.text === "temp") {
              const hoisted = context.factory.createUniqueName("hoisted");
              context.hoistVariableDeclaration(hoisted);
              return hoisted;
            }
            return ts.visitEachChild(node, visitor, context);
          };
          const visited = ts.visitEachChild(sf, visitor, context);
          const hoistedStatements = context.endLexicalEnvironment() ?? [];
          return context.factory.updateSourceFile(
            visited,
            [...hoistedStatements, ...visited.statements],
          );
        };
      };

      const { sourceFile } = getInfoFromText("console.log(temp);\n");
      sourceFile.transform(traversal => hoistTransformer(traversal.context)(traversal.currentNode as ts.SourceFile));

      expect(sourceFile.getFullText()).to.equal("var hoisted_1;\nconsole.log(hoisted_1);\n");
    });

    it("should print synthetic comments added to descendants via traversal.context without visitChildren", () => {
      const commentTransformer: ts.TransformerFactory<ts.VariableStatement> = context => {
        return stmt => {
          const visitor: ts.Visitor = node => {
            if (ts.isIdentifier(node) && node.text === "x")
              return ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "tag", false);
            return ts.visitEachChild(node, visitor, context);
          };
          return ts.visitEachChild(stmt, visitor, context);
        };
      };

      const { sourceFile } = getInfoFromText("const x = 1;\nconst y = 2;");
      const firstStmt = sourceFile.getVariableStatementOrThrow("x");
      firstStmt.transform(traversal => commentTransformer(traversal.context)(traversal.currentNode as ts.VariableStatement));

      expect(sourceFile.getFullText()).to.equal("const /*tag*/ x = 1;\nconst y = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;
    });

    it("should apply a type-aware ts.TransformerFactory to a SourceFile without emitting", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          strict: true,
        },
      });
      const sourceFile = project.createSourceFile(
        "dto.ts",
        `export class UserDto {
  name!: string;
  age!: number;
}
`,
      );
      const originalClass = sourceFile.getClassOrThrow("UserDto");
      const typeChecker = project.getTypeChecker().compilerObject;

      // mimics custom before transformers (ex. metadata injection) that inspect types via TypeChecker
      const metadataTransformer: ts.TransformerFactory<ts.SourceFile> = context => {
        const visitor: ts.Visitor = node => {
          if (ts.isClassDeclaration(node)) {
            const entries = node.members
              .filter(ts.isPropertyDeclaration)
              .map(prop => {
                const propName = prop.name.getText();
                const typeStr = typeChecker.typeToString(typeChecker.getTypeAtLocation(prop));
                return context.factory.createPropertyAssignment(
                  undefined,
                  context.factory.createIdentifier(propName),
                  undefined,
                  undefined,
                  context.factory.createStringLiteral(typeStr),
                );
              });
            const metaMethod = context.factory.createMethodDeclaration(
              [context.factory.createModifier(ts.SyntaxKind.StaticKeyword)],
              undefined,
              "_METADATA",
              undefined,
              undefined,
              [],
              undefined,
              context.factory.createBlock(
                [context.factory.createReturnStatement(context.factory.createObjectLiteralExpression(entries, false))],
                true,
              ),
            );
            return context.factory.updateClassDeclaration(
              node,
              node.modifiers,
              node.name,
              node.typeParameters,
              node.heritageClauses,
              [...node.members, metaMethod],
            );
          }
          return ts.visitEachChild(node, visitor, context);
        };
        return sf => ts.visitEachChild(sf, visitor, context);
      };

      const fileSystem = project.getFileSystem();
      const returned = sourceFile.transform([metadataTransformer]);

      expect(returned).to.equal(sourceFile);
      expect(sourceFile.wasForgotten()).to.be.false;
      expect(originalClass.wasForgotten()).to.be.true;
      expect(fileSystem.fileExistsSync("/dto.js")).to.be.false;

      const transformedClass = sourceFile.getClassOrThrow("UserDto");
      const metaMethod = transformedClass.getStaticMethodOrThrow("_METADATA");
      expect(metaMethod.getBodyText()).to.equal(`return { name: "string", age: "number" };`);
    });

    it("should chain multiple transformer factories, CustomTransformerFactory, and customTransformers.before in order", () => {
      const project = new Project({
        useInMemoryFileSystem: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2020,
        },
      });
      const sourceFile = project.createSourceFile("test.ts", "const n = 1;\n");

      const incrementNumbers: ts.TransformerFactory<ts.SourceFile> = context => {
        expect(context.getCompilerOptions().target).to.equal(ts.ScriptTarget.ES2020);
        const visitor: ts.Visitor = node => {
          if (ts.isNumericLiteral(node))
            return context.factory.createNumericLiteral(String(Number(node.text) + 1));
          return ts.visitEachChild(node, visitor, context);
        };
        return sf => ts.visitEachChild(sf, visitor, context);
      };

      const multiplyByTen: ts.TransformerFactory<ts.Node> = context => {
        const visitor: ts.Visitor = node => {
          if (ts.isNumericLiteral(node))
            return context.factory.createNumericLiteral(String(Number(node.text) * 10));
          return ts.visitEachChild(node, visitor, context);
        };
        return root => ts.visitEachChild(root, visitor, context);
      };

      class WrapNumericInStringTransformer implements ts.CustomTransformer {
        readonly #context: ts.TransformationContext;
        readonly #prefix: string;

        constructor(context: ts.TransformationContext, prefix: string) {
          this.#context = context;
          this.#prefix = prefix;
        }

        transformSourceFile(sf: ts.SourceFile): ts.SourceFile {
          const visitor: ts.Visitor = node => {
            if (ts.isNumericLiteral(node))
              return this.#context.factory.createStringLiteral(this.#prefix + node.text);
            return ts.visitEachChild(node, visitor, this.#context);
          };
          return ts.visitEachChild(sf, visitor, this.#context);
        }
      }

      const customFactory: ts.CustomTransformerFactory = context => new WrapNumericInStringTransformer(context, "v:");
      const customTransformers: ts.CustomTransformers = {
        before: [incrementNumbers, customFactory],
      };

      // first run increment (+1 -> 2), then multiply (*10 -> 20), then customFactory ("v:20")
      sourceFile.transform([incrementNumbers, multiplyByTen, customFactory]);
      expect(sourceFile.getFullText()).to.equal(`const n = "v:20";\n`);

      // verify customTransformers.before array is directly assignable and works
      const sf2 = project.createSourceFile("test2.ts", "const n = 5;\n");
      sf2.transform(customTransformers.before!);
      expect(sf2.getFullText()).to.equal(`const n = "v:6";\n`);
    });

    it("should support lexical environment hoisting in transformer factories", () => {
      const hoistFactory: ts.TransformerFactory<ts.SourceFile> = context => {
        return sf => {
          context.startLexicalEnvironment();
          const visitor: ts.Visitor = node => {
            if (ts.isIdentifier(node) && node.text === "temp") {
              const id = context.factory.createUniqueName("tmp");
              context.hoistVariableDeclaration(id);
              return id;
            }
            return ts.visitEachChild(node, visitor, context);
          };
          const visited = ts.visitEachChild(sf, visitor, context);
          const hoisted = context.endLexicalEnvironment() ?? [];
          return context.factory.updateSourceFile(
            visited,
            [...hoisted, ...visited.statements],
          );
        };
      };

      const { sourceFile } = getInfoFromText("console.log(temp);\n");
      sourceFile.transform([hoistFactory]);

      expect(sourceFile.getFullText()).to.equal("var tmp_1;\nconsole.log(tmp_1);\n");
    });

    it("should support onSubstituteNode and onEmitNode transformation hooks", () => {
      // onSubstituteNode on SourceFile (transformer returns original sourceFile reference)
      {
        const { sourceFile } = getInfoFromText("const x = OLD_NAME;\n");
        const decl = sourceFile.getVariableDeclarationOrThrow("x");
        const substituteFactory: ts.TransformerFactory<ts.SourceFile> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.Identifier);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isIdentifier(node) && node.text === "OLD_NAME")
              return context.factory.createIdentifier("NEW_NAME");
            return node;
          };
          return sf => sf;
        };

        sourceFile.transform([substituteFactory]);
        expect(sourceFile.getFullText()).to.equal("const x = NEW_NAME;\n");
        expect(sourceFile.wasForgotten()).to.be.false;
        expect(decl.wasForgotten()).to.be.true;
      }

      // onSubstituteNode on a non-SourceFile Identifier changing kind and wrapping the original node
      {
        const { sourceFile } = getInfoFromText("const x = foo;");
        const ident = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow();
        const wrapFactory: ts.TransformerFactory<ts.Node> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.Identifier);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isIdentifier(node) && node.text === "foo") {
              const inner = context.factory.createIdentifier("foo");
              ts.setEmitFlags(inner, ts.EmitFlags.NoSubstitution);
              return context.factory.createCallExpression(context.factory.createIdentifier("wrap"), undefined, undefined, [inner], ts.NodeFlags.None);
            }
            return node;
          };
          return node => node;
        };

        const returned = ident.transform([wrapFactory]);
        expect(sourceFile.getFullText()).to.equal("const x = wrap(foo);");
        expect(ident.wasForgotten()).to.be.true;
        expect(returned.getKind()).to.equal(SyntaxKind.CallExpression);
        expect(returned.getText()).to.equal("wrap(foo)");
      }

      // onSubstituteNode wrapping the original parse-tree node directly as an argument
      {
        const { sourceFile } = getInfoFromText("const x = foo;");
        const ident = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow();
        let substitutedOnce = false;
        const wrapOriginalFactory: ts.TransformerFactory<ts.Node> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.Identifier);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (!substitutedOnce && ts.isIdentifier(node) && node.text === "foo") {
              substitutedOnce = true;
              return context.factory.createCallExpression(context.factory.createIdentifier("wrap"), undefined, undefined, [node], ts.NodeFlags.None);
            }
            return node;
          };
          return node => node;
        };

        const returned = ident.transform([wrapOriginalFactory]);
        expect(sourceFile.getFullText()).to.equal("const x = wrap(foo);");
        expect(ident.wasForgotten()).to.be.true;
        expect(returned.getKind()).to.equal(SyntaxKind.CallExpression);
      }

      // onSubstituteNode replacing an Identifier with another Identifier preserves wrapper
      {
        const { sourceFile } = getInfoFromText("const x = foo;");
        const ident = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow();
        const renameFactory: ts.TransformerFactory<ts.Node> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.Identifier);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isIdentifier(node) && node.text === "foo")
              return context.factory.createIdentifier("bar");
            return node;
          };
          return node => node;
        };

        const returned = ident.transform([renameFactory]);
        expect(sourceFile.getFullText()).to.equal("const x = bar;");
        expect(ident.wasForgotten()).to.be.false;
        expect(returned).to.equal(ident);
      }

      // onSubstituteNode that makes no changes does not reformat, modify, or forget wrapped nodes
      {
        const originalText = "const s = 'hello';\nfunction foo() {\n  return s;\n}\nfunction empty() {}\n";
        const { sourceFile } = getInfoFromText(originalText);
        const decl = sourceFile.getVariableDeclarationOrThrow("s");
        const fn = sourceFile.getFunctionOrThrow("foo");
        let modified = false;
        sourceFile.onModified(() => {
          modified = true;
        });
        const noMatchFactory: ts.TransformerFactory<ts.SourceFile> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.Identifier);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isIdentifier(node) && node.text === "DOES_NOT_EXIST")
              return context.factory.createIdentifier("OTHER");
            return node;
          };
          return sf => sf;
        };

        sourceFile.transform([noMatchFactory]);
        expect(sourceFile.getFullText()).to.equal(originalText);
        expect(decl.wasForgotten()).to.be.false;
        expect(fn.wasForgotten()).to.be.false;
        expect(modified).to.be.false;
      }

      // no-op onEmitNode hook that triggers on matching nodes does not reformat, modify, or forget wrapped nodes
      {
        const originalText = "const s = 'hello';\nfunction foo() {\n  return s;\n}\nfunction empty() {}\n";
        const { sourceFile } = getInfoFromText(originalText);
        const decl = sourceFile.getVariableDeclarationOrThrow("s");
        const fn = sourceFile.getFunctionOrThrow("foo");
        let modified = false;
        let seenFunctions = 0;
        sourceFile.onModified(() => {
          modified = true;
        });
        const noopEmitHookFactory: ts.TransformerFactory<ts.SourceFile> = context => {
          const prev = context.onEmitNode;
          context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
          context.onEmitNode = (hint, node, emitCallback) => {
            if (ts.isFunctionDeclaration(node))
              seenFunctions++;
            prev(hint, node, emitCallback);
          };
          return sf => sf;
        };

        sourceFile.transform([noopEmitHookFactory]);
        expect(seenFunctions).to.equal(2);
        expect(sourceFile.getFullText()).to.equal(originalText);
        expect(decl.wasForgotten()).to.be.false;
        expect(fn.wasForgotten()).to.be.false;
        expect(modified).to.be.false;
      }

      // no-op onEmitNode hook on a non-SourceFile node with surrounding comments does not reformat or leak emit annotations
      {
        const originalText = "// lead\nfunction foo() {}\n";
        const { sourceFile } = getInfoFromText(originalText);
        const fn = sourceFile.getFunctionOrThrow("foo");
        let modified = false;
        let triggered = false;
        sourceFile.onModified(() => {
          modified = true;
        });
        const noopFnEmitHookFactory: ts.TransformerFactory<ts.FunctionDeclaration> = context => {
          const prev = context.onEmitNode;
          context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
          context.onEmitNode = (hint, node, emitCallback) => {
            triggered = true;
            prev(hint, node, emitCallback);
          };
          return node => node;
        };

        expect(fn.transform([noopFnEmitHookFactory])).to.equal(fn);
        expect(triggered).to.be.true;
        expect(sourceFile.getFullText()).to.equal(originalText);
        expect(fn.wasForgotten()).to.be.false;
        expect(modified).to.be.false;
        expect((sourceFile.compilerNode as any).emitNode).to.be.undefined;
      }

      // onEmitNode hook adding synthetic leading comment
      {
        const { sourceFile } = getInfoFromText("// lead\nfunction foo() {}\n");
        const fn = sourceFile.getFunctionOrThrow("foo");
        const emitHookFactory: ts.TransformerFactory<ts.FunctionDeclaration> = context => {
          const prev = context.onEmitNode;
          context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
          context.onEmitNode = (hint, node, emitCallback) => {
            if (ts.isFunctionDeclaration(node))
              ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "emit", false);
            prev(hint, node, emitCallback);
          };
          return node => node;
        };

        fn.transform([emitHookFactory]);
        expect(sourceFile.getFullText()).to.equal("// lead\n/*emit*/ function foo() { }\n");
        expect(fn.wasForgotten()).to.be.false;
      }

      // onSubstituteNode with ts.setTextRange does not duplicate surrounding comments on non-SourceFile roots
      {
        const { sourceFile } = getInfoFromText("// lead\nfunction foo() {} // trail\nconst after = 1;");
        const fn = sourceFile.getFunctionOrThrow("foo");
        const substituteWithRangeFactory: ts.TransformerFactory<ts.FunctionDeclaration> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.FunctionDeclaration);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isFunctionDeclaration(node) && node.name?.text === "foo") {
              const updated = context.factory.createFunctionDeclaration(
                undefined,
                undefined,
                "bar",
                undefined,
                [],
                undefined,
                context.factory.createBlock([]),
              );
              return ts.setTextRange(updated, node);
            }
            return node;
          };
          return node => node;
        };

        const returned = fn.transform([substituteWithRangeFactory]);
        expect(sourceFile.getFullText()).to.equal("// lead\nfunction bar() { } // trail\nconst after = 1;");
        expect(returned).to.equal(fn);
        expect(fn.wasForgotten()).to.be.false;
      }

      {
        const { sourceFile } = getInfoFromText("// lead\n/** Doc */\nfunction foo() {} // trail\nconst after = 1;");
        const fn = sourceFile.getFunctionOrThrow("foo");
        const substituteWithRangeFactory: ts.TransformerFactory<ts.FunctionDeclaration> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.FunctionDeclaration);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isFunctionDeclaration(node) && node.name?.text === "foo") {
              const updated = context.factory.createFunctionDeclaration(
                undefined,
                undefined,
                "bar",
                undefined,
                [],
                undefined,
                context.factory.createBlock([]),
              );
              return ts.setTextRange(updated, node);
            }
            return node;
          };
          return node => node;
        };

        const returned = fn.transform([substituteWithRangeFactory]);
        expect(sourceFile.getFullText()).to.equal("// lead\n/** Doc */\nfunction bar() { } // trail\nconst after = 1;");
        expect(returned).to.equal(fn);
        expect(fn.wasForgotten()).to.be.false;
      }

      {
        const { sourceFile } = getInfoFromText("const x = /* lead */ foo /* trail */;");
        const ident = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow();
        let substitutedOnce = false;
        const wrapWithRangeFactory: ts.TransformerFactory<ts.Node> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.Identifier);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (!substitutedOnce && ts.isIdentifier(node) && node.text === "foo") {
              substitutedOnce = true;
              const call = context.factory.createCallExpression(context.factory.createIdentifier("wrap"), undefined, undefined, [node], ts.NodeFlags.None);
              return ts.setTextRange(call, node);
            }
            return node;
          };
          return node => node;
        };

        const returned = ident.transform([wrapWithRangeFactory]);
        expect(sourceFile.getFullText()).to.equal("const x = /* lead */ wrap(foo) /* trail */;");
        expect(ident.wasForgotten()).to.be.true;
        expect(returned.getKind()).to.equal(SyntaxKind.CallExpression);
      }
    });

    it("should support onSubstituteNode and onEmitNode hooks in callback transform", () => {
      // active onSubstituteNode on SourceFile (without AST return changes)
      {
        const { sourceFile } = getInfoFromText("const x = OLD_NAME;\n");
        const decl = sourceFile.getVariableDeclarationOrThrow("x");
        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onSubstituteNode;
            traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
            traversal.context.onSubstituteNode = (hint, node) => {
              node = prev(hint, node);
              if (ts.isIdentifier(node) && node.text === "OLD_NAME")
                return traversal.context.factory.createIdentifier("NEW_NAME");
              return node;
            };
          }
          return traversal.visitChildren();
        });

        expect(sourceFile.getFullText()).to.equal("const x = NEW_NAME;\n");
        expect(sourceFile.wasForgotten()).to.be.false;
        expect(decl.wasForgotten()).to.be.true;
      }

      // active onSubstituteNode on a non-SourceFile node changing kind and preserving outer comments
      {
        const { sourceFile } = getInfoFromText("const x = /* lead */ foo /* trail */;");
        const ident = sourceFile.getVariableDeclarationOrThrow("x").getInitializerOrThrow();
        let substitutedOnce = false;
        const returned = ident.transform(traversal => {
          const prev = traversal.context.onSubstituteNode;
          traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
          traversal.context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (!substitutedOnce && ts.isIdentifier(node) && node.text === "foo") {
              substitutedOnce = true;
              const call = traversal.factory.createCallExpression(traversal.factory.createIdentifier("wrap"), undefined, undefined, [node], ts.NodeFlags.None);
              return ts.setTextRange(call, node);
            }
            return node;
          };
          return traversal.currentNode;
        });

        expect(sourceFile.getFullText()).to.equal("const x = /* lead */ wrap(foo) /* trail */;");
        expect(ident.wasForgotten()).to.be.true;
        expect(returned.getKind()).to.equal(SyntaxKind.CallExpression);
      }

      // non-SourceFile root substituted with NotEmittedStatement via onSubstituteNode throws without mutating
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
        const firstStmt = sourceFile.getVariableStatementOrThrow("a");
        expect(() => {
          firstStmt.transform(traversal => {
            const prev = traversal.context.onSubstituteNode;
            traversal.context.enableSubstitution(ts.SyntaxKind.VariableStatement);
            traversal.context.onSubstituteNode = (hint, node) => {
              node = prev(hint, node);
              if (ts.isVariableStatement(node))
                return traversal.factory.createNotEmittedStatement(node);
              return node;
            };
            return traversal.currentNode;
          });
        }).to.throw(errors.InvalidOperationError, "Cannot remove the root node being transformed. Transform an ancestor node instead.");

        expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
        expect(firstStmt.wasForgotten()).to.be.false;
      }

      // no-op onSubstituteNode hook does not reformat, modify, or forget wrapped nodes
      {
        const originalText = "const s = 'hello';\nfunction foo() {\n  return s;\n}\nfunction empty() {}\n";
        const { sourceFile } = getInfoFromText(originalText);
        const decl = sourceFile.getVariableDeclarationOrThrow("s");
        const fn = sourceFile.getFunctionOrThrow("foo");
        let modified = false;
        sourceFile.onModified(() => {
          modified = true;
        });

        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onSubstituteNode;
            traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
            traversal.context.onSubstituteNode = (hint, node) => {
              node = prev(hint, node);
              if (ts.isIdentifier(node) && node.text === "DOES_NOT_EXIST")
                return traversal.context.factory.createIdentifier("OTHER");
              return node;
            };
          }
          return traversal.visitChildren();
        });

        expect(sourceFile.getFullText()).to.equal(originalText);
        expect(decl.wasForgotten()).to.be.false;
        expect(fn.wasForgotten()).to.be.false;
        expect(modified).to.be.false;
      }

      // no-op onEmitNode hook triggers on matching nodes without reformatting, modifying, or leaking emit annotations
      {
        const originalText = "const s = 'hello';\nfunction foo() {\n  return s;\n}\nfunction empty() {}\n";
        const { sourceFile } = getInfoFromText(originalText);
        const decl = sourceFile.getVariableDeclarationOrThrow("s");
        const fn = sourceFile.getFunctionOrThrow("foo");
        let modified = false;
        let seenFunctions = 0;
        sourceFile.onModified(() => {
          modified = true;
        });

        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onEmitNode;
            traversal.context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
            traversal.context.onEmitNode = (hint, node, emitCallback) => {
              if (ts.isFunctionDeclaration(node))
                seenFunctions++;
              prev(hint, node, emitCallback);
            };
          }
          return traversal.visitChildren();
        });

        expect(seenFunctions).to.equal(2);
        expect(sourceFile.getFullText()).to.equal(originalText);
        expect(decl.wasForgotten()).to.be.false;
        expect(fn.wasForgotten()).to.be.false;
        expect(modified).to.be.false;
        expect((sourceFile.compilerNode as any).emitNode).to.be.undefined;
      }

      // active onEmitNode hook adding synthetic leading comment on a non-SourceFile node
      {
        const { sourceFile } = getInfoFromText("// lead\nfunction foo() {}\n");
        const fn = sourceFile.getFunctionOrThrow("foo");

        const returned = fn.transform(traversal => {
          const prev = traversal.context.onEmitNode;
          traversal.context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
          traversal.context.onEmitNode = (hint, node, emitCallback) => {
            if (ts.isFunctionDeclaration(node))
              ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "emit", false);
            prev(hint, node, emitCallback);
          };
          return traversal.currentNode;
        });

        expect(sourceFile.getFullText()).to.equal("// lead\n/*emit*/ function foo() { }\n");
        expect(returned).to.equal(fn);
        expect(fn.wasForgotten()).to.be.false;
      }

      // no-op onEmitNode hook on a non-SourceFile node does not reformat, modify, or leak emit annotations
      {
        const originalText = "// lead\nfunction foo() {}\n";
        const { sourceFile } = getInfoFromText(originalText);
        const fn = sourceFile.getFunctionOrThrow("foo");
        let modified = false;
        let triggered = false;
        sourceFile.onModified(() => {
          modified = true;
        });

        const returned = fn.transform(traversal => {
          const prev = traversal.context.onEmitNode;
          traversal.context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
          traversal.context.onEmitNode = (hint, node, emitCallback) => {
            triggered = true;
            prev(hint, node, emitCallback);
          };
          return traversal.currentNode;
        });

        expect(returned).to.equal(fn);
        expect(triggered).to.be.true;
        expect(sourceFile.getFullText()).to.equal(originalText);
        expect(fn.wasForgotten()).to.be.false;
        expect(modified).to.be.false;
        expect((sourceFile.compilerNode as any).emitNode).to.be.undefined;
      }

      // combining normal callback transformations with a no-op onSubstituteNode hook preserves untouched sibling formatting
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nfunction empty() {}\n");
        const emptyFn = sourceFile.getFunctionOrThrow("empty");
        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onSubstituteNode;
            traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
            traversal.context.onSubstituteNode = (hint, node) => {
              node = prev(hint, node);
              if (ts.isIdentifier(node) && node.text === "DOES_NOT_EXIST")
                return traversal.context.factory.createIdentifier("OTHER");
              return node;
            };
          }
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createNumericLiteral("2");
          return node;
        });

        expect(sourceFile.getFullText()).to.equal("const a = 2;\nfunction empty() {}\n");
        expect(emptyFn.wasForgotten()).to.be.false;
      }

      // combining normal callback transformations with active onSubstituteNode and traversal.remove()
      {
        const { sourceFile } = getInfoFromText("const removed = 0;\nconst a = 1;\nconst b = OLD;\n");
        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onSubstituteNode;
            traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
            traversal.context.onSubstituteNode = (hint, node) => {
              node = prev(hint, node);
              if (ts.isIdentifier(node) && node.text === "OLD")
                return traversal.context.factory.createIdentifier("NEW");
              return node;
            };
          }
          const node = traversal.visitChildren();
          if (ts.isVariableStatement(node) && node.declarationList.declarations[0].name.getText() === "removed")
            return traversal.remove();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createNumericLiteral("2");
          return node;
        });

        expect(sourceFile.getFullText()).to.equal("const a = 2;\nconst b = NEW;\n");
      }

      // combining normal callback transformations with a no-op onEmitNode hook preserves untouched sibling formatting
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nfunction empty() {}\n");
        const emptyFn = sourceFile.getFunctionOrThrow("empty");
        let seenFunctions = 0;

        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onEmitNode;
            traversal.context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
            traversal.context.onEmitNode = (hint, node, emitCallback) => {
              if (ts.isFunctionDeclaration(node))
                seenFunctions++;
              prev(hint, node, emitCallback);
            };
          }
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createNumericLiteral("2");
          return node;
        });

        expect(seenFunctions).to.equal(1);
        expect(sourceFile.getFullText()).to.equal("const a = 2;\nfunction empty() {}\n");
        expect(emptyFn.wasForgotten()).to.be.false;
      }

      // combining normal callback transformations with an active onEmitNode hook applies both
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nfunction empty() {}\n");
        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onEmitNode;
            traversal.context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
            traversal.context.onEmitNode = (hint, node, emitCallback) => {
              if (ts.isFunctionDeclaration(node))
                ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "emit", false);
              prev(hint, node, emitCallback);
            };
          }
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createNumericLiteral("2");
          return node;
        });

        expect(sourceFile.getFullText()).to.equal("const a = 2;\n/*emit*/ function empty() { }\n");
      }

      // enabling emit notifications without overriding onEmitNode alongside a no-op onSubstituteNode does not reformat
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nfunction empty() {}\n");
        const emptyFn = sourceFile.getFunctionOrThrow("empty");
        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prev = traversal.context.onSubstituteNode;
            traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
            traversal.context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
            traversal.context.onSubstituteNode = (hint, node) => prev(hint, node);
          }
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createNumericLiteral("2");
          return node;
        });

        expect(sourceFile.getFullText()).to.equal("const a = 2;\nfunction empty() {}\n");
        expect(emptyFn.wasForgotten()).to.be.false;
      }

      // delegating to a ts.TransformerFactory that installs onSubstituteNode via traversal.context
      {
        const substituteFactory: ts.TransformerFactory<ts.SourceFile> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.Identifier);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isIdentifier(node) && node.text === "OLD")
              return context.factory.createIdentifier("NEW");
            return node;
          };
          return sf => sf;
        };

        const { sourceFile } = getInfoFromText("const x = OLD;\n");
        sourceFile.transform(traversal => substituteFactory(traversal.context)(traversal.currentNode as ts.SourceFile));
        expect(sourceFile.getFullText()).to.equal("const x = NEW;\n");
      }

      // modifying hooks on a captured traversal.context after transformation has completed throws
      {
        const { sourceFile } = getInfoFromText("const x = 1;\n");
        let capturedContext: ts.TransformationContext | undefined;
        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode))
            capturedContext = traversal.context;
          return traversal.visitChildren();
        });

        expect(() => {
          capturedContext!.onSubstituteNode = (_hint, node) => node;
        }).to.throw(errors.InvalidOperationError, "Cannot modify transformation hooks after transformation has completed.");
        expect(() => {
          capturedContext!.onEmitNode = (hint, node, emitCallback) => emitCallback(hint, node);
        }).to.throw(errors.InvalidOperationError, "Cannot modify transformation hooks after transformation has completed.");
      }

      // chaining multiple onSubstituteNode and onEmitNode assignments in a single callback
      {
        const { sourceFile } = getInfoFromText("function foo() { return OLD; }\n");
        const emitOrder: string[] = [];

        sourceFile.transform(traversal => {
          if (ts.isSourceFile(traversal.currentNode)) {
            const prevSub1 = traversal.context.onSubstituteNode;
            traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
            traversal.context.onSubstituteNode = (hint, node) => {
              node = prevSub1(hint, node);
              if (ts.isIdentifier(node) && node.text === "OLD")
                return traversal.context.factory.createIdentifier("MID");
              return node;
            };
            const prevSub2 = traversal.context.onSubstituteNode;
            traversal.context.onSubstituteNode = (hint, node) => {
              node = prevSub2(hint, node);
              if (ts.isIdentifier(node) && node.text === "MID")
                return traversal.context.factory.createIdentifier("NEW");
              return node;
            };

            const prevEmit1 = traversal.context.onEmitNode;
            traversal.context.enableEmitNotification(ts.SyntaxKind.FunctionDeclaration);
            traversal.context.onEmitNode = (hint, node, emitCallback) => {
              if (ts.isFunctionDeclaration(node)) {
                emitOrder.push("first");
                ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "one", false);
              }
              prevEmit1(hint, node, emitCallback);
            };
            const prevEmit2 = traversal.context.onEmitNode;
            traversal.context.onEmitNode = (hint, node, emitCallback) => {
              if (ts.isFunctionDeclaration(node))
                emitOrder.push("second");
              prevEmit2(hint, node, emitCallback);
            };
          }
          return traversal.visitChildren();
        });

        expect(emitOrder).to.deep.equal(["second", "first"]);
        expect(sourceFile.getFullText()).to.equal("/*one*/ function foo() { return NEW; }\n");
      }

      // throwing mid-traversal after installing hooks cleans up emitNode annotations and locks hook setters
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
        const firstStmt = sourceFile.getVariableStatementOrThrow("a");
        let capturedContext: ts.TransformationContext | undefined;

        expect(() => {
          sourceFile.transform(traversal => {
            if (ts.isSourceFile(traversal.currentNode)) {
              capturedContext = traversal.context;
              const prevSub = traversal.context.onSubstituteNode;
              traversal.context.enableSubstitution(ts.SyntaxKind.Identifier);
              traversal.context.onSubstituteNode = (hint, node) => prevSub(hint, node);
              const prevEmit = traversal.context.onEmitNode;
              traversal.context.enableEmitNotification(ts.SyntaxKind.VariableStatement);
              traversal.context.onEmitNode = (hint, node, emitCallback) => prevEmit(hint, node, emitCallback);
            }
            const node = traversal.visitChildren();
            if (ts.isIdentifier(node) && node.text === "a")
              return ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "leaked", false);
            if (ts.isIdentifier(node) && node.text === "b")
              throw new Error("boom");
            return node;
          });
        }).to.throw("boom");

        expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
        expect(sourceFile.print()).to.not.include("leaked");
        expect((sourceFile.compilerNode as any).emitNode).to.be.undefined;
        expect(firstStmt.wasForgotten()).to.be.false;
        expect(() => {
          capturedContext!.onSubstituteNode = (_hint, node) => node;
        }).to.throw(errors.InvalidOperationError, "Cannot modify transformation hooks after transformation has completed.");
        expect(() => {
          capturedContext!.onEmitNode = (hint, node, emitCallback) => emitCallback(hint, node);
        }).to.throw(errors.InvalidOperationError, "Cannot modify transformation hooks after transformation has completed.");
      }

      // assigning non-function values to hook setters throws InvalidOperationError
      {
        const { sourceFile } = getInfoFromText("const x = 1;\n");

        expect(() => {
          sourceFile.transform(traversal => {
            traversal.context.onSubstituteNode = undefined as any;
            return traversal.currentNode;
          });
        }).to.throw(errors.InvalidOperationError, "Expected onSubstituteNode to be a function.");

        expect(() => {
          sourceFile.transform(traversal => {
            traversal.context.onSubstituteNode = "not a function" as any;
            return traversal.currentNode;
          });
        }).to.throw(errors.InvalidOperationError, "Expected onSubstituteNode to be a function.");

        expect(() => {
          sourceFile.transform(traversal => {
            traversal.context.onEmitNode = null as any;
            return traversal.currentNode;
          });
        }).to.throw(errors.InvalidOperationError, "Expected onEmitNode to be a function.");

        expect(() => {
          sourceFile.transform(traversal => {
            traversal.context.onEmitNode = 123 as any;
            return traversal.currentNode;
          });
        }).to.throw(errors.InvalidOperationError, "Expected onEmitNode to be a function.");
      }
    });

    it("should return the transformed AST node rather than newly inserted leading comment nodes", () => {
      // factory mode: SingleLineCommentTrivia on top-level function
      {
        const { sourceFile } = getInfoFromText("// existing\nfunction foo() {}\nconst after = 1;");
        const fn = sourceFile.getFunctionOrThrow("foo");
        const addSingleLineComment: ts.TransformerFactory<ts.FunctionDeclaration> = () => node =>
          ts.addSyntheticLeadingComment(node, ts.SyntaxKind.SingleLineCommentTrivia, " generated", true);

        const returned = fn.transform([addSingleLineComment]);
        expect(sourceFile.getFullText()).to.equal("// existing\n// generated\nfunction foo() { }\nconst after = 1;");
        expect(returned.getKind()).to.equal(SyntaxKind.FunctionDeclaration);
        expect(returned.asKindOrThrow(SyntaxKind.FunctionDeclaration).getName()).to.equal("foo");
      }

      // factory mode: MultiLineCommentTrivia with hasTrailingNewLine: true
      {
        const { sourceFile } = getInfoFromText("function foo() {}\n");
        const fn = sourceFile.getFunctionOrThrow("foo");
        const addMultiLineComment: ts.TransformerFactory<ts.FunctionDeclaration> = () => node =>
          ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, " block ", true);

        const returned = fn.transform([addMultiLineComment]);
        expect(sourceFile.getFullText()).to.equal("/* block */\nfunction foo() { }\n");
        expect(returned.getKind()).to.equal(SyntaxKind.FunctionDeclaration);
        expect(returned.asKindOrThrow(SyntaxKind.FunctionDeclaration).getName()).to.equal("foo");
      }

      // callback mode: SingleLineCommentTrivia and MultiLineCommentTrivia with hasTrailingNewLine: true
      {
        const { sourceFile } = getInfoFromText("class C {\n  foo() {}\n}\n");
        const method = sourceFile.getClassOrThrow("C").getMethodOrThrow("foo");

        const returned = method.transform(traversal =>
          ts.addSyntheticLeadingComment(traversal.currentNode, ts.SyntaxKind.SingleLineCommentTrivia, " member", true)
        );
        expect(sourceFile.getFullText()).to.equal("class C {\n  // member\nfoo() { }\n}\n");
        expect(returned.getKind()).to.equal(SyntaxKind.MethodDeclaration);
        expect(returned.asKindOrThrow(SyntaxKind.MethodDeclaration).getName()).to.equal("foo");
      }

      {
        const { sourceFile } = getInfoFromText("function foo() {}\n");
        const fn = sourceFile.getFunctionOrThrow("foo");

        const returned = fn.transform(traversal => ts.addSyntheticLeadingComment(traversal.currentNode, ts.SyntaxKind.MultiLineCommentTrivia, " block ", true));
        expect(sourceFile.getFullText()).to.equal("/* block */\nfunction foo() { }\n");
        expect(returned.getKind()).to.equal(SyntaxKind.FunctionDeclaration);
      }
    });

    it("should preserve emit annotations added after visitChildren even when a child was transformed", () => {
      // direct transform on VariableStatement: child NumericLiteral is transformed and sibling Identifier gets synthetic comment
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
        const firstStmt = sourceFile.getVariableStatementOrThrow("a");
        const secondStmt = sourceFile.getVariableStatementOrThrow("b");

        firstStmt.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createNumericLiteral("2");
          if (ts.isVariableStatement(node)) {
            const decl = node.declarationList.declarations[0];
            if (ts.isIdentifier(decl.name) && decl.name.text === "a")
              ts.addSyntheticLeadingComment(decl.name, ts.SyntaxKind.MultiLineCommentTrivia, "tag", false);
          }
          return node;
        });

        expect(sourceFile.getFullText()).to.equal("const /*tag*/ a = 2;\nconst b = 2;");
        expect(firstStmt.wasForgotten()).to.be.false;
        expect(secondStmt.wasForgotten()).to.be.false;
      }

      // nested statement inside a function preserves surrounding formatting when only the inner statement adds post-visitChildren annotations
      {
        const { sourceFile } = getInfoFromText("function f() { const a = 1; const untouched = 'ok'; }\nconst b = 2;");
        const fn = sourceFile.getFunctionOrThrow("f");
        const secondStmt = sourceFile.getVariableStatementOrThrow("b");

        fn.transform(traversal => {
          const node = traversal.visitChildren();
          if (ts.isNumericLiteral(node) && node.text === "1")
            return traversal.factory.createNumericLiteral("2");
          if (ts.isVariableStatement(node)) {
            const decl = node.declarationList.declarations[0];
            if (ts.isIdentifier(decl.name) && decl.name.text === "a")
              ts.addSyntheticLeadingComment(decl.name, ts.SyntaxKind.MultiLineCommentTrivia, "tag", false);
          }
          return node;
        });

        expect(sourceFile.getFullText()).to.equal("function f() { const /*tag*/ a = 2; const untouched = 'ok'; }\nconst b = 2;");
        expect(fn.wasForgotten()).to.be.false;
        expect(secondStmt.wasForgotten()).to.be.false;
      }
    });

    it("should reject NotEmittedStatement as a non-SourceFile root while supporting it inside SourceFile and allowing OmittedExpression", () => {
      // non-SourceFile root returning NotEmittedStatement throws without mutating or forgetting
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
        const firstStmt = sourceFile.getVariableStatementOrThrow("a");
        const secondStmt = sourceFile.getVariableStatementOrThrow("b");

        expect(() => {
          firstStmt.transform([context => node => context.factory.createNotEmittedStatement(node)]);
        }).to.throw(errors.InvalidOperationError, "Cannot remove the root node being transformed. Transform an ancestor node instead.");

        expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
        expect(firstStmt.wasForgotten()).to.be.false;
        expect(secondStmt.wasForgotten()).to.be.false;
      }

      // non-SourceFile root substituted with NotEmittedStatement via onSubstituteNode throws without mutating or forgetting
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
        const firstStmt = sourceFile.getVariableStatementOrThrow("a");
        const subNotEmitted: ts.TransformerFactory<ts.VariableStatement> = context => {
          const prev = context.onSubstituteNode;
          context.enableSubstitution(ts.SyntaxKind.VariableStatement);
          context.onSubstituteNode = (hint, node) => {
            node = prev(hint, node);
            if (ts.isVariableStatement(node))
              return context.factory.createNotEmittedStatement(node);
            return node;
          };
          return node => node;
        };

        expect(() => {
          firstStmt.transform([subNotEmitted]);
        }).to.throw(errors.InvalidOperationError, "Cannot remove the root node being transformed. Transform an ancestor node instead.");

        expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
        expect(firstStmt.wasForgotten()).to.be.false;
      }

      // SourceFile factory returning NotEmittedStatement for a statement omits it cleanly
      {
        const { sourceFile } = getInfoFromText("const a = 1;\ndebugger;\nconst b = 2;\n");
        const omitDebugger: ts.TransformerFactory<ts.SourceFile> = context => {
          const visitor: ts.Visitor = node => {
            if (ts.isDebuggerStatement(node))
              return context.factory.createNotEmittedStatement(node);
            return ts.visitEachChild(node, visitor, context);
          };
          return sf => ts.visitEachChild(sf, visitor, context);
        };

        sourceFile.transform([omitDebugger]);
        expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;\n");
      }

      // OmittedExpression on a non-SourceFile array element remains allowed
      {
        const { sourceFile } = getInfoFromText("const arr = [1, 2];");
        const firstElem = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.NumericLiteral);
        const returned = firstElem.transform([context => () => context.factory.createOmittedExpression()]);

        expect(sourceFile.getFullText()).to.equal("const arr = [, 2];");
        expect(firstElem.wasForgotten()).to.be.true;
        expect(returned.getKind()).to.equal(SyntaxKind.OmittedExpression);
      }
    });

    it("should transform descendant nodes with transformer factories and preserve surrounding comments", () => {
      // updating same kind keeps wrapper and preserves outer comments + jsdoc
      {
        const { sourceFile } = getInfoFromText("// lead\n/** Doc */\nexport class C { a = 1; } // trail\nclass Other {}");
        const classDec = sourceFile.getClassOrThrow("C");
        const otherClass = sourceFile.getClassOrThrow("Other");

        const renameClassFactory: ts.TransformerFactory<ts.ClassDeclaration> = context => {
          return node =>
            context.factory.updateClassDeclaration(
              node,
              undefined,
              context.factory.createIdentifier("Renamed"),
              node.typeParameters,
              node.heritageClauses,
              node.members,
            );
        };

        const returned = classDec.transform([renameClassFactory]);
        expect(sourceFile.getFullText()).to.equal("// lead\n/** Doc */\nclass Renamed {\n    a = 1;\n} // trail\nclass Other {}");
        expect(returned).to.equal(classDec);
        expect(classDec.wasForgotten()).to.be.false;
        expect(otherClass.wasForgotten()).to.be.false;
      }

      // replacing with a different kind forgets the original node and returns the new node
      {
        const { sourceFile } = getInfoFromText("class C {} class B {}");
        const classDec = sourceFile.getClassOrThrow("C");
        const otherClass = sourceFile.getClassOrThrow("B");

        const toInterfaceFactory: ts.TransformerFactory<ts.Node> = context => {
          return node => {
            if (ts.isClassDeclaration(node))
              return context.factory.createInterfaceDeclaration(undefined, "A", undefined, undefined, []);
            return node;
          };
        };

        const returned = classDec.transform([toInterfaceFactory]);
        expect(sourceFile.getFullText()).to.equal("interface A {\n} class B {}");
        expect(classDec.wasForgotten()).to.be.true;
        expect(otherClass.wasForgotten()).to.be.false;
        expect(returned.getKind()).to.equal(SyntaxKind.InterfaceDeclaration);
      }

      // synthetic-comment-only transformer on SourceFile and descendant node
      {
        const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
        const firstStmt = sourceFile.getVariableStatementOrThrow("a");
        const secondStmt = sourceFile.getVariableStatementOrThrow("b");
        const commentFactory: ts.TransformerFactory<ts.Node> = context => {
          const visitor: ts.Visitor = node => {
            if (ts.isIdentifier(node) && node.text === "a")
              return ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "A", false);
            return ts.visitEachChild(node, visitor, context);
          };
          return node => ts.visitEachChild(node, visitor, context);
        };

        firstStmt.transform([commentFactory]);
        expect(sourceFile.getFullText()).to.equal("const /*A*/ a = 1;\nconst b = 2;");
        expect(firstStmt.wasForgotten()).to.be.false;
        expect(secondStmt.wasForgotten()).to.be.false;
      }

      // tsx and declaration files
      {
        const { sourceFile } = getInfoFromText("const el = <div>1</div>;\n", { isJsx: true });
        const jsxFactory: ts.TransformerFactory<ts.SourceFile> = context => {
          const visitor: ts.Visitor = node => {
            if (ts.isJsxText(node) && node.text === "1")
              return context.factory.createJsxText("2", false);
            return ts.visitEachChild(node, visitor, context);
          };
          return sf => ts.visitEachChild(sf, visitor, context);
        };
        sourceFile.transform([jsxFactory]);
        expect(sourceFile.getFullText()).to.equal("const el = <div>2</div>;\n");
      }

      {
        const project = new Project({ useInMemoryFileSystem: true });
        const dtsFile = project.createSourceFile("types.d.ts", "export declare const x: number;\n");
        const dtsFactory: ts.TransformerFactory<ts.SourceFile> = context => {
          const visitor: ts.Visitor = node => {
            if (node.kind === ts.SyntaxKind.NumberKeyword)
              return context.factory.createKeywordTypeNode(ts.SyntaxKind.StringKeyword);
            return ts.visitEachChild(node, visitor, context);
          };
          return sf => ts.visitEachChild(sf, visitor, context);
        };
        dtsFile.transform([dtsFactory]);
        expect(dtsFile.getFullText()).to.equal("export declare const x: string;\n");
      }
    });

    it("should no-op without modifying or forgetting nodes for empty or identity transformer factory arrays", () => {
      const { sourceFile } = getInfoFromText("const a = 1;\n  const b = 2;");
      const firstStmt = sourceFile.getVariableStatementOrThrow("a");
      let modifiedCount = 0;
      sourceFile.onModified(() => {
        modifiedCount++;
      });

      expect(sourceFile.transform([])).to.equal(sourceFile);
      expect(firstStmt.transform([])).to.equal(firstStmt);
      expect(sourceFile.transform([() => sf => sf])).to.equal(sourceFile);
      expect(firstStmt.transform([() => stmt => stmt])).to.equal(firstStmt);

      expect(sourceFile.getFullText()).to.equal("const a = 1;\n  const b = 2;");
      expect(firstStmt.wasForgotten()).to.be.false;
      expect(modifiedCount).to.equal(0);
    });

    it("should validate transformer factories and clean up emit annotations when a transformer throws", () => {
      const { sourceFile } = getInfoFromText("const a = 1;\nconst b = 2;");
      const firstStmt = sourceFile.getVariableStatementOrThrow("a");

      expect(() => {
        sourceFile.transform([undefined as any]);
      }).to.throw(errors.InvalidOperationError, "Expected each transformer factory to be a function.");

      expect(() => {
        sourceFile.transform([() => undefined as any]);
      }).to.throw(errors.InvalidOperationError, "Expected the transformer factory to return a transformer function or CustomTransformer.");

      expect(() => {
        sourceFile.transform([() => ({} as any)]);
      }).to.throw(errors.InvalidOperationError, "Expected the transformer factory to return a transformer function or CustomTransformer.");

      expect(() => {
        sourceFile.transform([() => () => undefined as any]);
      }).to.throw(errors.InvalidOperationError, "Expected the transformer to return a node.");

      expect(() => {
        sourceFile.transform([() => () => [] as any]);
      }).to.throw(errors.InvalidOperationError, "Expected the transformer to return a node.");

      expect(() => {
        sourceFile.transform([() => () => "not a node" as any]);
      }).to.throw(errors.InvalidOperationError, "Expected the transformer to return a node.");

      expect(() => {
        sourceFile.transform([() => () => ({} as any)]);
      }).to.throw(errors.InvalidOperationError, "Expected the transformer to return a node.");

      expect(() => {
        const badCustomFactory: ts.CustomTransformerFactory = () => ({
          transformSourceFile: () => 42 as any,
          transformBundle: bundle => bundle,
        });
        sourceFile.transform([badCustomFactory]);
      }).to.throw(errors.InvalidOperationError, "Expected the transformer to return a node.");

      expect(() => {
        const customFactory: ts.CustomTransformerFactory = () => ({
          transformSourceFile: sf => sf,
          transformBundle: bundle => bundle,
        });
        firstStmt.transform([customFactory as any]);
      }).to.throw(errors.InvalidOperationError, "Cannot apply a CustomTransformerFactory to a non-SourceFile node.");

      // partial emit annotations from an earlier transformer are disposed when a later transformer throws
      const addCommentFactory: ts.TransformerFactory<ts.SourceFile> = context => {
        const visitor: ts.Visitor = node => {
          if (ts.isIdentifier(node) && node.text === "a")
            return ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, "leaked", false);
          return ts.visitEachChild(node, visitor, context);
        };
        return sf => ts.visitEachChild(sf, visitor, context);
      };
      const throwingFactory: ts.TransformerFactory<ts.SourceFile> = () => () => {
        throw new Error("boom");
      };

      expect(() => {
        sourceFile.transform([addCommentFactory, throwingFactory]);
      }).to.throw("boom");

      expect(sourceFile.getFullText()).to.equal("const a = 1;\nconst b = 2;");
      expect(sourceFile.print()).to.not.include("leaked");
      expect(firstStmt.wasForgotten()).to.be.false;

      // forgotten node throws even with an empty array
      firstStmt.forget();
      expect(() => {
        firstStmt.transform([]);
      }).to.throw(errors.InvalidOperationError);
    });

    it("should preserve Node covariance and type-check NodeTransformerFactory accurately", () => {
      // covariance: SourceFile and ClassDeclaration remain assignable to Node and Statement
      assert<SourceFile extends Node ? true : false>(true);
      assert<ClassDeclaration extends Node ? true : false>(true);
      assert<ClassDeclaration extends Statement ? true : false>(true);

      // SourceFile accepts TransformerFactory<SourceFile>, TransformerFactory<Node>, CustomTransformerFactory, and customTransformers.before
      assert<ts.TransformerFactory<ts.SourceFile> extends NodeTransformerFactory<ts.SourceFile> ? true : false>(true);
      assert<ts.TransformerFactory<ts.Node> extends NodeTransformerFactory<ts.SourceFile> ? true : false>(true);
      assert<ts.CustomTransformerFactory extends NodeTransformerFactory<ts.SourceFile> ? true : false>(true);
      assert<NonNullable<ts.CustomTransformers["before"]>[number] extends NodeTransformerFactory<ts.SourceFile> ? true : false>(true);
      assert<ts.TransformerFactory<ts.ClassDeclaration> extends NodeTransformerFactory<ts.SourceFile> ? true : false>(false);

      // ClassDeclaration accepts ClassDeclaration, Statement, and Node transformers, but not SourceFile or CustomTransformerFactory
      assert<ts.TransformerFactory<ts.ClassDeclaration> extends NodeTransformerFactory<ts.ClassDeclaration> ? true : false>(true);
      assert<ts.TransformerFactory<ts.Statement> extends NodeTransformerFactory<ts.ClassDeclaration> ? true : false>(true);
      assert<ts.TransformerFactory<ts.Node> extends NodeTransformerFactory<ts.ClassDeclaration> ? true : false>(true);
      assert<ts.TransformerFactory<ts.SourceFile> extends NodeTransformerFactory<ts.ClassDeclaration> ? true : false>(false);
      assert<ts.CustomTransformerFactory extends NodeTransformerFactory<ts.ClassDeclaration> ? true : false>(false);

      // inline contextual typing and return types on SourceFile and ClassDeclaration
      const { sourceFile } = getInfoFromText("class C {}");
      const classDec = sourceFile.getClassOrThrow("C");
      const transformedSfFromFactories = sourceFile.transform([
        context => sf => {
          assert<IsExact<typeof context, ts.TransformationContext>>(true);
          assert<IsExact<typeof sf, ts.SourceFile>>(true);
          return sf;
        },
      ]);
      assert<IsExact<typeof transformedSfFromFactories, SourceFile>>(true);
      expect(transformedSfFromFactories).to.equal(sourceFile);

      const transformedSfFromCallback = sourceFile.transform(traversal => traversal.visitChildren());
      assert<IsExact<typeof transformedSfFromCallback, SourceFile>>(true);
      expect(transformedSfFromCallback).to.equal(sourceFile);

      const transformedClass = classDec.transform([
        context => cls => {
          assert<IsExact<typeof context, ts.TransformationContext>>(true);
          assert<IsExact<typeof cls, ts.ClassDeclaration>>(true);
          return cls;
        },
      ]);
      assert<IsExact<typeof transformedClass, Node>>(true);
    });
  });

  describe(nameof<Node>("getLocals"), () => {
    function doTest(text: string, expectedLocalNames: string[]) {
      const { sourceFile } = getInfoFromText(text);
      expect(sourceFile.getLocals().map(l => l.getName())).to.deep.equal(expectedLocalNames);
    }

    it("should get all the locals in the source file scope", () => {
      doTest("const t = 5;\nclass U {}\ninterface I", ["t", "U", "I"]);
    });
  });

  describe(nameof<Node>("getLocal"), () => {
    function doTest(text: string, name: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const result = sourceFile.getLocal(name);
      expect(result && result.getName() || undefined).to.equal(expectedName);
    }

    it("should get the local by name", () => {
      doTest("const t = 5;\nclass U {}\ninterface I", "t", "t");
    });

    it("should return undefined when it doesn't exist", () => {
      doTest("const t = 5;\nclass U {}\ninterface I", "m", undefined);
    });
  });

  describe(nameof<Node>("getLocalOrThrow"), () => {
    function doTest(text: string, name: string, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      if (expectedName == null)
        expect(() => sourceFile.getLocalOrThrow(name)).to.throw();
      else
        expect(sourceFile.getLocalOrThrow(name).getName()).to.equal(expectedName);
    }

    it("should get the local by name", () => {
      doTest("const t = 5;\nclass U {}\ninterface I", "t", "t");
    });

    it("should throw when it doesn't exist", () => {
      doTest("const t = 5;\nclass U {}\ninterface I", "m", undefined);
    });
  });

  describe(nameof<Node>("getSymbol"), () => {
    function doTest(text: string, kind: SyntaxKind, expectedName: string | undefined) {
      const { sourceFile } = getInfoFromText(text);
      const node = sourceFile.getFirstDescendantByKindOrThrow(kind);
      expect(node.getSymbol()?.getName()).to.equal(expectedName);
    }

    it("should get the symbol of a named declaration", () => {
      doTest("class C {}", SyntaxKind.ClassDeclaration, "C");
    });

    it("should get the symbol of an identifier", () => {
      doTest("const t = 5;", SyntaxKind.Identifier, "t");
    });

    it("should get the symbol of an import specifier", () => {
      doTest(`import { a as b } from "./other";`, SyntaxKind.ImportSpecifier, "b");
    });

    // the anonymous declarations below have no name for the checker to be asked
    // with, so they are answered by asking the declaration itself
    it("should get the symbol of an arrow function", () => {
      doTest("const t = (a: number) => a;", SyntaxKind.ArrowFunction, "__function");
    });

    it("should get the symbol of an anonymous function expression", () => {
      doTest("const t = function (a: number) { return a; };", SyntaxKind.FunctionExpression, "__function");
    });

    it("should get the symbol of an object literal expression", () => {
      doTest("const t = { p: 1 };", SyntaxKind.ObjectLiteralExpression, "__object");
    });

    it("should get the symbol of a type literal", () => {
      doTest("type T = { p: number };", SyntaxKind.TypeLiteral, "__type");
    });

    it("should get the symbol of a mapped type", () => {
      doTest(`type T = { [K in "a"]: number };`, SyntaxKind.MappedType, "__type");
    });

    it("should get the symbol of a call signature", () => {
      doTest("interface I { (a: string): void; }", SyntaxKind.CallSignature, "__call");
    });

    it("should get the symbol of a construct signature", () => {
      doTest("interface I { new (a: string): I; }", SyntaxKind.ConstructSignature, "__new");
    });

    it("should get the symbol of an index signature", () => {
      doTest("interface I { [key: string]: any; }", SyntaxKind.IndexSignature, "__index");
    });

    it("should get the symbol of a constructor", () => {
      doTest("class C { constructor() {} }", SyntaxKind.Constructor, "__constructor");
    });

    it("should get the symbol of an export assignment", () => {
      doTest("class C {}\nexport = C;", SyntaxKind.ExportAssignment, "export=");
    });

    it("should return undefined for a node that declares nothing", () => {
      doTest("const t = [1, 2, 3];", SyntaxKind.ArrayLiteralExpression, undefined);
    });
  });

  describe(nameof<Node>("getSymbolsInScope"), () => {
    function doTest(text: string, selectNode: (sourceFile: SourceFile) => Node, meaning: SymbolFlags, expectedSymbolNames: string[]) {
      const { sourceFile } = getInfoFromText(text);
      const node = selectNode(sourceFile);
      const result = node.getSymbolsInScope(meaning);
      expect(result.map(s => s.getName()).sort()).to.deep.equal(expectedSymbolNames.sort());
    }

    it("should get all the symbols in the provided scope filtered by meaning", () => {
      doTest(
        "const var = 5; function a() { function b() {} const c = ''; function e() { function f() {} } }",
        sourceFile => sourceFile.getFunctionOrThrow("a").getVariableDeclarationOrThrow("c"),
        SymbolFlags.BlockScopedVariable,
        ["c"],
      );
    });
  });

  describe(nameof<Node>("getProject"), () => {
    it("should get the project", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "");
      expect(sourceFile.getProject()).to.equal(project);
    });

    it("should throw if the node was created via createWrappedNode", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "");
      const node = createWrappedNode(sourceFile.compilerNode);
      expect(() => node.getProject()).to.throw();
    });
  });

  describe(nameof<Node>("getIndentationLevel"), () => {
    it("should return 0 for statements and descendants after top-level local export declarations", () => {
      for (
        const code of [
          "export type { T };\nclass A {}",
          "export { T };\nclass A {}",
          "export {};\nclass A {}",
          "export type {\n    T,\n};\nclass A {}",
          "export type {\n    T,\n}; class A {}",
          "export type { T } from \"./mod\";\nclass A {}",
          "export type { T }\nclass A {}",
          "export type { T };\n    class A {}",
        ]
      ) {
        const { sourceFile } = getInfoFromText(code);
        expect(sourceFile.getClassOrThrow("A").getIndentationLevel(), code).to.equal(0);
      }
    });

    it("should return the right indentation for decorators, modifiers, call expressions, jsdocs, comments, and EOF after a local export", () => {
      {
        const { sourceFile } = getInfoFromText("export type { T };\n/** docs */\n@dec\nclass A {}");
        const classDec = sourceFile.getClassOrThrow("A");
        expect(classDec.getIndentationLevel()).to.equal(0);
        expect(classDec.getDecorators()[0].getIndentationLevel()).to.equal(0);
        expect(classDec.getJsDocs()[0].getIndentationLevel()).to.equal(0);
      }
      {
        const { sourceFile } = getInfoFromText("export type { T };\nexport class A {}");
        const classDec = sourceFile.getClassOrThrow("A");
        expect(classDec.getFirstModifierByKindOrThrow(SyntaxKind.ExportKeyword).getIndentationLevel()).to.equal(0);
      }
      {
        const { sourceFile } = getInfoFromText("export { T };\nfoo();");
        const callExpr = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CallExpression);
        expect(callExpr.getIndentationLevel()).to.equal(0);
      }
      {
        const { sourceFile } = getInfoFromText("export { T };\n// comment\n");
        const comment = sourceFile.getStatementsWithComments()[1];
        expect(comment.getIndentationLevel()).to.equal(0);
        expect(sourceFile.getFirstChildByKindOrThrow(SyntaxKind.EndOfFile).getIndentationLevel()).to.equal(0);
      }
    });

    it("should preserve indentation inside modules, namespaces, dotted namespaces, and nested namespaces after local exports", () => {
      {
        const { sourceFile } = getInfoFromText("declare module \"foo\" {\n    export type { T };\n    class A {}\n}");
        const mod = sourceFile.getModuleOrThrow("\"foo\"");
        expect(mod.getClassOrThrow("A").getIndentationLevel()).to.equal(1);
        const closeBrace = mod.getFirstDescendantByKindOrThrow(SyntaxKind.ModuleBlock).getFirstChildByKindOrThrow(SyntaxKind.CloseBraceToken);
        expect(closeBrace.getIndentationLevel()).to.equal(0);
      }
      {
        const { sourceFile } = getInfoFromText("declare module \"foo\" {\n    export type { T };\nclass A {}\n}");
        expect(sourceFile.getModuleOrThrow("\"foo\"").getClassOrThrow("A").getIndentationLevel()).to.equal(1);
      }
      {
        const { sourceFile } = getInfoFromText("declare module \"foo\" {\n    export type { T };\n}");
        const closeBrace = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ModuleBlock).getFirstChildByKindOrThrow(SyntaxKind.CloseBraceToken);
        expect(closeBrace.getIndentationLevel()).to.equal(0);
      }
      {
        const { sourceFile } = getInfoFromText("namespace A.B {\n    export { T };\n    class C {}\n}");
        expect(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ClassDeclaration).getIndentationLevel()).to.equal(1);
      }
      {
        const { sourceFile } = getInfoFromText(
          "namespace Outer {\n    export { T };\n    namespace Inner {\n        export { U };\n        class C {}\n    }\n}",
        );
        expect(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ClassDeclaration).getIndentationLevel()).to.equal(2);
      }
      {
        const { sourceFile } = getInfoFromText("namespace N { export { T }; class A {} }");
        expect(sourceFile.getModuleOrThrow("N").getClassOrThrow("A").getIndentationLevel()).to.equal(0);
      }
    });

    it("should respect non-default indentation settings after a local export", () => {
      {
        const { sourceFile, project } = getInfoFromText("namespace N {\n  export type { T };\n  class A {}\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.TwoSpaces });
        expect(sourceFile.getModuleOrThrow("N").getClassOrThrow("A").getIndentationLevel()).to.equal(1);
      }
      {
        const { sourceFile, project } = getInfoFromText("namespace N {\n\texport type { T };\n\tclass A {}\n}");
        project.manipulationSettings.set({ indentationText: IndentationText.Tab });
        expect(sourceFile.getModuleOrThrow("N").getClassOrThrow("A").getIndentationLevel()).to.equal(1);
      }
    });
  });

  describe(nameof<Node>("asKind"), () => {
    it("should get the node if it's the specified syntax kind", () => {
      const project = new Project({ useInMemoryFileSystem: true });
      const sourceFile = project.createSourceFile("test.ts", "class Test {}");
      const statement = sourceFile.getStatements()[0];
      expect(statement.asKind(SyntaxKind.ClassDeclaration)?.getText()).to.equal("class Test {}");
      expect(statement.asKind(SyntaxKind.InterfaceDeclaration)).to.be.undefined;
      expect(statement.asKindOrThrow(SyntaxKind.ClassDeclaration).getText()).to.equal("class Test {}");
      expect(() => statement.asKindOrThrow(SyntaxKind.InterfaceDeclaration))
        .to.throw("Expected the node to be of kind InterfaceDeclaration, but it was ClassDeclaration.");
    });
  });
});
