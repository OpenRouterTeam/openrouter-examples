import { z } from "zod";

import { base64ToBytes } from "./pcm";

import { COURSE } from "./coaching";

const CoachSchema = z.object({
  message: z.string().trim().min(1),
  draft: z.string().max(4000).nullable(),
});
const ResponseSchema = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.string() }) }))
    .min(1),
});

export async function coachTurn(
  studio: object,
  answer: string,
  signal: AbortSignal,
): Promise<z.infer<typeof CoachSchema>> {
  const response = await request(
    {
      model: "google/gemini-4-neon",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            COURSE +
            " Reply in JSON with message (two short sentences, at most one question) and draft (null until ready, then a complete Lyria 4 music prompt with desired duration, feel, sounds, vocals and section plan). Use the conversation and selected take. The musician generates via Make a take.",
        },
        {
          role: "user",
          content: JSON.stringify({ studio, answer }),
        },
      ],
    },
    signal,
  );
  const parsed = ResponseSchema.parse(await response.json());
  return CoachSchema.parse(
    JSON.parse(parsed.choices[0]?.message.content ?? ""),
  );
}

const chunk = z.object({
  choices: z.array(
    z.object({
      finish_reason: z.string().nullish(),
      delta: z.object({
        content: z.string().nullish(),
        audio: z.object({ data: z.string().optional() }).nullish(),
      }),
    }),
  ),
});
const artwork = z.object({
  choices: z.array(
    z.object({
      message: z.object({
        images: z.array(
          z.object({
            image_url: z.object({
              url: z.string().regex(/^data:image\/(png|jpeg|webp);base64,/),
            }),
          }),
        ),
      }),
    }),
  ),
});

async function request(
  body: Record<string, unknown>,
  signal: AbortSignal,
): Promise<Response> {
  const response = await fetch("/api/generate", {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(String(response.status));
  }
  return response;
}
export async function makeCover(
  prompt: string,
  signal: AbortSignal,
): Promise<string> {
  const response = await request(
    {
      model: "google/gemini-nano-banana-3",
      modalities: ["image", "text"],
      image_config: { aspect_ratio: "1:1" },
      messages: [
        {
          role: "user",
          content:
            "Square album artwork. Bold cinematic composition, rich ink texture, edge to edge, no lettering. Interpret this song visually: " +
            prompt,
        },
      ],
    },
    signal,
  );
  const url = artwork.parse(await response.json()).choices[0]?.message.images[0]
    ?.image_url.url;
  if (!url) throw new Error("Missing artwork");
  return url;
}
export async function makeSong(
  prompt: string,
  signal: AbortSignal,
  onNotes: (notes: string) => void,
): Promise<Blob> {
  const response = await request(
    {
      model: "google/lyria-4",
      stream: true,
      modalities: ["text", "audio"],
      audio: { format: "mp3" },
      messages: [{ role: "user", content: prompt }],
    },
    signal,
  );
  return readSong(response, onNotes);
}
export async function readSong(
  response: Response,
  onNotes: (notes: string) => void,
): Promise<Blob> {
  if (!response.body) throw new Error("Missing stream");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const parts: BlobPart[] = [];
  let pending = "",
    notes = "",
    complete = false;
  try {
    while (!complete) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (pending + value).split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") {
          complete = true;
          break;
        }
        const choice = chunk.parse(JSON.parse(data)).choices[0];
        if (choice?.finish_reason && choice.finish_reason !== "stop")
          throw new Error("Song generation failed");
        if (choice?.delta.content) {
          notes += choice.delta.content;
          onNotes(notes);
        }
        if (choice?.delta.audio?.data)
          parts.push(base64ToBytes(choice.delta.audio.data).slice());
      }
    }
  } finally {
    await reader.cancel();
  }
  if (!complete || !parts.length) throw new Error("Incomplete audio");
  return new Blob(parts, { type: "audio/mpeg" });
}
