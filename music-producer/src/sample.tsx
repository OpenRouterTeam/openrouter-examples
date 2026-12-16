import { createRoot } from "react-dom/client";
import { useState, useRef } from "react";
import { Disc3 } from "lucide-react";
import { Turntable } from "./Turntable";
const clips = [
  {
    time: 0,
    title: "Piano",
    tip: "Follow the piano melody. Tap along with the notes before the drums come in.",
  },
  {
    time: 11,
    title: "Beat enters",
    tip: "The piano keeps playing as the kick and bass arrive. Switch between Original and Less bass to hear how much of the lift comes from the low end.",
  },
  {
    time: 29,
    title: "Outro",
    tip: "Listen for the drums dropping away. How does the same piano line feel when it has the space to itself again?",
  },
];
function Sample() {
  const player = useRef<HTMLAudioElement>(null);
  const [cut, setCut] = useState(false);
  const [active, setActive] = useState(0);
  function jump(seconds: number) {
    const audio = player.current;
    if (!audio) return;
    audio.currentTime = seconds;
    void audio.play().catch(() => {});
  }
  return (
    <>
      <header>
        <h1>
          <Disc3 size={36} />
          Side A
        </h1>
        <span>Music studio</span>
      </header>
      <Turntable
        player={player}
        cover="sleeve.jpg"
        busy={false}
        lessBass={cut}
      />
      <h2>Neon Echoes</h2>
      <p>
        A 45-second track made with Lyria 4. Try mixing the bass while it plays.
      </p>
      <audio
        controls
        src="neon-echoes.mp3"
        ref={player}
        onTimeUpdate={(event) =>
          setActive(
            clips.filter((clip) => clip.time <= event.currentTarget.currentTime)
              .length - 1,
          )
        }
      />
      <div className="row">
        {clips.map((clip, i) => (
          <button
            key={clip.title}
            aria-pressed={active === i}
            onClick={() => jump(clip.time)}
          >
            {clip.title}
          </button>
        ))}
      </div>
      <p>{clips[active]?.tip}</p>
      <div className="row">
        <button aria-pressed={!cut} onClick={() => setCut(false)}>
          Original
        </button>
        <button aria-pressed={cut} onClick={() => setCut(true)}>
          Less bass
        </button>
      </div>
      <section>
        <h2>Make your own</h2>
        <p>
          Open the full studio in GitHub Codespaces, then sign in with
          OpenRouter to talk to Gemini Live and make a song with your own
          credits.
        </p>
        <div className="row">
          <a
            className="primary"
            href="https://github.com/codespaces/new?repo=666505577&amp;ref=feat%2Fmusic-producer&amp;devcontainer_path=.devcontainer%2Fmusic-producer%2Fdevcontainer.json"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open in Codespaces
          </a>
          <a
            href="https://github.com/OpenRouterTeam/openrouter-examples/tree/feat/music-producer/music-producer"
            target="_blank"
            rel="noopener noreferrer"
          >
            Get the source
          </a>
        </div>
      </section>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Sample />);
