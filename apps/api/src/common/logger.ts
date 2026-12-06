import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Options } from "pino-http";
import type { AppConfig } from "../config/config";
import { GLOBAL_PREFIX } from "../setup";
import { describeError } from "./describe-error";

export const REQUEST_ID_HEADER = "x-request-id";

// nginx sends 32 hex characters. Anything else a client sends is replaced, so it
// cannot put arbitrary text into the logs.
const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

function requestId(req: IncomingMessage, res: ServerResponse): string {
  const header = req.headers[REQUEST_ID_HEADER];
  const id = typeof header === "string" && REQUEST_ID.test(header) ? header : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}

export function loggerOptions({ logLevel, nodeEnv }: AppConfig): Options {
  return {
    level: logLevel,
    genReqId: requestId,
    // Headers are left out: they are noisy and can carry credentials.
    serializers: {
      req: ({ id, method, url }) => ({ id, method, url }),
      res: ({ statusCode }) => ({ statusCode }),
    },
    customLogLevel: (_req, res, error) => {
      if (error || res.statusCode >= 500) return "error";
      return res.statusCode >= 400 ? "warn" : "info";
    },
    // The `err` object is replaced by its message (see describe-error.ts). It is the
    // only record of an error on the response stream itself.
    customErrorObject: (_req, _res, error, value: Record<string, unknown>) => ({
      ...Object.fromEntries(Object.entries(value).filter(([key]) => key !== "err")),
      error: describeError(error),
    }),
    // Probes run every few seconds; logging them only adds noise.
    autoLogging: {
      ignore: (req) => (req.url ?? "").split("?")[0] === `/${GLOBAL_PREFIX}/healthz`,
    },
    transport: nodeEnv === "development" ? { target: "pino-pretty" } : undefined,
  };
}
