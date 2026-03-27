import type { EvaluatePacResponse, TraceEntry } from "@/lib/pac/types";

export type ParsedBulkEntry = {
  raw: string;
  url: string;
  host: string;
};

export type AssistiveSummary = {
  matched: boolean;
  message: string;
  matchedToken?: string;
  recommendation?: string;
  matchedCondition?: string;
};

export function extractHost(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) {
    return "";
  }

  try {
    return new URL(trimmed).hostname;
  } catch {
    try {
      return new URL(`https://${trimmed}`).hostname;
    } catch {
      return "";
    }
  }
}

function getMatchedCondition(trace: TraceEntry[]) {
  return trace.find((entry) => entry.kind === "condition" && entry.matched);
}

function getMatchedHelper(trace: TraceEntry[]) {
  const conditionIndex = trace.findIndex((entry) => entry.kind === "condition" && entry.matched);
  const relevantTrace = conditionIndex >= 0 ? trace.slice(0, conditionIndex) : trace;

  for (let index = 0; index < relevantTrace.length; index += 1) {
    const entry = relevantTrace[index];
    if (entry.kind === "helper" && entry.value === true) {
      return entry;
    }
  }

  return null;
}

function formatConditionLabel(label: string) {
  return label
    .replace(/^if\s*\(/, "")
    .replace(/\)$/, "")
    .replace(/^condition\s*\(/, "")
    .trim();
}

function wildcardToRegExp(pattern: string) {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");

  return new RegExp(`^${escaped}$`, "i");
}

function extractQuotedTokens(pacScript: string) {
  const matches = [...pacScript.matchAll(/["']([^"'\n]{2,})["']/g)];
  const values = matches
    .map((match) => match[1].trim())
    .filter((value) => {
      if (!value) {
        return false;
      }

      if (value === "http:" || value === "https:" || value === "DIRECT" || value.startsWith("PROXY ")) {
        return false;
      }

      return (
        value.includes("*") ||
        value.includes(".") ||
        /^(\d{1,3}\.){3}\d{1,3}$/.test(value)
      );
    });

  return [...new Set(values)];
}

function isIpv4(value: string) {
  return /^(\d{1,3}\.){3}\d{1,3}$/.test(value);
}

function looksLikeNetworkBase(value: string) {
  if (!isIpv4(value)) {
    return false;
  }

  const octets = value.split(".").map(Number);
  return octets[3] === 0;
}

function sharedPrefixCount(left: string, right: string) {
  if (!isIpv4(left) || !isIpv4(right)) {
    return 0;
  }

  const leftOctets = left.split(".");
  const rightOctets = right.split(".");
  let count = 0;

  for (let index = 0; index < 4; index += 1) {
    if (leftOctets[index] !== rightOctets[index]) {
      break;
    }

    count += 1;
  }

  return count;
}

function classifyToken(token: string) {
  if (token.includes("*") || token.includes("?")) {
    return "wildcard";
  }

  if (isIpv4(token)) {
    return "ip";
  }

  if (token.startsWith(".")) {
    return "domain-suffix";
  }

  if (token.includes(".")) {
    return "domain";
  }

  return "other";
}

function tokenMatchesRequest({
  token,
  url,
  host,
  resolvedIp,
}: {
  token: string;
  url: string;
  host: string;
  resolvedIp?: string | null;
}) {
  const tokenType = classifyToken(token);
  const lowerToken = token.toLowerCase();
  const lowerUrl = url.toLowerCase();
  const lowerHost = host.toLowerCase();
  const lowerIp = resolvedIp?.toLowerCase() ?? "";

  if (tokenType === "wildcard") {
    const regex = wildcardToRegExp(token);
    return regex.test(lowerUrl) || regex.test(lowerHost) || regex.test(lowerIp);
  }

  if (tokenType === "domain-suffix") {
    return lowerHost.endsWith(lowerToken);
  }

  if (tokenType === "domain") {
    return lowerHost === lowerToken || lowerHost.endsWith(`.${lowerToken}`) || lowerUrl.includes(lowerToken);
  }

  if (tokenType === "ip") {
    return lowerIp === lowerToken;
  }

  return lowerUrl.includes(lowerToken) || lowerHost.includes(lowerToken);
}

export function getPrimaryProxyAddress(response: EvaluatePacResponse) {
  const primary = response.evaluation.result?.primary ?? "";
  const match = primary.match(/^(PROXY|HTTPS?|SOCKS5?|SOCKS)\s+(.+)$/i);
  return match?.[2] ?? "";
}

export function getDecisionTone(response: EvaluatePacResponse) {
  const primary = response.evaluation.result?.primary ?? "";
  return /^DIRECT$/i.test(primary) ? "direct" : "proxy";
}

export function getMachineHandlingText(response: EvaluatePacResponse) {
  const decision = response.evaluation.result?.primary ?? "N/A";
  const matched = getMatchedCondition(response.evaluation.trace);

  if (matched) {
    return `Machine matched ${matched.label}, so the final PAC decision was ${decision}.`;
  }

  return `Machine did not match any earlier PAC condition, so it followed the default PAC path and returned ${decision}.`;
}

export function getAssistiveSummary({
  pacScript,
  url,
  response,
}: {
  pacScript: string;
  url: string;
  response: EvaluatePacResponse;
}): AssistiveSummary {
  const host = response.evaluation.input.host ?? extractHost(url);
  const resolvedIp = response.evaluation.resolvedIp;
  const matchedCondition = getMatchedCondition(response.evaluation.trace);
  const matchedHelper = getMatchedHelper(response.evaluation.trace);
  const tokens = extractQuotedTokens(pacScript);

  if (matchedCondition) {
    if (matchedHelper) {
      return {
        matched: true,
        matchedToken: matchedHelper.label,
        message: `PAC matched because this check returned true: ${matchedHelper.label}.`,
        matchedCondition: matchedHelper.label,
      };
    }

    const matchedToken = tokens.find((token) =>
      tokenMatchesRequest({
        token,
        url,
        host,
        resolvedIp,
      }),
    );

    if (matchedToken) {
      const tokenType = classifyToken(matchedToken);
      const label =
        tokenType === "wildcard"
          ? "wildcard rule"
          : tokenType === "domain" || tokenType === "domain-suffix"
            ? "domain rule"
            : tokenType === "ip"
              ? "IP rule"
              : "PAC rule";

      return {
        matched: true,
        matchedToken,
        message: `PAC matched a ${label}: ${matchedToken}.`,
        matchedCondition: formatConditionLabel(matchedCondition.label),
      };
    }

    return {
      matched: true,
      message: "PAC matched one of the conditions in the file and returned the final decision directly.",
      matchedCondition: formatConditionLabel(matchedCondition.label),
    };
  }

  const exactResolvedIpHostSyntax = resolvedIp
    ? tokens.find(
        (token) =>
          token === resolvedIp &&
          (pacScript.includes(`shExpMatch(host, "${token}")`) ||
            pacScript.includes(`shExpMatch(host,'${token}')`) ||
            pacScript.includes(`shExpMatch(url, "${token}")`) ||
            pacScript.includes(`shExpMatch(url,'${token}')`) ||
            pacScript.includes(`host === "${token}"`) ||
            pacScript.includes(`host === '${token}'`) ||
            pacScript.includes(`url === "${token}"`) ||
            pacScript.includes(`url === '${token}'`)),
      )
    : undefined;

  if (exactResolvedIpHostSyntax && resolvedIp) {
    return {
      matched: true,
      matchedToken: exactResolvedIpHostSyntax,
      message: `The resolved IP ${resolvedIp} is present in the PAC, but it is being checked with host/url string syntax, so the machine did not treat it as an IP match.`,
      recommendation:
        "Use dnsResolve(host) for exact IP checks, or isInNet(dnsResolve(host), network, mask) for subnet checks.",
    };
  }

  const networkBaseToken =
    resolvedIp
      ? tokens.find(
          (token) =>
            looksLikeNetworkBase(token) &&
            token !== resolvedIp &&
            sharedPrefixCount(token, resolvedIp) >= 2,
        )
      : undefined;

  if (networkBaseToken && resolvedIp) {
    return {
      matched: true,
      matchedToken: networkBaseToken,
      message: `The PAC contains a network-looking IP value ${networkBaseToken}, and the resolved IP ${resolvedIp} appears to be in the same broader IP family.`,
      recommendation:
        `This still will not machine-match as a subnet unless the PAC uses explicit subnet logic such as isInNet(dnsResolve(host), "${networkBaseToken}", "mask"). A plain IP string does not define the subnet size by itself.`,
    };
  }

  const fallbackToken = tokens.find((token) =>
    tokenMatchesRequest({
      token,
      url,
      host,
      resolvedIp,
    }),
  );

  if (fallbackToken) {
    return {
      matched: true,
      matchedToken: fallbackToken,
      message: `We found a related PAC value: ${fallbackToken}, but the machine still did not match an earlier PAC condition.`,
    };
  }

  return {
    matched: false,
    message:
      "No obvious matching URL, domain, wildcard, or resolved IP value was found in the PAC, so the machine likely followed the default PAC path.",
    recommendation: resolvedIp
      ? "If this traffic should be matched by resolved IP or subnet, add dnsResolve(host) or isInNet(dnsResolve(host), network, mask)."
      : undefined,
  };
}

export function getResultCopyText(response: EvaluatePacResponse, url: string) {
  const decision = response.evaluation.result?.primary ?? "N/A";
  const proxy = getPrimaryProxyAddress(response);
  const machineHandling = getMachineHandlingText(response);

  return [
    `URL: ${url}`,
    `Result: ${decision}`,
    proxy ? `Proxy: ${proxy}` : "",
    `Machine: ${machineHandling}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function normalizeBulkTarget(value: string): ParsedBulkEntry | null {
  const raw = value.trim();
  if (!raw) {
    return null;
  }

  const host = extractHost(raw);

  if (host) {
    const url = raw.includes("://") ? raw : `https://${host}`;
    return { raw, url, host };
  }

  const normalizedHost = raw.replace(/^\/+|\/+$/g, "");
  if (!normalizedHost) {
    return null;
  }

  return {
    raw,
    url: `https://${normalizedHost}`,
    host: normalizedHost,
  };
}

export function parseBulkInput(input: string): ParsedBulkEntry[] {
  return input
    .split(/[\n,;]+/g)
    .map((item) => normalizeBulkTarget(item))
    .filter((item): item is ParsedBulkEntry => Boolean(item));
}
