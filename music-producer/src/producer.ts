import type { Mode } from "./coaching";

import { z } from "zod";

import {
  base64ToBytes,
  bytesToBase64,
  float32ToPcm16,
  pcm16ToFloat32,
  REALTIME_SAMPLE_RATE,
} from "./pcm";
import { instructions } from "./coaching";

const EventSchema = z.object({
  type: z.string(),
  delta: z.string().optional(),
  name: z.string().optional(),
  call_id: z.string().optional(),
  arguments: z.string().optional(),
});
const TakeSchema = z.object({ prompt: z.string().trim().min(1).max(4000) });
export type VoiceFailure =
  "permission" | "capture" | "connection" | "setup" | "playback" | "network";
type Session = {
  onStep: (step: string) => void;
  signal: AbortSignal;
  onReady: (ask: (question: string) => void) => void;
  onFailure: (reason: VoiceFailure) => void;
  onDraft: (prompt: string) => void;
  inspect: () => object;
  mode: Mode;
};

export async function connectProducer({
  signal,
  onReady,
  onFailure,
  onDraft,
  onStep,
  inspect,
  mode,
}: Session): Promise<void> {
  const context = new AudioContext();
  signal.addEventListener("abort", () => void context.close(), { once: true });
  const resume = context.resume().catch(() => undefined);
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    return onFailure(
      error instanceof DOMException && error.name === "NotAllowedError"
        ? "permission"
        : "capture",
    );
  }
  const stop = (): void => stream.getTracks().forEach((track) => track.stop());
  if (signal.aborted) return stop();
  signal.addEventListener("abort", stop, { once: true });
  await resume;
  if (signal.aborted) return;
  if (context.state !== "running") await context.resume();
  if (signal.aborted) return;
  const input = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(2048, 1, 1);
  const url = new URL("/api/live", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(url);
  const playing = new Set<AudioBufferSourceNode>();
  const timeout = setTimeout(() => onFailure("connection"), 20000);
  let cursor = 0;
  function interrupt(): void {
    for (const node of playing) node.stop();
    playing.clear();
    cursor = 0;
  }
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timeout);
      processor.onaudioprocess = null;
      input.disconnect();
      processor.disconnect();
      socket.onclose = null;
      socket.onmessage = null;
      socket.close();
    },
    { once: true },
  );
  socket.onclose = () => onFailure("connection");
  stream
    .getAudioTracks()
    .forEach((track) => (track.onended = () => onFailure("capture")));
  socket.onopen = () =>
    socket.send(
      JSON.stringify({
        type: "session.update",
        session: {
          type: "realtime",
          output_modalities: ["audio"],
          instructions: instructions(mode),
          audio: {
            input: { format: { type: "audio/pcm", rate: context.sampleRate } },
          },
          tools: [
            ...(mode === "coach"
              ? [
                  {
                    type: "function",
                    name: "show_step",
                    description:
                      "Save the current musical choices and one next question.",
                    parameters: {
                      type: "object",
                      properties: { step: { type: "string" } },
                      required: ["step"],
                    },
                  },
                ]
              : []),
            {
              type: "function",
              name: "inspect_studio",
              description:
                "Read the current draft, selected take, Lyria plan and playback position.",
              parameters: { type: "object", properties: {} },
            },
            {
              type: "function",
              name: "draft_take",
              description:
                "Place the agreed complete musical direction in the editable brief.",
              parameters: {
                type: "object",
                properties: { prompt: { type: "string" } },
                required: ["prompt"],
              },
            },
          ],
        },
      }),
    );
  processor.onaudioprocess = (event) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 256000) return onFailure("network");
    const audio = bytesToBase64(
      float32ToPcm16(event.inputBuffer.getChannelData(0)),
    );
    socket.send(JSON.stringify({ type: "input_audio_buffer.append", audio }));
  };
  socket.onmessage = ({ data }: MessageEvent<string>) => {
    try {
      const parsed = EventSchema.safeParse(JSON.parse(data));
      if (!parsed.success) return;
      const event = parsed.data;
      switch (event.type) {
        case "session.updated":
          clearTimeout(timeout);
          input.connect(processor);
          processor.connect(context.destination);
          onReady((question) => {
            if (socket.readyState !== WebSocket.OPEN) return;
            interrupt();
            socket.send(
              JSON.stringify({
                type: "conversation.item.create",
                item: {
                  type: "message",
                  role: "user",
                  content: [{ type: "input_text", text: question }],
                },
              }),
            );
            socket.send(JSON.stringify({ type: "response.create" }));
          });
          break;
        case "input_audio_buffer.speech_started":
          interrupt();
          break;
        case "response.output_audio.delta": {
          if (!event.delta) return;
          const samples = pcm16ToFloat32(base64ToBytes(event.delta));
          const buffer = context.createBuffer(
            1,
            samples.length,
            REALTIME_SAMPLE_RATE,
          );
          buffer.getChannelData(0).set(samples);
          const node = context.createBufferSource();
          node.buffer = buffer;
          node.connect(context.destination);
          playing.add(node);
          node.onended = () => playing.delete(node);
          cursor = Math.max(context.currentTime, cursor);
          node.start(cursor);
          cursor += buffer.duration;
          break;
        }
        case "response.function_call_arguments.done": {
          if (!event.call_id) return;
          let result: object = { error: "Unknown tool" };
          if (event.name === "show_step" && mode === "coach") {
            const step = z
              .object({ step: z.string().trim().min(1).max(700) })
              .safeParse(JSON.parse(event.arguments ?? "{}"));
            if (step.success) onStep(step.data.step);
            result = { saved: step.success };
          }
          if (event.name === "inspect_studio") result = inspect();
          if (event.name === "draft_take") {
            const args = TakeSchema.safeParse(
              JSON.parse(event.arguments ?? "{}"),
            );
            if (args.success) onDraft(args.data.prompt);
            result = { drafted: args.success };
          }
          socket.send(
            JSON.stringify({
              type: "conversation.item.create",
              item: {
                type: "function_call_output",
                call_id: event.call_id,
                output: JSON.stringify(result),
              },
            }),
          );
          break;
        }
        case "error":
          onFailure("setup");
          break;
      }
    } catch {
      onFailure("setup");
    }
  };
}
