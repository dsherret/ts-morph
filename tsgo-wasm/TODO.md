# Remaining work

What is still open on the tsgo migration, in priority order. Items are marked
**compiler** when the fix belongs in `submodules/typescript-go` (and needs a
Wasm rebuild), **upstream** when it belongs in `microsoft/TypeScript` rather
than our fork, and **ts-morph** when it does not.

Finished work is not kept here. User-facing behaviour is documented in
[BREAKING-CHANGES.md](./BREAKING-CHANGES.md); historical measurements and
implementation analysis are in [MIGRATION-REPORT.md](./MIGRATION-REPORT.md).

Measured state on TypeScript `7.1.2`: `ts-morph` 4731 passing / 2 pending,
`common` 496 / 0, `bootstrap` 92 / 4, all verification gates
(`ensure-no-project-compile-errors`, `code-verification`,
`ensure-no-declaration-file-errors`) clean, all 14 end-to-end scripts in
[README.md](./README.md) passing, and the browser acceptance test passing.
`packages/common/dist/typescript.wasm` matches the submodule build.

---

## 1. Behaviour still diverging from 28.0.0

### 1.1 `typeof` in nested positions

**upstream.** `const t = [f]` prints `(typeof f)[]` where 28.0.0 printed
`((a: number) => number)[]`. TypeScript 7 widened
`shouldWriteTypeOfFunctionSymbol` deliberately (PR #4507) for declaration emit.
ts-morph clears the flag for the top-level case; the flag is all-or-nothing per
print, so nested occurrences cannot be reached from this side.

### 1.2 `SourceFile#fixUnusedIdentifiers()`

**upstream.** TypeScript 7 implements three code-fix providers
(`fixMissingImport`, `fixMissingTypeAnnotationOnExports`,
`fixClassIncorrectlyImplementsInterface`), and removing unused declarations is
not among them. Restoring `fixUnusedIdentifiers()` needs a new code-fix
provider in the compiler rather than an API route.

---

## 2. Performance

### 2.1 The ~2× Wasm execution floor

Checking in the Wasm reactor runs at a flat ~2× constant factor relative to
published 28.0.0 across single-file and multi-hundred-file workloads. That
constant factor comes from single-threaded Go execution in WebAssembly rather
than per-project scaling.

Levers already applied:

- `defaultInitialHeapSize` reserves **512 MiB** of linear memory before
  `_initialize()` (with step-down fallback on `RangeError`), avoiding V8
  `memory.grow` buffer detachments and GC pressure. `ProjectOptions#initialHeapSize`
  (on both `ts-morph` and `@ts-morph/bootstrap`) lets callers size it for very
  large or memory-constrained workloads; lightweight internal sessions
  (`TsConfigResolver`, `scratchApi`, `createWrappedNode`, `matchFiles`) pass `0`.
- `skipLibCheck: true` and explicit `lib` lists avoid checking `lib.dom.d.ts`
  (documented in [BREAKING-CHANGES.md](./BREAKING-CHANGES.md) §6).

Things measured and not worth retrying:

- **`GOWASM=satconv,signext`** — no measurable difference.
- **`wasm-opt -O3 --all-features`** — ~5% smaller binary, no speedup.
- **V8 tiering (`--no-liftoff`)** — same steady state as default Liftoff+TurboFan.
- **`GOGC` above 400** — within noise of 400.
- **Host crossings** — ~10 ms out of ~650 ms on a 300-file check.
- **Batching per-file checker calls across files** — within noise of per-file
  calls; time is in Go-side work rather than round-trip overhead.
- **`SingleThreaded: true`** — ~15% slower on first diagnostics due to
  `singleThreadedWorkGroup` running queued tasks in reverse order.
- **Native subprocess backend** — reaches ~3.9× faster first diagnostics and ~2×
  faster per-file checker queries, at the cost of per-platform native binaries
  instead of a single cross-runtime Wasm artifact.

### 2.2 Evaluated and deferred optimizations

- **Lazy AST encoding (deferred / low ROI).** JS node materialization in
  TypeScript `7.1.2` is lazy over the binary buffer (1.9 ms to walk `Node.ts` /
  26,833 nodes; 7.6 ms to walk 5,000 classes / 125,002 nodes). Go encode and
  transfer account for 23–34% of a large file's first touch, and lazy subtree
  fetching would add protocol complexity and hurt full-tree walks with extra
  round trips.
- **Flushed one-by-one removals (`reconfigurePrograms`).** Un-flushed
  create/delete loops open zero snapshots and stay flat across project sizes.
  When a caller flushes semantic queries after every single removal,
  `reconfigurePrograms` rebuilds the program per flush ($O(N)$ per flush).
- **Post-lease `Program#getSourceFile` transfer.** When a leased source file is
  first attached to a program, `Program#getSourceFile` transfers the AST buffer
  even if the client already holds a leased tree with the same content hash,
  because the TypeScript `7.1.2` API does not expose a lightweight
  `getSourceFileIdentity` hash check.
- **Layered `processedFiles` maps.** Cloning those maps is ~20% of a snapshot
  update, while touching every reader in the compiler; snapshots are opened per
  semantic flush rather than per edit, so this remains deferred.

---

## 3. Fork maintenance and minor cleanups

- **Fork patches to upstream.** `submodules/typescript-go` runs branch
  `ts-morph-v7.1.2` on top of TypeScript `v7.1.2`. Upstreamable bug fixes and
  additions in the fork include:
  - `tsc/internal/astnav/tokens.go`: `FindNextToken` binary search checking
    `node.End() <= previousToken.End()` (instead of `previousToken.Pos()`).
  - `tsc/internal/format/indent.go`: `ast.KindEnumDeclaration` in `getListByRange`.
  - `tsc/internal/printer/printer.go`: `emitEndOfFileNode` for annotated
    `EndOfFile` tokens.
  - `tsc/internal/api/session.go`: non-type-reference guard in
    `handleGetTypeArguments`, and `findLeasedSourceFileInProgram` fallback when
    `ExternalModuleIndicatorOptions` differ between standalone lease and program
    parse.
  - `tsc/internal/project/`: `CloneSnapshotWithAutoImportsForProject` scoping
    auto-import cloning to the requesting project without creating a shadowing
    inferred project.
  - `tools/scripts/tsc/ast.json` & `generate-options.ts`: `JSDocSignature.type`
    (`JSDocReturnTag`), `TupleTypeNode.elements`, `JSDocTemplateTag.constraint`,
    `NoSubstitutionTemplateLiteral` interface shape, and keeping
    `esModuleInterop`/`alwaysStrict`/`allowSyntheticDefaultImports` on
    `CompilerOptions`.
  - `tsc/internal/api/session_ls.go` & `proto.go`: language-service,
    indentation, `readDirectory`, and checker API routes.
- **Fork JS `astnav` baseline divergence.** `RemoteNodeBase#pos` intentionally
  reports a `JSDoc` node's `/**` start rather than its full start including
  leading trivia (matching classic TypeScript and ts-morph's JSDoc spans). The
  upstream `packages/typescript/test/async/astnav.test.ts` test compares against
  Go's raw trivia-including `JSDoc.Pos()` baseline and reflects that intentional
  difference on JSDoc positions.
- **`@ts-morph/bootstrap` `SourceFileOptions#scriptKind`.** Marked `@deprecated`
  as a no-op because the compiler derives script kind from the file extension;
  can be removed in a future breaking cleanup.

---

## 4. A standing caution

Treat any claim in [BREAKING-CHANGES.md](./BREAKING-CHANGES.md) that has not
been re-run as a hypothesis, and verify against a genuinely deferred type,
merged declaration, or isolated fixture rather than one that collapses before
the query runs.
