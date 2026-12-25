import type { RootedDirectoryPath } from "../ast/index";
import type { CompilerOptions } from "./compilerOptions.generated";
import type { RawCompilerOptions } from "./proto.generated";
export declare function prepareCompilerOptions(options: RawCompilerOptions, currentDirectory: RootedDirectoryPath): CompilerOptions;
