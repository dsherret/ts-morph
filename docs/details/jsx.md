---
title: JSX / TSX
---

## JSX / TSX

JSX expressions in `.jsx` and `.tsx` files are represented by `JsxElement`, `JsxSelfClosingElement`, and `JsxFragment` nodes:

```tsx
const view = (
  <div className="container">
    <Header title="Hello" />
    <>
      <span>{message}</span>
    </>
  </div>
);
```

### Getting JSX Nodes

Query JSX nodes using `getDescendantsOfKind` or `getFirstDescendantByKind`:

```ts
const jsxElements = sourceFile.getDescendantsOfKind(SyntaxKind.JsxElement);
const selfClosingElements = sourceFile.getDescendantsOfKind(SyntaxKind.JsxSelfClosingElement);
const fragments = sourceFile.getDescendantsOfKind(SyntaxKind.JsxFragment);
```

### Opening, Closing, and Tag Names

Access or update the tag name directly with `getTagName()` and `setTagName()`, or inspect the opening and closing elements:

```ts
const openingElement = jsxElement.getOpeningElement();
const closingElement = jsxElement.getClosingElement();
const tagName = jsxElement.getTagName();
jsxElement.setTagName("section"); // updates both opening and closing tags

const selfClosingTagName = jsxSelfClosingElement.getTagName();
jsxSelfClosingElement.setTagName("CustomHeader");
```

### Attributes

Read and manipulate attributes on `JsxOpeningElement` and `JsxSelfClosingElement`:

```ts
const opening = jsxElement.getOpeningElement();
const attributes = opening.getAttributes();
const classNameAttr = opening.getAttribute("className");

opening.addAttribute({ name: "id", initializer: `"main"` });
opening.addAttribute({ kind: StructureKind.JsxSpreadAttribute, expression: "props" });
opening.insertAttributes(0, [{ name: "data-active" }]);
opening.addAttribute({ name: "align", initializer: `"center"` }, { useNewLines: true });

if (classNameAttr && Node.isJsxAttribute(classNameAttr)) {
  const name = classNameAttr.getName();
  if (classNameAttr.hasInitializer())
    classNameAttr.setInitializer(`"updated"`);
  classNameAttr.remove();
}
```

New attributes match the element's existing single-line or multi-line attribute layout by default, and can be overridden with `{ useNewLines: true | false }`.

For namespaced names (`xmlns:xlink`, `svg:path`), `JsxNamespacedName` provides `getNamespace()`, `setNamespace()`, `getName()`, and `setName()`.

### Children

Both `JsxElement` and `JsxFragment` provide `getJsxChildren` for accessing children. By default all compiler children are returned, including formatting-only whitespace `JsxText` nodes. Pass `{ includeTriviaWhiteSpaces: false }` to exclude trivia-only whitespace nodes:

```ts
const allChildren = jsxElement.getJsxChildren();
const meaningfulChildren = jsxElement.getJsxChildren({ includeTriviaWhiteSpaces: false });
```

Add or insert children using `addJsxChild`, `addJsxChildren`, `insertJsxChild`, and `insertJsxChildren`. Indices refer to positions among non-trivia-whitespace children (`getJsxChildren({ includeTriviaWhiteSpaces: false })`):

```ts
jsxElement.addJsxChild({
  kind: StructureKind.JsxSelfClosingElement,
  name: "Footer",
});

jsxElement.insertJsxChild(0, {
  name: "h1",
  bodyText: "Welcome",
});

jsxElement.addJsxChildren([
  "{items.map(item => <li key={item.id}>{item.name}</li>)}",
  { kind: StructureKind.JsxFragment, children: [{ kind: StructureKind.JsxSelfClosingElement, name: "hr" }] },
]);
```

Formatting defaults to multi-line for empty or multi-line containers and inline for single-line containers. Override this with `{ useNewLines: true | false }`:

```ts
jsxElement.addJsxChild("<span>inline</span>", { useNewLines: false });
jsxElement.removeJsxChild(0);
```

Read or replace the entire body with `getBodyText`, `setBodyText`, `setBodyTextInline`, or `set` (including `typeArguments`):

```ts
const bodyText = jsxElement.getBodyText();
jsxElement.setBodyText("<p>Hello</p>");
jsxElement.setBodyTextInline("Hello");
jsxElement.set({
  name: "Select",
  typeArguments: ["string"],
  attributes: [{ name: "id", initializer: `"content"` }],
  children: [
    { kind: StructureKind.JsxSelfClosingElement, name: "Header" },
    { name: "p", bodyText: "Body text" },
  ],
});
```

### JSX Text and Expressions

Update `JsxText` content with `setLiteralValue` while preserving surrounding newline indentation, and manipulate `JsxExpression` nodes with `setExpression`, `removeExpression`, `isSpread`, and `setIsSpread`:

```ts
const jsxText = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxText);
jsxText.setLiteralValue("Updated text");

const jsxExpression = sourceFile.getFirstDescendantByKindOrThrow(SyntaxKind.JsxExpression);
jsxExpression.setExpression("items");
jsxExpression.setIsSpread(true);
const spread = jsxExpression.isSpread();
jsxExpression.removeExpression();
```

### Fragments

`JsxFragment` supports the same child access, child insertion and removal, body text, `set`, and `getStructure` methods as `JsxElement`:

```ts
const children = jsxFragment.getJsxChildren({ includeTriviaWhiteSpaces: false });
jsxFragment.addJsxChild({ kind: StructureKind.JsxSelfClosingElement, name: "Item" });
jsxFragment.insertJsxChildren(0, ["<span>First</span>"]);
jsxFragment.removeJsxChild(0);
const fragmentBody = jsxFragment.getBodyText();
jsxFragment.setBodyText("<p>Content</p>");
const fragmentStructure = jsxFragment.getStructure();
```

### Converting Between Elements, Self-Closing Elements, and Fragments

Convert between `JsxSelfClosingElement`, `JsxElement`, and `JsxFragment` using `toJsxElement()`, `toJsxSelfClosingElement()`, and `toJsxFragment()`. Each conversion returns the new node and forgets the original node:

```ts
const element = jsxSelfClosingElement.toJsxElement();
element.addJsxChild("<span>Child</span>");

const fragment = element.toJsxFragment();
const wrapped = fragment.toJsxElement("section");
const selfClosing = wrapped.toJsxSelfClosingElement();
```

### Removing JSX Nodes

All `JsxChild` node kinds (`JsxElement`, `JsxSelfClosingElement`, `JsxFragment`, `JsxExpression`, and `JsxText`) support `.remove()`:

```ts
for (const child of jsxElement.getJsxChildren({ includeTriviaWhiteSpaces: false }))
  child.remove();
```

Calling `.remove()` on a `JsxExpression` inside a `JsxAttribute` (such as `prop={value}`) removes the attribute's initializer (leaving `prop`).

### Generating JSX with `printStructure`

Generate JSX/TSX strings from structures with `printStructure` and pass them into source files, functions, or variables:

```ts
import { printStructure, StructureKind } from "ts-morph";

const jsxCode = printStructure({
  kind: StructureKind.JsxElement,
  name: "Card",
  typeArguments: ["string"],
  attributes: [{ name: "className", initializer: `"card"` }],
  children: [
    {
      name: "h2",
      children: ["{title}"],
    },
    {
      kind: StructureKind.JsxSelfClosingElement,
      name: "Divider",
    },
    {
      kind: StructureKind.JsxFragment,
      children: [
        { name: "p", bodyText: "Details" },
      ],
    },
  ],
});

sourceFile.addFunction({
  isExported: true,
  name: "Card",
  parameters: [{ name: "{ title }", type: "{ title: string }" }],
  statements: writer => {
    writer.write("return (").newLine();
    writer.indent(() => writer.writeLine(jsxCode));
    writer.write(");");
  },
});
```
