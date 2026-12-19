import { FileUtils } from "../fileSystem";
import { ts } from "../typescript";
import { SettingsContainer } from "./SettingsContainer";

/**
 * Holds the compiler options.
 */
export class CompilerOptionsContainer extends SettingsContainer<ts.CompilerOptions> {
  constructor(defaultSettings: ts.CompilerOptions = {}) {
    super(getSettingsWithPathsBasePath(defaultSettings, {}));
  }

  /**
   * Sets one or all of the compiler options.
   *
   * WARNING: Setting the compiler options will cause a complete reparse of all the source files.
   * @param settings - Compiler options to set.
   */
  set(settings: Partial<ts.CompilerOptions>) {
    super.set(getSettingsWithPathsBasePath(settings, this._settings));
  }

  /**
   * Gets the encoding from the compiler options or returns utf-8.
   */
  getEncoding() {
    // tsgo dropped the `charset` compiler option, which used to supply this.
    return "utf-8";
  }
}

function getSettingsWithPathsBasePath(
  settings: Partial<ts.CompilerOptions>,
  currentSettings: ts.CompilerOptions,
): Partial<ts.CompilerOptions> {
  const configFilePath = "configFilePath" in settings ? settings.configFilePath : currentSettings.configFilePath;
  const hasAbsoluteConfigFilePath = typeof configFilePath === "string" && FileUtils.pathIsAbsolute(configFilePath);

  // keep pathsBasePath aligned with an absolute tsconfig directory when paths are set programmatically
  if ("paths" in settings && !("pathsBasePath" in settings)) {
    if (settings.paths != null && hasAbsoluteConfigFilePath)
      return { ...settings, pathsBasePath: FileUtils.getDirPath(configFilePath) };
    if (currentSettings.pathsBasePath != null)
      return { ...settings, pathsBasePath: undefined };
    return settings;
  }

  if ("configFilePath" in settings && !("pathsBasePath" in settings) && currentSettings.paths != null && currentSettings.pathsBasePath == null) {
    if (hasAbsoluteConfigFilePath)
      return { ...settings, pathsBasePath: FileUtils.getDirPath(configFilePath) };
  }

  return settings;
}
