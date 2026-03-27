"use client";

import Editor from "@monaco-editor/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { defaultPacScript, exampleBulkInput } from "@/lib/pac/examples";
import {
  extractHost,
  getAssistiveSummary,
  getDecisionTone,
  getPrimaryProxyAddress,
  getResultCopyText,
  parseBulkInput,
} from "@/lib/pac/presentation";
import type { EvaluatePacResponse, ShareRecord, TraceEntry } from "@/lib/pac/types";

const defaultUrl = "https://api.internal.example.com/v1/health";
const defaultClientIp = "10.10.20.25";

type BulkRow = {
  url: string;
  host?: string;
  clientIp?: string;
};

export default function Home() {
  const [simpleMode, setSimpleMode] = useState(true);
  const [pacScript, setPacScript] = useState(defaultPacScript);
  const [url, setUrl] = useState(defaultUrl);
  const [hostOverride, setHostOverride] = useState("");
  const [clientIp, setClientIp] = useState(defaultClientIp);
  const [dnsMap, setDnsMap] = useState("db.internal.example.com=10.0.0.10");
  const [bulkInput, setBulkInput] = useState(exampleBulkInput);
  const [result, setResult] = useState<EvaluatePacResponse | null>(null);
  const [bulkResults, setBulkResults] = useState<EvaluatePacResponse[]>([]);
  const [showBulkTools, setShowBulkTools] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [ipNote, setIpNote] = useState("");
  const hasInteractedRef = useRef(false);

  const derivedHost = useMemo(() => extractHost(url), [url]);
  const effectiveHost = hostOverride.trim() || derivedHost;

  const dnsEntries = useMemo(
    () =>
      dnsMap
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .reduce<Record<string, string>>((acc, line) => {
          const [key, value] = line.split("=").map((item) => item?.trim());
          if (key && value) {
            acc[key] = value;
          }
          return acc;
        }, {}),
    [dnsMap],
  );

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadClientIp() {
      try {
        const response = await fetch("/api/client-ip");
        const payload = (await response.json()) as {
          ip: string | null;
          note: string | null;
        };

        if (cancelled) {
          return;
        }

        if (payload.ip) {
          setClientIp(payload.ip);
        }

        if (payload.note) {
          setIpNote(payload.note);
        }
      } catch {
        if (!cancelled) {
          setIpNote("Could not detect IP automatically. You can still enter it manually in Advanced Mode.");
        }
      }
    }

    void loadClientIp();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!hasInteractedRef.current) {
      return;
    }

    setResult(null);
    setBulkResults([]);
    setShareUrl("");
    setStatusMessage("Input changed. Click Find Rule to see the new result.");
  }, [url, pacScript, hostOverride, clientIp, dnsMap]);

  async function evaluateSingle() {
    hasInteractedRef.current = true;
    setStatusMessage("");

    if (!derivedHost && !hostOverride.trim()) {
      setResult(null);
      setStatusMessage("Please enter a valid URL so we can check the PAC rule.");
      return;
    }

    setLoading(true);
    setShareUrl("");

    try {
      const response = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pacScript,
          url,
          host: effectiveHost,
          clientIp,
          dnsMap: dnsEntries,
        }),
      });

      const payload = (await response.json()) as EvaluatePacResponse;
      setResult(payload);
    } finally {
      setLoading(false);
    }
  }

  async function evaluateBulk() {
    hasInteractedRef.current = true;
    setLoading(true);
    setShareUrl("");
    setStatusMessage("");

    try {
      const rows: BulkRow[] = parseBulkInput(bulkInput).map((entry) => ({
        url: entry.url,
        host: entry.host,
        clientIp,
      }));

      if (!rows.length) {
        setBulkResults([]);
        setStatusMessage("Add one or more URLs, hosts, or domains in Bulk URLs before running the bulk check.");
        return;
      }

      const response = await fetch("/api/bulk-evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pacScript, tests: rows, dnsMap: dnsEntries }),
      });

      const payload = (await response.json()) as { results: EvaluatePacResponse[] };
      setBulkResults(payload.results);
    } finally {
      setLoading(false);
    }
  }

  async function createShareLink() {
    hasInteractedRef.current = true;
    const response = await fetch("/api/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pacScript,
        url,
        host: hostOverride,
        clientIp,
        bulkInput,
        dnsMap,
      }),
    });

    const payload = (await response.json()) as ShareRecord;
    setShareUrl(payload.shareUrl);
    setStatusMessage("Share link created. Your current page will still reset on refresh.");
  }

  async function copyResult() {
    hasInteractedRef.current = true;
    if (!result) {
      return;
    }

    await navigator.clipboard.writeText(getResultCopyText(result, url));
    setStatusMessage("Result copied.");
  }

  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(187,247,208,0.44),_transparent_24%),linear-gradient(180deg,_#f8fafc_0%,_#eef5ff_100%)] px-4 py-6 text-slate-900 sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <section className="rounded-[2rem] border border-slate-200 bg-white/95 p-6 shadow-[0_25px_80px_rgba(15,23,42,0.08)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="text-sm font-semibold uppercase tracking-[0.28em] text-sky-700">PAC Flow</p>
              <h1 className="mt-3 font-serif text-4xl leading-tight text-slate-950 sm:text-5xl">
                Find the PAC rule for any URL in one clean workspace.
              </h1>
              <p className="mt-3 text-base leading-7 text-slate-600">
                Both Simple and Advanced use the same layout. Advanced Mode only reveals extra
                controls like DNS simulation, logs, trace, and bulk testing.
              </p>
            </div>

            <button
              className="inline-flex w-fit items-center rounded-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
              onClick={() => setSimpleMode((value) => !value)}
            >
              {simpleMode ? "Advanced Mode" : "Simple Mode"}
            </button>
          </div>
        </section>

        <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-500">PAC File</p>
              <p className="mt-1 text-sm text-slate-500">
                {simpleMode
                  ? "Paste your PAC file and test a URL."
                  : "Edit the PAC file and use advanced request controls below."}
              </p>
            </div>
            <button
              className="rounded-full border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
              onClick={() => setPacScript(defaultPacScript)}
            >
              Load Example PAC
            </button>
          </div>

          <div className="mt-4 overflow-hidden rounded-[1.5rem] border border-slate-200 bg-slate-900">
            {simpleMode ? (
              <textarea
                className="min-h-64 w-full resize-y border-0 bg-slate-900 px-4 py-4 font-mono text-sm leading-6 text-slate-100 outline-none"
                value={pacScript}
                onChange={(event) => setPacScript(event.target.value)}
              />
            ) : (
              <Editor
                height="430px"
                defaultLanguage="javascript"
                theme="vs-dark"
                value={pacScript}
                onChange={(value) => setPacScript(value ?? "")}
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  wordWrap: "on",
                  lineNumbersMinChars: 3,
                  scrollBeyondLastLine: false,
                }}
              />
            )}
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <RequestField
              label="URL"
              value={url}
              onChange={setUrl}
              placeholder="https://example.com"
            />
            <RequestField
              label="Host"
              value={simpleMode ? derivedHost || "From URL" : hostOverride}
              onChange={setHostOverride}
              placeholder="From URL"
              readOnly={simpleMode}
              muted={simpleMode}
            />
            <RequestField
              label="Your IP address"
              value={clientIp}
              onChange={setClientIp}
              placeholder="10.10.20.25"
              readOnly={simpleMode}
              muted={simpleMode}
            />
          </div>

          {ipNote ? <p className="mt-3 text-xs text-slate-500">{ipNote}</p> : null}
          {result?.evaluation.resolvedIp ? (
            <p className="mt-2 text-xs text-slate-500">
              Resolved host IP: {result.evaluation.resolvedIp}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              className="rounded-full bg-slate-950 px-8 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={evaluateSingle}
              disabled={loading}
            >
              {loading ? "Finding..." : "Find Rule"}
            </button>
            <button
              className="rounded-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
              onClick={createShareLink}
            >
              Share Link
            </button>
            <button
              className="rounded-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={copyResult}
              disabled={!result}
            >
              Copy Result
            </button>
            {!simpleMode ? (
              <button
                className="rounded-full border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-900 hover:text-slate-900"
                onClick={() => setShowBulkTools((value) => !value)}
              >
                {showBulkTools ? "Hide Bulk Tools" : "Show Bulk Tools"}
              </button>
            ) : null}
          </div>

          {statusMessage ? (
            <p className="mt-4 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-800">{statusMessage}</p>
          ) : null}
          {shareUrl ? (
            <p className="mt-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
              Share link ready: {shareUrl}
            </p>
          ) : null}

          {!simpleMode ? (
            <div className="mt-5 grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
              <label className="grid gap-2">
                <span className="text-sm font-semibold text-slate-700">Mock DNS</span>
                <textarea
                  className="min-h-36 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-sm text-slate-700 outline-none transition focus:border-sky-600"
                  value={dnsMap}
                  onChange={(event) => setDnsMap(event.target.value)}
                />
              </label>

              {showBulkTools ? (
                <div className="grid gap-2">
                  <span className="text-sm font-semibold text-slate-700">Bulk URLs</span>
                  <textarea
                    className="min-h-36 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-sm text-slate-700 outline-none transition focus:border-sky-600"
                    value={bulkInput}
                    onChange={(event) => setBulkInput(event.target.value)}
                  />
                  <p className="text-xs leading-6 text-slate-500">
                    Supported formats: comma separated, semicolon separated, one per line, or any mix.
                    Example: `login.microsoftonline.com, acpl.com, abc.com`
                  </p>
                  <button
                    className="mt-1 rounded-full bg-slate-950 px-6 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={evaluateBulk}
                    disabled={loading}
                  >
                    {loading ? "Running..." : "Run Bulk Check"}
                  </button>
                </div>
              ) : (
                <div className="rounded-[1.5rem] border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-500">
                  Bulk tools stay hidden until you need them.
                </div>
              )}
            </div>
          ) : null}
        </section>

        <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)]">
          <div className="grid gap-5">
            <ResultPanel result={result} url={url} pacScript={pacScript} simpleMode={simpleMode} />
          </div>
        </section>

        {!simpleMode ? (
          <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)]">
            <LogAndTracePanel result={result} simpleMode={simpleMode} />
          </section>
        ) : null}

        {!simpleMode && bulkResults.length ? <BulkResultTable results={bulkResults} /> : null}
      </div>
    </main>
  );
}

function RequestField({
  label,
  value,
  onChange,
  placeholder,
  readOnly = false,
  muted = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  readOnly?: boolean;
  muted?: boolean;
}) {
  return (
    <label className="grid gap-2">
      <span className="text-sm font-semibold text-slate-700">{label}</span>
      <input
        className={`rounded-2xl border px-4 py-3 text-sm outline-none transition ${
          muted
            ? "border-slate-200 bg-slate-100 text-slate-500"
            : "border-slate-200 bg-slate-50 text-slate-700 focus:border-sky-600"
        }`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        readOnly={readOnly}
      />
    </label>
  );
}

function ResultPanel({
  result,
  url,
  pacScript,
  simpleMode,
}: {
  result: EvaluatePacResponse | null;
  url: string;
  pacScript: string;
  simpleMode: boolean;
}) {
  if (!result) {
    return (
      <div>
        <div className="grid grid-cols-3 gap-4 border-b border-slate-200 pb-3 text-sm font-semibold text-slate-700">
          <span>#</span>
          <span>Rule</span>
          <span>Result</span>
        </div>
        <div className="grid grid-cols-3 gap-4 py-5 text-sm text-slate-500">
          <span>0</span>
          <span>Hit &quot;Find Rule&quot; to see result</span>
          <span>-</span>
        </div>
      </div>
    );
  }

  const tone = getDecisionTone(result);
  const proxyAddress = getPrimaryProxyAddress(result);
  const primary = result.evaluation.result?.primary ?? "N/A";
  const resultRows = buildResultRows(result, url);
  const assistiveSummary = getAssistiveSummary({
    pacScript,
    url,
    response: result,
  });

  return (
    <div className="space-y-5">
      <div
        className={`rounded-[1.5rem] border p-5 ${
          tone === "direct" ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"
        }`}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Result</p>
        <div className="mt-4 flex items-center gap-4">
          <div
            className={`flex h-14 w-14 items-center justify-center rounded-full text-2xl font-semibold ${
              tone === "direct" ? "bg-emerald-500 text-white" : "bg-rose-500 text-white"
            }`}
          >
            {tone === "direct" ? "D" : "P"}
          </div>
          <div>
            <p className="text-3xl font-semibold text-slate-950">
              {tone === "direct" ? "DIRECT" : "PROXY"}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {tone === "direct"
                ? "This request goes straight to the destination."
                : "This request is sent through a proxy first."}
            </p>
          </div>
        </div>

        {proxyAddress ? (
          <p className="mt-4 rounded-2xl bg-white/85 px-4 py-3 font-mono text-sm text-slate-700">
            Proxy IP / address: {proxyAddress}
          </p>
        ) : null}

        <div className="mt-4 grid gap-3">
          <div className="rounded-2xl bg-white/85 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Smart Scan</p>
            <p className="mt-2 text-sm leading-7 text-slate-700">{assistiveSummary.message}</p>
            {assistiveSummary.matchedCondition ? (
              <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 font-mono text-xs leading-6 text-slate-700">
                Matched syntax: {assistiveSummary.matchedCondition}
              </p>
            ) : null}
            {assistiveSummary.recommendation ? (
              <p className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-7 text-amber-900">
                {assistiveSummary.recommendation}
              </p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-3 text-sm text-slate-600">
            <span className="rounded-full bg-white/85 px-4 py-2">Checked URL: {url || "-"}</span>
            <span className="rounded-full bg-white/85 px-4 py-2">Decision: {primary}</span>
            {result.evaluation.resolvedIp ? (
              <span className="rounded-full bg-white/85 px-4 py-2">
                Resolved IP: {result.evaluation.resolvedIp}
              </span>
            ) : null}
            <span className="rounded-full bg-white/85 px-4 py-2">
              Time: {result.evaluation.executionTimeMs.toFixed(2)} ms
            </span>
          </div>
        </div>
      </div>

      {!simpleMode ? (
        <DarkResultTable rows={resultRows} />
      ) : null}
    </div>
  );
}

function LogAndTracePanel({
  result,
  simpleMode,
}: {
  result: EvaluatePacResponse | null;
  simpleMode: boolean;
}) {
  if (simpleMode) {
    return null;
  }

  if (!result) {
    return (
      <div className="rounded-[1.5rem] border border-dashed border-slate-200 bg-slate-50 p-5 text-sm text-slate-500">
        Run a check to see logs, trace, and validation details.
      </div>
    );
  }

  const { evaluation, validation } = result;
  const rows = buildResultRows(result, evaluation.input.url);

  return (
    <div className="grid gap-4">
      <DarkResultTable rows={rows} />

      <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-700">Validation</p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          <InfoBox title="Warnings" tone="amber" items={validation.warnings} emptyLabel="No warnings." />
          <InfoBox title="Errors" tone="rose" items={validation.errors} emptyLabel="No validation errors." />
        </div>
        {evaluation.error ? (
          <p className="mt-3 rounded-2xl border border-rose-200 bg-white px-4 py-3 font-mono text-sm text-rose-800">
            {evaluation.error}
          </p>
        ) : null}
      </div>

      <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-700">Logs</p>
        <div className="mt-3 grid gap-2">
          {evaluation.logs.length ? (
            evaluation.logs.map((log, index) => (
              <div
                key={`${log}-${index}`}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-3 font-mono text-xs text-slate-600"
              >
                {log}
              </div>
            ))
          ) : (
            <p className="text-sm text-slate-500">No logs captured.</p>
          )}
        </div>
      </div>

      <div className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4">
        <p className="text-sm font-semibold text-slate-700">Rule Trace</p>
        <div className="mt-3 grid gap-2">
          {evaluation.trace.length ? (
            evaluation.trace.map((entry, index) => <TraceCard key={`${entry.kind}-${entry.line}-${index}`} entry={entry} />)
          ) : (
            <p className="text-sm text-slate-500">No trace available.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoBox({
  title,
  tone,
  items,
  emptyLabel,
}: {
  title: string;
  tone: "amber" | "rose";
  items: string[];
  emptyLabel: string;
}) {
  const classes =
    tone === "amber"
      ? "border-amber-200 bg-amber-50 text-amber-900"
      : "border-rose-200 bg-rose-50 text-rose-900";

  return (
    <div className={`rounded-2xl border p-4 ${classes}`}>
      <p className="text-sm font-semibold">{title}</p>
      <ul className="mt-2 grid gap-2 text-sm">
        {items.length ? items.map((item) => <li key={item}>- {item}</li>) : <li>{emptyLabel}</li>}
      </ul>
    </div>
  );
}

function TraceCard({ entry }: { entry: TraceEntry }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
      <span className="font-semibold text-slate-900">Line {entry.line}</span>{" "}
      {entry.kind === "condition" ? `${entry.label} => ${String(entry.value)}` : entry.label}
    </div>
  );
}

type ResultRow = {
  index: number;
  rule: string;
  result: string;
  matched?: boolean;
};

function buildResultRows(result: EvaluatePacResponse, url: string): ResultRow[] {
  const rows: ResultRow[] = [
    {
      index: 0,
      rule: `FindProxyForURL("${url}", "${result.evaluation.input.host ?? ""}")`,
      result: result.evaluation.result?.primary ?? result.evaluation.error ?? "null",
    },
  ];

  let cursor = 1;

  for (const entry of result.evaluation.trace) {
    rows.push({
      index: cursor,
      rule: entry.label,
      result: entry.value === undefined ? "-" : String(entry.value),
      matched: entry.kind === "condition" ? Boolean(entry.matched) : false,
    });
    cursor += 1;
  }

  if (!result.evaluation.trace.length) {
    rows.push({
      index: 1,
      rule: result.evaluation.error ?? "No rule trace available",
      result: result.evaluation.result?.primary ?? "null",
    });
  }

  return rows;
}

function DarkResultTable({ rows }: { rows: ResultRow[] }) {
  return (
    <div className="overflow-hidden rounded-[1.5rem] border border-slate-800 bg-slate-950">
      <div className="grid grid-cols-[56px_minmax(0,1fr)_180px] gap-4 border-b border-slate-800 px-4 py-4 text-sm font-semibold text-slate-300">
        <span>#</span>
        <span>Rule</span>
        <span>Result</span>
      </div>

      <div className="max-h-[560px] overflow-auto">
        {rows.map((row) => (
          <div
            key={`${row.index}-${row.rule}`}
            className={`grid grid-cols-[56px_minmax(0,1fr)_180px] gap-4 px-4 py-3 text-sm ${
              row.matched ? "bg-emerald-950/40" : "bg-slate-950"
            } border-b border-slate-900 text-slate-200`}
          >
            <span className="text-slate-400">{row.index}</span>
            <span className="break-words leading-7 text-slate-100">{row.rule}</span>
            <span
              className={`break-words leading-7 ${
                row.result === "true"
                  ? "text-emerald-300"
                  : row.result === "false"
                    ? "text-slate-400"
                    : "text-slate-200"
              }`}
            >
              {row.result}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function BulkResultTable({ results }: { results: EvaluatePacResponse[] }) {
  return (
    <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-[0_18px_60px_rgba(15,23,42,0.06)]">
      <p className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-500">Bulk Results</p>
      <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              <th className="px-4 py-3">URL</th>
              <th className="px-4 py-3">Decision</th>
              <th className="px-4 py-3">Time</th>
              <th className="px-4 py-3">Error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white text-slate-600">
            {results.map((entry) => (
              <tr key={entry.evaluation.input.url}>
                <td className="px-4 py-3">{entry.evaluation.input.url}</td>
                <td className="px-4 py-3">{entry.evaluation.result?.primary ?? "N/A"}</td>
                <td className="px-4 py-3">{entry.evaluation.executionTimeMs.toFixed(2)} ms</td>
                <td className="px-4 py-3">{entry.evaluation.error ?? "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
