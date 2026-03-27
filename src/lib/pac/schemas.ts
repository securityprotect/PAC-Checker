import { z } from "zod";

export const evaluatePacSchema = z.object({
  pacScript: z.string().min(1),
  url: z.string().min(1),
  host: z.string().optional(),
  clientIp: z.string().optional(),
  dnsMap: z.record(z.string(), z.string()).optional(),
});

export const bulkEvaluateSchema = z.object({
  pacScript: z.string().min(1),
  dnsMap: z.record(z.string(), z.string()).optional(),
  tests: z.array(
    z.object({
      url: z.string().min(1),
      host: z.string().optional(),
      clientIp: z.string().optional(),
    }),
  ),
});

export const shareSchema = z.object({
  pacScript: z.string().min(1),
  url: z.string().min(1),
  host: z.string().optional(),
  clientIp: z.string().optional(),
  bulkInput: z.string().optional(),
  dnsMap: z.string().optional(),
});
