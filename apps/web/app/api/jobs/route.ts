import sharp from "sharp";
import { imageError, optionsSchema, maxBytes, maxViews } from "@tinyhuman/generation";
import { failure, generateTitle, pipeline } from "@tinyhuman/generation/server";
import { checkRequest, save } from "@/lib/jobs";

function error(message: string, status = 400) {
  return Response.json({ message }, { status });
}

async function prepare(file: File) {
  const image = sharp(await file.arrayBuffer(), { limitInputPixels: 50000000 });
  const { format, width, height } = await image.metadata();
  if (!["jpeg", "png", "webp"].includes(format) || Math.min(width, height) < 64) {
    throw new Error("Invalid photo");
  }
  // Normalize orientation and strip EXIF, including location, before upload.
  const bytes = await image
    .rotate()
    .resize(2048, 2048, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer();
  return new File([new Uint8Array(bytes)], "reference.png", { type: "image/png" });
}

async function thumbnail(file: File) {
  const bytes = await sharp(await file.arrayBuffer())
    .resize(256, 256, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#fff" })
    .jpeg({ quality: 75 })
    .toBuffer();
  return bytes.toString("base64");
}

export async function POST(request: Request) {
  const blocked = checkRequest(request);
  if (blocked) return blocked;
  const length = Number(request.headers.get("content-length"));
  if (!length || length > maxBytes * maxViews + 65536)
    return error("Choose up to four images, 10 MB each.", 413);
  const form = await request.formData().catch(() => null);
  let settings: unknown;
  try {
    settings = JSON.parse(String(form?.get("options")));
  } catch {
    return error("Invalid settings.");
  }
  const options = optionsSchema.safeParse(settings);
  if (!form || !options.success) return error("Invalid generation settings.");
  const files = form.getAll("images");
  if (!files.every((file) => file instanceof File)) return error("Choose image files.");
  const reason = imageError(files);
  if (reason) return error(reason);
  const prepared: File[] = [];
  try {
    for (const file of files) prepared.push(await prepare(file));
  } catch {
    return error("Use a readable JPG, PNG or WebP, at least 64 px per side and under 50 megapixels.");
  }
  try {
    const [job, title] = await Promise.all([
      pipeline().start(prepared, options.data).then(save),
      form.get("autoTitle") === "true" ? generateTitle(() => thumbnail(prepared[0])) : undefined,
    ]);
    return Response.json({ ...job, title }, { status: 202 });
  } catch (cause) {
    return error(failure(cause).message, 502);
  }
}
