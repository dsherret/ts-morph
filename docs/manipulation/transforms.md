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
