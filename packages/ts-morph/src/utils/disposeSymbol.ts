// fall back to Symbol.for("Symbol.dispose") on older runtimes to match TypeScript's downleveled using helper
export const disposeSymbol: typeof Symbol.dispose = (Symbol as any).dispose ?? Symbol.for("Symbol.dispose");
