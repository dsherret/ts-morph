---
title: Order
---

## Order

Get or change the order of certain nodes using `.getOrder()` and `.setOrder(newIndex: number)`.

```ts
const interfaceDeclaration = sourceFile.getInterfaceOrThrow("MyInterface");
interfaceDeclaration.getOrder(); // returns the 0-based order
interfaceDeclaration.setOrder(2);
```

This also works on comma-separated nodes such as parameters, object literal properties, enum members, type parameters, binding elements, and import/export specifiers, as well as standalone comment nodes in statement, class, interface, type literal, object literal, and enum containers:

```ts
const func = sourceFile.getFunctionOrThrow("myFunc");
const [firstParam, secondParam] = func.getParameters();
firstParam.getOrder(); // 0
secondParam.getOrder(); // 1
firstParam.setOrder(secondParam.getOrder());
```

### Getting an insertion index (`.getOrder()` vs `.getChildIndex()`)

`.getOrder()` returns the 0-based index of a node within its parent syntax list, skipping separator tokens such as commas while counting standalone comment nodes. Use `.getOrder()` when computing an index for `.setOrder()` or unfiltered parent `insert*` methods (such as on `ObjectLiteralExpression`, `EnumDeclaration`, `InterfaceDeclaration`, `ArrayBindingPattern`, `ArrayLiteralExpression`, and `StatementedNode`):

```ts
const prop = objectLiteralExpression.getPropertyOrThrow("prop2");

// insert before `prop`
objectLiteralExpression.insertPropertyAssignment(prop.getOrder(), {
  name: "beforeProp2",
  initializer: "1",
});

// insert after `prop`
objectLiteralExpression.insertPropertyAssignment(prop.getOrder() + 1, {
  name: "afterProp2",
  initializer: "2",
});
```

Note that in class declarations and expressions, `insert*` methods index `getMembersWithComments()`, which filters out overload signatures and semicolon class elements (`;`), whereas `.getOrder()` indexes the raw syntax list (so `.getOrder()` can differ if overloads or `;` elements precede the member).

By contrast, `.getChildIndex()` returns the raw 0-based index within the parent syntax list including punctuation tokens such as commas (for example, in `{ a: 1, b: 2 }`, `b.getChildIndex()` is `2` because of the comma at index `1`, whereas `b.getOrder()` is `1`).
