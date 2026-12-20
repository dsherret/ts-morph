---
title: Transforms
---

## Transforms

It is possible to transform the AST using the compiler API, though this is not a typical scenario.

For example:

```ts
import { ts } from "ts-morph";

const project = new Project();
const sourceFile = project.createSourceFile("Example.ts", "1; 2; 3;");

// this can be done starting on any node and not just the root node
sourceFile.transform(traversal => {
  const node = traversal.visitChildren(); // return type is `ts.Node`

  if (ts.isNumericLiteral(node)) {
    const incrementedValue = parseInt(node.text, 10) + 1;
    return traversal.factory.createNumericLiteral(incrementedValue.toString());
  }

  return node;
});

// outputs: 2; 3; 4;
console.log(sourceFile.getFullText());
```

Doing this is more performant, but you won't have type checking, symbols, and you'll be dealing directly with the TypeScript compiler API nodes. Additionally, all previously wrapped descendant nodes of transformed nodes will be forgotten (using them will result in an error being thrown).

### Conditionally visiting children

```ts
import { ts } from "ts-morph";

const project = new Project();
const sourceFile = project.createSourceFile(
  "Example.ts",
  `
class C1 {
    myMethod() {
        function nestedFunction() {
        }
    }
}

class C2 {
    prop1: string;
}

function f1() {
    console.log("1");

    function nestedFunction() {
    }
}`,
);

sourceFile.transform(traversal => {
  // this will skip visiting the children of the classes
  if (ts.isClassDeclaration(traversal.currentNode))
    return traversal.currentNode;

  const node = traversal.visitChildren();
  if (ts.isFunctionDeclaration(node)) {
    return traversal.factory.updateFunctionDeclaration(
      node,
      [],
      undefined,
      traversal.factory.createIdentifier("newName"),
      [],
      [],
      undefined,
      traversal.factory.createBlock([]),
    );
  }
  return node;
});
```

### Removing nodes

Return `traversal.remove()` to remove a node during traversal (for example, statements, class members, parameters, array elements, or optional child nodes like type annotations and `else` clauses):

```ts
import { Project, ts } from "ts-morph";

const project = new Project();
const sourceFile = project.createSourceFile(
  "Example.ts",
  `const a = 1;
debugger;
const b = 2;
`,
);

sourceFile.transform(traversal => {
  const node = traversal.visitChildren();
  if (ts.isDebuggerStatement(node))
    return traversal.remove();
  return node;
});

// outputs:
// const a = 1;
// const b = 2;
console.log(sourceFile.getFullText());
```

Removing the root node that `transform(...)` was called on throws an `InvalidOperationError`.

### Returning multiple nodes

Return an array of `ts.Node`s to replace a node with multiple sibling nodes in a list:

```ts
import { Project, ts } from "ts-morph";

const project = new Project();
const sourceFile = project.createSourceFile("Example.ts", "foo();\n");

sourceFile.transform(traversal => {
  const node = traversal.visitChildren();
  if (
    ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && ts.isIdentifier(node.expression.expression)
    && node.expression.expression.text === "foo"
  ) {
    return [
      traversal.factory.createExpressionStatement(traversal.factory.createIdentifier("before")),
      node,
    ];
  }
  return node;
});

// outputs:
// before;
// foo();
console.log(sourceFile.getFullText());
```

### Using TypeScript transformer factories

Pass an array of standard TypeScript `ts.TransformerFactory` (or `ts.CustomTransformerFactory` on a `SourceFile`) functions to `transform(...)` to apply compiler transformers directly to the AST without emitting:

```ts
import { Project, ts } from "ts-morph";

const project = new Project();
const sourceFile = project.createSourceFile("Example.ts", "const x = 1;\n");

const incrementNumbers: ts.TransformerFactory<ts.SourceFile> = context => sourceFile => {
  const visitor: ts.Visitor = node => {
    if (ts.isNumericLiteral(node))
      return context.factory.createNumericLiteral((parseInt(node.text, 10) + 1).toString());
    return ts.visitEachChild(node, visitor, context);
  };
  return ts.visitEachChild(sourceFile, visitor, context);
};

// multiple transformer factories (for example, `customTransformers.before`) can be chained in order
sourceFile.transform([incrementNumbers]);

// outputs: const x = 2;
console.log(sourceFile.getFullText());
```

For type-aware compiler plugins that accept a `ts.Program`, pass `project.getProgram().compilerObject` when creating the transformer factory:

```ts
import { Project, ts } from "ts-morph";

const project = new Project();
const sourceFile = project.createSourceFile("Example.ts", "export class Dto { name!: string; }\n");
const program = project.getProgram().compilerObject;

// pass the compiler program to your transformer factory (ex. a `customTransformers.before` plugin)
const myPluginTransformer: ts.TransformerFactory<ts.SourceFile> = context => sf => {
  const typeChecker = program.getTypeChecker();
  const visitor: ts.Visitor = node => {
    if (ts.isPropertyDeclaration(node)) {
      const typeName = typeChecker.typeToString(typeChecker.getTypeAtLocation(node));
      return ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, ` ${typeName} `, false);
    }
    return ts.visitEachChild(node, visitor, context);
  };
  return ts.visitEachChild(sf, visitor, context);
};

sourceFile.transform([myPluginTransformer]);
```

### Accessing the transformation context

In the callback form of `transform(...)`, `traversal.context` exposes the underlying `ts.TransformationContext` (for example, to read `traversal.context.getCompilerOptions()`, hoist declarations with `startLexicalEnvironment()` / `hoistVariableDeclaration()` / `endLexicalEnvironment()`, register `onSubstituteNode` / `onEmitNode` hooks, or delegate to helpers expecting a `ts.TransformationContext`):

```ts
import { Project, ts } from "ts-morph";

const project = new Project({ compilerOptions: { target: ts.ScriptTarget.ES2020 } });
const sourceFile = project.createSourceFile("Example.ts", "console.log(temp);\n");

sourceFile.transform(traversal => {
  if (ts.isSourceFile(traversal.currentNode)) {
    const context = traversal.context;
    context.startLexicalEnvironment();
    const visitor: ts.Visitor = node => {
      if (ts.isIdentifier(node) && node.text === "temp") {
        const hoisted = context.factory.createUniqueName("hoisted");
        context.hoistVariableDeclaration(hoisted);
        return hoisted;
      }
      return ts.visitEachChild(node, visitor, context);
    };
    const visited = ts.visitEachChild(traversal.currentNode, visitor, context);
    const hoistedStatements = context.endLexicalEnvironment() ?? [];
    return context.factory.updateSourceFile(
      visited,
      [...hoistedStatements, ...visited.statements],
    );
  }
  return traversal.visitChildren();
});
```
