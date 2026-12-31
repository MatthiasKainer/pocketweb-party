// PocketWeb interactive search UI: Pfusch, progressively enhancing static HTML.
import { pfusch, html, script } from "/assets/pfusch.min.js";

pfusch("pocket-search", { query: "", documents: [], ready: false, error: "" }, (state) => [
  script(() => {
    fetch("/search/index.json")
      .then((r) => {
        if (!r.ok) throw new Error("index unavailable");
        return r.json();
      })
      .then((data) => {
        if (!Array.isArray(data.documents)) throw new Error("invalid index");
        state.documents = data.documents;
        state.ready = true;
      })
      .catch(() => {
        state.error = "Local index could not be loaded.";
        state.ready = true;
      });
  }),
  html.div(
    html.label({ for: "pocket-query" }, "Search the local index"),
    html.input({
      id: "pocket-query",
      type: "search",
      placeholder: "Find people, pages and ideas",
      value: state.query,
      input: (event) => { state.query = event.target.value; },
    }),
    !state.ready
      ? html.p("Loading local index…")
      : state.error
        ? html.p(state.error)
        : html.div(
            html.p(state.documents.length + " indexed pages and links"),
            html.ul(
              ...state.documents
                .filter((doc) => {
                  const needle = state.query.trim().toLowerCase();
                  return !needle || [doc.title, doc.description, doc.url].join(" ").toLowerCase().includes(needle);
                })
                .slice(0, 100)
                .map((doc) =>
                  html.li(
                    html.a({ href: doc.url }, doc.title),
                    html.small(doc.description)
                  )
                )
            )
          )
  )
]);
