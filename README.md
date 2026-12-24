<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo/tinyhuman-wordmark-reversed.svg">
  <img src="brand/logo/tinyhuman-wordmark.svg" alt="TinyHuman" width="340">
</picture>

<br>

**Turn a photo into a 3D model you can print.**

A local studio for generating, inspecting and exporting 3D models from one to four photos.

![Next.js 16](https://img.shields.io/badge/Next.js_16-17171A?style=flat-square&logo=nextdotjs&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-17171A?style=flat-square&logo=threedotjs&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-17171A?style=flat-square&logo=bun&logoColor=white)
![Blender 5](https://img.shields.io/badge/Blender_5-17171A?style=flat-square&logo=blender&logoColor=white)
![fal](https://img.shields.io/badge/fal-FF5A2B?style=flat-square)

[Quick start](#quick-start) · [How it works](#how-it-works) · [FDM printing](#fdm-printing) · [Costs](#costs) · [Privacy](#data-and-privacy)

<br>

<img src="docs/images/studio.webp" alt="The TinyHuman studio showing a terracotta bust of David in the 3D viewport, with upload and generation settings on the left" width="100%">

</div>

## Features

- **One photo or several.** Upload a single image, or up to four views of the same subject.
- **Made for FDM printers.** Prepare a closed, flat-based STL for your nozzle size and print height.
- **Sculpt styles.** Turn a photo into a caricature, clay bust or mini figure, and approve the look before paying for the 3D build.
- **A proper viewport.** Orbit, pan, zoom, auto-rotate, and switch between clay, terracotta, graphite and wireframe.
- **Simple first, detailed when needed.** Expert Mode adds polygon count, topology and symmetry.
- **Named for you.** New models get a readable title instead of a file name full of digits.

## Quick start

You need [Bun](https://bun.sh) 1.3.14 and [Node.js](https://nodejs.org) 22.13 or newer.

```sh
git clone https://github.com/tushgaurav/tinyhuman.git
cd tinyhuman
bun install --frozen-lockfile
bun run dev
```

Open <http://127.0.0.1:3000> and pick one of the four samples. You can try the viewport and exports straight away, with no API key and no cost. FDM STL export also needs [Blender 5](https://www.blender.org/download/).

<div align="center">
<br>
<img src="apps/web/public/models/david.webp" alt="Head of David" width="22%">
<img src="apps/web/public/models/niobe.webp" alt="Niobe’s Daughter" width="22%">
<img src="apps/web/public/models/cosimo.webp" alt="Cosimo I" width="22%">
<img src="apps/web/public/models/athena.webp" alt="Athena" width="22%">
<br><br>
</div>

### Generate from your own photos

Copy the example settings, add your fal key, then restart the server.

```sh
cp apps/web/.env.example apps/web/.env.local
```

| Variable | Needed for | Notes |
| --- | --- | --- |
| `FAL_KEY` | Generating models | [Get a key](https://fal.ai/dashboard/keys) |
| `OPENROUTER_API_KEY` | Automatic titles | Optional. [Get a key](https://openrouter.ai/settings/keys). Without it, untitled models are named by date and time. |
| `BLENDER_PATH` | FDM STL export | Optional. Set it if Blender 5 isn’t in `/Applications` on macOS, or on your `PATH` elsewhere. |

All three stay on the server, and `.env.local` is ignored by Git.

## How it works

```mermaid
flowchart LR
  photos([1–4 photos]) --> cleanup[Remove background<br><i>optional</i>]
  cleanup --> build[Build 3D model]
  cleanup -->|sculpt style| preview[Style preview]
  preview -->|you approve| build
  build --> studio([Studio])
  studio --> files[GLB or STL]
  studio --> blender[Blender<br>print prep] --> fdm[FDM STL]
```

| Step | Runs on | Using |
| --- | --- | --- |
| Remove background | fal | [BiRefNet v2](https://fal.ai/models/fal-ai/birefnet/v2/api) |
| Style preview | fal | [Nano Banana Edit](https://fal.ai/models/fal-ai/nano-banana/edit/api) |
| Build 3D model | fal | Meshy 7.1, [single view](https://fal.ai/models/meshy/v7.1/image-to-3d/api) or [multi-view](https://fal.ai/models/meshy/v7.1/multi-image-to-3d/api) |
| Name the model | OpenRouter | [Gemma 3 4B](https://openrouter.ai/google/gemma-3-4b-it) |
| Prepare for FDM | Your computer | Blender 5 |

### Getting a good result

- Use a sharp, evenly lit photo of one subject. For a bust, crop to the head and shoulders, because faces aren’t cropped automatically.
- With several views, keep the lighting consistent and choose the front view first.
- Turn off Remove Background if your image is already a cutout.
- Keep the tab open until the model loads. If you’re interrupted, reopen the job from History soon after, because temporary files on fal expire.

### Viewport controls

| Action | Control |
| --- | --- |
| Rotate | Drag |
| Pan | Right-drag |
| Zoom | Scroll or pinch |
| Fit to view | <kbd>F</kbd> or double-click |
| Look along an axis | Click it. Click again for the opposite side. |
| Stop or restart the spin | Auto-Rotate button |

Materials, grid and camera only change the preview. They never alter the exported file or trigger another charge.

## FDM printing

<div align="center">
<img src="docs/images/fdm.webp" alt="Export settings for print height and nozzle diameter, followed by a preview of the prepared STL on its flat base" width="88%">
</div>

<br>

Generated meshes often have holes, thin strands and no stable base. **Export → FDM STL** rebuilds the surface in Blender on your own machine:

1. Fills open holes and thickens fine detail to suit the nozzle.
2. Rebuilds everything as one solid.
3. Fuses a flat round base and scales to your exact height, from 20 to 300 mm.
4. Reopens the finished file and rejects it unless it is one closed mesh with a flat bottom at the right height.

It works on samples and on models you’ve already generated.

### Sculpt styles

For a new print, turn on **Optimize for FDM** and choose a style.

| Style | Result |
| --- | --- |
| **Caricature** | A bust with an oversized head and exaggerated features |
| **Clay Bust** | Natural proportions with simplified detail |
| **Mini Figure** | A compact full-body figure with connected limbs |
| **Original** | Your photos as they are, with no restyling |

The first three show you a preview image to approve before the 3D build. Choose **Save for Later** to come back to it from History within 24 hours of starting the job.

> [!IMPORTANT]
> A closed mesh isn’t a guaranteed print. Rebuilding can soften detail or merge nearby parts, and it doesn’t enforce a minimum wall thickness or remove overhangs. Check layers, supports and base contact in your slicer first.

### Which file to download

| Format | Best for |
| --- | --- |
| **GLB** | Blender, game engines and the web. The original file, with textures if you generated them. |
| **STL** | Your own print prep. The original surface, scaled to size. |
| **FDM STL** | Slicing. Repaired, thickened and on a flat base. |

## Costs

fal bills your account directly. The studio shows the price before you generate.

| Generation | Approximate price |
| --- | --- |
| 3D model | $0.80 |
| 3D model with texture | $1.20 |
| Sculpt style and 3D model | $0.84, of which $0.04 is the preview |

Background removal adds a small compute charge per image, and automatic titles use a tiny amount of OpenRouter credit. Samples, exports and FDM preparation are free. Prices can change, so check the model pages linked above.

## Data and privacy

- **Photos** are stripped of metadata and resized to at most 2048 px before going to fal. TinyHuman doesn’t save the originals.
- **On fal**, inputs are set to expire after one hour and results after one day, with request history turned off. See [fal’s retention docs](https://fal.ai/docs/documentation/model-apis/media-expiration) for what that covers.
- **Automatic titles** send one thumbnail of up to 256 px to OpenRouter. Enter your own title to skip this.
- **Job records** live in `apps/web/.data/jobs.sqlite` and are available for 24 hours. Removing a History entry only removes the shortcut in your browser.

Download anything you want to keep, and only upload photos you have permission to use.

## Development

```
apps/web               Next.js studio, viewport, exporters and local API routes
  scripts/             Blender print preparation
packages/generation    Input validation, fal pipeline and automatic titles
brand                  Logo files and explorations
```

| Command | What it does |
| --- | --- |
| `bun run dev` | Start the studio in development |
| `bun run build` | Build for production |
| `bun run start` | Serve the production build |
| `bun run test` | Test the pipeline with simulated API responses, at no cost |
| `bun run test:fdm` | Test print preparation with your local Blender |
| `bun run typecheck` | Type-check every workspace |

The pipeline is a small state machine backed by SQLite. Each job’s 3D build is claimed before it is submitted, so opening the job in two tabs won’t pay for it twice.

> [!WARNING]
> TinyHuman is built to run locally and only listens on `127.0.0.1`. Before hosting it publicly, add sign-in, job ownership checks, spending and rate limits, and shared storage, and run Blender in an isolated worker.

## Credits

The sample sculptures are public-domain scans from [SMK, the National Gallery of Denmark](https://open.smk.dk): [Head of David](https://open.smk.dk/artwork/image/KAS2232), [Niobe’s Daughter](https://open.smk.dk/artwork/image/KAS568), [Cosimo I](https://open.smk.dk/artwork/image/DEP48) and [Athena](https://open.smk.dk/artwork/image/KAS275). They were reoriented, simplified and compressed for the browser.

Interface research drew on [Krea](https://mobbin.com/screens/d08a0883-a2c2-4f05-8d58-c21811fe026a), [Weavy](https://mobbin.com/screens/a643f672-5587-48b7-8a1e-6ca5a630a20d), [Adobe Express](https://mobbin.com/screens/d97f3fe6-5e81-4f09-855e-d7f4476eb726) and [Runway](https://mobbin.com/screens/51e747f2-bd84-4894-97f3-c8c4fbbf0a88), via Mobbin.
