import type { SpanMapFeature } from "../../enums/spanMapFeature";
import type { SpanMapFidelity } from "../../enums/spanMapFidelity";
import type { SpanMapKind } from "../../enums/spanMapKind";
import type { ReadonlyTextRange } from "./ast";
/** [virtualStart, virtualLength, originalStart, originalLength, kind, features?]. Segments must be ordered and disjoint in virtual space and within both texts. Verbatim segments must contain identical text. */
export type SpanMapSegmentTuple = [virtualStart: number, virtualLength: number, originalStart: number, originalLength: number, kind: SpanMapKind, features?: SpanMapFeature];
/** Mapping from a half-open virtual range to a half-open original range. Features controls language-service participation; diagnostics and exact edit mapping deliberately bypass it. */
export interface SpanMapSegment {
    readonly virtualStart: number;
    readonly virtualEnd: number;
    readonly originalStart: number;
    readonly originalEnd: number;
    readonly kind: SpanMapKind;
    readonly features?: SpanMapFeature | undefined;
}
/** Virtual projection of an original position and its mapping fidelity. */
export interface MappedPosition {
    readonly position: number;
    readonly fidelity: SpanMapFidelity;
}
/** Virtual projection of an original range and its mapping fidelity. */
export interface MappedRange {
    readonly range: ReadonlyTextRange;
    readonly fidelity: SpanMapFidelity;
}
