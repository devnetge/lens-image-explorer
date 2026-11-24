import type { ContainerImage } from "./image-model";

export type Severity = "error" | "warn" | "info" | "debug" | "unknown";
export type LogSource = Pick<ContainerImage, "id" | "podUID" | "podName" | "namespace" | "containerName" | "requestedImage" | "nodeName"> & {
  readonly hasPrevious?: boolean;
};
export interface LogEntry {
  readonly id: string;
  readonly source: LogSource;
  readonly timestamp: string;
  readonly time: number;
  readonly message: string;
  readonly severity: Severity;
  readonly severityEvidence: string;
  readonly truncated: boolean;
}
export const LOG_LIMITS = Object.freeze({ sources: 20, concurrent: 3, tail: 400, sourceBytes: 128 * 1024,
  entries: 3000, retainedBytes: 4 * 1024 * 1024, messageChars: 16 * 1024, page: 100, requestMs: 15000, longRequestMs: 60000, refreshMs: 10000 });
const levels: Record<string, Severity> = { trace: "debug", debug: "debug", info: "info", warning: "warn", warn: "warn", error: "error", fatal: "error", critical: "error", panic: "error" };
function parseJsonObject(message: string): Record<string, unknown> | null {
  if (!message.trimStart().startsWith("{")) return null;
  try {
    const parsed = JSON.parse(message);
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return null; }
}
const parsedJsonCache = new WeakMap<LogEntry, Record<string, unknown> | null>();
function parsedJson(entry: LogEntry): Record<string, unknown> | null {
  if (parsedJsonCache.has(entry)) return parsedJsonCache.get(entry)!;
  const parsed = parseJsonObject(entry.message);
  parsedJsonCache.set(entry, parsed);
  return parsed;
}
export function severityOf(message: string): { severity: Severity; severityEvidence: string } {
  const json = parseJsonObject(message);
  if (json) for (const field of ["level", "severity", "log.level"]) {
    if (typeof json[field] === "string" && levels[json[field].toLowerCase()]) return { severity: levels[json[field].toLowerCase()], severityEvidence: `JSON ${field} field` };
  }
  const prefix = /^(?:\d{4}-\d\d-\d\d[ T][\d:.]+\s+)?(?:\[)?(TRACE|DEBUG|INFO|WARN|WARNING|ERROR|FATAL|CRITICAL)(?:\]|:|\s)/i.exec(message);
  return prefix ? { severity: levels[prefix[1].toLowerCase()], severityEvidence: "Leading level token" }
    : { severity: "unknown", severityEvidence: "No recognized level field or prefix" };
}

/** Kubernetes --timestamps emits one timestamp per physical line; do not guess multiline grouping. */
export function parseLogs(output: string, source: LogSource): LogEntry[] {
  const entries: LogEntry[] = [];
  let start = 0;
  let lineNumber = 0;
  while (start < output.length && entries.length < LOG_LIMITS.tail) {
    const end = output.indexOf("\n", start);
    const stop = end < 0 ? output.length : end;
    const length = stop - start;
    const raw = output.slice(start, Math.min(stop, start + LOG_LIMITS.messageChars + 64)).replace(/\r$/, "");
    start = end < 0 ? output.length : end + 1;
    const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)) (.*)$/s.exec(raw);
    const parsedTime = match ? Date.parse(match[1]) : NaN;
    const timestamp = match && Number.isFinite(parsedTime) ? match[1] : "";
    const message = (timestamp ? match![2] : raw).slice(0, LOG_LIMITS.messageChars);
    entries.push({ id: `${source.id}:${lineNumber++}`, source, timestamp, time: timestamp ? parsedTime : 0,
      message, truncated: length > raw.length || message.length < (timestamp ? match![2] : raw).length, ...severityOf(message) });
  }
  return entries;
}
export interface LogFilter { text: string; namespace: string; pod: string; container: string; image: string; severity: string; from: number; to: number }
export const emptyLogFilter = (): LogFilter => ({ text: "", namespace: "", pod: "", container: "", image: "", severity: "", from: 0, to: 0 });
function unquote(value: string): string {
  return value.length >= 2 && value.startsWith('"') && value.endsWith('"') ? value.slice(1, -1) : value;
}
function tokenizeQuery(rawQuery: string): { negated: boolean; term: string }[] {
  const parts = rawQuery.trim().match(/-?[^\s"]*"[^"]*"|-?\S+/g) ?? [];
  const tokens: { negated: boolean; term: string }[] = [];
  for (const part of parts) {
    const negated = part.length > 1 && part.startsWith("-");
    const term = unquote(negated ? part.slice(1) : part);
    if (term) tokens.push({ negated, term });
  }
  return tokens;
}
function containsText(entry: LogEntry, needle: string): boolean {
  return [entry.message, entry.source.namespace, entry.source.podName, entry.source.containerName, entry.source.requestedImage]
    .some(value => value.toLowerCase().includes(needle));
}
function matchesTerm(entry: LogEntry, term: string): boolean {
  const fieldMatch = /^([A-Za-z_][\w.]*):(?!\/\/)(.+)$/.exec(term);
  if (fieldMatch) {
    const key = fieldMatch[1];
    const value = unquote(fieldMatch[2]);
    const json = parsedJson(entry);
    if (json && Object.hasOwn(json, key)) return String(json[key]).toLowerCase().includes(value.toLowerCase());
    if (value !== fieldMatch[2]) return containsText(entry, `${key}:${value}`.toLowerCase());
  }
  return containsText(entry, term.toLowerCase());
}
export function matchesLog(entry: LogEntry, filter: LogFilter): boolean {
  if (filter.namespace && entry.source.namespace !== filter.namespace || filter.pod && entry.source.podName !== filter.pod
    || filter.container && entry.source.containerName !== filter.container || filter.image && entry.source.requestedImage !== filter.image
    || filter.severity && entry.severity !== filter.severity || filter.from && entry.time < filter.from || filter.to && entry.time > filter.to) return false;
  const tokens = tokenizeQuery(filter.text);
  for (const { negated, term } of tokens) {
    const matched = matchesTerm(entry, term);
    if (negated ? matched : !matched) return false;
  }
  return true;
}
export function sortLogs(entries: LogEntry[]): LogEntry[] {
  return entries.sort((a, b) => a.time - b.time || a.timestamp.localeCompare(b.timestamp) || a.source.id.localeCompare(b.source.id) || Number(a.id.slice(a.id.lastIndexOf(":") + 1)) - Number(b.id.slice(b.id.lastIndexOf(":") + 1)));
}
