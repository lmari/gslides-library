import { login } from "./drive.mjs";
import { sync, terms, matches } from "./core.mjs";
const $ = (id) => document.getElementById(id);
let api,
  file,
  decks = [],
  hits = [],
  selected = -1,
  shown = 0,
  words = [],
  active;
const message = (t) => ($("status").textContent = t);
$("client").value = localStorage.getItem("gslides-client") || "";
$("options").onclick = () => ($("setup").hidden = !$("setup").hidden);
function ids(key) {
  return $(key)
    .value.trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((s) => {
      const id = s.match(/\/folders\/([\w-]+)/)?.[1] || s;
      if (!/^[\w-]+$/.test(id)) throw Error("URL o ID non valido " + s);
      return id;
    });
}
async function run(fn) {
  $("connect").disabled = $("update").disabled = true;
  try {
    await fn();
  } catch (e) {
    message("Operazione interrotta · " + e.message);
    $("setup").hidden = false;
  } finally {
    $("connect").disabled = false;
    $("update").disabled = !api;
  }
}
$("connect").onclick = () =>
  run(async () => {
    if (api) {
      api = file = null;
      $("roots").value = $("excluded").value = "";
      display({ decks: [] });
      $("connect").textContent = "Connetti Drive";
      $("setup").hidden = false;
      message("Disconnesso");
      return;
    }
    const client = $("client").value.trim();
    if (!client.endsWith(".apps.googleusercontent.com"))
      throw Error("Inserisci l’ID client OAuth web");
    localStorage.setItem("gslides-client", client);
    message("Connessione a Google Drive…");
    const session = await login(client);
    const data = await session.open();
    const c = data.index.config;
    if (c) {
      $("roots").value = c.roots.join("\n");
      $("excluded").value = c.excluded.join("\n");
      $("recursive").checked = c.recursive;
    }
    display(data.index);
    api = session;
    file = data.file;
    $("connect").textContent = "Disconnetti";
    $("setup").hidden = !!c;
  });
$("update").onclick = () =>
  run(async () => {
    const config = {
      roots: ids("roots"),
      excluded: ids("excluded"),
      recursive: $("recursive").checked,
    };
    if (!config.roots.length) throw Error("Specifica almeno una cartella");
    message("Lettura cartelle…");
    const files = await api.scan(config);
    const found = new Set(files.map((f) => f.id));
    const removed = decks.filter((d) => !found.has(d.id));
    if (
      removed.length &&
      !confirm(
        "Rimuovere solo dall’indice " +
          removed.length +
          " presentazioni?\n" +
          removed
            .slice(0, 8)
            .map((d) => d.name)
            .join("\n"),
      )
    )
      return message("Aggiornamento annullato");
    const next = await sync(decks, files, api.load, (i, n, name) =>
      message(i + " / " + n + " · " + name),
    );
    const index = {
      version: 1,
      config,
      updatedAt: new Date().toISOString(),
      decks: next,
    };
    message("Salvataggio su Drive…");
    file = await api.save(file, index);
    display(index);
    $("setup").hidden = true;
  });
function options(key, label, items) {
  $(key).replaceChildren(
    new Option(label, ""),
    ...items.map(([id, name]) => new Option(name, id)),
  );
}
function display(index) {
  decks = index.decks;
  options(
    "folder",
    "Tutte le cartelle",
    [...new Map(decks.map((d) => [d.folder, d.path]))].sort((a, b) =>
      a[1].localeCompare(b[1]),
    ),
  );
  filter();
  message(
    index.updatedAt
      ? decks.length +
          " presentazioni · " +
          decks.reduce((n, d) => n + d.slides.length, 0) +
          " slide · " +
          new Date(index.updatedAt).toLocaleString("it-IT")
      : "Nessun indice. Configura le cartelle e premi Aggiorna indice.",
  );
}
function inside(d) {
  return !$("folder").value || d.folder === $("folder").value;
}
function filter() {
  options(
    "deck",
    "Tutte le presentazioni",
    decks.filter(inside).map((d) => [d.id, d.name]),
  );
  search();
}
function search() {
  words = terms($("query").value);
  hits = [];
  for (const d of decks) {
    if (!inside(d) || ($("deck").value && d.id !== $("deck").value)) continue;
    for (const s of d.slides) {
      const text = (
        s.text + ($("notes").checked && s.notes ? " Note · " + s.notes : "")
      ).replace(/\s+/g, " ");
      if (matches(text, words, $("logic").selectedIndex === 1))
        hits.push({ d, s, text });
    }
  }
  selected = -1;
  active = null;
  $("count").textContent = hits.length + " risultati · ↑ ↓";
  $("results").replaceChildren();
  $("viewer").hidden = true;
  $("empty").hidden = false;
  document.querySelector("iframe").src = "about:blank";
  $("detail").textContent = $("title").textContent = "";
  $("edit").removeAttribute("href");
  shown = 0;
  more();
}
function highlight(node, text) {
  node.replaceChildren();
  const lower = text.toLowerCase();
  let pos = 0;
  while (pos < text.length) {
    const choices = words
      .map((w) => [lower.indexOf(w, pos), w.length])
      .filter(([i]) => i >= 0)
      .sort((a, b) => a[0] - b[0]);
    if (!choices.length) {
      node.append(text.slice(pos));
      break;
    }
    const [i, n] = choices[0],
      mark = document.createElement("mark");
    mark.textContent = text.slice(i, i + n);
    node.append(text.slice(pos, i), mark);
    pos = i + n;
  }
}
function more() {
  $("more")?.remove();
  const end = Math.min(shown + 60, hits.length);
  for (; shown < end; shown++) {
    const i = shown,
      { d, s, text } = hits[i],
      b = document.createElement("button"),
      label = document.createElement("small");
    label.textContent = d.name + " · " + s.number;
    const start = Math.max(
      0,
      Math.min(
        ...words
          .map((w) => text.toLowerCase().indexOf(w))
          .filter((v) => v >= 0),
        text.length && words.length ? text.length : 0,
      ) - 45,
    );
    highlight(
      b,
      (start ? "…" : "") +
        (text.slice(start, start + 160) || "Slide senza testo") +
        (text.length > start + 160 ? "…" : ""),
    );
    b.prepend(label);
    b.onclick = () => choose(i);
    $("results").append(b);
  }
  if (shown < hits.length) {
    const button = document.createElement("button");
    button.id = "more";
    button.textContent = "Mostra altri risultati";
    button.onclick = more;
    $("results").append(button);
  }
}
function choose(i) {
  if (!hits[i]) return;
  if (i >= shown) more();
  const list = $("results").children;
  list[selected]?.removeAttribute("aria-current");
  selected = i;
  list[i].setAttribute("aria-current", "true");
  list[i].scrollIntoView({ block: "nearest" });
  preview(hits[i].d, hits[i].s);
}
function preview(d, s) {
  active = { d, s };
  $("empty").hidden = true;
  $("viewer").hidden = false;
  $("title").textContent = d.name + " · " + s.number + " / " + d.slides.length;
  const base =
    "https://docs.google.com/presentation/d/" + encodeURIComponent(d.id) + "/";
  const id = encodeURIComponent(s.id);
  $("edit").href = base + "edit#slide=id." + id;
  document.querySelector("iframe").src = base + "embed?slide=id." + id;
  $("prev").disabled = s.number === 1;
  $("next").disabled = s.number === d.slides.length;
  highlight(
    $("detail"),
    s.text + ($("notes").checked && s.notes ? "\n\nNote · " + s.notes : ""),
  );
}
$("prev").onclick = () =>
  preview(active.d, active.d.slides[active.s.number - 2]);
$("next").onclick = () => preview(active.d, active.d.slides[active.s.number]);
$("folder").onchange = filter;
for (const key of ["query", "deck", "notes", "logic"]) $(key).oninput = search;
document.onkeydown = (e) => {
  if (
    e.target.matches("select,textarea,#client") ||
    !["ArrowDown", "ArrowUp"].includes(e.key)
  )
    return;
  e.preventDefault();
  choose(Math.max(0, selected + (e.key === "ArrowDown" ? 1 : -1)));
};
display({ decks: [] });
message(
  "Inserisci l’ID client e connetti Drive. Al primo accesso indica le cartelle da indicizzare.",
);
