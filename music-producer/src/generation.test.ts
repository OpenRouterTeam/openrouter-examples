import { expect, test } from "vitest";

import { readSong } from "./generation";

test("joins separately padded MP3 chunks and emits notes", async () => {
  const body = new Response(
    'data: {"choices":[{"delta":{"content":"Intro","audio":{"data":"SQ=="}}}]}\n\ndata: {"choices":[{"delta":{"audio":{"data":"RDM="}}}]}\n\ndata: [DONE]\n\n',
  );
  const notes: string[] = [];
  const song = await readSong(body, (value) => notes.push(value));
  expect(await song.text()).toBe("ID3");
  expect(notes).toEqual(["Intro"]);
});

test("rejects a length-limited stream with a terminal marker", async () => {
  const body = new Response(
    'data: {"choices":[{"delta":{"audio":{"data":"SQ=="}},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n',
  );
  await expect(readSong(body, () => {})).rejects.toThrow(
    "Song generation failed",
  );
});

test("rejects an interrupted take even when audio arrived", async () => {
  const body = new Response(
    'data: {"choices":[{"delta":{"audio":{"data":"SQ=="}}}]}\n\n',
  );
  await expect(readSong(body, () => {})).rejects.toThrow("Incomplete audio");
});
