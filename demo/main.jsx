import Performance from "./Performance.jsx";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import papers from "./papers.json";
import cases from "./cases.json";
import { findEvidence } from "./evidence.mjs";
import {
  Search,
  BookmarkBorder,
  Bookmark,
  History,
  CompareArrows,
  QueryStats,
  Speed,
  DarkModeOutlined,
  LightModeOutlined,
  ArrowForward,
  Close,
  OpenInNew,
  LayersOutlined,
  Check,
} from "@mui/icons-material";
import "./workspace.css";

const tabs = ["Discover", "Saved", "Compare", "History", "Lab", "Performance"];
const icons = [Search, BookmarkBorder, CompareArrows, History, QueryStats, Speed];
const seed = "";
function source(p) {
  return /^https?:\/\/(?:www\.)?arxiv\.org\/pdf\/[\w./-]+$/.test(p.pdfUrl || "")
    ? p.pdfUrl.replace(/^http:/, "https:")
    : "";
}
const key = (p) => p.id || source(p) || p.title;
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
  const [question, setQuestion] = useState("");
  const [citation, setCitation] = useState(null);
  const contextRef = useRef(null);
  useEffect(() => {
    if (citation) contextRef.current?.scrollIntoView({ block: "nearest" });
  }, [citation]);
  const [mode, setMode]=useState("keyword");
  const [busy, setBusy]=useState(false);
  const [error,setError]=useState("");
  const worker=useRef(null);
  const timer=useRef(null);
  function stop(){
    worker.current?.terminate();
    worker.current=null;
    clearTimeout(timer.current);
    setBusy(false);
  }
  useEffect(()=>()=>{worker.current?.terminate();clearTimeout(timer.current);},[]);
  function ask(e) {
    e.preventDefault();
    if (!question.trim() || busy) return;
    setError("");setCitation(null);
    const complete=result=>{
      clearTimeout(timer.current);
      setBusy(false);
      record({paper,question,mode,view:"Abstract",result,at:Date.now()});
      setQuestion("");
    };
    if(mode==="keyword")return complete(findEvidence(paper.summary,question));
    setBusy(true);
    function fail(){stop();setError("Semantic search could not finish. Try a shorter abstract or keyword search.");}
    try{
      worker.current??=new Worker("./semantic-worker.mjs",{type:"module"});
      worker.current.onmessage=({data})=>data.error?fail():complete(data);
      worker.current.onerror=fail;
      timer.current=setTimeout(fail,90000);
      worker.current.postMessage({text:paper.summary,question});
    }catch{fail()}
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
          <a href={pdf} target="_blank" rel="noreferrer">
            Read PDF on arXiv <OpenInNew />
          </a>
        )}
      </div>
      <h2>{paper.title}</h2>
      <p>{paper.authors.join(", ")}</p>
      <div className="cw-split">
        <article>
          <h3>Abstract</h3>
          <p className="cw-body">{paper.summary}</p>
        </article>
        <article>
          <h3>Find evidence</h3>
          <p>
            Choose a term or enter a question to locate exact sentences in this
            abstract.
          </p>
          <div className="cw-line">
            {[...new Set(paper.title.match(/[a-zA-Z-]{5,}/g) || [])]
              .slice(0, 3)
              .map((t) => (
                <button
                  className="active"
                  key={t}
                  disabled={busy} onClick={() => setQuestion(t)}
                >
                  {t}
                </button>
              ))}
          </div>
          <form onSubmit={ask}>
            <textarea
              maxLength={500} disabled={busy}

              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Search for a claim or keyword"
              aria-label="Question"
            />
            <div className="cw-line">
              <select aria-label="Search method" value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);setError("");}}>
                  <option value="keyword">Keyword</option>
                  <option value="MiniLM">Semantic · MiniLM</option>
                </select>
              <button className="primary" disabled={busy||!question.trim()}>
                Find passages <ArrowForward />
              </button>
            </div>
          </form>
          <small>{mode==="keyword"?"Keyword matching · Runs in this browser":"Ranks passages by meaning on this device. First use downloads about 33 MB. Check context before citing."}</small>
          {busy&&<button onClick={stop}>Searching on device… Cancel</button>}
          {error&&<p role="status">{error}</p>}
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
function Lab() {
  const [rows, update] = useState([]);
  function run() {
    update(
      cases.flatMap((p) =>
        p.questions.map(([q, n]) => {
          const hit = findEvidence(p.sentences.join(" "), q).passages[0]?.quote;
          return {
            q,
            hit,
            expected: p.sentences[n],
            correct: hit === p.sentences[n],
          };
        }),
      ),
    );
  }
  return (
    <>
      <p>
        Run the same keyword retriever on 24 labeled questions from four
        synthetic mini-papers. Check whether each top passage actually answers
        the question.
      </p>
      <button className="primary" onClick={run}>
        {rows.length ? "Run again" : "Run 24 questions"} <ArrowForward />
      </button>
      {rows.length > 0 && (
        <>
          <div className="cw-split">
            <article>
              <small>RIGHT FIRST PASSAGE</small>
              <h2>{rows.filter((r) => r.correct && r.expected).length} / 16</h2>
              Answerable questions
            </article>
            <article>
              <small>UNSUPPORTED MATCHES</small>
              <h2>
                {rows.filter((r) => !r.correct && !r.expected).length} / 8
              </h2>
              Questions without evidence
            </article>
          </div>
          {rows.map((r) => (
            <article key={r.q}>
              <small>{r.correct ? "CORRECT" : "REVIEW"}</small>
              <h3>{r.q}</h3>
              <p>Retrieved · {r.hit || "No match"}</p>
              {!r.correct && <p>Expected · {r.expected || "No match"}</p>}
            </article>
          ))}
        </>
      )}
    </>
  );
}
function Workspace() {
  const prefix = "crew-public-v1:";
  const [saved, save] = useShelf(prefix + "saved", []),
    [history, log] = useShelf(prefix + "history", []),
    [dark, toggle] = useShelf(prefix + "dark", false);
  const [tab, setTab] = useState(location.hash === "#performance" ? "Performance" : "Discover"),
    [query, type] = useState(""),
    [term, search] = useState(seed),
    [pair, choose] = useState([]),
    [reader, open] = useState(null);
  const [paste, show] = useState(false);
  const [custom, add] = useShelf(prefix + "custom", []);
  const [remote, setRemote] = useState(null);
  const [message, notify] = useState("");
  const request = useRef(null);
  function go(next) {
    setTab(next);
    if(next==="Performance" || location.hash==="#performance")
      window.history.pushState(null,"",location.pathname+location.search+(next==="Performance"?"#performance":""));
  }
  useEffect(()=>{
    const sync=()=>setTab(location.hash==="#performance"?"Performance":"Discover");
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  function reset() {
    request.current?.abort();
    setRemote(null);
    notify("");
  }
  async function online() {
    const q = query.trim();
    if (!q) return;
    reset();
    const ctrl = new AbortController();
    request.current = ctrl;
    const timeout = setTimeout(() => ctrl.abort("timeout"), 95000);
    notify("Searching arXiv. The service may need a moment to start.");
    try {
      const response = await fetch(
        "https://compute-crew-search.onrender.com/api/summary/research-list?q=" +
          encodeURIComponent(q),
        { signal: ctrl.signal, credentials: "omit" },
      );
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!ctrl.signal.aborted) {
        setRemote(
          data.filter((p) => p.title && p.summary && Array.isArray(p.authors)),
        );
        search(q);
        notify("Live arXiv results");
      }
    } catch {
      if (!ctrl.signal.aborted || ctrl.signal.reason === "timeout")
        notify(
          "Live search unavailable. You can still search the local collection.",
        );
    } finally {
      clearTimeout(timeout);
    }
  }
  const catalog = [...custom, ...papers];
  const filtered = catalog.filter((p) =>
    term
      .toLowerCase()
      .split(/\s+/)
      .every((word) =>
        [p.title, p.summary, ...p.authors]
          .join(" ")
          .toLowerCase()
          .includes(word),
      ),
  );
  const dialog = useRef(null);
  useEffect(() => {
    if (reader) dialog.current?.showModal();
  }, [reader]);
  const items =
    tab === "Saved" ? saved : tab === "Compare" ? pair : (remote ?? filtered);
  const member = (arr, p) => arr.some((a) => key(a) === key(p));
  const change = (arr, p) =>
    member(arr, p) ? arr.filter((a) => key(a) !== key(p)) : [p, ...arr];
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
          <a
            href="https://compute-crew.sugaryhinny1026.chatgpt.site/walkthrough.mp4"
            target="_blank"
            rel="noreferrer"
          >
            Walkthrough <OpenInNew />
          </a>
          <button onClick={() => toggle(!dark)}>
            {dark ? <LightModeOutlined /> : <DarkModeOutlined />}
            {dark ? "Light" : "Dark"} mode
          </button>
          <a
            href="https://github.com/Vaibhav2040/Compute-Crew/tree/v2/evidence-retrieval"
            target="_blank"
            rel="noreferrer"
          >
            Source code <OpenInNew />
          </a>
        </div>
      </aside>
      <main>
        <div className="cw-top">
          <small>RESEARCH LIBRARY &nbsp; / &nbsp; {tab.toUpperCase()}</small>
          <button className="active" onClick={() => show(!paste)}>
            {paste ? "Close" : "+ Add abstract"}
          </button>
        </div>
        {paste && (
          <article>
            <h3>Add a paper</h3>
            <p>Saved in this browser only. Use public research text.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.target);
                const title = f.get("title").trim(),
                  summary = f.get("summary").trim();
                if (!title || !summary) return;
                const p = {
                  title,
                  summary,
                  authors: ["Your collection"],
                  local: true,
                  id: crypto.randomUUID(),
                };
                add([p, ...custom]);
                show(false);
                type("");
                reset();
                search("");
                go("Discover");
                open(p);
              }}
            >
              <input
                required
                name="title"
                maxLength={160}
                placeholder="Paper title"
                aria-label="Paper title"
              />
              <textarea
                required
                name="summary"
                maxLength={15000}
                placeholder="Paste abstract"
                aria-label="Paste abstract"
              />
              <button className="primary">Add and read</button>
            </form>
          </article>
        )}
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
            <p>Search your collection or send a query to arXiv.</p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                {
                  reset();
                  search(query.trim());
                }
              }}
            >
              <Search />
              <input
                type="search"
                maxLength={300}
                aria-label="Search collection or arXiv"
                value={query}
                onChange={(e) => type(e.target.value)}
                placeholder="Topic or keyword"
              />
              <button className="primary">
                Search local <ArrowForward />
              </button>
            </form>
            <button
              className="primary"
              style={{ position: "relative", marginTop: 10 }}
              disabled={!query.trim() || message.startsWith("Searching")}
              onClick={online}
            >
              Search live arXiv <OpenInNew />
            </button>
          </header>
        ) : (
          <h1>
            {tab === "Saved"
              ? "Saved papers"
              : tab === "Compare"
                ? "Compare papers"
                : tab === "Lab"
                  ? "Retrieval lab"
                  : tab === "Performance" ? "Performance" : "Question history"}
          </h1>
        )}
        {tab === "Discover" && message && <p role="status">{message}</p>}
        {tab === "Discover" && (
          <div className="cw-heading">
            <h2>{term || "Research collection"}</h2>
            <span>{items.length + " papers"}</span>
          </div>
        )}
        {tab === "Discover" && term && (
          <button
            onClick={() => {
              reset();
              search("");
              type("");
            }}
          >
            Clear search <Close />
          </button>
        )}
        {tab === "Discover" && !items.length && (
          <p>No results. Try a broader topic.</p>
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
                    {p.local
                      ? "LOCAL ABSTRACT"
                      : "arXiv · " + p.published.slice(0, 10)}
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
                    {p.local && (
                      <button
                        onClick={() => {
                          add(custom.filter((x) => key(x) !== key(p)));
                          save(saved.filter((x) => key(x) !== key(p)));
                          choose(pair.filter((x) => key(x) !== key(p)));
                          log(history.filter((x) => key(x.paper) !== key(p)));
                        }}
                      >
                        Remove abstract
                      </button>
                    )}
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
        {tab === "Lab" && <Lab />}
        {tab === "Performance" && <Performance />}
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

createRoot(document.getElementById("root")).render(<Workspace />);
