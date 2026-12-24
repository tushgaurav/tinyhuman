import { test, expect } from "bun:test";
import { createFalClient } from "@fal-ai/client";
import { defaults, imageError, maxBytes, optionsSchema, price } from "../src";
import { pipeline, publicStatus, type Job } from "../src/server";

const file = new File(["input"], "photo.png", { type: "image/png" });
const output = "https://example.org/output.glb";

// Only replace transport. Exercise fal's actual file upload, queue URL and payload handling.
function provider() {
  const submissions: { path: string; input: Record<string, unknown> }[] = [];
  let files = 0;
  let status = "COMPLETED";
  const fakeFetch = async (input: URL | Request | string, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname.endsWith("/storage/upload/initiate")) {
      files++;
      return Response.json({
        upload_url: "https://example.org/put",
        file_url: "https://example.org/upload" + files,
      });
    }
    if (url.pathname === "/put") return Response.json({});
    if (url.host !== "queue.fal.run") throw Error("Unexpected URL " + url);
    if (url.pathname.endsWith("/status")) return Response.json({ status });
    if (url.pathname.includes("/requests/")) {
      if (url.pathname.includes("nano-banana"))
        return Response.json({ images: [{ url: "https://example.org/sculpt.png" }] });
      const id = url.pathname.split("/").pop();
      return Response.json(
        url.pathname.includes("birefnet")
          ? { image: { url: "https://example.org/clean" + id } }
          : { model_glb: { url: output } },
      );
    }
    submissions.push({ path: url.pathname, input: JSON.parse(String(init?.body)) });
    return Response.json({ request_id: String(submissions.length) });
  };
  const client = createFalClient({ credentials: "test", fetch: fakeFetch as typeof fetch });
  return {
    ...pipeline(client),
    submissions,
    state: (value: string) => {
      status = value;
    },
  };
}

test("one photo bypasses cleanup and returns the original GLB", async () => {
  const sdk = provider();
  const job = await sdk.start([file], { ...defaults, removeBackground: false });
  expect(sdk.submissions).toEqual([
    {
      path: "/meshy/v7.1/image-to-3d",
      input: {
        image_url: "https://example.org/upload1",
        should_remesh: true,
        should_texture: false,
        target_polycount: 30000,
        topology: "triangle",
        symmetry_mode: "auto",
      },
    },
  ]);
  expect(publicStatus(job)).toEqual({ stage: "queued" });
  sdk.state("IN_QUEUE");
  expect(await sdk.poll(job, () => false)).toEqual(job);
  sdk.state("IN_PROGRESS");
  expect(publicStatus(await sdk.poll(job, () => false))).toEqual({ stage: "building" });
  sdk.state("COMPLETED");
  expect(await sdk.poll(job, () => false)).toEqual({ stage: "ready", url: output });
});

test("cleanup keeps the order of views and submits once across simultaneous polls", async () => {
  const sdk = provider();
  const job = await sdk.start([file, file, file], {
    ...defaults,
    texture: true,
    target: 100000,
    symmetry: "off",
    topology: "quad",
  });
  expect(publicStatus(job)).toEqual({ stage: "cleaning" });
  expect(sdk.submissions.map((s) => s.path)).toEqual(Array(3).fill("/fal-ai/birefnet/v2"));
  let claimed = false;
  const claim = (next: Job) => {
    expect(next.stage).toBe("submitting");
    if (claimed) return false;
    return (claimed = true);
  };
  sdk.state("IN_PROGRESS");
  expect(await sdk.poll(job, claim)).toEqual(job);
  expect(claimed).toBe(false);
  sdk.state("COMPLETED");
  const results = await Promise.all([sdk.poll(job, claim), sdk.poll(job, claim)]);
  expect(results.filter((j) => j.stage === "queued")).toHaveLength(1);
  expect(sdk.submissions.slice(3)).toEqual([
    {
      path: "/meshy/v7.1/multi-image-to-3d",
      input: {
        image_urls: [1, 2, 3].map((i) => "https://example.org/clean" + i),
        should_remesh: true,
        should_texture: true,
        target_polycount: 100000,
        topology: "quad",
        symmetry_mode: "off",
      },
    },
  ]);
});

test("ambiguous submission times out without an automatic retry", async () => {
  const sdk = provider();
  const job = await sdk.poll({ stage: "submitting", since: Date.now() - 180001 }, () => true);
  expect(job.stage).toBe("failed");
  expect(sdk.submissions).toHaveLength(0);
});

test("reject invalid inputs and unknown generation parameters", () => {
  expect(imageError([])).toBeTruthy();
  expect(imageError([file])).toBeUndefined();
  expect(imageError(Array(5).fill(file))).toBeTruthy();
  expect(imageError([new File(["abc"], "bad.png", { type: "text/plain" })])).toBeTruthy();
  expect(
    imageError([new File([new Uint8Array(maxBytes + 1)], "large.jpg", { type: "image/jpeg" })]),
  ).toBeTruthy();
  for (const extra of [
    { target: 300001 },
    { target: 2.5 },
    { texture: "yes" },
    { fdm: 1 },
    { style: "other" },
    { endpoint: "other" },
    { symmetry: "unknown" },
  ]) {
    expect(optionsSchema.safeParse({ ...defaults, ...extra }).success).toBe(false);
  }
});

test("FDM combines clean views into one sculpt and only charges for 3D after approval", async () => {
  const sdk = provider();
  const options: typeof defaults = { ...defaults, fdm: true, texture: true, topology: "quad" };
  expect(price(options)).toBe("≈ $0.84");
  const cleaning = await sdk.start([file, file], options);
  const styling = await sdk.poll(cleaning, () => true);
  expect(publicStatus(styling)).toEqual({ stage: "styling" });
  expect(sdk.submissions[2]).toMatchObject({
    path: "/fal-ai/nano-banana/edit",
    input: { image_urls: ["https://example.org/clean1", "https://example.org/clean2"], num_images: 1 },
  });
  expect(sdk.submissions[2].input.prompt).toContain("caricature");
  sdk.state("IN_PROGRESS");
  expect(await sdk.poll(styling, () => false)).toEqual(styling);
  sdk.state("COMPLETED");
  const review = await sdk.poll(styling, () => true);
  expect(publicStatus(review)).toEqual({ stage: "review", url: "https://example.org/sculpt.png" });
  expect(await sdk.poll(review, () => true)).toEqual(review);
  expect(sdk.submissions).toHaveLength(3);
  let claims = 0;
  const approve = () => sdk.poll(review, () => ++claims === 1, true);
  const [queued] = await Promise.all([approve(), approve()]);
  expect(sdk.submissions.slice(3)).toEqual([
    {
      path: "/meshy/v7.1/image-to-3d",
      input: {
        image_url: "https://example.org/sculpt.png",
        topology: "triangle",
        should_remesh: true,
        should_texture: false,
        target_polycount: options.target,
        symmetry_mode: "auto",
      },
    },
  ]);
  expect(await sdk.poll(queued, () => false)).toEqual({ stage: "ready", url: output });
});

test("Original keeps multi-view in FDM mode and older requests stay in general mode", async () => {
  const sdk = provider();
  const options: typeof defaults = {
    ...defaults,
    fdm: true,
    style: "Original",
    removeBackground: false,
    texture: true,
  };
  expect(price(options)).toBe("$0.80");
  await sdk.start([file, file], options);
  expect(sdk.submissions[0]).toMatchObject({
    path: "/meshy/v7.1/multi-image-to-3d",
    input: { should_texture: false },
  });
  expect(optionsSchema.parse({ ...defaults, fdm: undefined, style: undefined })).toEqual(defaults);
  await sdk.start([file], { ...options, style: "Mini Figure" });
  expect(sdk.submissions[1].input.prompt).toContain("full-body");
});
