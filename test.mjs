import test from "node:test";
import assert from "node:assert/strict";
import { slide, sync, terms, matches } from "./core.mjs";
import { drive } from "./drive.mjs";

const text = (content) => ({ textElements: [{ textRun: { content } }] });
test("gruppi, tabelle e sole note del relatore", () => {
  const s = slide(
    {
      objectId: "p",
      pageElements: [
        { elementGroup: { children: [{ shape: { text: text("A") } }] } },
        { table: { tableRows: [{ tableCells: [{ text: text("B") }] }] } },
      ],
      slideProperties: {
        notesPage: {
          notesProperties: { speakerNotesObjectId: "n" },
          pageElements: [{ objectId: "n", shape: { text: text("C") } }],
        },
      },
    },
    0,
  );
  assert.deepEqual(s, {
    id: "p",
    number: 1,
    title: "",
    text: "A\nB",
    notes: "C",
  });
});
test("frasi, AND e OR", () => {
  const w = terms('"machine learning" Esempi');
  assert(matches("Esempi di Machine Learning", w, false));
  assert(!matches("learning machine esempi", w, false));
  assert(matches("esempi", w, true));
});
test("riuso, modifica, aggiunta, cancellazione e interruzione", async () => {
  const old = ["a", "b", "c"].map((id) => ({
    id,
    name: id,
    version: "1",
    slides: [],
  }));
  const files = [old[0], { ...old[1], version: "2" }, { id: "d", name: "d" }];
  const reads = [];
  const next = await sync(
    old,
    files,
    async (id) => {
      reads.push(id);
      return { slides: [] };
    },
    () => {},
  );
  assert.deepEqual(reads, ["b", "d"]);
  assert.deepEqual(
    next.map((x) => x.id),
    ["a", "b", "d"],
  );
  await assert.rejects(
    sync(
      old,
      files,
      async () => {
        throw Error("offline");
      },
      () => {},
    ),
  );
  assert.equal(old[1].version, "1");
});
test("paginazione, esclusioni, radici sovrapposte e ricerca incompleta", async () => {
  const dir = {
    mimeType: "application/vnd.google-apps.folder",
    capabilities: { canListChildren: true },
    name: "Test",
  };
  const session = drive("test");
  const config = { roots: ["a", "b"], excluded: ["c"], recursive: true };
  const replies = [
    dir,
    {
      files: [
        { ...dir, id: "b" },
        { ...dir, id: "c" },
      ],
      nextPageToken: "next",
    },
    { files: [{ id: "p" }] },
    dir,
    { files: [] },
    dir,
    { incompleteSearch: true },
  ];
  global.fetch = async () => Response.json(replies.shift());
  assert.deepEqual(
    (await session.scan(config)).map((f) => f.id),
    ["p"],
  );
  await assert.rejects(session.scan(config), /incompleta/);
});
test("apertura, creazione, aggiornamento e conflitto", async () => {
  const session = drive("test");
  const index = { version: 1, decks: [] };
  const f = { id: "file", version: "1" };
  const replies = [
    { files: [] },
    f,
    { files: [f] },
    index,
    { files: [f] },
    { ...f, version: "2" },
    { files: [] },
  ];
  global.fetch = async (url, o) => {
    if (o.method === "POST") assert(o.body.includes(JSON.stringify(index)));
    if (o.method === "PATCH") assert.equal(o.body, JSON.stringify(index));
    return Response.json(replies.shift());
  };
  assert.deepEqual(await session.save(null, index), f);
  assert.deepEqual((await session.open()).index, index);
  assert.equal((await session.save(f, index)).version, "2");
  await assert.rejects(session.save(f, index), /cambiato/);
});
test("titoli espliciti anche dopo il corpo e migrazione singola", async () => {
  for (const type of ["TITLE", "CENTERED_TITLE"]) {
    const f = { id: "a", name: "A", version: "1" };
    const old = [{ ...f, slides: [{ text: "Corpo" }] }];
    const load = async () => ({
      slides: [
        {
          pageElements: [
            { shape: { text: text("Corpo") } },
            { shape: { placeholder: { type }, text: text("Titolo") } },
          ],
        },
      ],
    });
    const rebuilt = await sync(old, [f], load, () => {});
    assert.equal(rebuilt[0].slides[0].title, "Titolo");
    assert.deepEqual(
      await sync(
        rebuilt,
        [f],
        () => assert.fail(),
        () => {},
      ),
      rebuilt,
    );
  }
});
test("anteprima statica della pagina richiesta", async () => {
  global.fetch = async (url) => {
    assert.equal(
      url,
      "https://slides.googleapis.com/v1/presentations/deck/pages/p1/thumbnail?thumbnailProperties.thumbnailSize=LARGE&thumbnailProperties.mimeType=PNG",
    );
    return Response.json({ contentUrl: "https://example.org/image" });
  };
  assert.equal(
    await drive("test").thumbnail("deck", "p1"),
    "https://example.org/image",
  );
});
test("librerie indipendenti, compatibilità, conflitti e duplicati", async () => {
  const session = drive("test");
  const a = { id: "a", name: "gslides-library.index.json", version: "1" };
  const b = {
    id: "b",
    name: "gslides-library - Corso.index.json",
    version: "2",
  };
  const index = { version: 1, decks: [] };
  global.fetch = async (url, o) => {
    if (o.method === "POST") {
      assert(o.body.includes(b.name));
      return Response.json(b);
    }
    if (o.method === "PATCH") {
      assert(url.includes("/b?"));
      return Response.json({ ...b, version: "3" });
    }
    if (url.endsWith("alt=media")) {
      assert(url.includes("/b?"));
      return Response.json(index);
    }
    return Response.json({ files: [a] });
  };
  assert.deepEqual(await session.save(null, index, "Corso"), b);
  const fetchOne = global.fetch;
  global.fetch = (url, o) =>
    url.includes("pageSize")
      ? Response.json({ files: [a, b] })
      : fetchOne(url, o);
  assert.deepEqual((await session.open("b")).file, b);
  assert.equal((await session.save(b, index)).version, "3");
  await assert.rejects(session.save({ ...b, version: "1" }, index), /cambiato/);
  await assert.rejects(session.save(null, index, "corso"), /in uso/);
  await assert.rejects(session.save(null, index, "Principale"), /in uso/);
  await assert.rejects(session.open("c"), /non disponibile/);
});
test("rinomina e cestino modificano solo i metadati dell’indice corrente", async () => {
  const api = drive("test");
  let f = { id: "one", name: "gslides-library.index.json", version: "1" };
  const other = {
    id: "two",
    name: "gslides-library - Corso.index.json",
    version: "2",
  };
  const writes = [];
  global.fetch = async (url, o) => {
    if (!o.method) return Response.json({ files: [other, f] });
    assert.equal(o.method, "PATCH");
    assert.equal(new URL(url).pathname, "/drive/v3/files/one");
    const patch = JSON.parse(o.body);
    writes.push(patch);
    f = { ...f, ...patch, version: String(Number(f.version) + 1) };
    return Response.json(f);
  };
  const old = f;
  await assert.rejects(api.rename(f, "  "), /nome/);
  await assert.rejects(api.rename(f, " corso "), /in uso/);
  await assert.rejects(api.trash({ id: "missing" }), /cambiato/);
  const renamed = await api.rename(f, "  IA  ");
  await assert.rejects(api.trash(old), /cambiato/);
  await api.trash(renamed);
  assert.deepEqual(writes, [
    { name: "gslides-library - IA.index.json" },
    { trashed: true },
  ]);
});
