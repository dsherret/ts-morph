import { ts } from "../typescript";
import { CharCodes } from "../utils/CharCodes";

const LOWER_S = "s".charCodeAt(0);
const LOWER_T = "t".charCodeAt(0);

/** Host for implementing custom module and/or type reference directive resolution. */
export interface ResolutionHost {
  resolveModuleNames?: ts.LanguageServiceHost["resolveModuleNames"];
  getResolvedModuleWithFailedLookupLocationsFromCache?: ts.LanguageServiceHost["getResolvedModuleWithFailedLookupLocationsFromCache"];
  resolveTypeReferenceDirectives?: ts.LanguageServiceHost["resolveTypeReferenceDirectives"];
}

/**
 * Factory used to create a resolution host.
 * @remarks The compiler options are retrieved via a function in order to get the project's current compiler options.
 */
export type ResolutionHostFactory = (moduleResolutionHost: ts.ModuleResolutionHost, getCompilerOptions: () => ts.CompilerOptions) => ResolutionHost;

const denoResolutionHostFactory: ResolutionHostFactory = (moduleResolutionHost, getCompilerOptions) => {
  return {
    resolveModuleNames: (moduleNames, containingFile) => {
      const compilerOptions = getCompilerOptions();
      const resolvedModules = new Array<ts.ResolvedModule | undefined>(moduleNames.length);

      for (let i = 0; i < moduleNames.length; i++) {
        const moduleName = removeTsExtension(moduleNames[i]);
        const result = ts.resolveModuleName(moduleName, containingFile, compilerOptions, moduleResolutionHost);
        resolvedModules[i] = result.resolvedModule;
      }

      return resolvedModules;
    },
  };
};

function removeTsExtension(moduleName: string) {
  const len = moduleName.length;
  if (
    len >= 3
    && moduleName.charCodeAt(len - 3) === CharCodes.DOT
    && (moduleName.charCodeAt(len - 2) | 32) === LOWER_T
    && (moduleName.charCodeAt(len - 1) | 32) === LOWER_S
  ) {
    return moduleName.slice(0, -3);
  }
  return moduleName;
}

/** Collection of reusable resolution hosts. */
export const ResolutionHosts = {
  deno: denoResolutionHostFactory,
};
