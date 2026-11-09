import { CLOUD_ORIGIN } from "./cloud-service";
export type ReadConnection = {
  service_url: string;
  token: string;
  scope: "read";
};
export function readConnection(value: unknown): ReadConnection {
  const c = value as Partial<ReadConnection> | null;
  if (
    c?.service_url !== CLOUD_ORIGIN ||
    c?.scope !== "read" ||
    !/^[A-Za-z0-9_-]{24,100}$/.test(c?.token || "")
  )
    throw Error("Välj din personliga läsanslutning för Scout.");
  return { service_url: CLOUD_ORIGIN, token: c.token!, scope: "read" };
}
export async function importConnection(file: File) {
  if (file.size > 4096) throw Error("Anslutningsfilen är för stor.");
  const c = readConnection(JSON.parse(await file.text()));
  const response = await fetch(c.service_url + "/v1/maps", {
    headers: { Authorization: "Bearer " + c.token },
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok)
    throw Error(
      response.status === 401
        ? "Åtkomsten är ogiltig eller återkallad."
        : "Molntjänsten kunde inte nås. Försök igen.",
    );
  await chrome.storage.local.set({ scoutCloudConnection: c });
}

export async function activateCode(code: string) {
  const normalized = code.replace(/[-\s]/g, "").toUpperCase();
  if (!/^[A-F0-9]{32}$/.test(normalized))
    throw Error("Kontrollera din aktiveringskod.");
  const saved = await chrome.storage.local.get("scoutActivationNonce");
  let nonce = saved.scoutActivationNonce;
  if (!/^[A-Za-z0-9_-]{43}$/.test(nonce || "")) {
    nonce = btoa(
      String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=/g, "");
    await chrome.storage.local.set({ scoutActivationNonce: nonce });
  }
  const response = await fetch(CLOUD_ORIGIN + "/v1/access/redeem", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: normalized, nonce }),
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok)
    throw Error(
      response.status === 503
        ? "Kodaktivering är inte tillgänglig ännu. Din tidigare anslutning fortsätter fungera."
        : "Koden är ogiltig, använd eller har gått ut. Be om en ny kod.",
    );
  const connection = readConnection({
    ...(await response.json()),
    service_url: CLOUD_ORIGIN,
  });
  await chrome.storage.local.set({ scoutCloudConnection: connection });
}
