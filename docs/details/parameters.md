---
title: Parameters
---

## Parameters

Parameters can be retreived from nodes by calling `getParameters()`:

```ts
const parameters = functionDeclaration.getParameters();
```

### Inserting/Adding

Insert or add parameters by calling `insertParameter()`, `insertParameters()`, `addParameter()`, or `addParameters()`.

For example:

```ts
const parameter = functionDeclaration.insertParameter(1, {
  name: "param1",
  type: "string",
});
```

### Removing

Remove a parameter by calling `.remove()` on it:

```ts
parameter.remove();
```

### Rest parameter

Tell if a parameter is a rest parameter:

```ts
const isRestParameter = parameter.isRestParameter(); // returns: boolean
```

Or set a parameter as a rest parameter:

```ts
parameter.setIsRestParameter(true);
```

### Parameter Property

Constructor parameters may be properties when they have a scope and/or are readonly. You can tell if one is by calling:

```ts
const isParameterProperty = parameter.isParameterProperty(); // returns: boolean
```

### Optional

A parameter can be optional if it is marked so with a question mark, is a rest parameter, or has an initializer.

`isOptional()` can be used to tell if any of these are true:

```ts
const isOptional = parameter.isOptional(); // returns: boolean
```

### Type

Get the resolved semantic type or the explicit type annotation node:

```ts
const type = parameter.getType(); // semantic Type (includes inferred types)
const typeNode = parameter.getTypeNode(); // explicit TypeNode | undefined
```

Set or remove the type annotation:

```ts
parameter.setType("string");
parameter.removeType();
```

See [getType() vs getTypeNode()](types#gettype-vs-gettypenode) for details on the difference between `.getType()` and `.getTypeNode()`.

### Destructuring

Create destructured parameters by passing an object or array binding pattern string as `name`:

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

Inspect a destructured parameter via `.getNameNode()` using `Node.isObjectBindingPattern` or `Node.isArrayBindingPattern`:

```ts
import { Node } from "ts-morph";

const nameNode = parameter.getNameNode();

if (Node.isObjectBindingPattern(nameNode)) {
  const elements = nameNode.getElements(); // returns: BindingElement[]
} else if (Node.isArrayBindingPattern(nameNode)) {
  const elements = nameNode.getElements(); // returns: (BindingElement | OmittedExpression)[]
}
```

See [Binding Patterns](binding-patterns) for full details on inspecting and modifying `ObjectBindingPattern`, `ArrayBindingPattern`, and `BindingElement` nodes.
