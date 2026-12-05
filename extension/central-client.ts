import { cloudConnection } from "./cloud-client";
import { CENTRAL_CONSENT } from "./cloud-service";
export { CENTRAL_CONSENT } from "./cloud-service";
let capabilities: { at: number; token: string; available: boolean } | undefined;
async function remote(path: string, data?: unknown) {
  const c = await cloudConnection();
  if (!c) throw Error("Aktivera Scout under Profil och delning först.");
  const response = await fetch(c.service_url + "/v1/analysis/" + path, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      Authorization: "Bearer " + c.token,
      ...(data === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) {
    if (path === "release" && response.status === 409)
      return { released: true };
    throw Error(
      response.status === 429
        ? "Analyskvoten är nådd. Sparad scouting visas som vanligt."
        : response.status === 401
          ? "Din Scout-åtkomst behöver förnyas."
          : response.status === 503
            ? "Den centrala analystjänsten är tillfälligt otillgänglig."
            : "Den centrala analysen kunde inte slutföra begäran.",
    );
  }
  return response.json();
}
export async function centralAvailable() {
  const c = await cloudConnection();
  if (!c) return false;
  if (capabilities?.token === c.token && Date.now() - capabilities.at < 10000)
    return capabilities.available;
  let available = false;
  try {
    available = (await remote("capabilities")).available === true;
  } catch {}
  capabilities = { at: Date.now(), token: c.token, available };
  return available;
}
export async function centralPipeline(message: {
  type: string;
  data?: Record<string, unknown>;
}) {
  const paths: Record<string, string> = {
    pipelineStatus: "status",
    pipelinePrepareLatest: "prepare",
    pipelineDownload: "download",
    pipelineReleaseLatest: "release",
  };
  const path = paths[message.type];
  if (!path) throw Error("Den här åtgärden stöds inte för central analys.");
  if (message.type === "pipelinePrepareLatest") {
    const consent = await chrome.storage.local.get("scoutCentralConsent");
    if (consent.scoutCentralConsent !== CENTRAL_CONSENT)
      throw Error("Godkänn central demoanalys under Profil och delning först.");
    const links = Array.isArray(message.data?.links)
      ? message.data.links.map((link: { player_id?: unknown } | null) => ({
          player_id: link?.player_id,
        }))
      : [];
    return remote(path, {
      match_id: message.data?.match_id,
      map: message.data?.map,
      links,
      consent_version: CENTRAL_CONSENT,
    });
  }
  return remote(
    path,
    message.type === "pipelineStatus"
      ? undefined
      : {
          match_id: message.data?.match_id,
          lease: message.data?.lease,
          ...(message.type === "pipelineDownload"
            ? { url: message.data?.url }
            : {}),
        },
  );
}
