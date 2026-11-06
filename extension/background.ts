const base = "http://127.0.0.1:8000/api";
const requests = new Map<number, Set<AbortController>>();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const tab = sender.tab?.id ?? -1;
  if (message?.type === "cancelScout") {
    for (const request of requests.get(tab) || []) request.abort();
    requests.delete(tab);
    reply({ ok: true });
    return;
  }
  if (message?.type !== "scout" && message?.type !== "maps") return;
  let path = "/maps";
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
  const controller = new AbortController(),
    group = requests.get(tab) || new Set<AbortController>();
  group.add(controller);
  requests.set(tab, group);
  const timeout = setTimeout(() => controller.abort(), 5000);
  fetch(base + path, { credentials: "omit", signal: controller.signal })
    .then(async (response) => {
      if (!response.ok) throw Error();
      reply({ ok: true, data: await response.json() });
    })
    .catch(() => reply({ ok: false }))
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
