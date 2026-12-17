/**
 * Custom module resolution.
 *
 * The compiler asks the host where a specifier points before resolving it
 * itself, and believes the answer. That is how a project can resolve by rules
 * the compiler does not implement — Deno's, an import map's, a monorepo's.
 */
import type * as ts from "./ts";

export interface ResolvedModuleName {
  resolvedFileName: string;
  isExternalLibraryImport?: boolean;
}

export type ModuleNameResolver = (request: {
  moduleName: string;
  containingFile: string;
  resolutionMode: number;
}) => { resolved: ResolvedModuleName | null } | { moduleName: string } | undefined;

/** What a host is told about a specifier it is asked to resolve. */
export interface ModuleResolutionRequest {
  /** The specifier as written, e.g. `./mod.ts` or `lodash`. */
  moduleName: string;
  /** The file the specifier was written in. */
  containingFile: string;
  /**
   * How the containing file imports, when the compiler has an opinion.
   */
  resolutionMode: ts.ModuleKind | undefined;
}

/**
 * How a host answers.
 *
 * Returning nothing declines the question and leaves the specifier to the
 * compiler, so a host that only handles some specifiers says nothing about the
 * rest.
 */
export type ModuleResolutionAnswer =
  /** Resolve to this file. */
  | { resolvedFileName: string }
  /** Resolve to nothing, and do not let the compiler try. */
  | { resolvedFileName: null }
  /** Resolve this specifier instead, using the compiler's own rules. */
  | { moduleName: string }
  | undefined;

/** Resolves module specifiers in place of the compiler. */
export interface ResolutionHost {
  resolveModuleName?(request: ModuleResolutionRequest): ModuleResolutionAnswer;
}

/**
 * Creates a resolution host for a project.
 */
export type ResolutionHostFactory = (getCompilerOptions: () => ts.CompilerOptions) => ResolutionHost;

/**
 * Ready-made resolution hosts.
 */
export const ResolutionHosts = {
  deno: (): ResolutionHost => ({
    resolveModuleName: ({ moduleName }) => {
      if (!moduleName.toLowerCase().endsWith(".ts"))
        return undefined;
      const stripped = moduleName.slice(0, -".ts".length);
      return stripped === "" ? undefined : { moduleName: stripped };
    },
  }),
} satisfies Record<string, ResolutionHostFactory>;

/**
 * Adapts a {@link ResolutionHost} to the resolver the registry takes.
 */
export function toModuleNameResolver(host: ResolutionHost | undefined): ModuleNameResolver | undefined {
  const resolve = host?.resolveModuleName;
  if (resolve == null)
    return undefined;

  return request => {
    const answer = resolve.call(host, {
      moduleName: request.moduleName,
      containingFile: request.containingFile,
      resolutionMode: request.resolutionMode === 0 ? undefined : request.resolutionMode as ts.ModuleKind,
    });
    if (answer == null)
      return undefined;
    if ("moduleName" in answer)
      return { moduleName: answer.moduleName };
    return { resolved: answer.resolvedFileName == null ? null : { resolvedFileName: answer.resolvedFileName } };
  };
}
