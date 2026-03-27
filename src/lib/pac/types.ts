export type PacEvaluationInput = {
  pacScript: string;
  url: string;
  host?: string;
  clientIp?: string;
  dnsMap?: Record<string, string>;
};

export type TraceEntry = {
  kind: "line" | "condition" | "return" | "helper";
  line: number;
  label: string;
  value?: unknown;
  matched?: boolean;
};

export type ProxyChainResult = {
  raw: string;
  primary: string;
  fallbackChain: string[];
  normalized: string[];
};

export type ValidationResult = {
  warnings: string[];
  errors: string[];
};

export type PacEvaluationResult = {
  input: Omit<PacEvaluationInput, "pacScript">;
  result: ProxyChainResult | null;
  trace: TraceEntry[];
  logs: string[];
  explanation: string;
  optimizationSuggestions: string[];
  executionTimeMs: number;
  error?: string;
  resolvedIp?: string | null;
};

export type EvaluatePacResponse = {
  validation: ValidationResult;
  evaluation: PacEvaluationResult;
};

export type ShareRecord = {
  id: string;
  shareUrl: string;
  payload: {
    pacScript: string;
    url: string;
    host?: string;
    clientIp?: string;
    bulkInput?: string;
    dnsMap?: string;
  };
};
