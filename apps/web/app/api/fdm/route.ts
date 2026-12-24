import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { checkOrigin } from "@/lib/origin";
import { maxHeight, maxStlBytes, measureSTL, minHeight, nozzles } from "@/lib/fdm";

const run = promisify(execFile);
const blender =
  process.env.BLENDER_PATH?.trim() ||
  (process.platform === "darwin" ? "/Applications/Blender.app/Contents/MacOS/Blender" : "blender");
let running = false;

function error(message: string, status: number) {
  return Response.json({ message }, { status });
}

export async function POST(request: Request) {
  const blocked = checkOrigin(request);
  if (blocked) return blocked;
  const params = new URL(request.url).searchParams;
  const height = Number(params.get("height"));
  const nozzle = Number(params.get("nozzle"));
  if (!(height >= minHeight && height <= maxHeight) || !nozzles.includes(nozzle))
    return error("Choose a supported print height and nozzle.", 400);

  const length = Number(request.headers.get("content-length"));
  if (!length || length > maxStlBytes) return error("Use a model with up to 600,000 triangles.", 413);
  const input = await request.arrayBuffer();
  if (input.byteLength !== length || !measureSTL(input, height))
    return error("Invalid mesh or dimensions. Check the model before preparing it.", 400);
  if (running) return error("Another model is being prepared. Try again shortly.", 429);

  let dir: string | undefined;
  running = true;
  try {
    dir = await mkdtemp(join(tmpdir(), "tinyhuman-"));
    const source = join(dir, "source.stl");
    const output = join(dir, "print.stl");
    await writeFile(source, new Uint8Array(input));
    await run(
      blender,
      [
        "--background",
        "--factory-startup",
        "--disable-autoexec",
        "--threads",
        "4",
        "--python-exit-code",
        "1",
        "--python",
        join(process.cwd(), "scripts", "prepare_fdm.py"),
        "--",
        source,
        output,
        String(height),
        String(nozzle),
      ],
      { cwd: dir, timeout: 90000, signal: request.signal, killSignal: "SIGKILL" },
    );
    const file = new Uint8Array(await readFile(output));
    const size = measureSTL(file.buffer, height);
    if (!size) throw Error("Unexpected print dimensions");
    return new Response(file, {
      headers: {
        "Content-Type": "model/stl",
        "Cache-Control": "no-store",
        "X-Size-MM": size.map((n) => Number(n.toFixed(2))).join("x"),
      },
    });
  } catch (cause) {
    if ((cause as NodeJS.ErrnoException).code === "ENOENT")
      return error(
        "Install Blender 5 or set BLENDER_PATH and restart TinyHuman to prepare an FDM export.",
        503,
      );
    return error(
      "Couldn’t verify one closed mesh with a flat base. Try another size or inspect the original STL in your slicer.",
      422,
    );
  } finally {
    running = false;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
