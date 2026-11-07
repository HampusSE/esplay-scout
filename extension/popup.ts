export {};
const status = document.getElementById("status")!;
const open = (hash: string) =>
  chrome.tabs.create({ url: "http://127.0.0.1:8000/#" + hash });
document.getElementById("open")!.addEventListener("click", () => open("lobby"));
document
  .getElementById("import")!
  .addEventListener("click", () => open("import"));
(async () => {
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    if (!tab?.id || !tab.url || !/^https:\/\/esplay\.com\/m\//.test(tab.url)) {
      status.textContent =
        "Öppna en match på Esplay för scouting under spelarnas namn.";
      return;
    }
    status.textContent =
      "Scouting visas under spelarnamnen när identiteten är verifierad.";
    document.getElementById("refresh")!.addEventListener("click", () => {
      const select = document.getElementById("side") as HTMLSelectElement;
      chrome.tabs.sendMessage(
        tab.id!,
        { type: "refresh", side: select.value },
        () => {
          status.textContent = chrome.runtime.lastError
            ? "Ladda om Esplay för att aktivera tillägget."
            : "Scouting uppdaterad.";
        },
      );
    });
  } catch {
    status.textContent =
      "Esplay-sidan kunde inte läsas. Ladda om och försök igen.";
  }
})();
