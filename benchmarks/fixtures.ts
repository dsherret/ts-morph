import { Project } from "ts-morph";

export function createRichModuleText(classCount = 8, methodsPerClass = 10, propCount = 30): string {
  const lines: string[] = [];

  for (let i = 0; i < 12; i++) {
    lines.push(
      `import { helper${i}A, helper${i}B as h${i}B, type Type${i} } from "./module${i}";`,
    );
  }
  lines.push("");

  // large interface for type property & member lookup benchmarks
  lines.push("/** Primary configuration interface with many fields. */");
  lines.push("export interface LargeConfig {");
  for (let i = 0; i < propCount; i++)
    lines.push(`  prop${i}: ${i % 3 === 0 ? "string" : i % 3 === 1 ? "number" : "boolean"};`);
  lines.push("}");
  lines.push("");

  lines.push("export type DiscriminatedEvent =");
  lines.push("  | { kind: \"created\"; id: number; payload: string }");
  lines.push("  | { kind: \"updated\"; id: number; changed: boolean }");
  lines.push("  | { kind: \"deleted\"; id: number; reason?: string };");
  lines.push("");

  lines.push("export interface GenericBox<T extends LargeConfig = LargeConfig> {");
  lines.push("  value: T;");
  lines.push("  nullable: T | undefined;");
  lines.push("  items: readonly T[];");
  lines.push("  list: T[];");
  lines.push("}");
  lines.push("");

  lines.push("export enum Status {");
  lines.push("  Pending = \"pending\",");
  lines.push("  Active = \"active\",");
  lines.push("  Closed = \"closed\",");
  lines.push("}");
  lines.push("");

  for (let c = 0; c < classCount; c++) {
    lines.push(`/**`);
    lines.push(` * Service ${c} handling domain operations.`);
    lines.push(` * @param name - The service identifier.`);
    lines.push(` * @returns A configured instance.`);
    lines.push(` */`);
    lines.push(`export class Service${c} {`);
    lines.push(`  readonly id: number = ${c};`);
    lines.push(`  private name: string = "service-${c}";`);
    lines.push(`  static instanceCount: number = ${c};`);
    lines.push("");
    lines.push(`  constructor(readonly label: string, private active: boolean = true) {}`);
    lines.push("");

    // overloaded method
    lines.push(`  format(value: string): string;`);
    lines.push(`  format(value: number): string;`);
    lines.push(`  format(value: string | number): string {`);
    lines.push(`    return String(value);`);
    lines.push(`  }`);
    lines.push("");

    for (let m = 0; m < methodsPerClass; m++) {
      lines.push(`  /**`);
      lines.push(`   * Runs task ${m} for service ${c}.`);
      lines.push(`   * @param input - Input value.`);
      lines.push(`   */`);
      lines.push(`  ${m % 2 === 0 ? "async " : ""}runTask${m}(input: string, count = ${m}): ${m % 2 === 0 ? "Promise<number>" : "number"} {`);
      lines.push(`    const text = \`service-${c}-task-${m}-\${input}\`;`);
      lines.push(`    const cfg = { a: count, b: text, c: ${m}, d: this.id };`);
      lines.push(`    if (count > 0) {`);
      lines.push(`      return cfg.a + cfg.c + cfg.d;`);
      lines.push(`    }`);
      lines.push(`    return 0;`);
      lines.push(`  }`);
    }
    lines.push("}");
    lines.push("");
  }

  for (let f = 0; f < 10; f++) {
    lines.push(`export function compute${f}(a: number, b: number): number {`);
    lines.push(`  const total = a + b + ${f};`);
    lines.push(`  return total * 2;`);
    lines.push("}");
  }

  lines.push("");
  lines.push("export const configObject = {");
  for (let i = 0; i < 30; i++)
    lines.push(`  key${i}: ${i},`);
  lines.push("};");
  lines.push("");
  lines.push("export const sampleBox: GenericBox<LargeConfig> | undefined = undefined;");
  lines.push("export const sampleEvent: DiscriminatedEvent = { kind: \"created\", id: 1, payload: \"ok\" };");
  lines.push("export const sampleStatus: Status = Status.Active;");
  lines.push("export const sampleConfig: LargeConfig = {} as LargeConfig;");
  lines.push("");

  return lines.join("\n");
}

export function createCommentHeavyText(statementCount = 80): string {
  const lines: string[] = [];
  for (let i = 0; i < statementCount; i++) {
    lines.push(`// leading comment for statement ${i}`);
    lines.push(`/* block comment ${i} */`);
    lines.push(`export const item${i} = ${i}; // trailing comment ${i}`);
  }
  return lines.join("\n") + "\n";
}

export function createCommentFreeText(statementCount = 80): string {
  const lines: string[] = [];
  for (let i = 0; i < statementCount; i++)
    lines.push(`export const item${i} = ${i};`);
  return lines.join("\n") + "\n";
}

export function createMultiFileProject(fileCount = 40): Project {
  const project = new Project({ useInMemoryFileSystem: true, skipAddingFilesFromTsConfig: true });
  project.createSourceFile(
    "/src/shared/types.ts",
    [
      "export interface SharedItem { id: number; name: string; active: boolean; }",
      "export function formatShared(item: SharedItem): string { return `${item.id}:${item.name}`; }",
    ].join("\n"),
  );

  for (let i = 0; i < fileCount; i++) {
    const dir = i % 4 === 0 ? "features/alpha" : i % 4 === 1 ? "features/beta" : i % 4 === 2 ? "utils" : "services";
    project.createSourceFile(
      `/src/${dir}/file${i}.ts`,
      [
        `import { formatShared, type SharedItem } from "../../shared/types";`,
        `export const item${i}: SharedItem = { id: ${i}, name: "item-${i}", active: true };`,
        `export function run${i}(): string { return formatShared(item${i}); }`,
      ].join("\n"),
    );
  }
  return project;
}
