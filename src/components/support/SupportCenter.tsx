"use client";
/**
 * "Raise a Query" page body, shared by every client app (BWF, Abhi Vairavan, Fabloon). Copy this file as-is into the app and
 * render <SupportCenter /> on the app's own /support page. It only talks to the app's own /api/support/* proxy, which
 * adds the app's secret key and the signed-in user before calling the VAYRAHH hub. It styles itself with currentColor so
 * it follows the host app's light or dark theme; pass `accentClass` to match the app's primary button.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

interface FileMeta { id: string; name: string; kind: "image" | "audio"; type: string; size: number }
interface Message { id: string; from: "client" | "staff"; authorName: string; body: string; attachments: FileMeta[]; at: string }
interface Summary { id: string; number: number; type: string; status: string; subject: string; reporter: { name: string }; lastActivityAt: string; lastFrom: string }
interface Ticket extends Summary { body: string; createdAt: string; attachments: FileMeta[]; messages: Message[]; transcript: { status: string; text: string; language: string; error?: string } }
type Call = (path: string, init?: { method?: string; body?: unknown; raw?: Blob }) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const BASE = "/api/support";
const TYPES: Record<string, string> = { bug: "Bug", correction: "Correction", change_request: "Change request", question: "Question" };
const STATUS: Record<string, string> = { open: "Open", in_progress: "In progress", waiting_on_client: "Waiting on you", resolved: "Resolved", closed: "Closed" };
const TSTATE: Record<string, string> = { pending: "Your voice note is saved. A transcript has not been added yet.", processing: "Transcribing your voice note…", failed: "Transcription did not work, but your original voice note is saved and our team can listen to it." };
const when = (s: string) => new Date(s).toLocaleString("en-IN");
const fileUrl = (id: string) => `${BASE}/tickets/files/${id}`;

const box = "rounded-lg border border-current/20 p-3";
const btn = "inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-current/30 px-3 text-sm font-medium hover:bg-current/10 disabled:cursor-not-allowed disabled:opacity-50";
const field = "w-full rounded-lg border border-current/30 bg-transparent px-3 py-2 text-sm";
const hint = "text-xs opacity-70";

type Recognition = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start(): void; stop(): void };
const speechCtor = (): (new () => Recognition) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

function Screenshot({ file }: { file: FileMeta }) {
  return (
    // A plain <img> on purpose: the file comes from the session-protected /api/support proxy, which next/image's optimizer can't call with the user's cookies.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={fileUrl(file.id)} alt={`Screenshot ${file.name}`} className="max-h-40 rounded-md" />
  );
}

function Files({ files }: { files: FileMeta[] }) {
  if (!files.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-3">
      {files.map((f) => f.kind === "image"
        ? <a key={f.id} href={fileUrl(f.id)} target="_blank" rel="noreferrer"><Screenshot file={f} /></a>
        : <figure key={f.id} className="m-0"><figcaption className={hint}>{f.name}</figcaption><audio controls preload="none" src={fileUrl(f.id)} aria-label={`Voice note ${f.name}`} /></figure>)}
    </div>
  );
}

export function SupportCenter({ accentClass = "bg-current/90 text-white mix-blend-normal", who }: { accentClass?: string; who?: string }) {
  const [tickets, setTickets] = useState<Summary[]>([]);
  const [scope, setScope] = useState<"mine" | "company">("mine");
  const [view, setView] = useState<"list" | "new" | string>("list");
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const primary = `${btn} border-transparent ${accentClass}`;

  const call = useCallback<Call>(async (path, init = {}) => {
    const res = await fetch(`${BASE}${path}`, {
      method: init.method ?? "GET", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": init.raw ? "application/octet-stream" : "application/json" },
      body: init.raw ?? (init.body === undefined ? undefined : JSON.stringify(init.body)),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.ok === false) throw new Error(j.error ?? `Something went wrong (${res.status}).`);
    return j;
  }, []);

  const refresh = useCallback(async () => {
    try { const j = await call("/tickets"); setTickets(j.tickets); setScope(j.scope); setError(""); } catch (e) { setError((e as Error).message); } finally { setLoaded(true); }
  }, [call]);
  // First load: fetch inside the effect and only set state once the answer arrives (and only if the page is still showing).
  useEffect(() => {
    let live = true;
    call("/tickets")
      .then((j) => { if (live) { setTickets(j.tickets); setScope(j.scope); setError(""); } })
      .catch((e: Error) => { if (live) setError(e.message); })
      .finally(() => { if (live) setLoaded(true); });
    return () => { live = false; };
  }, [call]);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <p className={hint}>{who ? `${who} · ` : ""}{loaded && !error ? (scope === "company" ? "showing every query in your company" : "showing the queries you raised") : ""}</p>
      <div className="my-3 flex flex-wrap gap-2">
        <button className={primary} onClick={() => setView("new")}>Raise a Query</button>
        <button className={btn} onClick={() => { setView("list"); void refresh(); }}>All queries</button>
      </div>
      {error ? <div className={`${box} border-red-500/60`} role="alert">{error}</div> : null}
      {view === "new" ? <NewTicket call={call} primary={primary} onDone={(id) => { void refresh(); setView(id); }} />
        : view === "list" ? <List tickets={tickets} loaded={loaded} onOpen={setView} />
          : <Thread id={view} call={call} primary={primary} onChange={() => void refresh()} onBack={() => setView("list")} />}
    </div>
  );
}

function List({ tickets, loaded, onOpen }: { tickets: Summary[]; loaded: boolean; onOpen: (id: string) => void }) {
  if (!loaded) return <p role="status">Loading…</p>;
  if (!tickets.length) return <p>No queries yet. Use “Raise a Query” to report a bug, a correction, a change or a question.</p>;
  return (
    <ul className="grid gap-2" aria-label="Your queries">
      {tickets.map((t) => (
        <li key={t.id}>
          <button className={`${btn} w-full !justify-start py-2 text-left`} onClick={() => onOpen(t.id)}>
            <span><strong>#{t.number} {t.subject}</strong><br />
              <span className={hint}>{TYPES[t.type]} · {STATUS[t.status]} · {t.reporter.name} · {when(t.lastActivityAt)}{t.lastFrom === "staff" && !["resolved", "closed"].includes(t.status) ? " · VAYRAHH replied" : ""}</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Screenshots and a voice note: choose files, paste an image, or record. */
function Attachments({ call, ids, setIds, onTranscript }: { call: Call; ids: FileMeta[]; setIds: (f: FileMeta[]) => void; onTranscript?: (text: string, lang: string) => void }) {
  const [lang, setLang] = useState("en-IN");
  const [rec, setRec] = useState(false);
  const [msg, setMsg] = useState("");
  const media = useRef<MediaRecorder | null>(null);
  const speech = useRef<Recognition | null>(null);
  const heard = useRef("");
  const idsRef = useRef(ids);
  useEffect(() => { idsRef.current = ids; }); // keep the latest list for async uploads, without writing the ref during render

  async function upload(file: Blob, name: string) {
    setMsg("");
    try { const j = await call(`/tickets/files?name=${encodeURIComponent(name)}`, { method: "POST", raw: file }); setIds([...idsRef.current, j.file]); } catch (e) { setMsg((e as Error).message); }
  }
  async function start() {
    setMsg("");
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") { setMsg("Recording is not available in this browser. You can upload an audio file instead."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => { stream.getTracks().forEach((t) => t.stop()); void upload(new Blob(chunks, { type: mr.mimeType }), "voice-note.webm").then(() => { if (heard.current.trim()) onTranscript?.(heard.current.trim(), lang); }); };
      heard.current = "";
      const S = speechCtor();
      if (S) {
        const sr = new S(); sr.lang = lang; sr.continuous = true; sr.interimResults = false;
        sr.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) heard.current += ` ${e.results[i][0].transcript}`; };
        sr.onerror = () => {}; sr.onend = () => {};
        sr.start(); speech.current = sr;
      }
      mr.start(); media.current = mr; setRec(true);
    } catch { setMsg("We could not use your microphone. Check the browser permission, or upload an audio file instead."); }
  }
  function stop() { speech.current?.stop(); media.current?.stop(); setRec(false); }

  return (
    <fieldset className="grid gap-2 border-0 p-0">
      <legend className="mb-1 text-sm font-medium">Screenshots and voice note (optional)</legend>
      <div className="flex flex-wrap items-center gap-2">
        <label className={btn}>Add screenshot<input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { [...(e.target.files ?? [])].forEach((f) => void upload(f, f.name)); e.target.value = ""; }} /></label>
        <label className={btn}>Upload audio<input type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f, f.name); e.target.value = ""; }} /></label>
        <label className="text-sm">Voice language <select className="rounded-lg border border-current/30 bg-transparent px-2 py-1.5" value={lang} onChange={(e) => setLang(e.target.value)} disabled={rec}><option value="en-IN">English</option><option value="ta-IN">Tamil</option></select></label>
        {rec ? <button type="button" className={btn} onClick={stop}>Stop recording</button> : <button type="button" className={btn} onClick={() => void start()}>Record voice note</button>}
        {rec ? <span role="status" className="text-sm">Recording… speak now.</span> : null}
      </div>
      <p className={hint}>You can also paste a screenshot into the details box.</p>
      {msg ? <div className={`${box} border-red-500/60`} role="alert">{msg}</div> : null}
      <Files files={ids} />
      {ids.length ? <div><button type="button" className={btn} onClick={() => setIds([])}>Remove attachments</button></div> : null}
    </fieldset>
  );
}

function NewTicket({ call, primary, onDone }: { call: Call; primary: string; onDone: (id: string) => void }) {
  const [type, setType] = useState("bug");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [transcript, setTranscript] = useState<{ text: string; language: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    setSending(true); setErr("");
    try { const j = await call("/tickets", { method: "POST", body: { type, subject, body, attachmentIds: files.map((f) => f.id), transcript } }); onDone(j.ticket.id); } catch (e) { setErr((e as Error).message); setSending(false); }
  }
  async function paste(e: React.ClipboardEvent) {
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/"));
    if (!f) return;
    e.preventDefault();
    try { const j = await call("/tickets/files?name=pasted.png", { method: "POST", raw: f }); setFiles((p) => [...p, j.file]); } catch (x) { setErr((x as Error).message); }
  }
  return (
    <form className="grid max-w-xl gap-4" onSubmit={submit} aria-label="Raise a query">
      <div className="grid gap-1"><label htmlFor="q-type" className="text-sm font-medium">What is it?</label>
        <select id="q-type" className={field} value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      <div className="grid gap-1"><label htmlFor="q-subject" className="text-sm font-medium">Short title</label><input id="q-subject" className={field} maxLength={160} value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
      <div className="grid gap-1"><label htmlFor="q-body" className="text-sm font-medium">Details</label><textarea id="q-body" className={field} rows={6} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} onPaste={(e) => void paste(e)} /></div>
      <Attachments call={call} ids={files} setIds={setFiles} onTranscript={(text, language) => setTranscript({ text, language })} />
      {transcript ? <div className={box} role="status">Transcript from your voice note: {transcript.text}</div> : null}
      {err ? <div className={`${box} border-red-500/60`} role="alert">{err}</div> : null}
      <div><button type="submit" className={primary} disabled={sending}>{sending ? "Sending…" : "Send query"}</button></div>
    </form>
  );
}

function Thread({ id, call, primary, onChange, onBack }: { id: string; call: Call; primary: string; onChange: () => void; onBack: () => void }) {
  const [t, setT] = useState<Ticket | null>(null);
  const [reply, setReply] = useState("");
  const [files, setFiles] = useState<FileMeta[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    call(`/tickets/${id}`)
      .then((j) => { if (live) setT(j.ticket); })
      .catch((e: Error) => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [call, id]);
  if (err && !t) return <div className={`${box} border-red-500/60`} role="alert">{err}</div>;
  if (!t) return <p role="status">Loading…</p>;
  const send = async () => {
    setErr("");
    try { setT((await call(`/tickets/${id}/messages`, { method: "POST", body: { body: reply, attachmentIds: files.map((f) => f.id) } })).ticket); setReply(""); setFiles([]); onChange(); } catch (e) { setErr((e as Error).message); }
  };
  const setStatus = async (status: string) => { try { setT((await call(`/tickets/${id}`, { method: "PATCH", body: { status } })).ticket); onChange(); } catch (e) { setErr((e as Error).message); } };
  return (
    <article aria-label={`Query ${t.number}`} className="grid gap-3">
      <div><button className={btn} onClick={onBack}>← All queries</button></div>
      <h2 className="text-lg font-semibold">#{t.number} {t.subject}</h2>
      <p className={hint}>{TYPES[t.type]} · <strong>{STATUS[t.status]}</strong> · raised by {t.reporter.name} · {when(t.createdAt)}</p>
      {t.body ? <p className="whitespace-pre-wrap">{t.body}</p> : null}
      <Files files={t.attachments} />
      {t.attachments.some((a) => a.kind === "audio") ? <div className={box} role="status">{t.transcript.status === "done" ? <><strong>Transcript:</strong> {t.transcript.text}</> : TSTATE[t.transcript.status]}</div> : null}
      <h3 className="font-medium">Conversation</h3>
      <ol className="grid gap-2" aria-label="Replies">
        {t.messages.length === 0 ? <li className={hint}>No replies yet. We will reply here and by email.</li> : null}
        {t.messages.map((m) => (
          <li key={m.id} className={box}>
            <span className={hint}>{m.authorName} · {m.from === "staff" ? "VAYRAHH" : "You"} · {when(m.at)}</span>
            <p className="mt-1 whitespace-pre-wrap">{m.body}</p><Files files={m.attachments} />
          </li>
        ))}
      </ol>
      <div className="mt-2 grid max-w-xl gap-3">
        <div className="grid gap-1"><label htmlFor="q-reply" className="text-sm font-medium">Reply</label><textarea id="q-reply" className={field} rows={4} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} /></div>
        <Attachments call={call} ids={files} setIds={setFiles} />
        {err ? <div className={`${box} border-red-500/60`} role="alert">{err}</div> : null}
        <div className="flex flex-wrap gap-2">
          <button className={primary} disabled={!reply.trim() && files.length === 0} onClick={() => void send()}>Send reply</button>
          {t.status === "closed" ? <button className={btn} onClick={() => void setStatus("open")}>Reopen</button> : <button className={btn} onClick={() => void setStatus("closed")}>Close this query</button>}
        </div>
      </div>
    </article>
  );
}
