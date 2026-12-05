import { webOrigin } from "./helpers";

/** Fails fast when the API or its database is not ready, instead of timing out in every test. */
export default async function globalSetup(): Promise<void> {
  let status: number | string;
  try {
    status = (await fetch(`${webOrigin}/api/readyz`, { signal: AbortSignal.timeout(5000) })).status;
  } catch {
    status = "no answer";
  }
  if (status !== 200) {
    throw new Error(
      `The API behind ${webOrigin}/api is not ready (/api/readyz: ${status}). ` +
        "Migrate the database (pnpm --filter @dionysos/api db:migrate), " +
        "start the API (pnpm --filter @dionysos/api dev), then run the e2e tests again.",
    );
  }
}
