// Imported only by extension pages. The lobby receives neither the text nor a list of saved players.
import { element } from "./dom";
import type { User } from "./identity";

type Note = { id: number; name: string; text: string; at: number };
const prefix = "scout.player.";
const key = (id: number) => prefix + id;
const len = 280;

function read(id: number): Note | undefined {
  const raw = localStorage.getItem(key(id));
  if (!raw) return;
  try {
    const n = JSON.parse(raw);
    if (
      n.id === id &&
      typeof n.text === "string" &&
      n.text.length <= len &&
      typeof n.name === "string" &&
      Number.isFinite(n.at)
    )
      return n;
  } catch {
    /* Ignore an unreadable record, keep other players available. */
  }
}

function button(label: string, click: () => void) {
  const b = element("button", label);
  b.className = "button button-secondary";
  b.type = "button";
  b.onclick = click;
  return b;
}

type Draft = { value: string; original?: Note };
function editor(user: User, done: () => void, drafts?: Map<number, Draft>) {
  const form = element("form");
  form.className = "note-editor";
  const text = element("textarea");
  text.maxLength = len;
  text.rows = 3;
  text.placeholder = "Till exempel Mirage, CT. Brukar hålla Window med AWP.";
  text.setAttribute("aria-label", "Anteckning om " + user.username);
  const draft = drafts?.get(user.id);
  const old = draft ? draft.original : read(user.id);
  text.value = draft?.value ?? old?.text ?? "";
  const counter = element("small");
  const save = element("button", "Spara");
  save.type = "submit";
  save.className = "button button-primary";
  const actions = element("div");
  const status = element("small");
  status.setAttribute("role", "status");
  const update = () => {
    save.disabled = !text.value.trim() || text.value.trim() === old?.text;
    counter.textContent = text.value.length + "/" + len;
  };
  text.oninput = () => {
    update();
    if (text.value === (old?.text ?? "")) drafts?.delete(user.id);
    else drafts?.set(user.id, { value: text.value, original: old });
  };
  update();
  function commit(remove: boolean) {
    try {
      const latest = read(user.id);
      if (latest?.at !== old?.at || latest?.text !== old?.text) {
        status.textContent =
          "En annan flik har ändrat anteckningen. Öppna den igen.";
        return;
      }
      if (remove) localStorage.removeItem(key(user.id));
      else
        localStorage.setItem(
          key(user.id),
          JSON.stringify({
            id: user.id,
            name: user.username,
            text: text.value.trim(),
            at: Date.now(),
          }),
        );
      drafts?.delete(user.id);
      done();
    } catch {
      status.textContent = "Det gick inte att spara i den här webbläsaren.";
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!save.disabled) commit(false);
  };
  text.onkeydown = (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      form.requestSubmit();
    }
  };
  actions.append(counter);
  if (old) {
    const remove = button("Radera", () => {
      if (remove.dataset.confirm) commit(true);
      else {
        remove.dataset.confirm = "yes";
        remove.textContent = "Radera nu";
        setTimeout(() => {
          delete remove.dataset.confirm;
          remove.textContent = "Radera";
        }, 4000);
      }
    });
    actions.append(remove);
  }
  actions.append(save);
  form.append(text, actions, status);
  return form;
}

export function popupNotes(root: HTMLElement) {
  let last = "";
  const drafts = new Map<number, Draft>();
  return (users: User[] = [], own?: number) => {
    const signature = JSON.stringify([users, own]);
    if (last === signature) return;
    last = signature;
    const active = root.querySelector("details")?.open;
    const selected = active
      ? Number(root.querySelector("select")?.value)
      : undefined;
    root.replaceChildren();
    root.hidden = !users.length;
    if (!users.length) return;
    try {
      const ordered = users
        .slice()
        .sort((a, b) => Number(a.team === own) - Number(b.team === own));
      const panel = element("details");
      const summary = element("summary");
      const list = element("select");
      list.className = "field";
      list.setAttribute("aria-label", "Spelare att anteckna om");
      const area = element("div");
      const hint = element("small", "Sparas bara i den här webbläsaren.");
      hint.setAttribute("role", "status");
      function draw(id?: number) {
        const saved = ordered.filter((u) => read(u.id));
        summary.textContent = saved.length
          ? "Mina anteckningar · " + saved.length + " i lobbyn"
          : "Skriv en spelaranteckning";
        if (!id && saved.length) panel.open = true;
        list.replaceChildren();
        for (const user of ordered) {
          const team = own
            ? user.team === own
              ? "Ditt lag"
              : "Motståndare"
            : user.team === 1
              ? "Lag A"
              : "Lag B";
          const option = element(
            "option",
            (read(user.id) ? "● " : "") + user.username + " · " + team,
          );
          option.value = String(user.id);
          list.append(option);
        }
        const player =
          ordered.find((u) => u.id === id) ?? saved[0] ?? ordered[0];
        list.value = String(player.id);
        const note = read(player.id);
        hint.textContent = note
          ? "Sparad lokalt " + new Date(note.at).toLocaleDateString("sv-SE")
          : "Sparas bara i den här webbläsaren.";
        area.replaceChildren(
          editor(
            player,
            () => {
              draw(player.id);
              hint.textContent = read(player.id)
                ? "Sparad i den här webbläsaren."
                : "Anteckningen har raderats.";
            },
            drafts,
          ),
        );
      }
      list.onchange = () => draw(Number(list.value));
      panel.append(summary, list, area, hint);
      root.append(panel);
      panel.open = !!active;
      draw(selected);
    } catch {
      root.textContent = "Webbläsaren tillåter inte lokala anteckningar.";
    }
  };
}

export function notebook(root: HTMLElement) {
  const title = element("summary");
  const input = element("input");
  input.type = "search";
  input.className = "field";
  input.placeholder = "Sök namn eller anteckning";
  input.setAttribute("aria-label", input.placeholder);
  const list = element("div");
  list.className = "notes-list";
  root.append(
    title,
    element(
      "p",
      "Anteckningar sparas på denna enhet och följer spelarens Esplay-ID vid namnbyte.",
    ),
    input,
    list,
  );
  function render() {
    list.replaceChildren();
    try {
      const notes = Object.keys(localStorage)
        .filter((k) => k.startsWith(prefix))
        .map((k) => read(Number(k.slice(prefix.length))))
        .filter((n): n is Note => !!n)
        .sort((a, b) => b.at - a.at);
      const query = input.value.toLocaleLowerCase("sv").trim();
      title.textContent = "Mina anteckningar · " + notes.length;
      input.hidden = !notes.length;
      for (const note of notes) {
        if (
          ![note.name, note.text].some((v) =>
            v.toLocaleLowerCase("sv").includes(query),
          )
        )
          continue;
        const row = element("article");
        const edit = button("Redigera", () => {
          const editArea = editor({ id: note.id, username: note.name }, render);
          row.replaceChildren(
            element("strong", note.name),
            editArea,
            button("Avbryt", render),
          );
          editArea.querySelector("textarea")?.focus();
        });
        row.append(
          element("strong", note.name),
          element("small", new Date(note.at).toLocaleDateString("sv-SE")),
          element("p", note.text),
          edit,
        );
        list.append(row);
      }
      if (!list.childElementCount)
        list.append(
          element(
            "p",
            notes.length
              ? "Inga träffar."
              : "Öppna Scout i en match för att skriva om en spelare.",
          ),
        );
    } catch {
      title.textContent = "Lokala anteckningar är inte tillgängliga.";
    }
  }
  input.oninput = render;
  render();
  root.addEventListener("toggle", () => {
    if (root.hasAttribute("open")) render();
  });
}
