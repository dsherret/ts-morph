import { CharCodes } from "../utils/CharCodes";
import { Runtime } from "./Runtime";

export type PathPatternMatcher = (path: string) => boolean;

export interface RuntimeWithCompiledPatternMatcher extends Runtime {
  createPathPatternMatcher(pattern: string): PathPatternMatcher;
}

const MATCHER_CACHE_MAX = 256;
// matches minimatch's MAX_LENGTH limit so oversized patterns fall through to minimatch validation
const MAX_SIMPLE_PATTERN_LENGTH = 65536;

const SEGMENT_GLOBSTAR = 0;
const SEGMENT_LITERAL = 1;
const SEGMENT_SUFFIX = 2;
const SEGMENT_WILDCARD = 3;

const CHAR_EXCLAMATION = 33; // !
const CHAR_OPEN_PAREN = 40; // (
const CHAR_CLOSE_PAREN = 41; // )
const CHAR_PLUS = 43; // +
const CHAR_QUESTION = 63; // ?
const CHAR_AT = 64; // @
const CHAR_OPEN_BRACKET = 91; // [
const CHAR_CLOSE_BRACKET = 93; // ]
const CHAR_OPEN_BRACE = 123; // {

interface PatternSegment {
  kind: number;
  text: string;
  allowDot: boolean;
}

interface CompiledSimplePattern {
  exact: string | undefined;
  segs: PatternSegment[];
  endsWithGlobstar: boolean;
  prefix: string;
  prefixEndSeg: number;
  requiredEnd: string;
  requiredMid: string;
}

export function getOrCreateCachedMatcher(
  cache: Map<string, PathPatternMatcher>,
  pattern: string,
  create: (pattern: string) => PathPatternMatcher,
): PathPatternMatcher {
  let matcher = cache.get(pattern);
  if (matcher != null)
    return matcher;

  matcher = create(pattern);
  if (cache.size >= MATCHER_CACHE_MAX) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined)
      cache.delete(oldestKey);
  }
  cache.set(pattern, matcher);
  return matcher;
}

export function compileSimpleGlobPattern(
  pattern: string,
  createFallback: () => PathPatternMatcher,
): PathPatternMatcher | undefined {
  const compiled = parseSimplePattern(pattern);
  if (compiled == null)
    return undefined;

  let fallback: PathPatternMatcher | undefined;
  return (path: string) => {
    const len = path.length;
    if (len <= 1 || path.charCodeAt(0) !== CharCodes.SLASH || path.charCodeAt(len - 1) === CharCodes.SLASH) {
      fallback ??= createFallback();
      return fallback(path);
    }
    if (path.indexOf("\\") !== -1 || path.indexOf("//") !== -1 || hasDotPathSegment(path)) {
      fallback ??= createFallback();
      return fallback(path);
    }

    if (compiled.exact !== undefined)
      return path === compiled.exact;

    if (compiled.requiredEnd.length > 0 && !path.endsWith(compiled.requiredEnd))
      return false;
    if (compiled.prefix.length > 1 && !path.startsWith(compiled.prefix))
      return false;
    if (compiled.requiredMid.length > 0 && path.indexOf(compiled.requiredMid, compiled.prefix.length - 1) === -1)
      return false;

    const segs = compiled.segs;
    const segCount = segs.length;
    let segIdx = compiled.prefixEndSeg;
    let pos = compiled.prefix.length;
    let starSegIdx = -1;
    let starNextPos = -1;

    while (pos <= len) {
      let slash = path.indexOf("/", pos);
      if (slash === -1)
        slash = len;

      if (segIdx < segCount && segs[segIdx].kind === SEGMENT_GLOBSTAR) {
        if (segIdx === segCount - 1) {
          // trailing ** must match at least one segment and no remaining segment may start with "."
          let scanPos = pos;
          while (scanPos <= len) {
            let nextSlash = path.indexOf("/", scanPos);
            if (nextSlash === -1)
              nextSlash = len;
            if (scanPos < nextSlash && path.charCodeAt(scanPos) === CharCodes.DOT)
              return false;
            scanPos = nextSlash + 1;
          }
          return true;
        }
        starSegIdx = segIdx++;
        starNextPos = pos;
        continue;
      }

      if (segIdx < segCount && matchSegment(segs[segIdx], path, pos, slash)) {
        segIdx++;
        pos = slash + 1;
      } else if (starSegIdx !== -1) {
        let gsSlash = path.indexOf("/", starNextPos);
        if (gsSlash === -1)
          gsSlash = len;
        if (starNextPos < gsSlash && path.charCodeAt(starNextPos) === CharCodes.DOT)
          return false;
        starNextPos = gsSlash + 1;
        pos = starNextPos;
        segIdx = starSegIdx + 1;
      } else {
        return false;
      }
    }

    // trailing ** cannot match zero segments when there is no trailing slash
    if (compiled.endsWithGlobstar)
      return false;

    return segIdx === segCount;
  };
}

function parseSimplePattern(pattern: string): CompiledSimplePattern | undefined {
  if (typeof pattern !== "string" || pattern.length <= 1 || pattern.length > MAX_SIMPLE_PATTERN_LENGTH)
    return undefined;
  if (pattern.charCodeAt(0) !== CharCodes.SLASH || pattern.charCodeAt(pattern.length - 1) === CharCodes.SLASH)
    return undefined;

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern.charCodeAt(i);
    // defer escapes, character classes, brace expansions, extglobs, and negation to minimatch
    if (
      ch === CharCodes.BACKSLASH
      || ch === CHAR_OPEN_BRACKET
      || ch === CHAR_CLOSE_BRACKET
      || ch === CHAR_OPEN_BRACE
      || ch === CharCodes.CLOSE_BRACE
      || ch === CHAR_OPEN_PAREN
      || ch === CHAR_CLOSE_PAREN
      || ch === CHAR_AT
      || ch === CHAR_PLUS
      || ch === CHAR_EXCLAMATION
    ) {
      return undefined;
    }
    if (ch === CharCodes.SLASH && i + 1 < pattern.length && pattern.charCodeAt(i + 1) === CharCodes.SLASH)
      return undefined;
  }

  const rawSegs = pattern.slice(1).split("/");
  const segs: PatternSegment[] = [];
  for (let i = 0; i < rawSegs.length; i++) {
    const seg = rawSegs[i];
    if (seg === "." || seg === "..")
      return undefined;
    if (seg === "**") {
      if (segs.length === 0 || segs[segs.length - 1].kind !== SEGMENT_GLOBSTAR)
        segs.push({ kind: SEGMENT_GLOBSTAR, text: "**", allowDot: false });
      continue;
    }
    if (seg.includes("**"))
      return undefined;

    const starIdx = seg.indexOf("*");
    const qIdx = seg.indexOf("?");
    if (starIdx === -1 && qIdx === -1)
      segs.push({ kind: SEGMENT_LITERAL, text: seg, allowDot: seg.charCodeAt(0) === CharCodes.DOT });
    else if (starIdx === 0 && qIdx === -1 && seg.indexOf("*", 1) === -1)
      segs.push({ kind: SEGMENT_SUFFIX, text: seg.slice(1), allowDot: false });
    else
      segs.push({ kind: SEGMENT_WILDCARD, text: seg, allowDot: seg.charCodeAt(0) === CharCodes.DOT });
  }

  let prefix = "/";
  let prefixEndSeg = 0;
  while (prefixEndSeg < segs.length && segs[prefixEndSeg].kind === SEGMENT_LITERAL) {
    prefix += segs[prefixEndSeg].text + "/";
    prefixEndSeg++;
  }

  if (prefixEndSeg === segs.length) {
    return {
      exact: pattern,
      segs,
      endsWithGlobstar: false,
      prefix: "",
      prefixEndSeg,
      requiredEnd: "",
      requiredMid: "",
    };
  }

  const endsWithGlobstar = segs.length > 0 && segs[segs.length - 1].kind === SEGMENT_GLOBSTAR;
  let requiredEnd = "";
  const lastSeg = segs[segs.length - 1];
  if (lastSeg.kind === SEGMENT_SUFFIX && lastSeg.text.length > 0)
    requiredEnd = lastSeg.text;
  else if (lastSeg.kind === SEGMENT_LITERAL)
    requiredEnd = "/" + lastSeg.text;

  let requiredMid = "";
  for (let i = prefixEndSeg; i < segs.length - 1; i++) {
    if (segs[i].kind === SEGMENT_LITERAL && segs[i].text.length > requiredMid.length)
      requiredMid = "/" + segs[i].text + "/";
  }

  return {
    exact: undefined,
    segs,
    endsWithGlobstar,
    prefix,
    prefixEndSeg,
    requiredEnd,
    requiredMid,
  };
}

function matchSegment(seg: PatternSegment, path: string, sStart: number, sEnd: number): boolean {
  const sLen = sEnd - sStart;
  if (seg.kind === SEGMENT_LITERAL) {
    const t = seg.text;
    if (sLen !== t.length)
      return false;
    for (let i = 0; i < sLen; i++) {
      if (path.charCodeAt(sStart + i) !== t.charCodeAt(i))
        return false;
    }
    return true;
  }
  if (seg.kind === SEGMENT_SUFFIX) {
    if (sLen > 0 && path.charCodeAt(sStart) === CharCodes.DOT)
      return false;
    const t = seg.text;
    const tLen = t.length;
    if (sLen < tLen)
      return false;
    const off = sEnd - tLen;
    for (let i = 0; i < tLen; i++) {
      if (path.charCodeAt(off + i) !== t.charCodeAt(i))
        return false;
    }
    return true;
  }
  return matchWildcardSegment(seg.text, path, sStart, sEnd, seg.allowDot);
}

function hasDotPathSegment(path: string): boolean {
  let idx = path.indexOf("/.");
  while (idx !== -1) {
    const after = idx + 2;
    if (after === path.length || path.charCodeAt(after) === CharCodes.SLASH)
      return true;
    if (path.charCodeAt(after) === CharCodes.DOT && (after + 1 === path.length || path.charCodeAt(after + 1) === CharCodes.SLASH))
      return true;
    idx = path.indexOf("/.", after);
  }
  return false;
}

function isSurrogatePairAt(str: string, index: number, end: number): boolean {
  if (index + 1 >= end)
    return false;
  const hi = str.charCodeAt(index);
  if (hi < 0xD800 || hi > 0xDBFF)
    return false;
  const lo = str.charCodeAt(index + 1);
  return lo >= 0xDC00 && lo <= 0xDFFF;
}

function matchWildcardSegment(pat: string, path: string, pStart: number, pEnd: number, allowDot: boolean): boolean {
  if (!allowDot && pStart < pEnd && path.charCodeAt(pStart) === CharCodes.DOT)
    return false;
  let pi = 0;
  let si = pStart;
  let starPi = -1;
  let starSi = -1;
  const pLen = pat.length;
  while (si < pEnd) {
    if (pi < pLen && pat.charCodeAt(pi) === CHAR_QUESTION) {
      pi++;
      si += isSurrogatePairAt(path, si, pEnd) ? 2 : 1;
    } else if (pi < pLen && pat.charCodeAt(pi) === path.charCodeAt(si)) {
      pi++;
      si++;
    } else if (pi < pLen && pat.charCodeAt(pi) === CharCodes.ASTERISK) {
      starPi = pi++;
      starSi = si;
    } else if (starPi !== -1) {
      pi = starPi + 1;
      starSi += isSurrogatePairAt(path, starSi, pEnd) ? 2 : 1;
      si = starSi;
    } else {
      return false;
    }
  }
  while (pi < pLen && pat.charCodeAt(pi) === CharCodes.ASTERISK)
    pi++;
  return pi === pLen;
}
