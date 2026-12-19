---
title: Nodes, Types, and Symbols
---

## Nodes, Types, and Symbols

When analyzing or transforming TypeScript code with ts-morph (and the TypeScript Compiler API it wraps), you work with three core concepts: **Nodes**, **Symbols**, and **Types**.

You can also paste any TypeScript snippet into the [TypeScript AST Viewer](../setup/ast-viewers) to inspect the `Node`, `Symbol`, and `Type` of each piece of code interactively.

### Mental Model

Consider the statement `const user: User = getUser();`:

| Concept  | Layer            | Represents                                                                    | Example in `const user: User = getUser();`                                                                 |
| -------- | ---------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `Node`   | Syntax (AST)     | Source code text in a `SourceFile`                                            | `VariableDeclaration`, `Identifier` (`user`), `TypeReferenceNode` (`User`), `CallExpression` (`getUser()`) |
| `Symbol` | Semantic binding | A named entity connecting declarations and references across scopes and files | The `user` variable symbol, the `User` interface symbol, the `getUser` function symbol                     |
| `Type`   | Semantic type    | The resolved TypeScript type computed by the `TypeChecker`                    | The `User` object type, including its resolved properties, methods, and assignability rules                |

#### `Node` (Syntax / AST)

A `Node` represents a concrete piece of syntax in a `SourceFile`'s Abstract Syntax Tree (AST). Every declaration (`VariableDeclaration`, `InterfaceDeclaration`, `ClassDeclaration`), expression (`CallExpression`), identifier (`Identifier`), type annotation (`TypeNode`), and token in a file is a `Node`.

- Every `Node` corresponds to a specific text range in a single `SourceFile`.
- All code manipulation in ts-morph (renaming, adding, removing, or rewriting syntax) happens through `Node` objects.
- A `TypeNode` (such as `string | number` written in `const value: string | number = "a"`) is still a `Node` — it represents the written type annotation syntax, not the resolved semantic type.

#### `Symbol` (Semantic Binding / Named Entity)

**Note:** A ts-morph `Symbol` wraps TypeScript's compiler `ts.Symbol`. It is unrelated to JavaScript's runtime ECMAScript `Symbol` primitive (such as `Symbol("id")`).

A `Symbol` represents a named entity created by TypeScript's binder. It connects declarations and usages of the same name across scopes and files:

- **Multiple declarations can share one `Symbol`:** Two merged `interface User { ... }` blocks are separate `InterfaceDeclaration` nodes, yet both share a single `User` `Symbol`. Function overloads and their implementation also share one `Symbol`.
- **Imports and re-exports create alias `Symbol`s:** `import { User } from "./user"` creates an alias `Symbol` in the importing file that points to the original `User` `Symbol` in `./user.ts`.
- **Not every `Node` has a `Symbol`:** Named declarations, identifiers referencing named entities, properties, and module exports have a `Symbol`, while unnamed expressions (such as `1 + 2`) do not.

#### `Type` (Semantic Type)

A `Type` represents the semantic type computed by the [Type Checker](type-checker), such as `string`, `42`, `{ id: number; name: string }`, unions, intersections, generics, or inferred return types.

- A `Type` is independent of how the code is written syntactically. For example, `const count = 42` has no explicit type annotation (`getTypeNode()` returns `undefined`), yet its `Type` is `42`.
- Evaluated utility types like `Pick<User, "id">` and explicit object types like `{ id: number }` have different AST `TypeNode`s, while their semantic `Type`s expose the same resolved properties and assignability behavior.
- Not every `Type` has a `Symbol`. Primitives (`string`, `number`) and unions (`string | number`) have no `Symbol`, while classes, interfaces, and enums have a `Symbol` (`type.getSymbol()`) and type aliases can expose an alias symbol (`type.getAliasSymbol()`).

## Navigating Between Nodes, Symbols, and Types

### Quick Reference

| From -> To                          | Methods                                                                                                                            |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `Node` -> `Symbol`                  | `node.getSymbol()`, `node.getSymbolOrThrow()`                                                                                      |
| Alias `Symbol` -> Original `Symbol` | `symbol.getAliasedSymbol()`, `symbol.getImmediatelyAliasedSymbol()`                                                                |
| `Node` -> `Type`                    | `node.getType()` (typed nodes expose `getTypeNode()` and functions/methods expose `getReturnTypeNode()` for the syntax `TypeNode`) |
| `Symbol` -> `Node`                  | `symbol.getDeclarations()`, `symbol.getValueDeclaration()`                                                                         |
| `Symbol` -> `Type`                  | `symbol.getTypeAtLocation(node)`, `symbol.getDeclaredType()`, `typeChecker.getTypeOfSymbolAtLocation(symbol, node)`                |
| `Type` -> `Symbol`                  | `type.getSymbol()`, `type.getAliasSymbol()`                                                                                        |
| `Type` -> Properties (`Symbol[]`)   | `type.getProperties()`, `type.getProperty("name")`, `type.getApparentProperties()`                                                 |

### `Node` to `Symbol`

Call `node.getSymbol()` (or `node.getSymbolOrThrow()`) to get the `Symbol` associated with a declaration or identifier. Because not every node has a symbol, `getSymbol()` returns `Symbol | undefined`.

When a symbol comes from an import or re-export, `symbol.isAlias()` is `true` and `symbol.getAliasedSymbol()` follows all alias hops to the original symbol (use `symbol.getImmediatelyAliasedSymbol()` to follow only a single hop). For non-alias symbols, `getAliasedSymbol()` returns `undefined`:

```ts
// given: import { User } from "./user";
const importSpecifier = sourceFile.getImportDeclarationOrThrow("./user").getNamedImports()[0];
const importSymbol = importSpecifier.getSymbolOrThrow();

importSymbol.getName(); // "User"
importSymbol.isAlias(); // true

const resolvedSymbol = importSymbol.getAliasedSymbol() ?? importSymbol; // original User symbol in ./user.ts
```

### `Node` to `Type`

Call `node.getType()` on any node to ask the `TypeChecker` for its semantic `Type`.

Be careful not to confuse `getType()` with `getTypeNode()`:

- `getTypeNode()` (available on typed nodes such as variable declarations, parameters, and properties; functions and methods use `getReturnTypeNode()`) returns the AST `TypeNode` written in the source code, or `undefined` if there is no explicit type annotation.
- `getType()` returns the semantic `Type` computed by the `TypeChecker`, including inferred types.

```ts
// given: const count = 42;
const countDecl = sourceFile.getVariableDeclarationOrThrow("count");
countDecl.getTypeNode(); // undefined (no explicit annotation)
countDecl.getType().getText(); // "42"

// given: const user: User = getUser();
const userDecl = sourceFile.getVariableDeclarationOrThrow("user");
userDecl.getTypeNode()?.getText(); // "User" (AST TypeNode)
userDecl.getType().getText(userDecl); // "User" (semantic Type)
```

See [Types](../details/types) for the full API on inspecting `Type` objects (including `isAssignableTo()`, `getUnionTypes()`, and type predicates).

### `Symbol` to `Node`

A `Symbol` links back to the AST nodes that declare it:

- `symbol.getDeclarations()` returns `Node[]` containing every declaration contributing to the symbol (for example, every merged `interface` block or every function overload and implementation).
- `symbol.getValueDeclaration()` (or `getValueDeclarationOrThrow()`) returns the primary value declaration (such as a `VariableDeclaration`, `ClassDeclaration`, `FunctionDeclaration`, or property declaration), or `undefined` for type-only declarations such as interfaces and type aliases.

```ts
// given two merged declarations:
//   interface User { id: number; }
//   interface User { name: string; }
const userSymbol = sourceFile.getInterfaceOrThrow("User").getSymbolOrThrow();
const declarations = userSymbol.getDeclarations(); // [InterfaceDeclaration, InterfaceDeclaration]
const valueDeclaration = userSymbol.getValueDeclaration(); // undefined (interfaces have no runtime value)

// given: class Account { balance = 0; }
const accountSymbol = sourceFile.getClassOrThrow("Account").getSymbolOrThrow();
const accountDecl = accountSymbol.getValueDeclaration(); // ClassDeclaration
```

### `Symbol` to `Type`

Call `symbol.getTypeAtLocation(node)` (equivalent to `typeChecker.getTypeOfSymbolAtLocation(symbol, node)`) to get a symbol's semantic type at a specific AST location.

The `node` parameter matters because a symbol's type can depend on the AST location — for example, passing a referencing identifier inside a control-flow type guard (such as `if (typeof value === "string")`) returns the narrowed type, and passing a `set` accessor's name node returns the setter's write type rather than the getter's read type.

For symbols that declare a type (such as a `class`, `interface`, or `type` alias), `symbol.getDeclaredType()` returns the declared type directly (for a class, `getDeclaredType()` returns the instance type, whereas `getTypeAtLocation()` returns the constructor `typeof` type):

```ts
const typeChecker = project.getTypeChecker();

const typeAtLocation = symbol.getTypeAtLocation(node);
const sameType = typeChecker.getTypeOfSymbolAtLocation(symbol, node);

// given: class Account { balance = 0; }
const accountDecl = sourceFile.getClassOrThrow("Account");
const accountSymbol = accountDecl.getSymbolOrThrow();
accountSymbol.getDeclaredType().getText(accountDecl); // "Account" (instance type)
accountSymbol.getTypeAtLocation(accountDecl).getText(accountDecl); // "typeof Account" (constructor type)
```

### `Type` to `Symbol`

A `Type` can point back to a `Symbol` in two ways:

- `type.getSymbol()` returns the `Symbol` for types backed by a declaration such as an `interface`, `class`, `enum`, or object literal type. For primitives (`string`, `number`) and unions (`string | number`), it returns `undefined`.
- `type.getAliasSymbol()` returns the `Symbol` of a `type` alias when TypeScript preserves the alias on the type (for example, a union, intersection, or object type alias).

```ts
// given:
//   interface User { id: number; name: string; }
//   const user: User = { id: 1, name: "Ada" };
const userType = sourceFile.getVariableDeclarationOrThrow("user").getType();
userType.getSymbol()?.getName(); // "User"
userType.getAliasSymbol(); // undefined

// given:
//   type Status = "open" | "closed";
//   const status: Status = "open";
const statusType = sourceFile.getVariableDeclarationOrThrow("status").getType();
statusType.getSymbol(); // undefined
statusType.getAliasSymbol()?.getName(); // "Status"
```

### `Type` to Properties (`Symbol`s)

Properties on a `Type` are represented as `Symbol`s rather than `Node`s or `Type`s, because a property can originate from merged declarations, inheritance, intersections, or mapped types.

Use `type.getProperties()` or `type.getProperty("name")` (and `getPropertyOrThrow`) to retrieve property symbols, then move from each property `Symbol` to its semantic `Type` (`getTypeAtLocation`) or declaration `Node` (`getValueDeclaration` / `getDeclarations`):

```ts
const userDecl = sourceFile.getVariableDeclarationOrThrow("user");
const userType = userDecl.getType();

for (const prop of userType.getProperties()) {
  const propName = prop.getName();
  const propType = prop.getTypeAtLocation(userDecl);
  const propDecl = prop.getValueDeclaration();
  console.log(propName, propType.getText(userDecl), propDecl?.getKindName());
}

const idProp = userType.getProperty("id");
```

Use `type.getApparentProperties()` when you also want augmented members on callable or constructable types (for example, `Function` members such as `call`, `apply`, `bind`, and `length` on a function type, which `type.getProperties()` omits).

## When to Use Each

- **Use `Node`** for syntactic inspection and code transformations: editing, adding, removing, or renaming code, inspecting modifiers or JSDoc comments, reading explicit type annotations (`getTypeNode()`, `getReturnTypeNode()`), and traversing the AST (`forEachDescendant`, `getDescendantsOfKind`).
- **Use `Symbol`** for binding, identity, and cross-file declaration lookup: resolving imports and re-exports (`getAliasedSymbol()`), gathering all declarations of a merged interface or overloaded function (`getDeclarations()`), checking whether two references point to the same entity, or inspecting module exports (`getExports()`). For IDE-style reference and definition queries, see [Finding References](finding-references).
- **Use `Type`** for semantic type analysis: inspecting inferred types, checking assignability (`type.isAssignableTo(otherType)`), inspecting resolved properties, call signatures, union or intersection members, and working with evaluated generics or utility types.

## Related Pages

- [TypeScript AST Viewer](../setup/ast-viewers) — interactively inspect the `Node`, `Symbol`, and `Type` of any TypeScript code.
- [Types](../details/types) — detailed reference for working with `Type` objects.
- [Type Checker](type-checker) — direct access to `TypeChecker` methods.
- [Finding References](finding-references) — find references and definitions across a project.
- [Underlying Compiler Nodes](compiler-nodes) — access the underlying TypeScript Compiler API `compilerNode` and `ts` export (`Symbol` and `Type` similarly expose `compilerSymbol` and `compilerType`).
