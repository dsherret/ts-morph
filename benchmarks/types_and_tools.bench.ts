import { Project } from "ts-morph";
import { createMultiFileProject, createRichModuleText } from "./fixtures.ts";

const richText = createRichModuleText(6, 6, 40);
const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
const sf = project.createSourceFile("/src/types.ts", richText);

const largeConfigType = sf.getVariableDeclarationOrThrow("sampleConfig").getType();
const boxType = sf.getInterfaceOrThrow("GenericBox").getType();
const boxTypeParam = sf.getInterfaceOrThrow("GenericBox").getTypeParameters()[0].getType();
const nullablePropType = sf.getVariableDeclarationOrThrow("sampleBox").getType();
const itemsPropType = boxType.getPropertyOrThrow("items").getTypeAtLocation(sf);
const listPropType = boxType.getPropertyOrThrow("list").getTypeAtLocation(sf);
const eventType = sf.getVariableDeclarationOrThrow("sampleEvent").getType();
const statusType = sf.getVariableDeclarationOrThrow("sampleStatus").getType();
const fileSymbol = sf.getSymbolOrThrow();
const configSymbol = largeConfigType.getSymbolOrThrow();

const multiProject = createMultiFileProject(30);
const sharedFile = multiProject.getSourceFileOrThrow("/src/shared/types.ts");
const sharedFn = sharedFile.getFunctionOrThrow("formatShared");

Deno.bench({
  name: "Type#getProperty / getApparentProperty by name (40-prop interface x 200)",
  group: "types:property-lookup",
  fn() {
    let found = 0;
    for (let i = 0; i < 200; i++) {
      if (largeConfigType.getProperty("prop39") != null)
        found++;
      if (largeConfigType.getApparentProperty("prop20") != null)
        found++;
    }
    if (found === 0)
      throw new Error("expected properties");
  },
});

Deno.bench({
  name: "Type predicates (isNullable / isArray / isReadonlyArray / isEnum / getArrayElementType)",
  group: "types:predicates",
  fn() {
    let count = 0;
    for (let i = 0; i < 500; i++) {
      if (nullablePropType.isNullable())
        count++;
      if (listPropType.isArray() && listPropType.getArrayElementType() != null)
        count++;
      if (itemsPropType.isReadonlyArray())
        count++;
      if (statusType.isEnum())
        count++;
    }
    if (count === 0)
      throw new Error("expected matches");
  },
});

Deno.bench({
  name: "Type#getDiscriminantProperties (200x)",
  group: "types:discriminants",
  fn() {
    let count = 0;
    for (let i = 0; i < 200; i++)
      count += eventType.getDiscriminantProperties().length;
    if (count === 0)
      throw new Error("expected discriminant properties");
  },
});

Deno.bench({
  name: "TypeParameter#getConstraint / getDefault (500x)",
  group: "types:type-parameters",
  fn() {
    let count = 0;
    for (let i = 0; i < 500; i++) {
      if (boxTypeParam.getConstraint() != null)
        count++;
      if (boxTypeParam.getDefault() != null)
        count++;
    }
    if (count === 0)
      throw new Error("expected constraint and default");
  },
});

Deno.bench({
  name: "Symbol#getExports / getMembers / getDeclarations (200x)",
  group: "types:symbols",
  fn() {
    let count = 0;
    for (let i = 0; i < 200; i++) {
      count += fileSymbol.getExports().length;
      count += configSymbol.getMembers().length;
      count += configSymbol.getDeclarations().length;
    }
    if (count === 0)
      throw new Error("expected symbols");
  },
});

Deno.bench({
  name: "LanguageService findReferencesAsNodes across 30 files",
  group: "tools:language-service",
  fn() {
    const refs = sharedFn.findReferencesAsNodes();
    if (refs.length < 30)
      throw new Error(`expected >= 30 references, got ${refs.length}`);
  },
});

Deno.bench({
  name: "Project#getPreEmitDiagnostics across 30 files",
  group: "tools:diagnostics",
  fn() {
    const diagnostics = multiProject.getPreEmitDiagnostics();
    let msgLen = 0;
    for (let i = 0; i < diagnostics.length; i++)
      msgLen += String(diagnostics[i].getMessageText()).length;
    if (msgLen < 0)
      throw new Error("unreachable");
  },
});
