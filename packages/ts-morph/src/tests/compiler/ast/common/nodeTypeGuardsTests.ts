import { nameof, SyntaxKind, ts } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import {
  ArrowFunction,
  BodiedNode,
  BodyableNode,
  CallExpression,
  ClassDeclaration,
  ClassElement,
  ClassStaticBlockDeclaration,
  EnumDeclaration,
  ExportedDeclarations,
  Expression,
  ExpressionStatement,
  ExpressionWithTypeArguments,
  FunctionDeclaration,
  FunctionExpression,
  JsxNamespacedName,
  LeftHandSideExpression,
  LocalTargetDeclarations,
  NamespaceExportDeclaration,
  Node,
  NodeWithTypeArguments,
  ReturnStatement,
  Statement,
  TemplateLiteralTypeSpan,
  TypeAliasDeclaration,
  TypeElement,
  TypeNode,
  VariableStatement,
} from "../../../../compiler";
import { ClassDeclarationStructure, StructureKind, Structures } from "../../../../structures";
import { createWrappedNode } from "../../../../utils/compiler/createWrappedNode";
import { getInfoFromText } from "../../testHelpers";

describe("Node", () => {
  // most of the type guards are not worth the effort to test... it's auto generated from code so it should be close to correct

  describe(nameof(Node, "hasExpression"), () => {
    it("should have an expression when it's a function call", () => {
      const { firstChild } = getInfoFromText("funcCall()");
      expect(Node.hasExpression(firstChild)).to.be.true;
      if (Node.hasExpression(firstChild)) {
        assert<IsExact<typeof firstChild, Node & { getExpression(): Expression }>>(true);
        expect(firstChild.getExpression().getText()).to.equal("funcCall()");
      } else {
        assert<IsExact<typeof firstChild, Node>>(true);
      }
    });

    it("should not have an expression when it doesn't", () => {
      const { firstChild } = getInfoFromText("class Test {}");
      expect(Node.hasExpression(firstChild)).to.be.false;
    });

    it("should have an expression when it's a return statement with a value", () => {
      const { firstChild } = getInfoFromText<ReturnStatement>("return 5;");
      expect(Node.hasExpression(firstChild)).to.be.true;
      if (Node.hasExpression(firstChild)) {
        const expr = firstChild.getExpression();
        assert<IsExact<typeof expr, Expression>>(true);
        expect(expr.getText()).to.equal("5");
      } else {
        assert<IsExact<typeof firstChild, ReturnStatement>>(true);
      }
    });

    it("should not have an expression when it's a return statement without a value", () => {
      const { firstChild } = getInfoFromText<ReturnStatement>("return;");
      expect(Node.hasExpression(firstChild)).to.be.false;
      if (!Node.hasExpression(firstChild)) {
        assert<IsExact<typeof firstChild, ReturnStatement>>(true);
        expect(firstChild.getFullText()).to.equal("return;");
      }
    });

    it("should not narrow to never in false branch when node already has getExpression", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>("funcCall();");
      const callExpr = firstChild.getExpression().asKindOrThrow(SyntaxKind.CallExpression);

      if (!Node.hasExpression(firstChild)) {
        assert<IsExact<typeof firstChild, ExpressionStatement>>(true);
        expect(firstChild.getFullText()).to.be.a("string");
      } else {
        const expr = firstChild.getExpression();
        assert<IsExact<typeof expr, Expression>>(true);
        expect(expr.getText()).to.equal("funcCall()");
      }

      if (!Node.hasExpression(callExpr)) {
        assert<IsExact<typeof callExpr, CallExpression>>(true);
        expect(callExpr.getFullText()).to.be.a("string");
      } else {
        const expr = callExpr.getExpression();
        assert<IsExact<typeof expr, LeftHandSideExpression>>(true);
        expect(expr.getText()).to.equal("funcCall");
      }
    });
  });

  describe(nameof(Node, "hasName"), () => {
    it("should have a name when it does", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("class MyClass {}");
      expect(Node.hasName(firstChild)).to.be.true;
      if (Node.hasName(firstChild)) {
        assert<IsExact<typeof firstChild, ClassDeclaration & { getName(): string; getNameNode(): Node }>>(true);
        expect(firstChild.getName()).to.equal("MyClass");
      } else {
        assert<IsExact<typeof firstChild, ClassDeclaration>>(true);
      }
    });

    it("should not have a name when it doesn't", () => {
      const { firstChild } = getInfoFromText("func()");
      expect(Node.hasName(firstChild)).to.be.false;
    });

    it("should not narrow to never in false branch when node already has getName", () => {
      const { firstChild } = getInfoFromText<EnumDeclaration>("enum MyEnum {}");
      expect(Node.hasName(firstChild)).to.be.true;
      if (!Node.hasName(firstChild)) {
        assert<IsExact<typeof firstChild, EnumDeclaration>>(true);
        expect(firstChild.getFullText()).to.be.a("string");
      } else {
        expect(firstChild.getName()).to.equal("MyEnum");
      }
    });
  });

  describe(nameof(Node, "hasBody"), () => {
    it("should have a body when it does", () => {
      const { firstChild } = getInfoFromText<Node>("function f() {}");
      expect(Node.hasBody(firstChild)).to.be.true;
      if (Node.hasBody(firstChild)) {
        assert<IsExact<typeof firstChild, Node & { getBody(): Node }>>(true);
        expect(firstChild.getBody().getText()).to.equal("{}");
      } else {
        assert<IsExact<typeof firstChild, Node>>(true);
      }
    });

    it("should narrow FunctionDeclaration body to non-undefined and preserve false branch", () => {
      const { firstChild: withBody } = getInfoFromText<FunctionDeclaration>("function f() {}");
      expect(Node.hasBody(withBody)).to.be.true;
      if (Node.hasBody(withBody)) {
        const body = withBody.getBody();
        assert<IsExact<typeof body, Node>>(true);
        expect(body.getText()).to.equal("{}");
      } else {
        assert<IsExact<typeof withBody, FunctionDeclaration>>(true);
      }

      const { firstChild: withoutBody } = getInfoFromText<FunctionDeclaration>("declare function f(): void;");
      expect(Node.hasBody(withoutBody)).to.be.false;
      if (!Node.hasBody(withoutBody)) {
        assert<IsExact<typeof withoutBody, FunctionDeclaration>>(true);
        expect(withoutBody.getFullText()).to.equal("declare function f(): void;");
      }
    });

    it("should not have a body when it doesn't", () => {
      const { firstChild } = getInfoFromText<ClassDeclaration>("class Test {}");
      expect(Node.hasBody(firstChild)).to.be.false;
      if (!Node.hasBody(firstChild)) {
        assert<IsExact<typeof firstChild, ClassDeclaration>>(true);
        expect(firstChild.getFullText()).to.equal("class Test {}");
      }
    });

    it("should not narrow to never in false branch for BodiedNode and unions", () => {
      const { sourceFile } = getInfoFromText("const a = () => {}; const b = function() {}; function f() {}");
      const arrowFn = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrowFunction);
      expect(Node.hasBody(arrowFn)).to.be.true;
      if (!Node.hasBody(arrowFn)) {
        assert<IsExact<typeof arrowFn, ArrowFunction>>(true);
        expect(arrowFn.getFullText()).to.be.a("string");
      } else {
        const body = arrowFn.getBody();
        assert<IsExact<typeof body, Node>>(true);
        expect(body.getText()).to.equal("{}");
      }

      const bodied: BodiedNode & Node = arrowFn;
      if (!Node.hasBody(bodied)) {
        assert<IsExact<typeof bodied, BodiedNode & Node>>(true);
        expect(bodied.getFullText()).to.be.a("string");
      } else {
        const body = bodied.getBody();
        assert<IsExact<typeof body, Node>>(true);
      }

      const bodyable: BodyableNode & Node = sourceFile.getFunctions()[0];
      if (!Node.hasBody(bodyable))
        assert<IsExact<typeof bodyable, BodyableNode & Node>>(true);
      else {
        const body = bodyable.getBody();
        assert<IsExact<typeof body, Node>>(true);
      }

      const bodiedUnion = arrowFn as ArrowFunction | FunctionExpression;
      if (!Node.hasBody(bodiedUnion))
        assert<IsExact<typeof bodiedUnion, ArrowFunction | FunctionExpression>>(true);

      const mixedUnion = sourceFile.getFunctions()[0] as ArrowFunction | FunctionDeclaration;
      if (!Node.hasBody(mixedUnion))
        assert<IsExact<typeof mixedUnion, FunctionDeclaration>>(true);
      else {
        const body = mixedUnion.getBody();
        assert<IsExact<typeof body, Node>>(true);
      }

      const withBodies = sourceFile.getStatements().filter(Node.hasBody);
      assert<IsExact<typeof withBodies, ({ getBody(): Node } & Statement)[]>>(true);
      expect(withBodies.length).to.equal(1);
    });
  });

  describe(nameof(Node, "hasStructure"), () => {
    it("should have a structure when it does", () => {
      const { firstChild } = getInfoFromText<Node>("class MyClass {}");
      expect(Node.hasStructure(firstChild)).to.be.true;
      if (Node.hasStructure(firstChild)) {
        assert<IsExact<typeof firstChild, Node & { getStructure(): Structures }>>(true);
        expect((firstChild.getStructure() as any).name).to.equal("MyClass");
      } else {
        assert<IsExact<typeof firstChild, Node>>(true);
      }
    });

    it("should not narrow to never in false branch", () => {
      const { sourceFile, firstChild } = getInfoFromText<ClassDeclaration>("export class MyClass { static {} }");
      if (!Node.hasStructure(firstChild)) {
        assert<IsExact<typeof firstChild, ClassDeclaration>>(true);
        expect(firstChild.getFullText()).to.be.a("string");
      } else {
        const structure = firstChild.getStructure();
        assert<IsExact<typeof structure, ClassDeclarationStructure>>(true);
        expect(structure.name).to.equal("MyClass");
      }

      const localDecl = firstChild as LocalTargetDeclarations;
      if (!Node.hasStructure(localDecl)) {
        assert<IsExact<typeof localDecl, LocalTargetDeclarations>>(true);
        expect(localDecl.getFullText()).to.be.a("string");
      } else {
        expect(localDecl.getStructure().kind).to.equal(StructureKind.Class);
      }

      const exportedDecl = firstChild as ExportedDeclarations;
      if (!Node.hasStructure(exportedDecl)) {
        assert<IsExact<typeof exportedDecl, Expression>>(true);
        expect(exportedDecl.getFullText()).to.be.a("string");
      } else {
        expect(exportedDecl.getStructure().kind).to.equal(StructureKind.Class);
      }

      const declUnion = firstChild as ClassDeclaration | FunctionDeclaration;
      if (!Node.hasStructure(declUnion)) {
        assert<IsExact<typeof declUnion, ClassDeclaration | FunctionDeclaration>>(true);
        expect(declUnion.getFullText()).to.be.a("string");
      }

      const staticBlock: ClassStaticBlockDeclaration = firstChild.getStaticBlocks()[0];
      if (Node.hasStructure(staticBlock)) {
        if (!Node.hasBody(staticBlock)) {
          assert<IsExact<typeof staticBlock, never>>(false);
          expect(staticBlock.getFullText()).to.be.a("string");
        } else {
          expect(staticBlock.getBody().getText()).to.equal("{}");
          expect(staticBlock.getStructure().kind).to.equal(StructureKind.ClassStaticBlock);
        }
      }

      const jsxNs = firstChild as unknown as JsxNamespacedName;
      if (!Node.hasStructure(jsxNs))
        assert<IsExact<typeof jsxNs, JsxNamespacedName>>(true);

      function checkGeneric<T extends Node, C extends ClassDeclaration>(node: T, cls: C) {
        if (!Node.hasStructure(node)) {
          assert<IsExact<typeof node, T>>(true);
          return node.getFullText();
        }
        const nodeStruct = node.getStructure();
        assert<IsExact<typeof nodeStruct, Structures>>(true);

        if (!Node.hasStructure(cls)) {
          assert<IsExact<typeof cls, C>>(true);
          return cls.getFullText();
        }
        const clsStruct = cls.getStructure();
        assert<IsExact<typeof clsStruct, ClassDeclarationStructure>>(true);
        return clsStruct.name;
      }
      expect(checkGeneric(firstChild, firstChild)).to.equal("MyClass");

      const stmtsWithStructure = sourceFile.getStatements().filter(Node.hasStructure);
      assert<IsExact<typeof stmtsWithStructure, (Statement & { getStructure(): Structures })[]>>(true);
      expect(stmtsWithStructure.length).to.equal(1);

      const firstStmtWithStructure = sourceFile.getStatement(Node.hasStructure);
      assert<IsExact<typeof firstStmtWithStructure, (Statement & { getStructure(): Structures }) | undefined>>(true);
      expect(firstStmtWithStructure).to.equal(firstChild);

      const ancestorWithStructure = staticBlock.getFirstAncestor(Node.hasStructure);
      assert<IsExact<typeof ancestorWithStructure, (Node & { getStructure(): Structures }) | undefined>>(true);
      expect(ancestorWithStructure).to.equal(firstChild);
    });

    it("should have a structure for a source file and function overload", () => {
      const { sourceFile } = getInfoFromText("function f(): void;\nfunction f() {}");
      expect(Node.hasStructure(sourceFile)).to.be.true;
      expect(sourceFile.getStructure().kind).to.equal(StructureKind.SourceFile);

      const overload = sourceFile.getFunctions()[0].getOverloads()[0];
      expect(Node.hasStructure(overload)).to.be.true;
      expect(overload.getStructure().kind).to.equal(StructureKind.FunctionOverload);
    });

    it("should not have a structure when it doesn't", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>("func();");
      expect(Node.hasStructure(firstChild.getExpression().getChildren()[0])).to.be.false;
    });

    it("should not have a structure for an expression statement", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>(`console.log("Hello World");`);
      expect(Node.hasStructure(firstChild)).to.be.false;
    });

    it("should have a structure for known and unknown jsdoc tags", () => {
      const { firstChild } = getInfoFromText<FunctionDeclaration>("/**\n * @param a - Desc.\n * @custom foo\n */\nfunction f(a) {}");
      const tags = firstChild.getJsDocs()[0].getTags();
      expect(tags.length).to.equal(2);
      for (const tag of tags) {
        expect(Node.hasStructure(tag)).to.be.true;
        if (Node.hasStructure(tag))
          expect(tag.getStructure().kind).to.equal(StructureKind.JSDocTag);
      }
    });

    it("should handle jsx nodes accurately", () => {
      const { sourceFile } = getInfoFromText(`<div ns:attr="1" {...spread} /><ns:tag></ns:tag>`, { isJsx: true });
      for (const kind of [SyntaxKind.JsxNamespacedName, SyntaxKind.JsxOpeningElement, SyntaxKind.JsxClosingElement]) {
        const nodes = sourceFile.getDescendantsOfKind(kind);
        expect(nodes.length).to.be.greaterThan(0);
        for (const node of nodes)
          expect(Node.hasStructure(node), node.getKindName()).to.be.false;
      }
      for (const kind of [SyntaxKind.JsxAttribute, SyntaxKind.JsxSpreadAttribute, SyntaxKind.JsxSelfClosingElement, SyntaxKind.JsxElement] as const) {
        const nodes: Node[] = sourceFile.getDescendantsOfKind(kind);
        expect(nodes.length).to.be.greaterThan(0);
        for (const node of nodes) {
          expect(Node.hasStructure(node), node.getKindName()).to.be.true;
          if (Node.hasStructure(node))
            expect(node.getStructure().kind).to.not.be.undefined;
        }
      }
      const kindNames = sourceFile.getDescendants()
        .filter(n => Node.hasStructure(n) && n.getStructure().kind == null)
        .map(n => n.getKindName());
      expect(kindNames).to.deep.equal([]);
    });

    it("should only have a structure when it has a kind", () => {
      const { sourceFile } = getInfoFromText(
        "label: for (;;) {}\nfor await (const x of y) {}\nswitch (a) { case 1: break; default: break; }\n"
          + "const f = function() {}, g = () => {}, C = class {};\nconst { a = 1 } = obj;\n"
          + "type T = [a: string];\ntype U = { a: string };\ntype Fn = () => void;\ntype Ctor = new () => void;\n"
          + "const v = x as string;\nconst w = x satisfies number;\nnamespace N {}\nimport x = require('x');",
      );
      const kindNames = sourceFile.getDescendants()
        .filter(n => Node.hasStructure(n) && n.getStructure().kind == null)
        .map(n => n.getKindName());
      expect(kindNames).to.deep.equal([]);

      const importEquals = sourceFile.getImportEqualsDeclarationOrThrow("x");
      expect(Node.hasStructure(importEquals)).to.be.true;
      expect(importEquals.getStructure().kind).to.equal(StructureKind.ImportEquals);
    });
  });

  describe(nameof(Node, "isNode"), () => {
    const { firstChild, project } = getInfoFromText("class MyClass {}");

    it("should get when it is", () => {
      expect(Node.isNode(firstChild)).to.be.true;
    });

    it("should get when it's not", () => {
      expect(Node.isNode(project)).to.be.false;
    });
  });

  describe(nameof(Node, "isTypeNode"), () => {
    it("should recognize keyword types from a type declaration", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>(
        "type T = any | bigint | boolean | never | number | object | string | symbol | undefined | unknown | void;",
      );
      const type = firstChild.getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.UnionType);
      const expectedKinds = [
        SyntaxKind.AnyKeyword,
        SyntaxKind.BigIntKeyword,
        SyntaxKind.BooleanKeyword,
        SyntaxKind.NeverKeyword,
        SyntaxKind.NumberKeyword,
        SyntaxKind.ObjectKeyword,
        SyntaxKind.StringKeyword,
        SyntaxKind.SymbolKeyword,
        SyntaxKind.UndefinedKeyword,
        SyntaxKind.UnknownKeyword,
        SyntaxKind.VoidKeyword,
      ];
      const typeNodes = type.getTypeNodes();

      expect(typeNodes.map(t => t.getKind())).to.deep.equal(expectedKinds);
      for (const typeNode of typeNodes)
        expect(Node.isTypeNode(typeNode), typeNode.getText()).to.be.true;
    });

    it("should recognize a standalone keyword type node", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type A = number;");
      const typeNode = firstChild.getTypeNodeOrThrow();

      expect(typeNode.getKind()).to.equal(SyntaxKind.NumberKeyword);
      expect(Node.isTypeNode(typeNode)).to.be.true;
    });

    it("should recognize the intrinsic keyword type", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type T = intrinsic;");
      const typeNode = firstChild.getTypeNodeOrThrow();

      expect(typeNode.getKind()).to.equal(SyntaxKind.IntrinsicKeyword);
      expect(Node.isTypeNode(typeNode)).to.be.true;
    });

    it("should recognize a template literal type span", () => {
      const { firstChild } = getInfoFromText<TypeAliasDeclaration>("type T = `a${string}`;");
      const span = firstChild.getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.TemplateLiteralType).getTemplateSpans()[0];

      expect(span.getKind()).to.equal(SyntaxKind.TemplateLiteralTypeSpan);
      expect(Node.isTypeNode(span)).to.be.true;
    });

    it("should not recognize the void expression or its void operator token as a type node", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>("void 0;");
      const voidExpr = firstChild.getExpression();
      const token = voidExpr.getFirstChildByKindOrThrow(SyntaxKind.VoidKeyword);

      expect(Node.isTypeNode(voidExpr)).to.be.false;
      expect(Node.isTypeNode(token)).to.be.false;
    });

    it("should return false for undefined and non-type nodes", () => {
      expect(Node.isTypeNode(undefined)).to.be.false;

      const { firstChild } = getInfoFromText<VariableStatement>("const number = 1;");
      expect(Node.isTypeNode(firstChild.getDeclarations()[0].getNameNode())).to.be.false;

      const { firstChild: nullTypeAlias } = getInfoFromText<TypeAliasDeclaration>("type T = null;");
      const literalType = nullTypeAlias.getTypeNodeOrThrow().asKindOrThrow(SyntaxKind.LiteralType);
      expect(Node.isTypeNode(literalType)).to.be.true;
      expect(Node.isTypeNode(literalType.getLiteral())).to.be.false;
    });

    it("should recognize ExpressionWithTypeArguments as both an Expression and a TypeNode", () => {
      const { firstChild: varStmt } = getInfoFromText<VariableStatement>("const fn = foo<string>;");
      const instantiationExpr = varStmt.getDeclarations()[0].getInitializerOrThrow();
      expect(Node.isExpression(instantiationExpr)).to.be.true;
      expect(Node.isMemberExpression(instantiationExpr)).to.be.true;
      expect(Node.isLeftHandSideExpression(instantiationExpr)).to.be.true;
      expect(Node.isTypeArgumented(instantiationExpr)).to.be.true;
      expect(Node.isTypeNode(instantiationExpr)).to.be.true;
      expect(Node.isNodeWithTypeArguments(instantiationExpr)).to.be.true;

      if (Node.isTypeNode(instantiationExpr))
        assert<IsExact<typeof instantiationExpr, Expression & TypeNode>>(true);
      if (Node.isNodeWithTypeArguments(instantiationExpr))
        assert<IsExact<typeof instantiationExpr, Expression & NodeWithTypeArguments>>(true);

      const { firstChild: classDecl } = getInfoFromText<ClassDeclaration>("class A extends B<string> {}");
      const extendsExpr = classDecl.getExtendsOrThrow();
      expect(Node.isExpression(extendsExpr)).to.be.true;
      expect(Node.isMemberExpression(extendsExpr)).to.be.true;
      expect(Node.isLeftHandSideExpression(extendsExpr)).to.be.true;
      expect(Node.isTypeArgumented(extendsExpr)).to.be.true;
      expect(Node.isTypeNode(extendsExpr)).to.be.true;
      expect(Node.isNodeWithTypeArguments(extendsExpr)).to.be.true;

      if (Node.isTypeNode(extendsExpr))
        assert<IsExact<typeof extendsExpr, ExpressionWithTypeArguments>>(true);
      else {
        assert<IsExact<typeof extendsExpr, never>>(true);
        expect.fail("Expected ExpressionWithTypeArguments to satisfy Node.isTypeNode.");
      }

      if (Node.isNodeWithTypeArguments(extendsExpr))
        assert<IsExact<typeof extendsExpr, ExpressionWithTypeArguments>>(true);
      else {
        assert<IsExact<typeof extendsExpr, never>>(true);
        expect.fail("Expected ExpressionWithTypeArguments to satisfy Node.isNodeWithTypeArguments.");
      }
    });
  });

  describe("keyword type token guards", () => {
    it("should narrow BigIntKeyword, IntrinsicKeyword, UnknownKeyword, and VoidKeyword", () => {
      const { sourceFile } = getInfoFromText("type A = bigint;\ntype B = intrinsic;\ntype C = unknown;\ntype D = void;\nvoid 0;");
      const [typeA, typeB, typeC, typeD] = sourceFile.getTypeAliases();

      const bigIntNode: Node | undefined = typeA.getTypeNode();
      expect(Node.isBigIntKeyword(bigIntNode)).to.be.true;
      expect(Node.isBigIntKeyword(undefined)).to.be.false;
      expect(Node.isBigIntKeyword(typeB.getTypeNode())).to.be.false;
      if (Node.isBigIntKeyword(bigIntNode))
        assert<IsExact<typeof bigIntNode, Node<ts.Token<SyntaxKind.BigIntKeyword>>>>(true);

      const intrinsicNode: Node | undefined = typeB.getTypeNode();
      expect(Node.isIntrinsicKeyword(intrinsicNode)).to.be.true;
      expect(Node.isIntrinsicKeyword(undefined)).to.be.false;
      expect(Node.isIntrinsicKeyword(bigIntNode)).to.be.false;
      if (Node.isIntrinsicKeyword(intrinsicNode))
        assert<IsExact<typeof intrinsicNode, Node<ts.Token<SyntaxKind.IntrinsicKeyword>>>>(true);

      const unknownNode: Node | undefined = typeC.getTypeNode();
      expect(Node.isUnknownKeyword(unknownNode)).to.be.true;
      expect(Node.isUnknownKeyword(undefined)).to.be.false;
      expect(Node.isUnknownKeyword(bigIntNode)).to.be.false;
      if (Node.isUnknownKeyword(unknownNode))
        assert<IsExact<typeof unknownNode, Node<ts.Token<SyntaxKind.UnknownKeyword>>>>(true);

      const voidTypeNode: Node | undefined = typeD.getTypeNode();
      expect(Node.isVoidKeyword(voidTypeNode)).to.be.true;
      expect(Node.isVoidKeyword(undefined)).to.be.false;
      expect(Node.isVoidKeyword(bigIntNode)).to.be.false;
      if (Node.isVoidKeyword(voidTypeNode))
        assert<IsExact<typeof voidTypeNode, Node<ts.Token<SyntaxKind.VoidKeyword>>>>(true);

      const voidExpr = sourceFile.getStatements()[4].asKindOrThrow(SyntaxKind.ExpressionStatement).getExpression();
      const voidToken: Node | undefined = voidExpr.getFirstChildByKind(SyntaxKind.VoidKeyword);
      expect(Node.isVoidKeyword(voidToken)).to.be.true;
      expect(Node.isTypeNode(voidToken)).to.be.false;
      if (Node.isVoidKeyword(voidToken))
        assert<IsExact<typeof voidToken, Node<ts.Token<SyntaxKind.VoidKeyword>>>>(true);
    });
  });

  describe("AST node guards", () => {
    it("should narrow TemplateLiteralTypeSpan and NamespaceExportDeclaration to their wrapper classes", () => {
      const { sourceFile: templateFile } = getInfoFromText("type T = `a${string}`;");
      const span: Node | undefined = templateFile.getFirstDescendantByKind(SyntaxKind.TemplateLiteralTypeSpan);
      expect(Node.isTemplateLiteralTypeSpan(span)).to.be.true;
      expect(Node.isTemplateLiteralTypeSpan(undefined)).to.be.false;
      expect(Node.isTemplateLiteralTypeSpan(templateFile)).to.be.false;
      expect(Node.isTypeNode(span)).to.be.true;
      if (Node.isTemplateLiteralTypeSpan(span))
        assert<IsExact<typeof span, TemplateLiteralTypeSpan>>(true);

      const { sourceFile: nsExportFile } = getInfoFromText("export as namespace Foo;");
      const nsExport: Node | undefined = nsExportFile.getFirstDescendantByKind(SyntaxKind.NamespaceExportDeclaration);
      expect(Node.isNamespaceExportDeclaration(nsExport)).to.be.true;
      expect(Node.isNamespaceExportDeclaration(undefined)).to.be.false;
      expect(Node.isNamespaceExportDeclaration(nsExportFile)).to.be.false;
      expect(Node.isStatement(nsExport)).to.be.true;
      expect(Node.isChildOrderable(nsExport)).to.be.true;
      expect(Node.isJSDocable(nsExport)).to.be.true;
      expect(Node.isNamed(nsExport)).to.be.true;
      expect(Node.isRenameable(nsExport)).to.be.true;
      expect(Node.isReferenceFindable(nsExport)).to.be.true;
      if (Node.isNamespaceExportDeclaration(nsExport))
        assert<IsExact<typeof nsExport, NamespaceExportDeclaration>>(true);
    });
  });

  describe("unwrapped AST node guards", () => {
    it("should narrow JsxAttributes, SemicolonClassElement, MissingDeclaration, Bundle, NotEmittedTypeElement, and SyntheticExpression", () => {
      const { sourceFile: jsxFile } = getInfoFromText(`<div a="1" />`, { isJsx: true });
      const jsxAttrs: Node | undefined = jsxFile.getFirstDescendantByKind(SyntaxKind.JsxAttributes);
      expect(Node.isJsxAttributes(jsxAttrs)).to.be.true;
      expect(Node.isJsxAttributes(undefined)).to.be.false;
      expect(Node.isJsxAttributes(jsxFile)).to.be.false;
      expect(Node.isExpression(jsxAttrs)).to.be.false;
      if (Node.isJsxAttributes(jsxAttrs))
        assert<IsExact<typeof jsxAttrs, Node<ts.JsxAttributes>>>(true);

      const { sourceFile: classFile } = getInfoFromText("class C { ; }");
      const semi: Node | undefined = classFile.getFirstDescendantByKind(SyntaxKind.SemicolonClassElement);
      expect(Node.isSemicolonClassElement(semi)).to.be.true;
      expect(Node.isSemicolonClassElement(undefined)).to.be.false;
      expect(Node.isSemicolonClassElement(classFile)).to.be.false;
      if (Node.isSemicolonClassElement(semi))
        assert<IsExact<typeof semi, ClassElement<ts.SemicolonClassElement>>>(true);

      const { sourceFile: missingFile } = getInfoFromText("@dec\n");
      const missingDecl: Node | undefined = missingFile.getFirstDescendantByKind(SyntaxKind.MissingDeclaration);
      expect(Node.isMissingDeclaration(missingDecl)).to.be.true;
      expect(Node.isMissingDeclaration(undefined)).to.be.false;
      expect(Node.isMissingDeclaration(missingFile)).to.be.false;
      if (Node.isMissingDeclaration(missingDecl))
        assert<IsExact<typeof missingDecl, Node<ts.MissingDeclaration>>>(true);

      const bundle: Node | undefined = createWrappedNode(ts.factory.createBundle([]), { sourceFile: jsxFile.compilerNode });
      expect(Node.isBundle(bundle)).to.be.true;
      expect(Node.isBundle(undefined)).to.be.false;
      expect(Node.isBundle(jsxFile)).to.be.false;
      if (Node.isBundle(bundle))
        assert<IsExact<typeof bundle, Node<ts.Bundle>>>(true);

      const notEmitted: Node | undefined = createWrappedNode(ts.factory.createNotEmittedTypeElement(), { sourceFile: jsxFile.compilerNode });
      expect(Node.isNotEmittedTypeElement(notEmitted)).to.be.true;
      expect(Node.isNotEmittedTypeElement(undefined)).to.be.false;
      expect(Node.isNotEmittedTypeElement(jsxFile)).to.be.false;
      expect(Node.isTypeElement(notEmitted)).to.be.true;
      if (Node.isNotEmittedTypeElement(notEmitted))
        assert<IsExact<typeof notEmitted, TypeElement<ts.NotEmittedTypeElement>>>(true);

      const syntheticExpr: Node | undefined = createWrappedNode(
        { kind: SyntaxKind.SyntheticExpression } as ts.SyntheticExpression,
        { sourceFile: jsxFile.compilerNode },
      );
      expect(Node.isSyntheticExpression(syntheticExpr)).to.be.true;
      expect(Node.isSyntheticExpression(undefined)).to.be.false;
      expect(Node.isSyntheticExpression(jsxFile)).to.be.false;
      expect(Node.isExpression(syntheticExpr)).to.be.true;
      if (Node.isSyntheticExpression(syntheticExpr))
        assert<IsExact<typeof syntheticExpr, Expression<ts.SyntheticExpression>>>(true);
    });
  });

  describe(nameof(Node, "isChildOrderable"), () => {
    it("should return true for all comment container elements and omitted expressions", () => {
      const { sourceFile } = getInfoFromText([
        "// stmt",
        "class C {",
        "    // class",
        "}",
        "interface I {",
        "    // iface",
        "}",
        "const o = {",
        "    // obj",
        "};",
        "enum E {",
        "    // enum",
        "}",
        "const [, a] = arr;",
      ].join("\n"));

      const commentStmt = sourceFile.getStatementsWithComments()[0];
      const commentClass = sourceFile.getClassOrThrow("C").getMembersWithComments()[0];
      const commentType = sourceFile.getInterfaceOrThrow("I").getMembersWithComments()[0];
      const commentObj = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ObjectLiteralExpression).getPropertiesWithComments()[0];
      const commentEnum = sourceFile.getEnumOrThrow("E").getMembersWithComments()[0];
      const omitted = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.ArrayBindingPattern).getElements()[0];

      expect(Node.isChildOrderable(commentStmt)).to.be.true;
      expect(Node.isChildOrderable(commentClass)).to.be.true;
      expect(Node.isChildOrderable(commentType)).to.be.true;
      expect(Node.isChildOrderable(commentObj)).to.be.true;
      expect(Node.isChildOrderable(commentEnum)).to.be.true;
      expect(Node.isChildOrderable(omitted)).to.be.true;

      expect(Node.isChildOrderable(undefined)).to.be.false;
      expect(Node.isChildOrderable(sourceFile)).to.be.false;
      expect(Node.isChildOrderable(sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.CommaToken))).to.be.false;
    });
  });
});
