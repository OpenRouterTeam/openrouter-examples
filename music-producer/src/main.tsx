import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { Disc3, Mic, Square, AudioLines, Download } from "lucide-react";
import { Turntable } from "./Turntable";
import { connectProducer, type VoiceFailure } from "./producer";
import { sections, type Mode } from "./coaching";
import { coachTurn, makeCover, makeSong } from "./generation";

type Take = { url: string; brief: string; notes: string; cover?: string };
const errors: Record<VoiceFailure, string> = {
  permission: "Allow microphone access and try again.",
  capture: "Check your microphone and close other calls.",
  connection:
    "Voice connection closed. Check your OpenRouter credits and reconnect.",
  setup: "Gemini Live could not start this session.",
  network: "Network too slow for live audio. Try reconnecting.",
  playback: "Audio failed to start. Try reopening this page in your browser.",
};
function App() {
  const [signed, setSigned] = useState<boolean | null>(null);
  const [mode, setMode] = useState<Mode>("normal");
  const [brief, setBrief] = useState("");
  const [message, setMessage] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [problem, setProblem] = useState(
    location.search.includes("login=failed")
      ? "Sign-in was cancelled or expired. Try again."
      : "",
  );
  const [takes, setTakes] = useState<Take[]>([]);
  const [index, setIndex] = useState(0);
  const [lessBass, setLessBass] = useState(false);
  const [status, setStatus] = useState<"off" | "connecting" | "live">("off");
  const [working, setWorking] = useState("");
  const [notes, setNotes] = useState("");
  const [heard, setHeard] = useState("");
  const player = useRef<HTMLAudioElement>(null);
  const voice = useRef<AbortController | null>(null);
  const task = useRef<AbortController | null>(null);
  const ask = useRef<((question: string) => void) | null>(null);
  const take = takes[index];
  const coach = mode === "coach";
  const snapshot = useRef<() => object>(() => ({}));
  const listened = take && heard === take.url;
  useEffect(() => {
    snapshot.current = () => ({
      brief,
      history: history.slice(-12),
      rendering: Boolean(working),
      take: take
        ? {
            number: index + 1,
            plan: take.notes.slice(0, 5000),
            seconds: Math.floor(player.current?.currentTime ?? 0),
            listened,
            lessBass,
          }
        : null,
    });
  }, [brief, history, working, take, index, listened, lessBass]);
  useEffect(() => {
    void fetch("/api/session")
      .then((r) => r.json())
      .then((s) => setSigned(s.connected))
      .catch(() => {
        setSigned(false);
        setProblem("Session check failed. Refresh to retry.");
      });
    const leave = () => {
      voice.current?.abort();
      task.current?.abort();
      setStatus("off");
      voice.current = null;
    };
    window.addEventListener("pagehide", leave);
    return () => {
      leave();
      window.removeEventListener("pagehide", leave);
    };
  }, []);
  const note = (text: string) => setHistory((prev) => [...prev, text]);
  function stop() {
    voice.current?.abort();
    voice.current = null;
    ask.current = null;
    setStatus("off");
  }
  function talk() {
    if (voice.current) return stop();
    player.current?.pause();
    setProblem("");
    const call = new AbortController();
    voice.current = call;
    setStatus("connecting");
    const fail = (reason: VoiceFailure) => {
      if (!call.signal.aborted) {
        stop();
        setProblem(errors[reason]);
      }
    };
    void connectProducer({
      mode,
      signal: call.signal,
      inspect: () => snapshot.current(),
      onStep: note,
      onFailure: fail,
      onDraft: (text) => {
        setBrief(text);
        note("Review your brief and press Make a take when you’re ready.");
      },
      onReady: (send) => {
        ask.current = send;
        setStatus("live");
        send(
          coach
            ? "Inspect the studio. Resume the course or ask what I want to make and how it should feel."
            : "Check the brief. Ask me one short question to start producing.",
        );
      },
    }).catch(() => fail("playback"));
  }
  async function run(
    label: string,
    work: (signal: AbortSignal) => Promise<void>,
  ) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    setWorking(label);
    setProblem("");
    try {
      await work(controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) {
        const code = error instanceof Error ? error.message : "";
        if (code === "401") setSigned(false);
        setProblem(
          code === "401"
            ? "Session expired. Download your takes before signing in again."
            : code === "402"
              ? "Check your OpenRouter credits."
              : "Request failed. Try again.",
        );
        controller.abort();
      }
    } finally {
      task.current = null;
      setWorking("");
    }
  }
  function answer() {
    const reply = message.trim();
    if (!reply) return;
    if (ask.current) {
      ask.current(reply);
      setMessage("");
      return;
    }
    void run("Thinking…", async (signal) => {
      const turn = await coachTurn(snapshot.current(), reply, signal);
      if (signal.aborted) return;
      setHistory((prev) => [...prev, "Musician: " + reply, turn.message]);
      if (turn.draft) setBrief(turn.draft);
      setMessage("");
    });
  }
  function render() {
    const prompt = brief.trim();
    if (!prompt) return;
    setNotes("");
    void run("Recording your take…", async (signal) => {
      const cover = makeCover(prompt, signal).catch(() => undefined);
      let plan = "";
      const song = await makeSong(prompt, signal, (text) => {
        plan = text;
        setNotes(text);
      });
      if (signal.aborted) return;
      const url = URL.createObjectURL(song);
      setTakes((prev) => [...prev, { brief: prompt, notes: plan, url }]);
      setIndex(takes.length);
      setLessBass(false);
      setNotes("");
      if (coach)
        note(
          "Play the take. Pick one moment that worked and one you’d like to change.",
        );
      void cover.then((image) => {
        if (image)
          setTakes((prev) =>
            prev.map((item) =>
              item.url === url ? { ...item, cover: image } : item,
            ),
          );
      });
    });
  }
  function replay(seconds: number) {
    const audio = player.current;
    if (audio) {
      audio.currentTime = Math.max(0, seconds - 4);
      void audio
        .play()
        .catch(() => setProblem("Press play to hear the transition."));
    }
  }
  return (
    <>
      <header>
        <h1>
          <Disc3 size={36} />
          Side A
        </h1>
        <span>Music studio</span>
        {signed && (
          <form action="/api/logout" method="POST" onSubmit={stop}>
            <button className="quiet">Sign out</button>
          </form>
        )}
      </header>
      <div className="stage">
        <Turntable
          player={player}
          cover={take?.cover}
          lessBass={lessBass}
          busy={working.startsWith("Recording")}
        />
        <audio
          controls
          hidden={!take}
          ref={player}
          src={take?.url}
          onTimeUpdate={(e) => {
            const a = e.currentTarget;
            if (
              take &&
              !listened &&
              a.played.length &&
              a.played.end(0) - a.played.start(0) > 1
            ) {
              setHeard(take.url);
              if (coach)
                note(
                  takes.length > 1
                    ? "Which take comes closer to your idea?"
                    : "What would you keep, and what would you change?",
                );
            }
          }}
        />
      </div>
      {take && (
        <section>
          <div className="row">
            {takes.map((t, i) => (
              <button
                key={t.url}
                disabled={!!working}
                aria-pressed={i === index}
                onClick={() => {
                  setIndex(i);
                  setBrief(t.brief);
                  setLessBass(false);
                }}
              >
                Take {i + 1}
              </button>
            ))}
            <a href={take.url} download={"take-" + (index + 1) + ".mp3"}>
              <Download size={15} /> MP3
            </a>
            {take.cover && (
              <a download="cover" href={take.cover}>
                Cover
              </a>
            )}
          </div>
          {coach && listened && (
            <div className="row">
              <button
                onClick={() => setLessBass(!lessBass)}
                aria-pressed={lessBass}
              >
                {lessBass ? "Restore bass" : "Less bass"}
              </button>
              <button onClick={() => replay(player.current?.currentTime ?? 0)}>
                Replay 4s
              </button>
              {sections(take.notes).map((s) => (
                <button key={s.time} onClick={() => replay(s.seconds)}>
                  {s.label} · {s.time}
                </button>
              ))}
              {status === "live" && (
                <button
                  onClick={() => {
                    player.current?.pause();
                    ask.current?.(
                      "Inspect the playhead and ask about this moment. Help me improve it.",
                    );
                  }}
                >
                  Discuss this moment
                </button>
              )}
            </div>
          )}
        </section>
      )}
      {problem && <p role="alert">{problem}</p>}
      {signed === null ? (
        <p>Opening studio…</p>
      ) : !signed ? (
        <section className="intro">
          <h2>Make a song with a live producer.</h2>
          <p>
            Direct Gemini Live by voice, or choose Coach to learn as you record.
            Lyria 4 makes the music and Nano Banana 3 designs the sleeve.
          </p>
          <a className="primary" href="/login">
            Sign in with OpenRouter
          </a>
          <a href="/sample.html">Try a sample without signing in</a>
          <small>
            Choose your workspace and spending limit on OpenRouter. Sessions
            last one hour.
          </small>
        </section>
      ) : (
        <>
          <section>
            <div className="row controls">
              <div className="switch">
                {(["normal", "coach"] as const).map((m) => (
                  <button
                    key={m}
                    disabled={!!working}
                    aria-pressed={mode === m}
                    onClick={() => {
                      if (m !== mode) {
                        stop();
                        setMode(m);
                        setLessBass(false);
                      }
                    }}
                  >
                    {m === "normal" ? "Normal" : "Coach"}
                  </button>
                ))}
              </div>
              <button className="talk" onClick={talk}>
                {status === "off" ? <Mic size={18} /> : <Square size={15} />}
                {status === "off"
                  ? coach
                    ? "Talk to coach"
                    : "Talk to producer"
                  : status === "live"
                    ? "End session"
                    : "Cancel connection"}
              </button>
            </div>
            {coach && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  answer();
                }}
              >
                <h2>
                  {take
                    ? "Refine your song"
                    : brief
                      ? "Shape your sound"
                      : "Start with your idea"}
                </h2>
                <p aria-live="polite">
                  {history.at(-1) ??
                    "What are you making, and how should it feel?"}
                </p>
                <div className="row">
                  <input
                    aria-label="Answer the coach"
                    placeholder="Your answer…"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    maxLength={1600}
                  />
                  <button disabled={!message.trim() || !!working}>Send</button>
                </div>
              </form>
            )}
            <label htmlFor="brief">
              {take ? "Direction for the next take" : "Song brief"}
            </label>
            <textarea
              id="brief"
              rows={3}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
              maxLength={4000}
              placeholder="A midnight drive through Tokyo, muted bass, airy vocals…"
            />
            <div className="row">
              {working ? (
                <>
                  <span role="status">{working}</span>
                  <button
                    onClick={() => {
                      task.current?.abort();
                      setNotes("");
                    }}
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button
                  className="primary"
                  disabled={!brief.trim()}
                  onClick={render}
                >
                  <AudioLines size={18} /> Make a take
                </button>
              )}
              <small>
                Uses your OpenRouter credits. Download favorites before leaving.
              </small>
            </div>
          </section>
          {(notes || take?.notes) && (
            <details>
              <summary>Lyrics and production notes</summary>
              <p className="notes">{notes || take?.notes}</p>
            </details>
          )}
        </>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
