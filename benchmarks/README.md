# Benchmarks

Build all workspace packages before running benchmarks so `@ts-morph/common`, `@ts-morph/bootstrap`, and `ts-morph` point at the latest `dist/` bundles:

```bash
deno task build
```

## Throughput Benchmarks (`Deno.bench`)

Run all benchmark suites:

```bash
deno task bench
```

Filter to a specific file or group:

```bash
deno bench -A benchmarks/navigation.bench.ts
deno bench -A --filter "getDescendants" benchmarks/
```

## Allocation & Latency Benchmarks

Measures heap bytes allocated per operation alongside execution time using V8 heap statistics in an enlarged young-generation semi-space:

```bash
deno task bench:alloc
```

Save and compare two runs (for example, before and after a change):

```bash
deno task bench:alloc -- --json > before.json
# apply changes and run `deno task build`
deno task bench:alloc -- --json > after.json
deno task bench:alloc -- --compare before.json after.json
```
