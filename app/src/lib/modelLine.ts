// The family and the version an id is of (spec 53.8), as the daemon reads
// them: the first run of numbers is the version, the rest is the family.

export interface ModelLine {
  family: string;
  version: number[];
}

/** "gpt-6.2-sol" is "gpt-sol" at [6, 2]; `null` without a version. */
export function modelLine(id: string): ModelLine | null {
  const parts = id.split("-");
  const isNumber = (part: string) => /^\d{1,3}(\.\d{1,3})*$/.test(part);
  const start = parts.findIndex(isNumber);
  if (start < 0) {
    return null;
  }
  const after = parts.slice(start).findIndex((part) => !isNumber(part));
  const end = after < 0 ? parts.length : start + after;
  return {
    family: parts.filter((part) => !/^[\d.]+$/.test(part)).join("-"),
    version: parts.slice(start, end).flatMap((part) => part.split(".").map(Number)),
  };
}

export function isLater(one: number[], other: number[]): boolean {
  const at = one.findIndex((number, index) => number !== (other[index] ?? 0));
  return at >= 0 && (one[at] ?? 0) > (other[at] ?? 0);
}
