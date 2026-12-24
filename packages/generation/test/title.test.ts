import { expect, mock, test } from "bun:test";
import { generateTitle } from "../src/title";

const thumbnail = async () => "test-thumbnail";

function completion(content: unknown) {
  return Response.json({ choices: [{ message: { content } }] });
}

test("requests a short title with one thumbnail from Gemma via OpenRouter", async () => {
  const request = mock(async (_url: string, _init: RequestInit) =>
    completion('Title: "Marble   Portrait"'),
  );
  const title = await generateTitle(thumbnail, "test-key", request);
  expect(title).toBe("Marble Portrait");
  expect(request).toHaveBeenCalledTimes(1);
  const [url, init] = request.mock.calls[0];
  expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer test-key");
  const body = JSON.parse(String(init.body));
  expect(body.model).toBe("google/gemma-3-4b-it");
  expect(body.provider).toEqual({ sort: "latency", data_collection: "deny" });
  expect(body.max_tokens).toBeLessThanOrEqual(32);
  expect(body.messages[0].content).toEqual([
    { type: "text", text: expect.any(String) },
    { type: "image_url", image_url: { url: "data:image/jpeg;base64,test-thumbnail" } },
  ]);
});

test("skips thumbnail creation without a server key", async () => {
  const create = mock(thumbnail);
  expect(await generateTitle(create, "")).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
});

test("naming errors, UUIDs and malformed output allow a fallback title", async () => {
  for (const response of [
    () => new Response(null, { status: 429 }),
    () => {
      throw new DOMException("Timeout", "TimeoutError");
    },
    () => completion("b28c3df9-5614-412c-86cb-12727c0bda0d"),
    () => completion("My Model\nHere are details"),
    () => completion("../Project"),
    () => completion("a".repeat(51)),
    () => completion(null),
  ]) {
    const request = async () => response();
    expect(await generateTitle(thumbnail, "test-key", request)).toBeUndefined();
  }
});
