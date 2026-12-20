---
title: Binding Patterns (Destructuring)
---

## Binding Patterns (Destructuring)

Object and array destructuring in [variable declarations](variables) and [parameters](parameters) are represented by `ObjectBindingPattern` and `ArrayBindingPattern` nodes:

```ts setup: const obj = { a: 1, b: 2, c: 3 }; const arr = [1, 2, 3, 4];
const { a, b: renamedB = 10, ...restObj } = obj;
const [first, , third = 3, ...restArr] = arr;
```

### Getting a binding pattern

Call `.getNameNode()` on a `VariableDeclaration` or `ParameterDeclaration` to get its `BindingName` (`Identifier | ObjectBindingPattern | ArrayBindingPattern`), then narrow with `Node.isObjectBindingPattern` or `Node.isArrayBindingPattern`:

```ts
import { Node } from "ts-morph";

const nameNode = variableDeclaration.getNameNode();

if (Node.isObjectBindingPattern(nameNode)) {
  const elements = nameNode.getElements(); // returns: BindingElement[]
} else if (Node.isArrayBindingPattern(nameNode)) {
  const elements = nameNode.getElements(); // returns: (BindingElement | OmittedExpression)[]
}
```

The same applies to parameters:

```ts
const paramNameNode = parameter.getNameNode();

if (Node.isObjectBindingPattern(paramNameNode)) {
  const elements = paramNameNode.getElements();
}
```

Note: Calling `.getName()` on a destructured declaration returns the full binding pattern text (for example, `"{ a, b }"`). As a result, name-based lookups such as `sourceFile.getVariableDeclaration("a")` do not match individual destructured bindings. To inspect individual destructured bindings, navigate through `.getNameNode()` or query `SyntaxKind.BindingElement`:

```ts
const bindingElements = sourceFile.getDescendantsOfKind(SyntaxKind.BindingElement);
```

### Object Binding Pattern

Get the `BindingElement` nodes inside an `ObjectBindingPattern`:

```ts
const elements = objectBindingPattern.getElements(); // returns: BindingElement[]
```

### Array Binding Pattern

Get the elements inside an `ArrayBindingPattern`:

```ts
const elements = arrayBindingPattern.getElements(); // returns: (BindingElement | OmittedExpression)[]
```

Skipped positions in an array binding pattern (such as the second position in `const [first, , third] = arr;`) are represented as `OmittedExpression` nodes. Use `Node.isBindingElement` or `Node.isOmittedExpression` to distinguish them:

```ts
for (const element of arrayBindingPattern.getElements()) {
  if (Node.isBindingElement(element))
    console.log(element.getName());
  else if (Node.isOmittedExpression(element))
    console.log("omitted");
}
```

### Binding Elements

Each destructured item is a `BindingElement`.

#### Name

Get the bound name or name node:

```ts
const name = bindingElement.getName(); // returns: string
const nameNode = bindingElement.getNameNode(); // returns: Identifier | ObjectBindingPattern | ArrayBindingPattern
```

For `const { a: renamedA } = obj;`, `bindingElement.getName()` returns `"renamedA"` (the bound local variable name). For shorthand `const { a } = obj;`, it returns `"a"`. For rest elements like `const { ...rest } = obj;`, it returns `"rest"`.

#### Property Name

When an object binding element aliases a property or nests a pattern (for example, `const { a: renamedA } = obj;` or `const { a: { b } } = obj;`), retrieve the source property name with `getPropertyNameNode()` or `getPropertyNameNodeOrThrow()`:

```ts
const propertyNameNode = bindingElement.getPropertyNameNode(); // returns: PropertyName | undefined
const propertyNameNodeOrThrow = bindingElement.getPropertyNameNodeOrThrow(); // returns: PropertyName
```

`getPropertyNameNode()` returns `undefined` for shorthand elements (`{ a }`), rest elements (`...rest`), and array binding elements (`[a]`).

#### Default Value (Initializer)

Default values on binding elements (such as `const { a = 5 } = obj;` or `const [first = 1] = arr;`) are [initializers](initializers):

```ts
const hasDefault = bindingElement.hasInitializer(); // returns: boolean
const defaultExpr = bindingElement.getInitializer(); // returns: Expression | undefined
const defaultExprOrThrow = bindingElement.getInitializerOrThrow(); // returns: Expression

bindingElement.setInitializer("10");
bindingElement.removeInitializer();
```

#### Rest Element

Check whether a binding element is a rest element (`...rest`):

```ts
const dotDotDotToken = bindingElement.getDotDotDotToken(); // returns: Node<ts.DotDotDotToken> | undefined
const isRest = dotDotDotToken != null;
```

#### Nested Binding Patterns

Because `bindingElement.getNameNode()` can itself be an `ObjectBindingPattern` or `ArrayBindingPattern`, nested destructuring (for example, `const { a: { b }, c: [d] } = obj;`) can be traversed recursively:

```ts
import { BindingName, Identifier, Node } from "ts-morph";

function getBoundIdentifiers(nameNode: BindingName): Identifier[] {
  if (Node.isIdentifier(nameNode))
    return [nameNode];

  const identifiers: Identifier[] = [];
  for (const element of nameNode.getElements()) {
    if (Node.isBindingElement(element))
      identifiers.push(...getBoundIdentifiers(element.getNameNode()));
  }
  return identifiers;
}
```

#### Reordering

Get or change a binding element's [order](../manipulation/order) within its binding pattern:

```ts
const order = bindingElement.getOrder(); // returns: number
bindingElement.setOrder(0);
```

#### Renaming and Finding References

When a binding element's name node is an `Identifier`, you can [rename](../manipulation/renaming) it or [find references](../navigation/finding-references) to it:

```ts
bindingElement.rename("newName");
const references = bindingElement.findReferences();
const referenceNodes = bindingElement.findReferencesAsNodes();
```

When a `VariableDeclaration`, `ParameterDeclaration`, or `BindingElement` has an `ObjectBindingPattern` or `ArrayBindingPattern` as its name node, calling `.rename("newName")` replaces the binding pattern with that identifier and rewrites references to each bound identifier into property or element accesses on it:

```ts
// const { a, b: c } = { a: 1, b: 2 };
// console.log(a, c);
variableDeclaration.rename("d");
// const d = { a: 1, b: 2 };
// console.log(d.a, d.b);
```

Binding patterns containing rest elements (`...rest`) or default initializers (`{ a = 1 }`) throw a `NotImplementedError`.

#### Removing

Remove a binding element from an object or array binding pattern by calling `.remove()`:

```ts
bindingElement.remove();
```

### Creating Destructured Declarations

#### Variable declarations

Pass the binding pattern string as the `name` property when calling `addVariableStatement()`, `insertVariableStatement()`, `addDeclaration()`, or `insertDeclaration()`:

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
```

Produces:

```ts setup: const adapter: any;
export const { selectIds, selectEntities, selectAll, selectTotal } = adapter.getSelectors();
```

Array destructuring works the same way:

```ts
import { VariableDeclarationKind } from "ts-morph";

sourceFile.addVariableStatement({
  declarationKind: VariableDeclarationKind.Const,
  declarations: [{
    name: "[first, second, ...rest]",
    initializer: "[1, 2, 3, 4]",
  }],
});
```

You can also pair a destructured declaration with `Writers.object` for an object literal initializer:

```ts
import { VariableDeclarationKind, Writers } from "ts-morph";

sourceFile.addVariableStatement({
  declarationKind: VariableDeclarationKind.Const,
  declarations: [{
    name: "{ a, b: renamedB = 1 }",
    initializer: Writers.object({
      a: "1",
      b: "2",
    }),
  }],
});
```

#### Parameters

Pass the binding pattern string as the `name` property when adding or inserting a parameter. Use a type string or `Writers.objectType` for the parameter's type annotation:

```ts
import { Writers } from "ts-morph";

functionDeclaration.addParameter({
  name: "{ a, b = 5 }",
  type: Writers.objectType({
    properties: [
      { name: "a", type: "string" },
      { name: "b", hasQuestionToken: true, type: "number" },
    ],
  }),
});

functionDeclaration.addParameter({
  name: "[first, second]",
  type: "[number, number]",
});
```

#### Replacing a binding pattern

To replace an entire binding pattern, call `.replaceWithText(...)` on the binding pattern or `.set({ name: ... })` on the declaration:

```ts
objectBindingPattern.replaceWithText("{ a, b, c }");
// or
variableDeclaration.set({ name: "{ a, b, c }" });
```
