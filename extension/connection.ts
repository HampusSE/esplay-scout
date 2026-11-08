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
