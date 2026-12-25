/**
 * Re-export of the tsgo adapter, which lives in @ts-morph/common.
 *
 * The scripts in this directory exercise the adapter end-to-end; the adapter
 * itself is part of the library, at packages/common/src/tsgo.
 */
export { createInProcessApi, type FileSystem, type InProcessApiOptions } from "@ts-morph/common";
export type { API } from "../submodules/typescript-go/packages/typescript/dist/api/sync/api.js";
