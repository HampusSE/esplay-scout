import { defaults, normalize, steamIdentity, type Settings } from "./settings";
import { element } from "./dom";
export type SettingsContext = {
  overview?: () => void;
  settings: () => Settings;
  apply: (settings: Settings) => void;
  refresh: (force?: boolean) => void;
  clearRows: () => void;
  clearCache: () => void;
  status: () => string;
  pipeline: () => string;
  onboarding: () => Promise<unknown>;
  dashboard: () => Promise<unknown>;
};
export function showSettings(root: ShadowRoot, context: SettingsContext) {
  let settings = context.settings();
  function settingControl(
    key: keyof Settings,
    label: string,
    options?: [string, string][],
  ) {
    const row = element("label", label);
    let input: HTMLInputElement | HTMLSelectElement;
    if (options) {
      input = element("select");
      for (const [value, text] of options) {
        const option = element("option", text);
        option.value = value;
        input.append(option);
      }
      input.value = String(settings[key]);
    } else {
      input = element("input");
      input.type = "checkbox";
      input.checked = !!settings[key];
    }
    input.name = key;
    input.addEventListener("change", () => {
      const value =
        input instanceof HTMLInputElement ? input.checked : input.value;
      settings = normalize({
        ...settings,
        [key]: value,
      });
      try {
        context.apply(settings);
      } catch {}
      context.clearRows();
      context.refresh(true);
    });
    row.append(input);
    return row;
  }

  function openSettings() {
    settings = context.settings();
    let dialog = root.querySelector<HTMLDialogElement>(
      "#esplay-scout-settings",
    );
    if (dialog) {
      if (!dialog.open) dialog.showModal();
      return;
    }
    dialog = element("dialog");
    dialog.id = "esplay-scout-settings";
    dialog.className = "dialog";
    dialog.setAttribute("aria-label", "Esplay Scout inställningar");
    const header = element("div");
    header.className = "header";
    header.append(element("h2", "Esplay Scout"));
    const close = element("button", "×");
    close.className = "close";
    close.setAttribute("aria-label", "Stäng inställningar");
    close.onclick = () => dialog!.close();
    header.append(close);
    dialog.append(
      header,
      element(
        "p",
        "Fristående scoutingverktyg. Inte skapat av eller anslutet till Esplay.",
      ),
    );

    if (context.overview) {
      const overview = element("button", "Visa matchöversikt");
      overview.className = "button button-secondary";
      overview.onclick = () => {
        dialog.close();
        context.overview?.();
      };
      dialog.append(overview);
    }
    const group = (title: string) => dialog!.append(element("h3", title));
    const toggle = (key: keyof Settings, label: string) =>
      dialog!.append(settingControl(key, label));
    const select = (
      key: keyof Settings,
      label: string,
      options: [string, string][],
    ) => dialog!.append(settingControl(key, label, options));

    group("Scouting");
    for (const [key, label] of [
      ["enabled", "Aktivera scouting"],
      ["opponents", "Visa motståndare"],
      ["teammates", "Visa lagkamrater"],
      ["tags", "Visa beteendetaggar"],
      ["details", "Öppna detaljer vid klick"],
      ["mapOnly", "Endast vald karta"],
      ["insufficient", "Visa vid otillräcklig data"],
    ] as [keyof Settings, string][])
      toggle(key, label);

    const identityLabel = element(
      "label",
      "Mitt SteamID64 eller Steam-profillänk",
    );
    const identityInput = element("input");
    identityInput.type = "text";
    identityInput.name = "selfSteamId";
    identityInput.placeholder = "SteamID64 eller /profiles/…";
    identityInput.value = settings.selfSteamId;
    identityInput.style.cssText =
      "appearance:auto;width:120px;height:30px;border-radius:6px;";
    identityInput.addEventListener("change", () => {
      const value = steamIdentity(identityInput.value);
      identityInput.setCustomValidity(
        identityInput.value.trim() && !value
          ? "Ange ett giltigt SteamID64 eller en Steam-länk med /profiles/ och 17 siffror."
          : "",
      );
      if (!identityInput.reportValidity()) return;
      settings = normalize({ ...settings, selfSteamId: value, selfId: "" });
      identityInput.value = settings.selfSteamId;
      context.apply(settings);
      context.refresh(true);
    });
    identityLabel.append(identityInput);
    dialog.append(identityLabel);
    dialog.append(
      element(
        "p",
        "Scout identifierar ditt lag från ditt inloggade Esplay-konto. Steam-kopplingen används för att hitta sparad statistik även efter namnbyten.",
      ),
    );
    select("side", "Analysera sida", [
      ["ct", "CT"],
      ["t", "T"],
    ]);

    dialog.append(
      element(
        "p",
        "Utan kartval visar bred vy endast antal importerade matcher; kartbeteenden blandas aldrig.",
      ),
    );
    group("Demoanalys");
    toggle("automatic", "Planera lokal import automatiskt");
    const pipelineStatus = element(
      "p",
      context.pipeline() ||
        "Sparad scouting visas direkt. Beställ nya analyser från lagknapparna i lobbyn.",
    );
    pipelineStatus.className = "pipeline-status";
    dialog.append(pipelineStatus);
    const queueLink = element("button", "Visa analysstatus");
    queueLink.onclick = () => void context.dashboard().catch(() => {});
    queueLink.className = "button button-secondary";
    dialog.append(queueLink);
    group("Visning");
    select("layout", "Layout", [
      ["compact", "Kompakt"],
      ["expanded", "Utökad"],
    ]);
    select("size", "Textstorlek", [
      ["10", "10 px"],
      ["11", "11 px"],
      ["12", "12 px"],
      ["13", "13 px"],
    ]);
    toggle("confidence", "Visa underlagets säkerhet");
    toggle("rounds", "Visa antal rundor");
    select("maxTags", "Antal beteenden", [
      ["1", "1"],
      ["2", "2"],
      ["3", "3"],
    ]);

    const reset = element("button", "Återställ layout");
    reset.className = "button button-secondary";
    reset.onclick = () => {
      settings = {
        ...settings,
        layout: defaults.layout,
        size: defaults.size,
      };
      context.apply(settings);
      dialog!.close();
      dialog!.remove();
      openSettings();
      context.clearRows();
      context.refresh();
    };
    dialog.append(reset);

    group("Data");
    const actions = element("div");
    actions.className = "actions";
    const clear = element("button", "Rensa cache");
    clear.className = "button button-secondary";
    clear.onclick = () => {
      context.clearCache();
      context.refresh(true);
    };
    const dashboard = element("a", "Öppna dashboard");
    dashboard.className = "button button-primary";
    dashboard.onclick = () => void context.dashboard().catch(() => {});
    const setup = element("button", "Profil och delning");
    setup.className = "button button-secondary";
    setup.onclick = () => void context.onboarding().catch(() => {});
    actions.append(clear, dashboard, setup);
    const status = element("p", context.status());
    status.className = "status";
    dialog.append(actions, status);
    root.append(dialog);
    dialog.showModal();
    dialog.addEventListener("close", () => dialog!.remove(), { once: true });
  }

  openSettings();
}
