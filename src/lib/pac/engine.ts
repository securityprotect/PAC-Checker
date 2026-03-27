import vm from "node:vm";
import { instrumentPacScript } from "@/lib/pac/instrument";
import { makePacHelpers } from "@/lib/pac/helpers";
import type {
  PacEvaluationInput,
  PacEvaluationResult,
  ProxyChainResult,
  TraceEntry,
  ValidationResult,
} from "@/lib/pac/types";

const PAC_TIMEOUT_MS = 100;

function deriveHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function normalizeResult(raw: string): ProxyChainResult {
  const normalized = raw
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);

  return {
    raw,
    primary: normalized[0] ?? "DIRECT",
    fallbackChain: normalized.slice(1),
    normalized,
  };
}

export function validatePacScript(pacScript: string): ValidationResult {
  const warnings: string[] = [];
  const errors: string[] = [];

  if (!pacScript.includes("function FindProxyForURL")) {
    errors.push("PAC script must define function FindProxyForURL(url, host).");
  }

  if (!/\breturn\b/.test(pacScript)) {
    warnings.push("PAC script does not contain an explicit return statement.");
  }

  if (!/\bDIRECT\b|\bPROXY\b|\bSOCKS\b/i.test(pacScript)) {
    warnings.push("PAC script may not return a standard proxy directive like DIRECT, PROXY, or SOCKS.");
  }

  if (/\bwhile\s*\(\s*true\s*\)/.test(pacScript) || /\bfor\s*\(\s*;\s*;\s*\)/.test(pacScript)) {
    warnings.push("Potential infinite loop detected.");
  }

  if (
    /shExpMatch\s*\(\s*host\s*,\s*["'](?:\d{1,3}\.){3}\d{1,3}["']\s*\)/.test(pacScript) ||
    /host\s*===\s*["'](?:\d{1,3}\.){3}\d{1,3}["']/.test(pacScript) ||
    /["'](?:\d{1,3}\.){3}\d{1,3}["']\s*===\s*host/.test(pacScript)
  ) {
    warnings.push(
      "You are comparing host to an IP address. Host is usually a domain name, so you may want dnsResolve(host) instead.",
    );
  }

  try {
    instrumentPacScript(pacScript);
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "PAC script contains invalid syntax.");
  }

  return { warnings, errors };
}

function explainTrace(trace: TraceEntry[], result: ProxyChainResult | null) {
  const matched = trace.find((entry) => entry.kind === "condition" && entry.matched);
  if (!matched || !result) {
    return "No conditional branch matched before the PAC returned its final directive.";
  }

  return `Matched ${matched.label} on line ${matched.line}, so the PAC resolved to ${result.primary}${result.fallbackChain.length ? ` with fallbacks ${result.fallbackChain.join(", ")}` : ""}.`;
}

function suggestOptimizations(pacScript: string, trace: TraceEntry[]) {
  const suggestions = [
    "Place the highest-frequency matches earlier in FindProxyForURL to reduce average evaluation time.",
  ];

  if (pacScript.includes("dnsResolve(")) {
    suggestions.push("Cache deterministic DNS lookups or group related hosts before calling dnsResolve repeatedly.");
  }

  if (trace.filter((entry) => entry.kind === "condition").length > 4) {
    suggestions.push("Consider extracting repeated host patterns into helper checks to improve readability.");
  }

  if (!pacScript.includes("DIRECT")) {
    suggestions.push("Add an explicit DIRECT fallback so unmatched traffic has a predictable outcome.");
  }

  return suggestions;
}

export function evaluatePac(input: PacEvaluationInput): PacEvaluationResult {
  const host = input.host || deriveHost(input.url);
  const clientIp = input.clientIp || "127.0.0.1";
  const dnsMap = input.dnsMap || {};
  const trace: TraceEntry[] = [];
  const logs: string[] = [];

  const logHelper = (label: string, value: unknown, line = 0) => {
    trace.push({
      kind: "helper",
      line,
      label,
      value,
    });
    logs.push(`${label} => ${String(value)}`);
  };

  const helpers = makePacHelpers({ clientIp, dnsMap, log: logHelper });
  const instrumented = instrumentPacScript(input.pacScript);
  const sandbox = {
    ...helpers,
    __pacTraceCondition(line: number, label: string, value: unknown) {
      trace.push({
        kind: "condition",
        line,
        label,
        value,
        matched: Boolean(value),
      });
      return value;
    },
    __pacTraceReturn(line: number, label: string, value: unknown) {
      trace.push({
        kind: "return",
        line,
        label,
        value,
      });
      return value;
    },
  };

  vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false },
  });

  const wrapped = `
    "use strict";
    ${instrumented}
    if (typeof FindProxyForURL !== "function") {
      throw new Error("FindProxyForURL is not defined");
    }
    FindProxyForURL(${JSON.stringify(input.url)}, ${JSON.stringify(host)});
  `;

  const startedAt = performance.now();

  try {
    const script = new vm.Script(wrapped, { filename: "pac-script.js" });
    const raw = script.runInContext(sandbox, { timeout: PAC_TIMEOUT_MS });
    const executionTimeMs = performance.now() - startedAt;

    if (typeof raw !== "string") {
      throw new Error("PAC must return a string such as DIRECT or PROXY host:port; DIRECT.");
    }

    const result = normalizeResult(raw);

    return {
      input: { url: input.url, host, clientIp, dnsMap },
      result,
      trace,
      logs,
      explanation: explainTrace(trace, result),
      optimizationSuggestions: suggestOptimizations(input.pacScript, trace),
      executionTimeMs,
      resolvedIp: dnsMap[host] ?? null,
    };
  } catch (error) {
    const executionTimeMs = performance.now() - startedAt;
    const message =
      error instanceof Error ? error.message : "PAC execution failed unexpectedly.";

    logs.push(message);

    return {
      input: { url: input.url, host, clientIp, dnsMap },
      result: null,
      trace,
      logs,
      explanation: "PAC execution failed before a decision was produced.",
      optimizationSuggestions: suggestOptimizations(input.pacScript, trace),
      executionTimeMs,
      error: message,
      resolvedIp: dnsMap[host] ?? null,
    };
  }
}
