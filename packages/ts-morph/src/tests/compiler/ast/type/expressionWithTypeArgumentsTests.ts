import { nameof, SyntaxKind } from "@ts-morph/common";
import { expect } from "chai";
import { assert, IsExact } from "conditional-type-checks";
import {
  CallExpression,
  ClassDeclaration,
  Expression,
  ExpressionStatement,
  ExpressionWithTypeArguments,
  InterfaceDeclaration,
  KindToExpressionMappings,
  LeftHandSideExpression,
  MemberExpression,
  Node,
  NodeWithTypeArguments,
  TypeNode,
  UnaryExpression,
  UpdateExpression,
  VariableStatement,
} from "../../../../compiler";
import { getInfoFromText } from "../../testHelpers";

describe("ExpressionWithTypeArguments", () => {
  function getFirstExpressionWithTypeArgs(text: string) {
    const { firstChild } = getInfoFromText<ClassDeclaration>(text);
    return firstChild.getExtends()!;
  }

  function assertHierarchyAndTypeGuards(node: Node) {
    expect(node).to.be.instanceOf(ExpressionWithTypeArguments);
    expect(node).to.be.instanceOf(MemberExpression);
    expect(node).to.be.instanceOf(LeftHandSideExpression);
    expect(node).to.be.instanceOf(UpdateExpression);
    expect(node).to.be.instanceOf(UnaryExpression);
    expect(node).to.be.instanceOf(Expression);
    expect(node).to.not.be.instanceOf(TypeNode);
    expect(node).to.not.be.instanceOf(NodeWithTypeArguments);

    expect(Node.isExpressionWithTypeArguments(node)).to.be.true;
    expect(Node.isMemberExpression(node)).to.be.true;
    expect(Node.isLeftHandSideExpression(node)).to.be.true;
    expect(Node.isUpdateExpression(node)).to.be.true;
    expect(Node.isUnaryExpression(node)).to.be.true;
    expect(Node.isExpression(node)).to.be.true;
    expect(Node.isTypeArgumented(node)).to.be.true;
    expect(Node.isLeftHandSideExpressioned(node)).to.be.true;
    expect(Node.isChildOrderable(node)).to.be.true;
    expect(Node.isTypeNode(node)).to.be.true;
    expect(Node.isNodeWithTypeArguments(node)).to.be.true;
  }

  describe(nameof<ExpressionWithTypeArguments>("getExpression"), () => {
    it("should get the compiler expression", () => {
      const expression = getFirstExpressionWithTypeArgs("class MyClass extends MyOtherClass {}");
      expect(expression.getExpression().getText()).to.equal("MyOtherClass");
    });
  });

  describe(nameof<ExpressionWithTypeArguments>("getTypeArguments"), () => {
    it("should return an empty array when there's no type arguments", () => {
      const expression = getFirstExpressionWithTypeArgs("class MyClass extends MyOtherClass {}");
      expect(expression.getTypeArguments().length).to.equal(0);
    });

    describe("having two type arguments", () => {
      const expression = getFirstExpressionWithTypeArgs("class MyClass extends MyOtherClass<string, number> {}");
      const typeArgs = expression.getTypeArguments();

      it("should return the right number of type arguments", () => {
        expect(typeArgs.length).to.equal(2);
      });

      it("should first have a string", () => {
        expect(typeArgs[0].getText()).to.equal("string");
      });

      it("should second have a number", () => {
        expect(typeArgs[1].getText()).to.equal("number");
      });
    });
  });

  describe("instantiation expressions", () => {
    it("should extend MemberExpression and be recognized as an Expression in a variable initializer", () => {
      const { firstChild } = getInfoFromText<VariableStatement>("const fn = foo<string>;");
      const decl = firstChild.getDeclarations()[0];
      const initializer = decl.getInitializerOrThrow();

      assertHierarchyAndTypeGuards(initializer);
      assert<IsExact<KindToExpressionMappings[SyntaxKind.ExpressionWithTypeArguments], ExpressionWithTypeArguments>>(true);

      const narrowed = decl.getInitializerIfKind(SyntaxKind.ExpressionWithTypeArguments);
      assert<IsExact<typeof narrowed, ExpressionWithTypeArguments | undefined>>(true);
      expect(narrowed).to.equal(initializer);

      const narrowedOrThrow = decl.getInitializerIfKindOrThrow(SyntaxKind.ExpressionWithTypeArguments);
      assert<IsExact<typeof narrowedOrThrow, ExpressionWithTypeArguments>>(true);
      expect(narrowedOrThrow.getExpression().getText()).to.equal("foo");
      expect(narrowedOrThrow.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);

      // verify assignability to Expression, MemberExpression, LeftHandSideExpression, TypeNode, and NodeWithTypeArguments
      const expr: Expression = narrowedOrThrow;
      const memberExpr: MemberExpression = narrowedOrThrow;
      const lhsExpr: LeftHandSideExpression = narrowedOrThrow;
      const typeNode: TypeNode = narrowedOrThrow;
      const nodeWithTypeArgs: NodeWithTypeArguments = narrowedOrThrow;
      expect(expr).to.equal(memberExpr);
      expect(lhsExpr).to.equal(typeNode);
      expect(nodeWithTypeArgs).to.equal(narrowedOrThrow);

      if (Node.isTypeNode(expr)) {
        assert<IsExact<typeof expr, Expression & TypeNode>>(true);
        expect(expr).to.equal(narrowedOrThrow);
      } else {
        expect.fail("Expected ExpressionWithTypeArguments to satisfy Node.isTypeNode.");
      }

      if (Node.isNodeWithTypeArguments(expr)) {
        assert<IsExact<typeof expr, Expression & NodeWithTypeArguments>>(true);
        expect(expr).to.equal(narrowedOrThrow);
      } else {
        expect.fail("Expected ExpressionWithTypeArguments to satisfy Node.isNodeWithTypeArguments.");
      }
    });

    it("should work inside a parenthesized new expression", () => {
      const { firstChild } = getInfoFromText<ExpressionStatement>("new (foo<string>)();");
      const newExpr = firstChild.getExpressionIfKindOrThrow(SyntaxKind.NewExpression);
      const parenExpr = newExpr.getExpressionIfKindOrThrow(SyntaxKind.ParenthesizedExpression);
      const inner = parenExpr.getExpression();

      assertHierarchyAndTypeGuards(inner);

      const narrowed = parenExpr.getExpressionIfKind(SyntaxKind.ExpressionWithTypeArguments);
      assert<IsExact<typeof narrowed, ExpressionWithTypeArguments | undefined>>(true);
      expect(narrowed).to.equal(inner);

      const narrowedOrThrow = parenExpr.getExpressionIfKindOrThrow(SyntaxKind.ExpressionWithTypeArguments);
      assert<IsExact<typeof narrowedOrThrow, ExpressionWithTypeArguments>>(true);
      expect(narrowedOrThrow.getExpression().getText()).to.equal("foo");
      expect(narrowedOrThrow.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);
    });

    it("should narrow unions of ExpressionWithTypeArguments and CallExpression soundly", () => {
      const { sourceFile } = getInfoFromText("const a = foo<string>;\nconst b = foo<string>();");
      const [declA, declB] = sourceFile.getVariableDeclarations();
      const instantiationExpr = declA.getInitializerIfKindOrThrow(SyntaxKind.ExpressionWithTypeArguments);
      const callExpr = declB.getInitializerIfKindOrThrow(SyntaxKind.CallExpression);

      function checkNarrowing(node: ExpressionWithTypeArguments | CallExpression, isInstantiation: boolean) {
        if (Node.isNodeWithTypeArguments(node)) {
          assert<IsExact<typeof node, ExpressionWithTypeArguments>>(true);
          expect(isInstantiation).to.be.true;
          expect(node.getText()).to.equal("foo<string>");
        } else {
          assert<IsExact<typeof node, CallExpression>>(true);
          expect(isInstantiation).to.be.false;
          expect(node.getText()).to.equal("foo<string>()");
        }

        if (Node.isTypeNode(node)) {
          assert<IsExact<typeof node, ExpressionWithTypeArguments>>(true);
          expect(isInstantiation).to.be.true;
          expect(node.getText()).to.equal("foo<string>");
        } else {
          assert<IsExact<typeof node, CallExpression>>(true);
          expect(isInstantiation).to.be.false;
          expect(node.getText()).to.equal("foo<string>()");
        }
      }

      checkNarrowing(instantiationExpr, true);
      checkNarrowing(callExpr, false);
    });

    it("should work as the target of a property access expression", () => {
      const { firstChild, sourceFile } = getInfoFromText<VariableStatement>("const x = foo<number>.bar;");
      const propAccess = firstChild.getDeclarations()[0].getInitializerIfKindOrThrow(SyntaxKind.PropertyAccessExpression);
      const expr = propAccess.getExpression();

      assertHierarchyAndTypeGuards(expr);

      const narrowed = propAccess.getExpressionIfKind(SyntaxKind.ExpressionWithTypeArguments);
      assert<IsExact<typeof narrowed, ExpressionWithTypeArguments | undefined>>(true);
      expect(narrowed).to.equal(expr);

      const narrowedOrThrow = propAccess.getExpressionIfKindOrThrow(SyntaxKind.ExpressionWithTypeArguments);
      assert<IsExact<typeof narrowedOrThrow, ExpressionWithTypeArguments>>(true);
      expect(narrowedOrThrow.getExpression().getText()).to.equal("foo");
      expect(narrowedOrThrow.getTypeArguments().map(t => t.getText())).to.deep.equal(["number"]);

      narrowedOrThrow.addTypeArgument("string");
      expect(sourceFile.getFullText()).to.equal("const x = foo<number, string>.bar;");
    });

    it("should support adding, inserting, and removing type arguments and updating the expression", () => {
      const { firstChild, sourceFile } = getInfoFromText<VariableStatement>("const fn = foo<string>;");
      const expr = firstChild.getDeclarations()[0].getInitializerIfKindOrThrow(SyntaxKind.ExpressionWithTypeArguments);

      expr.addTypeArgument("number");
      expect(sourceFile.getFullText()).to.equal("const fn = foo<string, number>;");

      expr.insertTypeArgument(1, "boolean");
      expect(sourceFile.getFullText()).to.equal("const fn = foo<string, boolean, number>;");

      expr.removeTypeArgument(1);
      expect(sourceFile.getFullText()).to.equal("const fn = foo<string, number>;");

      expr.setExpression("bar");
      expect(sourceFile.getFullText()).to.equal("const fn = bar<string, number>;");
    });

    it("should support getContextualType from Expression", () => {
      const { sourceFile } = getInfoFromText("declare function foo<T>(x: T): T;\nconst fn: (x: string) => string = foo<string>;");
      const expr = sourceFile.getVariableDeclarationOrThrow("fn").getInitializerIfKindOrThrow(SyntaxKind.ExpressionWithTypeArguments);

      expect(expr.getContextualType()?.getText()).to.equal("(x: string) => string");
    });

    it("should be recognized as an Expression when default-exported", () => {
      const { sourceFile } = getInfoFromText("declare function foo<T>(x: T): T;\nexport default foo<string>;");
      const exported = sourceFile.getExportedDeclarations().get("default")!;

      expect(exported.length).to.equal(1);
      assertHierarchyAndTypeGuards(exported[0]);
      expect(exported[0].getText()).to.equal("foo<string>");
    });
  });

  describe("heritage clauses", () => {
    it("should satisfy the MemberExpression hierarchy and manipulation APIs on class extends and implements clauses", () => {
      const { firstChild, sourceFile } = getInfoFromText<ClassDeclaration>("class A extends B<string> implements C<number>, D<boolean> {}");
      const extendsNode = firstChild.getExtendsOrThrow();
      const [impl1, impl2] = firstChild.getImplements();

      assertHierarchyAndTypeGuards(extendsNode);
      assertHierarchyAndTypeGuards(impl1);
      assertHierarchyAndTypeGuards(impl2);

      expect(extendsNode.getExpression().getText()).to.equal("B");
      expect(extendsNode.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);
      expect(impl1.getOrder()).to.equal(0);
      expect(impl2.getOrder()).to.equal(1);

      extendsNode.addTypeArgument("number");
      expect(sourceFile.getFullText()).to.equal("class A extends B<string, number> implements C<number>, D<boolean> {}");

      extendsNode.removeTypeArgument(1).removeTypeArgument(0);
      expect(sourceFile.getFullText()).to.equal("class A extends B implements C<number>, D<boolean> {}");

      impl2.setOrder(0);
      expect(sourceFile.getFullText()).to.equal("class A extends B implements D<boolean>, C<number> {}");
    });

    it("should satisfy the MemberExpression hierarchy and manipulation APIs on interface extends clauses", () => {
      const { firstChild, sourceFile } = getInfoFromText<InterfaceDeclaration>("interface I extends J<string>, K<number> {}");
      const [ext1, ext2] = firstChild.getExtends();

      assertHierarchyAndTypeGuards(ext1);
      assertHierarchyAndTypeGuards(ext2);

      ext1.addTypeArgument("boolean");
      expect(sourceFile.getFullText()).to.equal("interface I extends J<string, boolean>, K<number> {}");

      ext2.setOrder(0);
      expect(sourceFile.getFullText()).to.equal("interface I extends K<number>, J<string, boolean> {}");
    });
  });

  describe("JSDoc tags", () => {
    it("should satisfy the MemberExpression hierarchy on JSDocAugmentsTag#getClass", () => {
      const { sourceFile } = getInfoFromText("/** @augments Foo<string> */\nclass A {}");
      const classNode = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocAugmentsTag).getClass();

      assertHierarchyAndTypeGuards(classNode);
      expect(classNode.getExpression().getText()).to.equal("Foo");
      expect(classNode.getTypeArguments().map(t => t.getText())).to.deep.equal(["string"]);
    });

    it("should satisfy the MemberExpression hierarchy on JSDocImplementsTag#getClass", () => {
      const { sourceFile } = getInfoFromText("/** @implements {Bar<number>} */\nclass B {}");
      const classNode = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JSDocImplementsTag).getClass();

      assertHierarchyAndTypeGuards(classNode);
      expect(classNode.getExpression().getText()).to.equal("Bar");
      expect(classNode.getTypeArguments().map(t => t.getText())).to.deep.equal(["number"]);
    });
  });
});
