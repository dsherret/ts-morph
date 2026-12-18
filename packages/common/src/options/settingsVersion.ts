import type { SettingsContainer } from "./SettingsContainer";

const settingsVersions = new WeakMap<SettingsContainer<any>, number>();

export function getSettingsVersion(container: SettingsContainer<any>): number {
  return settingsVersions.get(container) ?? 0;
}

export function incrementSettingsVersion(container: SettingsContainer<any>): void {
  settingsVersions.set(container, (settingsVersions.get(container) ?? 0) + 1);
}
