import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  Search,
  BookmarkBorder,
  Bookmark,
  History,
  CompareArrows,
  QueryStats,
  DarkModeOutlined,
  LightModeOutlined,
  ArrowForward,
  AutoStoriesOutlined,
  Close,
  Logout,
  OpenInNew,
  LayersOutlined,
  Check,
} from "@mui/icons-material";
import "./workspace.css";

const api =
  (process.env.REACT_APP_API_URL || "").replace(/\/$/, "") + "/api/summary";
const tabs = ["Discover", "Saved", "Compare", "History", "Usage"];
const icons = [Search, BookmarkBorder, CompareArrows, History, QueryStats];
const seed = "Retrieval augmented generation";
function source(p) {
  return /^https?:\/\/(?:www\.)?arxiv\.org\/pdf\/[\w./-]+$/.test(p.pdfUrl || "")
    ? p.pdfUrl.replace(/^http:/, "https:")
    : "";
}
const key = (p) => source(p) || p.title;
async function call(path, signal, body) {
  const r = await fetch(api + path, {
    signal,
    headers: { Authorization: "Bearer " + localStorage.getItem("token"), ...(body ? {"Content-Type":"application/json"} : {}) },
    ...(body
      ? {
          method: "POST",
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (r.status === 401) {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    window.location.assign("/login");
    throw Error("Sign in again");
  }
  if (!r.ok)
    throw Error(
      r.status === 503
        ? "Models or job service unavailable. Try keyword search."
        : r.status === 413
          ? "Paper exceeds the model limit. Try the abstract."
          : r.status === 404
            ? "Service unavailable. Check the backend configuration."
            : "Request failed. Check the service and retry.",
    );
  return r.json();
}
function Art({ index = 0 }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 120"
      className={"cw-art tone" + (index % 4)}
    >
      {Array.from({ length: 22 }, (_, i) => (
        <ellipse
          key={i}
          cx="53"
          cy="61"
          rx={18 + i * 1.5}
          ry={41 + i * 0.65}
          transform={`rotate(${i * 5 + index * 33} 50 60) translate(${i * 0.7} 0)`}
        />
      ))}
    </svg>
  );
}
function useShelf(name, initial) {
  const [value, set] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(name)) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(name, JSON.stringify(value));
    } catch {
      /* Session-only when storage is blocked. */
    }
  }, [name, value]);
  return [value, set];
}
function Reader({ paper, close, record, previous }) {
  const pdf = source(paper);
  const [view, setView] = useState("Abstract"),
    [mode, setMode] = useState("keyword"),
    [question, setQuestion] = useState("");
  const [progress, setProgress] = useState(""),
    [error, setError] = useState(""),
    [citation, setCitation] = useState(null);
  const ctrl = useRef(null);
  const contextRef = useRef(null);
  useEffect(() => {
    if (citation) contextRef.current?.scrollIntoView({ block: "nearest" });
  }, [citation]);
  useEffect(() => () => ctrl.current?.abort(), []);
  async function ask(e) {
    e.preventDefault();
    if (!question.trim() || progress) return;
    const controller = new AbortController();
    ctrl.current = controller;
    const signal = controller.signal;
    const timeout = setTimeout(() => controller.abort(), 210000);
    setProgress("Searching " + view.toLowerCase() + "…");
    setError("");
    setCitation(null);
    try {
      let result;
      if (view === "PDF")
        result = await call("/extract-pdf-text", signal, {
          pdfUrl: pdf,
          question,
          mode,
        });
      else if (mode === "keyword")
        result = await call("/abstract-evidence", signal, {
          text: paper.summary,
          question,
        });
      else {
        const { id } = await call("/jobs", signal, {
          text: paper.summary,
          question,
          mode,
        });
        while (!signal.aborted) {
          const data = await call("/jobs/" + encodeURIComponent(id), signal);
          if (data.state === "completed") {
            result = data.result;
            break;
          }
          if (data.state === "failed")
            throw Error(
              "Analysis failed. Check the model worker or try keyword search.",
            );
          setProgress(
            data.state === "queued" ? "Queued…" : "Analyzing abstract…",
          );
          await new Promise((resolve) => setTimeout(resolve, 900));
        }
      }
      if (signal.aborted) throw Error("Stopped");
      record({ paper, question, mode, view, result, at: Date.now() });
      setQuestion("");
    } catch (err) {
      setError(signal.aborted ? "Search stopped." : err.message);
    } finally {
      clearTimeout(timeout);
      setProgress("");
    }
  }
  return (
    <section
      className="cw-reader"
      role="dialog"
      aria-modal="true"
      aria-label="Paper reader"
    >
      <div className="cw-line">
        <button onClick={close}>
          <Close /> Close reader
        </button>
        {pdf && (
          <Link to={"/viewer?pdfUrl=" + encodeURIComponent(pdf)}>
            Original viewer <OpenInNew />
          </Link>
        )}
      </div>
      <h2>{paper.title}</h2>
      <p>{paper.authors.join(", ")}</p>
      <div className="cw-split">
        <article>
          <div className="cw-line">
            {["Abstract", "PDF"].map((v) => (
              <button
                className={view === v ? "active" : ""}
                disabled={!!progress || (v === "PDF" && !pdf)}
                onClick={() => {
                  setView(v);
                  setCitation(null);
                }}
                key={v}
              >
                {v}
              </button>
            ))}
            {pdf && (
              <a href={pdf} target="_blank" rel="noreferrer">
                Open PDF ↗
              </a>
            )}
          </div>
          {view === "PDF" ? (
            <iframe src={pdf} title="Research PDF" />
          ) : (
            <p className="cw-body">{paper.summary}</p>
          )}
        </article>
        <article>
          <h3>Ask this paper</h3>
          <form onSubmit={ask}>
            <textarea
              maxLength={500}
              disabled={!!progress}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                "Search the " + view.toLowerCase() + " for evidence…"
              }
              aria-label="Question"
            />
            <div className="cw-line">
              <select
                aria-label="Retrieval method"
                disabled={!!progress}
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="keyword">Keyword</option>
                <option value="semantic">Semantic AI</option>
              </select>
              <button
                className="primary"
                disabled={!!progress || !question.trim()}
              >
                Ask <ArrowForward />
              </button>
            </div>
          </form>
          <small>
            Each question searches the selected source independently.
          </small>
          {progress && (
            <button onClick={() => ctrl.current.abort()}>
              {progress} Stop waiting
            </button>
          )}
          <p role="status">{error}</p>
          {citation && (
            <div className="cw-context" ref={contextRef}>
              <button onClick={() => setCitation(null)}>
                <Close /> {citation.scope} · characters {citation.start + 1}–
                {citation.end}
              </button>
              <p>
                {citation.before}
                <mark>{citation.quote}</mark>
                {citation.after}
              </p>
            </div>
          )}
          {previous.map((item) => (
            <div className="cw-answer" key={item.at}>
              <small>
                {item.view} · {item.mode}
              </small>
              <h4>{item.question}</h4>
              {!item.result.passages?.length && (
                <p>No matching passage found.</p>
              )}
              {item.result.passages?.map((hit, i) => (
                <div key={hit.start}>
                  <p>{hit.quote}</p>
                  <button
                    className="active"
                    onClick={() =>
                      setCitation({
                        ...hit,
                        scope: item.view,
                        before:
                          hit.before ??
                          paper.summary.slice(
                            Math.max(0, hit.start - 120),
                            hit.start,
                          ),
                        after:
                          hit.after ??
                          paper.summary.slice(hit.end, hit.end + 120),
                      })
                    }
                  >
                    [{i + 1}] Show context
                  </button>
                </div>
              ))}
            </div>
          ))}
        </article>
      </div>
    </section>
  );
}
export default function Workspace({ user }) {
  const prefix =
    "crew:" + (user._id || user.id || user.email || user.name) + ":";
  const [saved, save] = useShelf(prefix + "saved", []),
    [history, log] = useShelf(prefix + "history", []),
    [dark, toggle] = useShelf(prefix + "dark", false);
  const [tab, go] = useState("Discover"),
    [query, type] = useState(""),
    [term, search] = useState(seed),
    [papers, list] = useState([]),
    [error, report] = useState(""),
    [busy, loading] = useState(true);
  const [pair, choose] = useState([]),
    [reader, open] = useState(null),
    [retry, reload] = useState(0);
  const dialog = useRef(null);
  useEffect(() => {
    const c = new AbortController();
    loading(true);
    report("");
    list([]);
    const timer = setTimeout(() => c.abort("timeout"), 25000);
    call("/research-list?q=" + encodeURIComponent(term), c.signal)
      .then((rows) => {
        if (!c.signal.aborted)
          list(
            rows.filter(
              (p) => p.title && p.summary && Array.isArray(p.authors),
            ),
          );
      })
      .catch(() => {
        if (!c.signal.aborted || c.signal.reason === "timeout")
          report("Couldn’t load papers from arXiv.");
      })
      .finally(() => {
        clearTimeout(timer);
        if (!c.signal.aborted || c.signal.reason === "timeout") loading(false);
      });
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [term, retry]);
  useEffect(() => {
    if (reader) dialog.current?.showModal();
  }, [reader]);
  const items = tab === "Saved" ? saved : tab === "Compare" ? pair : papers;
  const member = (arr, p) => arr.some((a) => key(a) === key(p));
  const change = (arr, p) =>
    member(arr, p) ? arr.filter((a) => key(a) !== key(p)) : [p, ...arr];
  const usage = history.filter((h) => h.mode === "semantic");
  const costs = usage.map((h) => h.result.usage?.estimatedApiUsd);
  return (
    <div className={"cw" + (dark ? " night" : "")}>
      <aside>
        <div className="cw-brand">
          <LayersOutlined /> Compute Crew
        </div>
        <small>WORKSPACE</small>
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <button
                key={t}
                className={t === tab ? "active" : ""}
                onClick={() => go(t)}
              >
                <Icon />
                {t}
                {i === 1 || i === 2 ? (
                  <b>{i === 1 ? saved.length : pair.length}</b>
                ) : null}
              </button>
            );
          })}
        </nav>
        <div className="cw-bottom">
          <Link to="/user-summaries">
            <AutoStoriesOutlined /> My summaries
          </Link>
          <button onClick={() => toggle(!dark)}>
            {dark ? <LightModeOutlined /> : <DarkModeOutlined />}
            {dark ? "Light" : "Dark"} mode
          </button>
          <div className="cw-profile">
            <strong>{user.name?.[0] || "U"}</strong>
            <span>{user.name || "Researcher"}</span>
            <button
              aria-label="Sign out"
              onClick={() => {
                localStorage.removeItem("user");
                localStorage.removeItem("token");
                window.location.assign("/login");
              }}
            >
              <Logout />
            </button>
          </div>
        </div>
      </aside>
      <main>
        <div className="cw-top">
          <small>RESEARCH LIBRARY &nbsp; / &nbsp; {tab.toUpperCase()}</small>
          <Link className="cw-mobile-summaries" to="/user-summaries">
            My summaries
          </Link>
          <Link to="/classic">
            Classic view <OpenInNew />
          </Link>
        </div>
        {tab === "Discover" ? (
          <header>
            <svg
              viewBox="0 0 460 220"
              aria-hidden="true"
              preserveAspectRatio="none"
            >
              {Array.from({ length: 36 }, (_, i) => (
                <path
                  key={i}
                  d={`M0 ${30 + i * 6} C180 ${260 - i * 5} 210 ${-140 + i * 8} 490 ${70 + i * 4}`}
                />
              ))}
            </svg>
            <h1>Discover research</h1>
            <p>Search arXiv papers and trace answers to the source.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (query.trim()) {
                  search(query.trim());
                  reload((x) => x + 1);
                }
              }}
            >
              <Search />
              <input
                type="search"
                required
                aria-label="Search arXiv"
                value={query}
                onChange={(e) => type(e.target.value)}
                placeholder="Topic or keyword"
              />
              <button className="primary">
                Search <ArrowForward />
              </button>
            </form>
          </header>
        ) : (
          <h1>
            {tab === "Saved"
              ? "Saved papers"
              : tab === "Compare"
                ? "Compare papers"
                : tab === "Usage"
                  ? "Model usage"
                  : "Question history"}
          </h1>
        )}
        {tab === "Discover" && (
          <div className="cw-heading">
            <h2>{term}</h2>
            <span>{busy ? "Searching…" : items.length + " papers"}</span>
          </div>
        )}
        {tab === "Discover" && error && (
          <button role="alert" onClick={() => reload((x) => x + 1)}>
            {error} Retry
          </button>
        )}
        {tab === "Discover" && !busy && !error && !items.length && (
          <p>No results. Try a broader search.</p>
        )}
        {tab === "Saved" && !items.length && (
          <p>Bookmark a paper in Discover to save it on this device.</p>
        )}
        {tab === "Compare" && pair.length < 2 && (
          <button className="active" onClick={() => go("Discover")}>
            Select {2 - pair.length} more {pair.length ? "paper" : "papers"} in
            Discover <ArrowForward />
          </button>
        )}
        {tab === "Discover" && pair.length === 2 && (
          <button className="active" onClick={() => go("Compare")}>
            Compare selected papers <ArrowForward />
          </button>
        )}
        {["Discover", "Saved", "Compare"].includes(tab) && (
          <div className={tab === "Compare" ? "cw-split" : "cw-list"}>
            {items.map((p, i) => (
              <article key={key(p)} className="cw-paper">
                <Art index={i} />
                <div>
                  <small>
                    arXiv &nbsp; · &nbsp; {p.published?.slice(0, 10)}
                  </small>
                  <button className="cw-title" onClick={() => open(p)}>
                    {p.title}
                  </button>
                  <span>
                    {p.authors.slice(0, 3).join(", ")}
                    {p.authors.length > 3 ? " et al." : ""}
                  </span>
                  <p>{p.summary}</p>
                  <div className="cw-line">
                    <button className="read" onClick={() => open(p)}>
                      Read & ask <ArrowForward />
                    </button>
                    <button
                      aria-pressed={member(pair, p)}
                      disabled={!member(pair, p) && pair.length === 2}
                      onClick={() => choose(change(pair, p))}
                    >
                      {member(pair, p) ? <Check /> : <CompareArrows />}
                      {member(pair, p) ? "Remove" : "Compare"}
                    </button>
                    <button
                      aria-label={member(saved, p) ? "Unsave" : "Save paper"}
                      onClick={() => save(change(saved, p))}
                    >
                      {member(saved, p) ? <Bookmark /> : <BookmarkBorder />}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
        {tab === "History" && (
          <>
            <div className="cw-line">
              <p>Last 40 questions on this device</p>
              <button disabled={!history.length} onClick={() => log([])}>
                Clear history
              </button>
            </div>
            {history.map((h) => (
              <article key={h.at}>
                <small>
                  {new Date(h.at).toLocaleString()} · {h.view}
                </small>
                <button className="cw-title" onClick={() => open(h.paper)}>
                  {h.question}
                </button>
                <span>{h.paper.title}</span>
              </article>
            ))}
          </>
        )}
        {tab === "Usage" && (
          <>
            <p>
              Semantic searches in your local history. Clearing history also
              clears this report.
            </p>
            <article>
              <small>ESTIMATED API FEES · USD</small>
              <h2>
                {costs.some((c) => c == null)
                  ? "Incomplete"
                  : "$" + costs.reduce((a, b) => a + b, 0).toFixed(6)}
              </h2>
              {usage.length} semantic searches
            </article>
            {usage.map(({ at, question, result: { usage: u } }) => (
              <article key={at}>
                <h3>{question}</h3>
                <p>
                  {u?.calls?.length
                    ? [
                        ...new Set(
                          u.calls.map((c) => c.provider + " / " + c.model),
                        ),
                      ].join(", ")
                    : "No model calls recorded"}
                </p>
                <span>
                  Input tokens {u?.inputTokens ?? "unknown"} · Output tokens{" "}
                  {u?.outputTokens ?? "unknown"} ·{" "}
                  {u?.estimatedApiUsd == null
                    ? "Cost unknown"
                    : "$" + u.estimatedApiUsd.toFixed(6)}
                </span>
              </article>
            ))}
          </>
        )}
      </main>
      {reader && (
        <dialog ref={dialog} onCancel={() => open(null)}>
          <Reader
            paper={reader}
            close={() => open(null)}
            record={(item) => log([item, ...history].slice(0, 40))}
            previous={history.filter((h) => key(h.paper) === key(reader))}
          />
        </dialog>
      )}
    </div>
  );
}
