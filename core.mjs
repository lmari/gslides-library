export function slide(s, i) {
  const read = (t) =>
    t?.textElements
      ?.map((e) => e.textRun?.content ?? e.autoText?.content ?? "")
      .join("")
      .trim() || "";
  const extract = (els) =>
    (els || [])
      .flatMap((e) => [
        read(e.shape?.text),
        e.wordArt?.renderedText,
        ...(e.table?.tableRows || []).flatMap((r) =>
          r.tableCells.map((c) => read(c.text)),
        ),
        ...extract(e.elementGroup?.children),
      ])
      .filter(Boolean);
  const n = s.slideProperties?.notesPage;
  return {
    id: s.objectId,
    number: i + 1,
    title:
      (s.pageElements || [])
        .filter((e) =>
          ["TITLE", "CENTERED_TITLE"].includes(e.shape?.placeholder?.type),
        )
        .map((e) => read(e.shape.text))
        .find(Boolean) || "",
    text: extract(s.pageElements).join("\n"),
    notes: read(
      n?.pageElements?.find(
        (e) => e.objectId === n.notesProperties?.speakerNotesObjectId,
      )?.shape?.text,
    ),
  };
}
export async function sync(old, files, load, status) {
  const cache = new Map(old.map((d) => [d.id, d])),
    decks = [];
  for (const f of files) {
    status(decks.length + 1, files.length, f.name);
    const d = cache.get(f.id);
    const slides =
      d &&
      d.slides.every((s) => typeof s.title === "string") &&
      d.modifiedTime === f.modifiedTime &&
      d.version === f.version
        ? d.slides
        : (await load(f.id)).slides.map(slide);
    decks.push({ ...f, slides });
  }
  return decks.sort((a, b) => a.name.localeCompare(b.name, "it"));
}
export function terms(q) {
  return (q.match(/"[^"]+"|[^\s"]+/g) || []).map((t) =>
    t.replaceAll('"', "").toLowerCase(),
  );
}
export function matches(text, words, any) {
  const t = text.toLowerCase();
  return !words.length || words[any ? "some" : "every"]((w) => t.includes(w));
}
