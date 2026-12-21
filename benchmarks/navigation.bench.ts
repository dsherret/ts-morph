import { Project, SyntaxKind, TreeOrder } from "ts-morph";
import { createCommentFreeText, createCommentHeavyText, createRichModuleText } from "./fixtures.ts";

const richText = createRichModuleText(8, 10, 30);
const commentHeavyText = createCommentHeavyText(80);
const commentFreeText = createCommentFreeText(80);

const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
const richFile = project.createSourceFile("/src/rich.ts", richText);
const commentHeavyFile = project.createSourceFile("/src/comments.ts", commentHeavyText);
const commentFreeFile = project.createSourceFile("/src/no-comments.ts", commentFreeText);

const deepReturnPos = richText.indexOf("return cfg.a");
const deepReturnNode = richFile.getDescendantAtPos(deepReturnPos)!;
const stringPos = richText.indexOf("service-3-task-4");
const service4 = richFile.getClassOrThrow("Service4");
const jsDocs = service4.getMethods().flatMap(m => m.getJsDocs());

Deno.bench({
  name: "SourceFile#getDescendants",
  group: "navigation:descendants",
  fn() {
    const projectLocal = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = projectLocal.createSourceFile("/src/rich.ts", richText);
    const descendants = sf.getDescendants();
    if (descendants.length === 0)
      throw new Error("expected descendants");
  },
});

Deno.bench({
  name: "SourceFile#getDescendantsOfKind(Identifier)",
  group: "navigation:descendants",
  fn() {
    const ids = richFile.getDescendantsOfKind(SyntaxKind.Identifier);
    if (ids.length === 0)
      throw new Error("expected identifiers");
  },
});

Deno.bench({
  name: "SourceFile#getFirstDescendantByKind(ReturnStatement)",
  group: "navigation:descendants",
  fn() {
    const projectLocal = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = projectLocal.createSourceFile("/src/rich.ts", richText);
    const ret = sf.getFirstDescendantByKind(SyntaxKind.ReturnStatement);
    if (ret == null)
      throw new Error("expected return statement");
  },
});

Deno.bench({
  name: "SourceFile#forEachDescendant (pre-order)",
  group: "navigation:traversal",
  fn() {
    let count = 0;
    richFile.forEachDescendant(() => {
      count++;
    });
    if (count === 0)
      throw new Error("expected nodes");
  },
});

Deno.bench({
  name: "SourceFile#forEachDescendant (post-order)",
  group: "navigation:traversal",
  fn() {
    let count = 0;
    richFile.forEachDescendant(TreeOrder.Post, () => {
      count++;
    });
    if (count === 0)
      throw new Error("expected nodes");
  },
});

Deno.bench({
  name: "Node#getAncestors & getFirstAncestorByKind (500x)",
  group: "navigation:ancestors",
  fn() {
    let count = 0;
    for (let i = 0; i < 500; i++) {
      count += deepReturnNode.getAncestors().length;
      if (deepReturnNode.getFirstAncestorByKind(SyntaxKind.ClassDeclaration) != null)
        count++;
    }
    if (count === 0)
      throw new Error("expected ancestors");
  },
});

Deno.bench({
  name: "SourceFile#getDescendantAtPos & isInStringAtPos (200x)",
  group: "navigation:positions",
  fn() {
    let hits = 0;
    for (let i = 0; i < 200; i++) {
      if (richFile.getDescendantAtPos(deepReturnPos) != null)
        hits++;
      if (richFile.isInStringAtPos(stringPos))
        hits++;
    }
    if (hits === 0)
      throw new Error("expected hits");
  },
});

Deno.bench({
  name: "StatementedNode & ModuledNode targeted lookups (fresh file)",
  group: "navigation:lookups",
  fn() {
    const projectLocal = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
    const sf = projectLocal.createSourceFile("/src/rich.ts", richText);
    const cls = sf.getClassOrThrow("Service7");
    const fn = sf.getFunctionOrThrow("compute9");
    const imp = sf.getImportDeclarationOrThrow("./module11");
    const method = cls.getMethodOrThrow("runTask9");
    const overloads = cls.getMethodOrThrow("format").getOverloads();
    if (fn == null || imp == null || method == null || overloads.length !== 2)
      throw new Error("unexpected lookup result");
  },
});

Deno.bench({
  name: "ClassDeclaration member & modifier checks",
  group: "navigation:members",
  fn() {
    let score = 0;
    const classes = richFile.getClasses();
    for (let i = 0; i < classes.length; i++) {
      const cls = classes[i];
      if (cls.isExported())
        score++;
      if (cls.isAmbient())
        score++;
      const methods = cls.getMethods();
      for (let j = 0; j < methods.length; j++) {
        if (methods[j].isAsync())
          score++;
        if (methods[j].isStatic())
          score++;
        if (methods[j].hasModifier(SyntaxKind.PrivateKeyword))
          score++;
      }
      score += cls.getProperties().length;
    }
    if (score === 0)
      throw new Error("expected non-zero score");
  },
});

Deno.bench({
  name: "JSDoc#getDescription / getInnerText / getTag",
  group: "navigation:jsdoc",
  fn() {
    let len = 0;
    for (let i = 0; i < jsDocs.length; i++) {
      len += jsDocs[i].getDescription().length;
      len += jsDocs[i].getInnerText().length;
      if (jsDocs[i].getTag("param") != null)
        len++;
    }
    if (len === 0)
      throw new Error("expected jsdoc text");
  },
});

Deno.bench({
  name: "SourceFile#getStatementsWithComments (comment-free & comment-heavy)",
  group: "navigation:comments",
  fn() {
    const a = commentFreeFile.getStatementsWithComments();
    const b = commentHeavyFile.getStatementsWithComments();
    if (a.length === 0 || b.length === 0)
      throw new Error("expected statements");
  },
});
