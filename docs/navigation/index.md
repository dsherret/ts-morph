---
title: Navigating the AST
---

## Navigating the AST

Navigating the AST should be simple and straightforward.

If you are new to ts-morph or the TypeScript Compiler API, see [Nodes, Types, and Symbols](nodes-types-symbols) for an overview of how syntax nodes, semantic bindings, and types connect.

Right now, the best way to explore what's implemented is to look at the autocompletion/intellisense results
or view [this report](https://github.com/dsherret/ts-morph/blob/latest/packages/ts-morph/wrapped-nodes.md).

If you can't find something that means it's most likely not implemented and you should [open an issue](https://github.com/dsherret/ts-morph/issues) on GitHub.

### General methods

Search autocomplete for methods like `.getChildren()`, `.getParent()`, `.getFirstChildBySyntaxKind(kind)`, etc...

Many exist. If you find one you would really like, then please [open an issue](https://github.com/dsherret/ts-morph/issues).

### getChildren() and forEachChild(child => ...)

In general, you can easily navigate the tree by using methods such as `.getClasses()`, `.getClass('MyClass')`, `.getModules()`, and so on, but in some cases you might want to get all the child nodes.

In the compiler API, there exists a `node.getChildren()` method and `ts.forEachChild(node, child => { })`/`node.forEachChild(child => { })` function/method.

- `.getChildren()` - Returns all the children including the all the tokens (ex. `OpenBraceToken`, `SemiColonToken` etc.).
- `.forEachChild(child => {})` - Iterates all the child nodes that are properties of the node.

[![getChildren vs forEachChild](images/getChildrenVsForEachChild.gif)](http://ts-ast-viewer.com)

In ts-morph, these methods also exist and they can be used similarly to the compiler API:

```ts
const allChildren = node.getChildren();

node.forEachChild(node => {
  console.log(node.getText());
});

const classDec = node.forEachChild(node => {
  if (Node.isClassDeclaration(node))
    return node; // stops iterating over the children and returns this value
  return undefined; // return a falsy value or no value to continue iterating
});
```

### forEachDescendant

If you wish to iterate all the descendants, then use the `forEachDescendant` method:

```ts
node.forEachDescendant(node => console.log(node.getText()));
```

This is especially useful when writing code that implements a visitor pattern:

```ts ignore-error: 1109, setup: let sourceFiles: SourceFile[];
interface Visitor {
    visit(node: Node): void;
}

const myVisitors: Visitor[] = ...;

for (const sourceFile of sourceFiles)
    sourceFile.forEachDescendant(node => myVisitors.forEach(v => v.visit(node)));
```

#### Traversal Control

Traversal can be controlled with the second parameter:

```ts
const result = node.forEachDescendant((node, traversal) => {
  switch (node.getKind()) {
    case SyntaxKind.ClassDeclaration:
      // skips traversal of the current node's descendants
      traversal.skip();
      break;
    case SyntaxKind.Parameter:
      // skips traversal of the current node's descendants and its siblings and all their descendants
      traversal.up();
      break;
    case SyntaxKind.FunctionDeclaration:
      // stops traversal completely
      traversal.stop();
      break;
    case SyntaxKind.InterfaceDeclaration:
      // stops traversal completely and returns this value
      return node;
  }

  return undefined;
});
```

### Traversal Order

By default, descendant traversal methods (`forEachDescendant`, `forEachDescendantAsArray`, `getDescendants`, `getDescendantsOfKind`, `getDescendantStatements`, `getFirstDescendantByKind`, and `getFirstDescendantByKindOrThrow`) traverse the tree in pre-order (`TreeOrder.Pre`), visiting each node before its descendants.

Pass `TreeOrder.Post` to traverse in post-order, visiting each node's descendants before the node itself. This is useful when modifying or removing nested nodes during traversal, because child nodes are processed before an ancestor manipulation can forget them:

```ts
import { Node, SyntaxKind, TreeOrder } from "ts-morph";

// visit nested call expressions from innermost to outermost
node.forEachDescendant(TreeOrder.Post, descendant => {
  if (Node.isCallExpression(descendant))
    descendant.replaceWithText(`wrapped(${descendant.getText()})`);
});

// also supported on getDescendantsOfKind, getDescendants, forEachDescendantAsArray,
// getDescendantStatements, getFirstDescendantByKind, and getFirstDescendantByKindOrThrow
const classes = sourceFile.getDescendantsOfKind(SyntaxKind.ClassDeclaration, TreeOrder.Post);
for (const classDec of classes)
  classDec.remove();
```

In post-order `forEachDescendant`:

- `traversal.stop()` stops traversal immediately.
- `traversal.up()` skips remaining siblings and their descendants and continues to the parent node.
- `traversal.skip()` has no effect because the current node's descendants have already been visited.
