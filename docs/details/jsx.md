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

Access the opening and closing tags and tag name node:

```ts
const openingElement = jsxElement.getOpeningElement();
const closingElement = jsxElement.getClosingElement();
const tagName = openingElement.getTagNameNode().getText();

const selfClosingTagName = jsxSelfClosingElement.getTagNameNode().getText();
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

if (classNameAttr && Node.isJsxAttribute(classNameAttr)) {
  classNameAttr.setInitializer(`"updated"`);
  classNameAttr.remove();
}
```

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
```

Replace the entire body with `setBodyText`, `setBodyTextInline`, or `set`:

```ts
jsxElement.setBodyText("<p>Hello</p>");
jsxElement.setBodyTextInline("Hello");
jsxElement.set({
  name: "section",
  attributes: [{ name: "id", initializer: `"content"` }],
  children: [
    { kind: StructureKind.JsxSelfClosingElement, name: "Header" },
    { name: "p", bodyText: "Body text" },
  ],
});
```

### Fragments

`JsxFragment` supports the same child access, child insertion, body text, `set`, and `getStructure` methods as `JsxElement`:

```ts
const children = jsxFragment.getJsxChildren({ includeTriviaWhiteSpaces: false });
jsxFragment.addJsxChild({ kind: StructureKind.JsxSelfClosingElement, name: "Item" });
jsxFragment.insertJsxChildren(0, ["<span>First</span>"]);
jsxFragment.setBodyText("<p>Content</p>");
const fragmentStructure = jsxFragment.getStructure();
```

### Converting Between Elements and Self-Closing Elements

Convert a `JsxSelfClosingElement` to a `JsxElement` with `toJsxElement()`, or convert a `JsxElement` to a `JsxSelfClosingElement` with `toJsxSelfClosingElement()`. Both preserve the tag name, type arguments, and attributes, and forget the original node:

```ts
const element = jsxSelfClosingElement.toJsxElement();
element.addJsxChild("<span>Child</span>");

const selfClosing = element.toJsxSelfClosingElement();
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
  name: "div",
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
