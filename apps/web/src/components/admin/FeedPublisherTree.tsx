"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { adminApi, call, Modal, usePrompt, useToast } from "./client";
import { ResourceForm, type Fld } from "./ResourceManager";
import { Badge, EmptyState, fmtDate } from "./ui";

type Publisher = {
  id: string;
  name: string;
  siteUrl?: string | null;
  active: boolean;
  _count?: { feeds: number };
};

type Feed = {
  id: string;
  name: string;
  feedUrl: string;
  language: string;
  publisherId?: string | null;
  publisher?: { id: string; name: string } | null;
  category?: { nameEn: string } | null;
  location?: { name: string } | null;
  reach: string;
  trusted: boolean;
  autoPublish: boolean;
  attachSourceUrl: boolean;
  active: boolean;
  lastFetchedAt?: string | null;
  lastError?: string | null;
  _count?: { ingestItems: number };
};

const LANGS = [
  { value: "", label: "All languages" },
  { value: "en", label: "English" },
  { value: "te", label: "Telugu" },
  { value: "hi", label: "Hindi" },
];

const PRODUCT_LANGS = ["en", "te", "hi"] as const;

const LANG_LABEL: Record<string, string> = {
  en: "English",
  te: "Telugu",
  hi: "Hindi",
};

function langLabel(code: string) {
  return LANG_LABEL[code.toLowerCase()] ?? code.toUpperCase();
}

/** Languages not yet used by any feed under this publisher (ignore UI lang filter). */
function missingLanguages(publisherFeeds: Feed[]): Array<{ value: string; label: string }> {
  const have = new Set(publisherFeeds.map((f) => (f.language || "en").toLowerCase()));
  return PRODUCT_LANGS.filter((c) => !have.has(c)).map((c) => ({ value: c, label: LANG_LABEL[c] }));
}

/** Group feeds by language (stable order: en, te, hi, then others). */
function byLanguage(feeds: Feed[]): Array<{ code: string; feeds: Feed[] }> {
  const order = ["en", "te", "hi"];
  const map = new Map<string, Feed[]>();
  for (const f of feeds) {
    const code = (f.language || "en").toLowerCase();
    const list = map.get(code) ?? [];
    list.push(f);
    map.set(code, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.category?.nameEn ?? "").localeCompare(b.category?.nameEn ?? "") || a.name.localeCompare(b.name));
  }
  const codes = [...map.keys()].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia === -1 && ib === -1) return a.localeCompare(b);
    if (ia === -1) return 1;
    if (ib === -1) return -1;
    return ia - ib;
  });
  return codes.map((code) => ({ code, feeds: map.get(code)! }));
}

const feedFields = (publisherId?: string, language?: string): Fld[] => [
  { key: "name", label: "Section name", required: true, placeholder: "Politics, Sports, District…" },
  {
    key: "feedUrl",
    label: "Feed URL (RSS, Atom, news-sitemap, sitemap, or JSON Feed)",
    type: "url",
    required: true,
    full: true,
  },
  { key: "siteUrl", label: "Site URL", type: "url", full: true },
  {
    key: "language",
    label: "Language",
    type: "select",
    required: true,
    default: language && PRODUCT_LANGS.includes(language as (typeof PRODUCT_LANGS)[number]) ? language : "en",
    options: [
      { value: "en", label: "English (en)" },
      { value: "te", label: "Telugu (te)" },
      { value: "hi", label: "Hindi (hi)" },
    ],
  },
  {
    key: "publisherId",
    label: "Publisher",
    type: "select",
    optionsFrom: { resource: "sourcepublishers", labelKey: "name" },
    default: publisherId ?? "",
    emptyLabel: "Ungrouped",
  },
  { key: "categoryId", label: "Default category", type: "select", optionsFrom: { resource: "categories", labelKey: "nameEn" } },
  {
    key: "locationId",
    label: "Default location",
    type: "select",
    optionsFrom: { resource: "locations", labelKey: "name", labelExtraKey: "level" },
  },
  {
    key: "reach",
    label: "Reach",
    type: "select",
    required: true,
    default: "NATIONAL",
    options: [
      { value: "LOCAL", label: "Local" },
      { value: "DISTRICT", label: "District" },
      { value: "STATE", label: "State" },
      { value: "NATIONAL", label: "National" },
    ],
  },
  { key: "active", label: "Active", type: "checkbox", default: true },
  { key: "trusted", label: "Trusted source", type: "checkbox", default: true },
  { key: "autoPublish", label: "Allow auto-publish", type: "checkbox", default: true },
  { key: "attachSourceUrl", label: "Show Read full story (article link)", type: "checkbox", default: false },
  { key: "searchImageFallback", label: "Use Infacts logo cover when no photo", type: "checkbox", default: true },
  { key: "pollMinutes", label: "Poll interval (minutes)", type: "number", default: 15 },
];

const publisherFields: Fld[] = [
  { key: "name", label: "Company / outlet name", required: true, placeholder: "Eenadu, The Hindu…" },
  { key: "siteUrl", label: "Site URL", type: "url", full: true },
  { key: "active", label: "Active", type: "checkbox", default: true },
];

export default function FeedPublisherTree({ canEdit }: { canEdit: boolean }) {
  const [publishers, setPublishers] = useState<Publisher[]>([]);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [lang, setLang] = useState("");
  const [open, setOpen] = useState<Record<string, boolean>>({ __ungrouped: true });
  const [modal, setModal] = useState<null | {
    kind: "publisher" | "feed";
    row?: any;
    publisherId?: string;
    language?: string;
  }>(null);
  const [langPicker, setLangPicker] = useState<null | { publisherId: string; options: Array<{ value: string; label: string }> }>(
    null
  );
  const { notify, toastNode } = useToast();
  const { confirm: askConfirm, promptNode } = usePrompt();

  function openAddLanguage(publisherId: string) {
    const publisherFeeds = feeds.filter((f) => f.publisherId === publisherId);
    const options = missingLanguages(publisherFeeds);
    if (options.length === 0) {
      notify("All languages already added", true);
      return;
    }
    setLangPicker({ publisherId, options });
  }

  const load = useCallback(async () => {
    try {
      const [p, f] = await Promise.all([
        call<{ items: Publisher[] }>("GET", `${adminApi("r/sourcepublishers")}?limit=200`),
        call<{ items: Feed[] }>("GET", `${adminApi("r/sourcefeeds")}?limit=200`),
      ]);
      setPublishers(p.items);
      setFeeds(f.items);
      setOpen((prev) => {
        const next = { ...prev };
        for (const pub of p.items) {
          if (next[pub.id] === undefined) next[pub.id] = true;
        }
        return next;
      });
    } catch (e) {
      notify((e as Error).message, true);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredFeeds = useMemo(
    () => (lang ? feeds.filter((f) => f.language === lang) : feeds),
    [feeds, lang]
  );

  const groups = useMemo(() => {
    const byPub = new Map<string, Feed[]>();
    const ungrouped: Feed[] = [];
    for (const f of filteredFeeds) {
      if (f.publisherId) {
        const list = byPub.get(f.publisherId) ?? [];
        list.push(f);
        byPub.set(f.publisherId, list);
      } else ungrouped.push(f);
    }
    for (const list of byPub.values()) {
      list.sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name));
    }
    ungrouped.sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name));
    return { byPub, ungrouped };
  }, [filteredFeeds]);

  const visiblePublishers = useMemo(() => {
    if (!lang) return publishers;
    return publishers.filter((p) => (groups.byPub.get(p.id)?.length ?? 0) > 0);
  }, [publishers, groups, lang]);

  function toggle(id: string) {
    setOpen((o) => ({ ...o, [id]: !o[id] }));
  }

  async function removeFeed(id: string) {
    const ok = await askConfirm({
      title: "Delete feed",
      message: "Delete this feed?",
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await call("DELETE", `${adminApi("r/sourcefeeds")}/${id}`);
      notify("Feed deleted");
      load();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  async function removePublisher(id: string) {
    const ok = await askConfirm({
      title: "Delete publisher",
      message: "Delete this publisher? Feeds become ungrouped.",
      tone: "danger",
      confirmLabel: "Delete",
    });
    if (!ok) return;
    try {
      await call("DELETE", `${adminApi("r/sourcepublishers")}/${id}`);
      notify("Publisher deleted");
      load();
    } catch (e) {
      notify((e as Error).message, true);
    }
  }

  function FeedRow({ f, indentPx = 0 }: { f: Feed; indentPx?: number }) {
    return (
      <tr style={{ opacity: f.active ? 1 : 0.55 }}>
        <td>
          <div style={{ paddingLeft: indentPx }}>
            <div className="cell-title">{f.name}</div>
            <div className="cell-sub clip">
              <a href={f.feedUrl} target="_blank" rel="noreferrer">
                {f.feedUrl}
              </a>
            </div>
          </div>
        </td>
        <td>
          <Badge>{f.language.toUpperCase()}</Badge>
        </td>
        <td>{f.category?.nameEn ?? "—"}</td>
        <td>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <Badge>{f.reach}</Badge>
            {f.trusted && <Badge tone="success">Trusted</Badge>}
            {f.autoPublish && <Badge tone="info">Auto</Badge>}
            {f.attachSourceUrl && <Badge tone="info">Read link</Badge>}
            {!f.active && <Badge tone="warning">Off · exclusive</Badge>}
          </div>
        </td>
        <td className="num">{f._count?.ingestItems ?? 0}</td>
        <td className="small muted">{f.lastFetchedAt ? fmtDate(f.lastFetchedAt, false) : "—"}</td>
        <td>
          {canEdit && (
            <div className="row-actions">
              <button className="btn sm" type="button" onClick={() => setModal({ kind: "feed", row: f })}>
                Edit
              </button>
              <button className="btn sm danger" type="button" onClick={() => removeFeed(f.id)}>
                Delete
              </button>
            </div>
          )}
        </td>
      </tr>
    );
  }

  return (
    <section className="card">
      <div className="card-head" style={{ flexWrap: "wrap", gap: 10 }}>
        <h2>Source feeds</h2>
        <div className="actions" style={{ marginLeft: "auto", flexWrap: "wrap" }}>
          <select className="select" aria-label="Language" value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGS.map((l) => (
              <option key={l.value || "all"} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
          {canEdit && (
            <>
              <button className="btn sm" type="button" onClick={() => setModal({ kind: "publisher" })}>
                Add publisher
              </button>
              <button className="btn sm primary" type="button" onClick={() => setModal({ kind: "feed" })}>
                Add feed
              </button>
            </>
          )}
        </div>
      </div>

      {visiblePublishers.length === 0 && groups.ungrouped.length === 0 ? (
        <div style={{ padding: 18 }}>
          <EmptyState
            title="No feed sources yet"
            hint="Add a publisher, then Add language and add sections (RSS/Atom, Google News sitemap, XML sitemap, or JSON Feed)."
          />
        </div>
      ) : (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Feed</th>
                <th>Lang</th>
                <th>Category</th>
                <th>Flags</th>
                <th className="num">Items</th>
                <th>Last fetch</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {visiblePublishers.map((p) => {
                const children = groups.byPub.get(p.id) ?? [];
                const expanded = open[p.id] !== false;
                const langGroups = byLanguage(children);
                const langs = langGroups.map((g) => langLabel(g.code)).join(" · ");
                return (
                  <Fragment key={p.id}>
                    <tr style={{ background: "var(--grey-50, #f7f7f8)" }}>
                      <td colSpan={7}>
                        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                          <button className="btn sm" type="button" onClick={() => toggle(p.id)} aria-expanded={expanded}>
                            {expanded ? "▾" : "▸"}
                          </button>
                          <strong>{p.name}</strong>
                          <span className="muted small">
                            {children.length} feed{children.length === 1 ? "" : "s"}
                            {langs ? ` · ${langs}` : ""}
                          </span>
                          {p.siteUrl && (
                            <a className="small" href={p.siteUrl} target="_blank" rel="noreferrer">
                              Site ↗
                            </a>
                          )}
                          <div className="spacer" />
                          {canEdit && (
                            <div className="row-actions">
                              <button className="btn sm" type="button" onClick={() => openAddLanguage(p.id)}>
                                Add language
                              </button>
                              <button
                                className="btn sm"
                                type="button"
                                onClick={() => setModal({ kind: "feed", publisherId: p.id })}
                              >
                                Add feed
                              </button>
                              <button className="btn sm" type="button" onClick={() => setModal({ kind: "publisher", row: p })}>
                                Edit
                              </button>
                              <button className="btn sm danger" type="button" onClick={() => removePublisher(p.id)}>
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                    {expanded &&
                      langGroups.map((g) => {
                        const langKey = `${p.id}:${g.code}`;
                        const langOpen = open[langKey] !== false;
                        return (
                          <Fragment key={langKey}>
                            <tr style={{ background: "var(--grey-100, #eeeef0)" }}>
                              <td colSpan={7}>
                                <div style={{ display: "flex", alignItems: "center", gap: 10, paddingLeft: 28, flexWrap: "wrap" }}>
                                  <button
                                    className="btn sm"
                                    type="button"
                                    onClick={() => toggle(langKey)}
                                    aria-expanded={langOpen}
                                  >
                                    {langOpen ? "▾" : "▸"}
                                  </button>
                                  <strong className="small">{langLabel(g.code)}</strong>
                                  <Badge>{g.code.toUpperCase()}</Badge>
                                  <span className="muted small">
                                    {g.feeds.length} section{g.feeds.length === 1 ? "" : "s"}
                                  </span>
                                  <div className="spacer" />
                                  {canEdit && (
                                    <button
                                      className="btn sm"
                                      type="button"
                                      onClick={() => setModal({ kind: "feed", publisherId: p.id, language: g.code })}
                                    >
                                      Add feed
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                            {langOpen && g.feeds.map((f) => <FeedRow key={f.id} f={f} indentPx={48} />)}
                          </Fragment>
                        );
                      })}
                  </Fragment>
                );
              })}

              {groups.ungrouped.length > 0 && (
                <Fragment key="__ungrouped">
                  <tr style={{ background: "var(--grey-50, #f7f7f8)" }}>
                    <td colSpan={7}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <button className="btn sm" type="button" onClick={() => toggle("__ungrouped")}>
                          {open.__ungrouped !== false ? "▾" : "▸"}
                        </button>
                        <strong>Ungrouped</strong>
                        <span className="muted small">{groups.ungrouped.length} feed(s)</span>
                      </div>
                    </td>
                  </tr>
                  {open.__ungrouped !== false &&
                    byLanguage(groups.ungrouped).map((g) => {
                      const langKey = `__ungrouped:${g.code}`;
                      const langOpen = open[langKey] !== false;
                      return (
                        <Fragment key={langKey}>
                          <tr style={{ background: "var(--grey-100, #eeeef0)" }}>
                            <td colSpan={7}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10, paddingLeft: 28, flexWrap: "wrap" }}>
                                <button
                                  className="btn sm"
                                  type="button"
                                  onClick={() => toggle(langKey)}
                                  aria-expanded={langOpen}
                                >
                                  {langOpen ? "▾" : "▸"}
                                </button>
                                <strong className="small">{langLabel(g.code)}</strong>
                                <Badge>{g.code.toUpperCase()}</Badge>
                                <span className="muted small">
                                  {g.feeds.length} section{g.feeds.length === 1 ? "" : "s"}
                                </span>
                                <div className="spacer" />
                                {canEdit && (
                                  <button
                                    className="btn sm"
                                    type="button"
                                    onClick={() => setModal({ kind: "feed", language: g.code })}
                                  >
                                    Add feed
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          {langOpen && g.feeds.map((f) => <FeedRow key={f.id} f={f} indentPx={48} />)}
                        </Fragment>
                      );
                    })}
                </Fragment>
              )}
            </tbody>
          </table>
        </div>
      )}

      {langPicker && (
        <Modal title="Add language" onClose={() => setLangPicker(null)}>
          <p className="muted small" style={{ marginBottom: 12 }}>
            Pick a language, then add the first feed section for it.
          </p>
          <div className="actions" style={{ flexWrap: "wrap", gap: 8 }}>
            {langPicker.options.map((o) => (
              <button
                key={o.value}
                className="btn primary"
                type="button"
                onClick={() => {
                  const { publisherId } = langPicker;
                  setLangPicker(null);
                  setModal({ kind: "feed", publisherId, language: o.value });
                }}
              >
                {o.label}
              </button>
            ))}
            <button className="btn" type="button" onClick={() => setLangPicker(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}

      {modal && (
        <Modal
          title={
            modal.kind === "publisher"
              ? modal.row
                ? "Edit publisher"
                : "Add publisher"
              : modal.row
                ? "Edit feed"
                : "Add feed"
          }
          onClose={() => setModal(null)}
        >
          <ResourceForm
            key={`${modal.kind}-${modal.row?.id ?? "new"}-${modal.publisherId ?? ""}-${modal.language ?? ""}`}
            resource={modal.kind === "publisher" ? "sourcepublishers" : "sourcefeeds"}
            fields={
              modal.kind === "publisher"
                ? publisherFields
                : feedFields(modal.publisherId ?? modal.row?.publisherId, modal.language ?? modal.row?.language)
            }
            row={modal.row}
            onCancel={() => setModal(null)}
            onDone={() => {
              setModal(null);
              notify("Saved");
              load();
            }}
          />
        </Modal>
      )}
      {promptNode}
      {toastNode}
    </section>
  );
}
