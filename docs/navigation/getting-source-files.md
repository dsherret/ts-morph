---
title: Getting Source Files
---

## Getting Source Files

After source files are added, you will need to get them in order to navigate or make changes.

### All

Get all the source files:

```ts
const sourceFiles = project.getSourceFiles();
```

Or filter by glob:

```ts
// single
const testSourceFiles = project.getSourceFiles("src/test/**/*.ts");
// or multiple
const nonTestSourceFiles = project.getSourceFiles([
  "src/**/*.ts",
  "!src/test/**/*.ts",
]);
```

Note that the path resolution and matching is done relative to the current working directory.

For example, if you load a project from another directory...

```ts
const project = new Project({
  tsConfigFilePath: `/someDirectory/notCurrent/tsconfig.json`,
});
```

...to match a file from that directory you need to specify a glob that matches based on the current working directory or absolute path...

```ts
const sourceFile = project.getSourceFiles(`/someDirectory/notCurrent/**/config/index.ts`);
```

### By file path

Will return the first source file that matches the end of the provided file path:

```ts
const personFile = project.getSourceFile("Models/Person.ts");
```

### By condition

Will return the first source file that matches the provided condition:

```ts
const fileWithFiveClasses = project.getSourceFile(f => f.getClasses().length === 5);
```

### By module specifier

Resolves a module specifier using the project's TypeScript module resolution settings without adding the resolved file to the project's source files:

```ts
const expressFile = project.resolveModuleSpecifier("express"); // returns: SourceFile | undefined
const bazFile = project.resolveModuleSpecifierOrThrow("./bar/baz", { containingFile: sourceFile });
```

You can also resolve directly from a `SourceFile` or `Directory`:

```ts
const siblingFile = sourceFile.resolveModuleSpecifier("./sibling");
const siblingFileOrThrow = sourceFile.resolveModuleSpecifierOrThrow("./sibling");
const dirFile = directory.resolveModuleSpecifier("./bar/baz");
```
