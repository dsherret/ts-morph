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

This also works on comma-separated nodes such as parameters, object literal properties, enum members, type parameters, and import/export specifiers:

```ts
const func = sourceFile.getFunctionOrThrow("myFunc");
const [firstParam, secondParam] = func.getParameters();
firstParam.getOrder(); // 0
secondParam.getOrder(); // 1
firstParam.setOrder(secondParam.getOrder());
```
