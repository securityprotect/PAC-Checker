import net from "node:net";

type PacLogFn = (label: string, value: unknown, line?: number) => void;

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;
const MONTHS = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
] as const;

function ipv4ToLong(ip: string): number | null {
  if (net.isIP(ip) !== 4) {
    return null;
  }

  return ip
    .split(".")
    .map(Number)
    .reduce((acc, part) => ((acc << 8) >>> 0) + part, 0);
}

function resolveIp(hostOrIp: string, dnsMap: Record<string, string>) {
  if (net.isIP(hostOrIp) === 4) {
    return hostOrIp;
  }

  return dnsMap[hostOrIp] ?? null;
}

function tryExtractHostname(value: string) {
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
}

function makeShExpRegExp(pattern: string) {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*")
    .replace(/\?/g, ".");

  return new RegExp(`^${escaped}$`);
}

function looksLikePlainHostPattern(pattern: string) {
  return (
    pattern.includes(".") &&
    !pattern.includes("://") &&
    !pattern.includes("/") &&
    !pattern.includes("*") &&
    !pattern.includes("?")
  );
}

function isGmtArg(value?: string) {
  return value?.toUpperCase() === "GMT";
}

function getNow(useGmt: boolean) {
  const now = new Date();
  return {
    weekday: WEEKDAYS[useGmt ? now.getUTCDay() : now.getDay()],
    day: useGmt ? now.getUTCDate() : now.getDate(),
    month: MONTHS[useGmt ? now.getUTCMonth() : now.getMonth()],
    year: useGmt ? now.getUTCFullYear() : now.getFullYear(),
    hour: useGmt ? now.getUTCHours() : now.getHours(),
    minute: useGmt ? now.getUTCMinutes() : now.getMinutes(),
    second: useGmt ? now.getUTCSeconds() : now.getSeconds(),
  };
}

function parseWeekday(value: string) {
  return WEEKDAYS.indexOf(value.toUpperCase() as (typeof WEEKDAYS)[number]);
}

function normalizeWrapRange(start: number, end: number, current: number) {
  if (start <= end) {
    return current >= start && current <= end;
  }

  return current >= start || current <= end;
}

function compareTime(current: number, start: number, end?: number) {
  if (end === undefined) {
    return current === start;
  }

  return normalizeWrapRange(start, end, current);
}

function dayValue(token: string) {
  const numeric = Number(token);
  return Number.isNaN(numeric) ? null : numeric;
}

function monthValue(token: string) {
  return MONTHS.indexOf(token.toUpperCase() as (typeof MONTHS)[number]) + 1;
}

function toSeconds(hour: number, minute = 0, second = 0) {
  return hour * 3600 + minute * 60 + second;
}

function extractNumbers(args: string[]) {
  return args
    .filter((arg) => !isGmtArg(arg))
    .map((arg) => Number(arg))
    .filter((arg) => !Number.isNaN(arg));
}

export function makePacHelpers({
  clientIp,
  dnsMap,
  log,
}: {
  clientIp: string;
  dnsMap: Record<string, string>;
  log: PacLogFn;
}) {
  return {
    alert(message: string) {
      log(`alert(${message})`, message);
    },
    convert_addr(ip: string) {
      const value = ipv4ToLong(ip);
      log(`convert_addr(${ip})`, value);
      return value ?? 0;
    },
    dnsDomainIs(host: string, domain: string) {
      const value = host.endsWith(domain);
      log(`dnsDomainIs(${host}, ${domain})`, value);
      return value;
    },
    dnsDomainLevels(host: string) {
      const value = host.split(".").length - 1;
      log(`dnsDomainLevels(${host})`, value);
      return value;
    },
    dnsResolve(host: string) {
      const value = resolveIp(host, dnsMap);
      log(`dnsResolve(${host})`, value);
      return value;
    },
    dnsResolveEx(host: string) {
      const value = resolveIp(host, dnsMap);
      log(`dnsResolveEx(${host})`, value);
      return value;
    },
    isInNet(hostOrIp: string, pattern: string, mask: string) {
      const ip = resolveIp(hostOrIp, dnsMap) ?? hostOrIp;
      const ipLong = ipv4ToLong(ip);
      const patternLong = ipv4ToLong(pattern);
      const maskLong = ipv4ToLong(mask);
      const value =
        ipLong !== null &&
        patternLong !== null &&
        maskLong !== null &&
        (ipLong & maskLong) === (patternLong & maskLong);
      log(`isInNet(${hostOrIp}, ${pattern}, ${mask})`, value);
      return value;
    },
    isPlainHostName(host: string) {
      const value = !host.includes(".");
      log(`isPlainHostName(${host})`, value);
      return value;
    },
    isResolvable(host: string) {
      const value = resolveIp(host, dnsMap) !== null;
      log(`isResolvable(${host})`, value);
      return value;
    },
    localHostOrDomainIs(host: string, hostdom: string) {
      const value = host === hostdom || (!host.includes(".") && hostdom.startsWith(`${host}.`));
      log(`localHostOrDomainIs(${host}, ${hostdom})`, value);
      return value;
    },
    myIpAddress() {
      log("myIpAddress()", clientIp);
      return clientIp;
    },
    myIpAddressEx() {
      log("myIpAddressEx()", clientIp);
      return clientIp;
    },
    shExpMatch(input: string, pattern: string) {
      const exactPattern = makeShExpRegExp(pattern);
      const hostname = tryExtractHostname(input);

      let value = exactPattern.test(input);

      // Compatibility fallback:
      // Some real-world PAC files use shExpMatch(url, "example.com")
      // even though the actual url value includes the scheme. In that case,
      // also compare the pattern against the parsed hostname.
      if (!value && hostname && looksLikePlainHostPattern(pattern)) {
        value = hostname === pattern;
      }

      log(`shExpMatch(${input}, ${pattern})`, value);
      return value;
    },
    sortIpAddressList(ipAddressList: string) {
      const value = ipAddressList
        .split(";")
        .map((part) => part.trim())
        .filter(Boolean)
        .sort((left, right) => (ipv4ToLong(left) ?? 0) - (ipv4ToLong(right) ?? 0))
        .join(";");
      log(`sortIpAddressList(${ipAddressList})`, value);
      return value;
    },
    weekdayRange(...args: string[]) {
      const useGmt = isGmtArg(args.at(-1));
      const filtered = args.filter((arg) => !isGmtArg(arg)).map((arg) => arg.toUpperCase());
      const now = getNow(useGmt);
      const current = parseWeekday(now.weekday);
      let value = false;

      if (filtered.length === 1) {
        value = current === parseWeekday(filtered[0]);
      } else if (filtered.length >= 2) {
        value = normalizeWrapRange(parseWeekday(filtered[0]), parseWeekday(filtered[1]), current);
      }

      log(`weekdayRange(${args.join(", ")})`, value);
      return value;
    },
    timeRange(...args: string[]) {
      const useGmt = isGmtArg(args.at(-1));
      const numbers = extractNumbers(args);
      const now = getNow(useGmt);
      const current = toSeconds(now.hour, now.minute, now.second);
      let value = false;

      if (numbers.length === 1) {
        value = compareTime(current, toSeconds(numbers[0]), toSeconds(numbers[0], 59, 59));
      } else if (numbers.length === 2) {
        value = compareTime(current, toSeconds(numbers[0]), toSeconds(numbers[1], 59, 59));
      } else if (numbers.length === 4) {
        value = compareTime(current, toSeconds(numbers[0], numbers[1]), toSeconds(numbers[2], numbers[3]));
      } else if (numbers.length === 6) {
        value = compareTime(
          current,
          toSeconds(numbers[0], numbers[1], numbers[2]),
          toSeconds(numbers[3], numbers[4], numbers[5]),
        );
      }

      log(`timeRange(${args.join(", ")})`, value);
      return value;
    },
    dateRange(...args: string[]) {
      const useGmt = isGmtArg(args.at(-1));
      const filtered = args.filter((arg) => !isGmtArg(arg));
      const now = getNow(useGmt);
      const monthNow = monthValue(now.month);
      let value = false;

      if (filtered.length === 1) {
        const token = filtered[0].toUpperCase();
        const asMonth = monthValue(token);
        const asDay = dayValue(token);
        const asYear = Number(token);
        value =
          (asMonth > 0 && monthNow === asMonth) ||
          (asDay !== null && now.day === asDay) ||
          (!Number.isNaN(asYear) && now.year === asYear);
      } else if (filtered.length === 2) {
        const first = filtered[0].toUpperCase();
        const second = filtered[1].toUpperCase();
        const firstMonth = monthValue(first);
        const secondMonth = monthValue(second);
        const firstDay = dayValue(first);
        const secondDay = dayValue(second);
        const firstYear = Number(first);
        const secondYear = Number(second);

        if (firstMonth > 0 && secondMonth > 0) {
          value = normalizeWrapRange(firstMonth, secondMonth, monthNow);
        } else if (firstDay !== null && secondDay !== null) {
          value = normalizeWrapRange(firstDay, secondDay, now.day);
        } else if (!Number.isNaN(firstYear) && !Number.isNaN(secondYear)) {
          value = normalizeWrapRange(firstYear, secondYear, now.year);
        }
      } else if (filtered.length === 4) {
        const [dayStart, monthStart, dayEnd, monthEnd] = filtered;
        const current = monthNow * 100 + now.day;
        const start = monthValue(monthStart.toUpperCase()) * 100 + Number(dayStart);
        const end = monthValue(monthEnd.toUpperCase()) * 100 + Number(dayEnd);
        value = normalizeWrapRange(start, end, current);
      } else if (filtered.length === 6) {
        const [dayStart, monthStart, yearStart, dayEnd, monthEnd, yearEnd] = filtered;
        const current = now.year * 10000 + monthNow * 100 + now.day;
        const start =
          Number(yearStart) * 10000 + monthValue(monthStart.toUpperCase()) * 100 + Number(dayStart);
        const end =
          Number(yearEnd) * 10000 + monthValue(monthEnd.toUpperCase()) * 100 + Number(dayEnd);
        value = normalizeWrapRange(start, end, current);
      }

      log(`dateRange(${args.join(", ")})`, value);
      return value;
    },
  };
}
