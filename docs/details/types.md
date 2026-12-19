---
title: Types
---

## Types

Semantic types are accessed by calling `.getType()` on a node. For example:

```ts
const type = parameter.getType();
```

There are other ways for accessing a type. For example:

```ts
const returnType = functionDeclaration.getReturnType();
```

### getType() vs getTypeNode()

A common point of confusion is the difference between `.getType()` and `.getTypeNode()`.

- **`.getTypeNode()` (AST / syntactic)** — Returns the explicit `TypeNode` syntax written in the source code (for example, `MyType` or `string | number`), or `undefined` when no type annotation is written (such as when a type is inferred). It is available on nodes that carry a type annotation (such as variable declarations, parameters, and properties), alongside `.getTypeNodeOrThrow()`, `.setType(...)`, and `.removeType()` (on nodes with optional annotations). Because it only reads the AST without invoking TypeScript's type checker, it is fast and lets you inspect or manipulate the written annotation directly.
- **`.getType()` (TypeChecker / semantic)** — Asks TypeScript's [Type Checker](../navigation/type-checker) for the resolved semantic `Type` of any node, whether explicitly annotated or inferred. It resolves type inference, type aliases, generics, and contextual typing, and the returned `Type` exposes semantic information such as properties, call signatures, unions and intersections, and assignability.

#### Examples

Given the following source file:

```ts
const x: string = "hello";
const y = 5;

type MyType = { a: number };
const z: MyType = { a: 1 };
```

Comparing `.getTypeNode()` and `.getType()` on each declaration:

```ts
// explicitly annotated variable
const x = sourceFile.getVariableDeclarationOrThrow("x");
x.getTypeNode()?.getText(); // "string" (TypeNode with SyntaxKind.StringKeyword)
x.getType().getText(); // "string" (Type)

// inferred variable (no explicit type annotation)
const y = sourceFile.getVariableDeclarationOrThrow("y");
y.getTypeNode(); // undefined
y.getType().getText(); // "5" (inferred literal type)

// type alias
const z = sourceFile.getVariableDeclarationOrThrow("z");
z.getTypeNode()?.getText(); // "MyType" (TypeReferenceNode AST node)
z.getType().getProperties().map(p => p.getName()); // ["a"] (resolved properties)
```

Because `TypeNode` extends `Node`, you can narrow it, traverse its child and descendant AST nodes (for example, `typeNode.getDescendantsOfKind(SyntaxKind.TypeReference)` for compound annotations such as `Promise<Array<MyType>>`), or call `.getType()` on it to resolve its semantic `Type`:

```ts
const typeNode = sourceFile.getVariableDeclarationOrThrow("z").getTypeNodeOrThrow();
const typeRef = typeNode.asKindOrThrow(SyntaxKind.TypeReference);
typeRef.getTypeName().getText(); // "MyType"

// resolve a TypeNode to its semantic Type
const resolvedType = typeNode.getType();
resolvedType.getProperties().map(p => p.getName()); // ["a"]
```

To add, change, or remove an explicit type annotation in source code, use `.setType(...)` or `.removeType()`:

```ts
const y = sourceFile.getVariableDeclarationOrThrow("y");
y.setType("number"); // const y: number = 5;

const x = sourceFile.getVariableDeclarationOrThrow("x");
x.removeType(); // const x = "hello";
```

#### getReturnType() vs getReturnTypeNode()

The same distinction applies to return types on functions, methods, arrow functions, and other signature declarations:

- **`.getReturnTypeNode()`** — Returns the explicit return type `TypeNode` written in the source code, or `undefined` if no return type annotation is written. Use `.getReturnTypeNodeOrThrow()`, `.setReturnType(...)`, and `.removeReturnType()` to inspect or modify the written annotation.
- **`.getReturnType()`** — Asks the type checker for the resolved return `Type`, whether explicitly annotated or inferred from the implementation.

Given the following source file:

```ts
function add(a: number, b: number) {
  return a + b;
}

function greet(name: string): string {
  return "Hello " + name;
}
```

Comparing `.getReturnTypeNode()` and `.getReturnType()`:

```ts
// inferred return type (no explicit return type annotation)
const add = sourceFile.getFunctionOrThrow("add");
add.getReturnTypeNode(); // undefined
add.getReturnType().getText(); // "number"

// explicitly annotated return type
const greet = sourceFile.getFunctionOrThrow("greet");
greet.getReturnTypeNode()?.getText(); // "string"
greet.getReturnType().getText(); // "string"
```

#### When to use which

- Use **`.getTypeNode()` / `.getReturnTypeNode()`** when you care about what is explicitly written in the source code:
  - Checking whether an explicit type annotation exists (for example, to add missing annotations).
  - Reading or modifying the exact written annotation text (`.setType(...)`, `.removeType()`, `.setReturnType(...)`, `.removeReturnType()`, or manipulating `TypeNode` descendants).
  - Avoiding type checker overhead, or working with AST nodes created without a type checker (such as `createWrappedNode` without a `typeChecker` option).
- Use **`.getType()` / `.getReturnType()`** when you need semantic type information:
  - Resolving inferred or contextually typed values where no explicit annotation exists.
  - Expanding type aliases and generic instantiations to inspect properties, call signatures, union members, or assignability.
  - Inspecting the type of arbitrary expressions and nodes that do not carry type annotations.

### Checking type is assignable to another type

Note: Requires ts-morph 22+

To check if a type is assignable to another type, use the `isAssignableTo` method:

```ts
if (stringLitType.isAssignableTo(stringType)) {
  // ...
}
```

### Compiler Type

The underlying compiler type can be accessed via:

```ts
const compilerType = type.compilerType;
```

### Apparent type

Given the following variable declaration:

```ts
const myVar = 4;
```

The type is `4` and the apparent type is `Number`.

Retrieve the apparent type via the following:

```ts
const apparentType = type.getApparentType();
```

### Text

Getting the type text can be achieved by calling `.getText()`:

```ts
const text = type.getText();
```

Sometimes this may not be good enough. If not, try to provide the enclosing node:

```ts
const text = type.getText(parameter);
```

Format it by providing `TypeFormatFlags`:

```ts
const text = type.getText(parameter, TypeFormatFlags.NoTruncation | TypeFormatFlags.WriteArrayAsGenericType);
```

Look at the declaration file for more available options for `TypeFormatFlags`.

### Constraint and Default

```ts
const constraintType = type.getConstraint();
const defaultType = type.getDefault();
```

### Intersection types

```ts
const intersectionTypes = type.getIntersectionTypes();
```

### Union types

```ts
const unionTypes = type.getUnionTypes();
```

### Properties

Get the properties or property of a type:

```ts
const properties = type.getProperties();
const prop1 = type.getProperty("prop1");
const prop2 = type.getProperty(p => p.getName() === "prop2");
```

Or the apparent properties:

```ts
const apparentProperties = type.getApparentProperties();
const prop1 = type.getApparentProperty("prop1");
const prop2 = type.getApparentProperty(p => p.getName() === "prop2");
```

### Base types

```ts
const baseTypes = type.getBaseTypes();
```

### Base type of a literal type

```ts setup: let numberLiteralType: Type;
const numberType = numberLiteralType.getBaseTypeOfLiteralType();
```

### Call signatures

```ts
const callSignatures = type.getCallSignatures();
```

### Construct signatures

Get the construct signatures (new signatures) of a type:

```ts
const constructSignatures = type.getConstructSignatures();
```

### Index types

Get the string index type (ex. for `{ [index: string]: Date; }` it would be `Date`),
the number index type (ex. for `{ [index: number]: object; }` it would be `object`),
or the symbol index type (ex. for `{ [index: symbol]: boolean; }` it would be `boolean`):

```ts
const stringIndexType = type.getStringIndexType();
const numberIndexType = type.getNumberIndexType();
const symbolIndexType = type.getSymbolIndexType();
```

### Tuple element types

```ts
const tupleElements = type.getTupleElements();
```

For example, for the type `[string, number]`, the above would return an array containing the type for `string` and `number`.

### Non-nullable type

Gets the non-nullable type from a nullable type:

```ts
const nonNullableType = type.getNonNullableType();
```

For example, `string | undefined` would return `string`.

### Type flags

This has information about the type, such as `TypeFlags.BooleanLike`.

```ts
const flags = type.getFlags();
```

Generally a method that starts with "is" exists on the type and you can easily use that instead of checking the flags (same with Object flags below).

### Object flags

This has information about object types, such as `ObjectFlags.Mapped`.

```ts
const objectFlags = type.getObjectFlags();
```

### Symbol

Get the symbol of the type if it exists:

```ts
const typeSymbol = type.getSymbol();
```

### Alias symbol

```ts
const aliasSymbol = type.getAliasSymbol();
```

### Alias type arguments

```ts
const aliasTypeArgs = type.getAliasTypeArguments();
```

### Telling type

Use any of the following methods:

```ts
type.isAnonymous();
type.isAny();
type.isArray();
type.isBoolean();
type.isBooleanLiteral();
type.isCallable();
type.isClass();
type.isClassOrInterface();
type.isEnum();
type.isEnumLiteral();
type.isInterface();
type.isIntersection();
type.isLiteral();
type.isNull();
type.isNumber();
type.isNumberLiteral();
type.isObject();
type.isString();
type.isStringLiteral();
type.isTemplateLiteral();
type.isTuple();
type.isUndefined();
type.isUnion();
type.isUnionOrIntersection();
type.isUnknown();
```

If you see something that doesn't exist here and should (there's a lot missing), then please log an issue or submit a pull request.

### Removing a Type

Remove a type or a return type from a node:

```ts
propertyDeclaration.removeType();
functionDeclaration.removeReturnType();
```

### TODO

Not implemented. Getting...

- Enum member types
- Destructuring pattern
- More...?
