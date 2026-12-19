---
title: Variables
---

## Variable Statement

A variable statement looks like the following:

```ts
export const var1 = "5", var2 = "6";
```

### Get a variable statement

Can be retrieved from source files, namespaces, or function bodies:

```ts
const variableStatements = sourceFile.getVariableStatements();
const firstExportedVariableStatement = sourceFile.getVariableStatement(s => s.hasExportKeyword());
```

### Add/Insert

Add or insert variable statements to a source file, namespace, or function like declarations by calling `addVariableStatement()`, `addVariableStatements()`,
`insertVariableStatement()`, or `insertVariableStatements()`.

```ts
import { Project, VariableDeclarationKind } from "ts-morph";

const variableStatement = sourceFile.addVariableStatement({
  declarationKind: VariableDeclarationKind.Const, // defaults to "let"
  declarations: [{
    name: "myNumber",
    initializer: "5",
  }, {
    name: "myString",
    type: "string",
    initializer: `'my string'`,
  }],
});
```

### Remove

Call `.remove()`:

```ts
variableStatement.remove();
```

### Declaration type

Get:

```ts
const declarationKind = variableStatement.getDeclarationKind();
```

It will return one of the following values:

```ts
import { VariableDeclarationKind } from "ts-morph";

VariableDeclarationKind.Let;
VariableDeclarationKind.Const;
VariableDeclarationKind.Var;
```

Set:

```ts
variableStatement.setDeclarationKind(VariableDeclarationKind.Const);
```

## Variable Declaration

These are the individual declarations within a variable statement.

### Get variable declaration

Get them from the variable statement:

```ts
const variableDeclarations = variableStatement.getDeclarations();
```

Or from source files, namespaces, and function bodies:

```ts
const variableDeclarations = sourceFile.getVariableDeclarations();
const variableDeclaration = sourceFile.getVariableDeclaration("myVar");
const firstStringTypedVariableDeclaration = sourceFile.getVariableDeclaration(v => v.getType().getText() === "string");
```

### Add/Insert

Add or insert variable declarations to a variable statement by calling `addDeclaration()`, `addDeclarations()`,
`insertDeclaration()`, or `insertDeclarations()`.

```ts
const declaration = variableStatement.addDeclaration({ name: "num", type: "number" });
```

### Remove

Call `.remove()`:

```ts
variableDeclaration.remove();
```

### Type

Get the resolved semantic type or the explicit type annotation node:

```ts
const type = variableDeclaration.getType(); // semantic Type (includes inferred types)
const typeNode = variableDeclaration.getTypeNode(); // explicit TypeNode | undefined
```

Set or remove the type annotation:

```ts
variableDeclaration.setType("string");
variableDeclaration.removeType();
```

See [getType() vs getTypeNode()](types#gettype-vs-gettypenode) for details on the difference between `.getType()` and `.getTypeNode()`.

### Destructuring

Create destructured variable statements by passing an object or array binding pattern string as the declaration's `name`:

```ts
import { VariableDeclarationKind } from "ts-morph";

sourceFile.addVariableStatement({
  isExported: true,
  declarationKind: VariableDeclarationKind.Const,
  declarations: [{
    name: "{ selectIds, selectEntities, selectAll, selectTotal }",
    initializer: "adapter.getSelectors()",
  }],
});

sourceFile.addVariableStatement({
  declarationKind: VariableDeclarationKind.Const,
  declarations: [{
    name: "[first, second]",
    initializer: "values",
  }],
});
```

Inspect a destructured variable declaration via `.getNameNode()` using `Node.isObjectBindingPattern` or `Node.isArrayBindingPattern`:

```ts
import { Node } from "ts-morph";

const nameNode = variableDeclaration.getNameNode();

if (Node.isObjectBindingPattern(nameNode)) {
  const elements = nameNode.getElements(); // returns: BindingElement[]
} else if (Node.isArrayBindingPattern(nameNode)) {
  const elements = nameNode.getElements(); // returns: (BindingElement | OmittedExpression)[]
}
```

See [Binding Patterns](binding-patterns) for full details on inspecting and modifying `ObjectBindingPattern`, `ArrayBindingPattern`, and `BindingElement` nodes.
