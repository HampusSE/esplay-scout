import { matchFromUrl } from "./match-route";
import { library, localPlayers, browserReport } from "./browser-book";
import mapRegistry from "../cloud/maps.json";
import { cloudConnection, cloudRead, clearCloudCache } from "./cloud-client";
import {
  centralAvailable,
  centralPipeline,
  CENTRAL_CONSENT,
} from "./central-client";
const base = "http://127.0.0.1:8000/api";
let localToken: string | undefined;
let localUnavailableUntil = 0;
const requests = new Map<number, Set<AbortController>>();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const tab = sender.tab?.id ?? -1;
  if (message?.type === "maps") {
    reply({ ok: true, data: mapRegistry });
    return;
  }
  if (
    message?.type === "teamLibrary" &&
    sender.tab?.id &&
    matchFromUrl(sender.url) === message.match &&
    [1, 2].includes(message.team) &&
    /^[\w-]{1,64}$/.test(message.match)
  ) {
    const target = new URL(chrome.runtime.getURL("dashboard.html"));
    target.hash = [String(tab), message.team, message.match].join("/");
    chrome.tabs.create({ url: target.href }).then(
      () => reply({ ok: true }),
      () => reply({ ok: false }),
    );
    return true;
  }
  if (message?.type === "dashboard") {
    void chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
    reply({ ok: true });
    return;
  }
  if (message?.type === "connectionStatus") {
    void (async () => {
      const cloud = !!(await cloudConnection());
      let local = false;
      try {
        local = (
          await fetch(base + "/maps", {
            signal: AbortSignal.timeout(900),
            credentials: "omit",
          })
        ).ok;
      } catch {}
      const central = await centralAvailable();
      const consent = await chrome.storage.local.get("scoutCentralConsent");
      reply({
        ok: true,
        data: {
          cloud,
          browser: true,
          local,
          central,
          centralConsent: consent.scoutCentralConsent === CENTRAL_CONSENT,
        },
      });
    })().catch(() =>
      reply({ ok: false, error: "Anslutningen kunde inte kontrolleras" }),
    );
    return true;
  }
  if (message?.type === "onboarding") {
    void chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
    reply({ ok: true });
    return;
  }
  if (
    message?.analysisMode === "central" &&
    [
      "pipelineStatus",
      "pipelinePrepareLatest",
      "pipelineDownload",
      "pipelineReleaseLatest",
    ].includes(message.type)
  ) {
    void centralPipeline(message)
      .then((data) => reply({ ok: true, data }))
      .catch((error: Error) => reply({ ok: false, error: error.message }));
    return true;
  }
  if (message?.type === "clearScoutCache") {
    localUnavailableUntil = 0;
    clearCloudCache();
    reply({ ok: true });
    return;
  }
  if (message?.type === "cancelScout") {
    for (const request of requests.get(tab) || []) request.abort();
    requests.delete(tab);
    reply({ ok: true });
    return;
  }
  if (
    ![
      "scout",
      "playerList",
      "maps",
      "identities",
      "pipelinePlan",
      "pipelineStatus",
      "pipelineOptions",
      "pipelinePrepareLatest",
      "pipelineDownload",
      "pipelineReleaseLatest",
    ].includes(message?.type)
  )
    return;
  let path = message.type === "playerList" ? "/players" : "/maps";
  const mutation = [
    "pipelinePlan",
    "pipelineOptions",
    "pipelinePrepareLatest",
    "pipelineDownload",
    "pipelineReleaseLatest",
  ].includes(message.type);
  if (message.type === "pipelineStatus") path = "/pipeline";
  if (message.type === "pipelinePlan") path = "/pipeline/plan";
  if (message.type === "pipelineOptions") path = "/pipeline/options";
  if (message.type === "pipelinePrepareLatest")
    path = "/pipeline/prepare-latest";
  if (message.type === "pipelineDownload") path = "/pipeline/download";
  if (message.type === "pipelineReleaseLatest")
    path = "/pipeline/release-latest";
  if (message.type === "scout") {
    if (!/^(esplay:\d{1,12}|\d{17})$/.test(message.player_id)) {
      reply({ ok: false });
      return;
    }
    const query = new URLSearchParams({
      player_id: message.player_id,
      side: message.side === "t" ? "t" : "ct",
    });
    if (message.map && /^[\w:.-]{1,80}$/.test(message.map))
      query.set("map", message.map);
    path = "/scouting?" + query.toString();
  }
  if (message.type === "identities") {
    if (
      !Array.isArray(message.ids) ||
      !message.ids.length ||
      message.ids.length > 20 ||
      message.ids.some(
        (id: unknown) => typeof id !== "string" || !/^\d{1,12}$/.test(id),
      )
    ) {
      reply({ ok: false });
      return;
    }
    path =
      "/identities/batch?" +
      new URLSearchParams({ ids: message.ids.join(",") });
  }
  const controller = new AbortController(),
    group = requests.get(tab) || new Set<AbortController>();
  group.add(controller);
  requests.set(tab, group);
  const timeout = setTimeout(() => controller.abort(), 7000);
  (async () => {
    if (message.type === "scout") {
      const own = browserReport(
        await library(),
        message.player_id,
        message.map,
        message.side === "t" ? "t" : "ct",
      );
      if (own) return own;
    }
    const configured = !!(await cloudConnection());
    const readable = ["maps", "scout", "identities", "playerList"].includes(
      message.type,
    );
    const fallback = async () => {
      if (configured) return cloudRead(message);
      if (message.type === "playerList")
        return { players: localPlayers(await library()), next_cursor: null };
      if (message.type === "scout")
        return { status: "empty_library", text: "Ingen sparad demo på kartan" };
      throw Error("Ingen lokal anslutning");
    };
    if (!mutation && readable && Date.now() < localUnavailableUntil)
      return fallback();
    try {
      if (mutation && !localToken) {
        const session = await fetch(base + "/extension/session", {
          credentials: "omit",
          signal: controller.signal,
        });
        if (!session.ok) throw Error();
        localToken = (await session.json()).token;
      }
      const response = await fetch(base + path, {
        credentials: "omit",
        signal: readable
          ? AbortSignal.any([controller.signal, AbortSignal.timeout(800)])
          : controller.signal,
        method: mutation ? "POST" : "GET",
        headers: mutation
          ? { "Content-Type": "application/json", "X-Scout-Token": localToken! }
          : undefined,
        body: mutation ? JSON.stringify(message.data) : undefined,
      });
      if (response.status === 403) localToken = undefined;
      if (!response.ok) throw Error();
      let value = await response.json();
      if (message.type === "playerList") {
        if (configured) return cloudRead(message);
        const sorted = value
          .filter((p: any) => !message.cursor || p.id > message.cursor)
          .sort((a: any, b: any) => a.id.localeCompare(b.id));
        value = {
          players: sorted.slice(0, 50),
          next_cursor: sorted.length > 50 ? sorted[49].id : null,
        };
      }
      if (
        configured &&
        message.type === "scout" &&
        ["missing", "pending"].includes(value.status)
      ) {
        try {
          return await cloudRead(message);
        } catch {
          return value;
        }
      }
      return value;
    } catch (error) {
      if (!readable || mutation || controller.signal.aborted) throw error;
      localUnavailableUntil = Date.now() + 15000;
      return fallback();
    }
  })()
    .then((data) => {
      if (controller.signal.aborted) reply({ ok: false });
      else reply({ ok: true, data });
    })
    .catch(async () =>
      reply({
        ok: false,
        error: [
          "pipelinePrepareLatest",
          "pipelineDownload",
          "pipelineStatus",
        ].includes(message.type)
          ? "Analystjänsten kunde inte slutföra begäran. Kontrollera anslutningen och analyskön i dashboarden."
          : (await cloudConnection())
            ? "Molnåtkomsten kunde inte användas. Kontrollera din anslutning i Scout-dashboarden."
            : "Kunde inte läsa biblioteket. Öppna Scout igen.",
      }),
    )
    .finally(() => {
      clearTimeout(timeout);
      group.delete(controller);
      if (!group.size) requests.delete(tab);
    });
  return true;
});
chrome.tabs.onRemoved.addListener((tab) => {
  for (const request of requests.get(tab) || []) request.abort();
  requests.delete(tab);
});

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install")
    void chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") });
});
