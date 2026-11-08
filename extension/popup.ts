export {};
const status = document.getElementById("status")!;
document
  .getElementById("open")!
  .addEventListener("click", () =>
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") }),
  );
document
  .getElementById("import")!
  .addEventListener("click", () =>
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") }),
  );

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
