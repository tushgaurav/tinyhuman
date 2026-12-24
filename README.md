# TinyHuman

A local Next.js studio for turning one to four photos into a 3D model. Open a sample to try the editor without spending credits.

## Run locally

Use Bun 1.3.14 and Node.js 22.13 or newer. Bun manages the workspaces and runs scripts. Next.js uses Node and its built-in SQLite module.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [the studio](http://127.0.0.1:3000). To enable generation on a new checkout, create `apps/web/.env.local` from [the example](apps/web/.env.example), set `FAL_KEY` to a [fal API key](https://fal.ai/dashboard/keys) and restart the server. Keep the key server-side.

**FDM STL export** uses [Blender 5](https://www.blender.org/download/) on the machine running Next.js. TinyHuman looks for `/Applications/Blender.app/Contents/MacOS/Blender` on macOS or `blender` on PATH elsewhere. To override this, set `BLENDER_PATH` to the executable in `apps/web/.env.local` and restart. The standard GLB and STL downloads work independently of Blender.

For automatic titles, add [an OpenRouter key](https://openrouter.ai/settings/keys) as `OPENROUTER_API_KEY` in the same file. With the Project Title field blank, the server sends [Gemma 3 4B](https://openrouter.ai/google/gemma-3-4b-it) a single metadata-free JPEG thumbnail of the first view, up to 256 pixels across. This uses OpenRouter credits separately from fal. Fill in a title to skip OpenRouter. If the key is missing or the request fails, TinyHuman uses the local date and time. Rename a generated model with the pencil to update its History entry and download name.

| Command | Purpose |
| --- | --- |
| `bun run test` | Test input validation, the fal workflow and OpenRouter naming without API charges |
| `bun run test:fdm` | Run Blender on test meshes and check the output geometry locally |
| `bun run typecheck` | Type-check both workspaces |
| `bun run build` | Build the production app |
| `bun run start` | Serve the production build locally after stopping dev |

## Using the studio

1. Drop files anywhere, paste an image, or use the picker. For a head, crop to the head and shoulders. The generator reconstructs the visible subject and does not automatically crop faces. Use consistent lighting across views and select the front image first. JPG, PNG and WebP files are supported up to 10 MB per image.
2. Background removal starts enabled. Turn it off for existing cutouts. Turn on texture for color. Expert mode adds polygon target, topology and symmetry. Turning it off restores the model defaults.
3. Review the images and price before starting a paid generation. The UI uses the listed Meshy rates for the selected texture setting. [BiRefNet](https://fal.ai/models/fal-ai/birefnet/v2/api) adds a variable compute charge for each image. See fal for [single-view](https://fal.ai/models/meshy/v7.1/image-to-3d/api) and [multi-view](https://fal.ai/models/meshy/v7.1/multi-image-to-3d/api) pricing.
4. Keep the tab open until the model loads. To recover from an interruption, reopen the job promptly from History. The browser polls the server to advance from background removal to 3D. While the tab is closed, work already queued on fal can continue, but temporary inputs and uncollected results can expire.
5. Generated models rotate automatically unless your device prefers reduced motion. Drag, pan or zoom to stop the current spin. The Auto-Rotate button pauses or restarts rotation and saves your choice for future models in this browser. Double-click or press F to fit. Click an axis twice for the opposite view. Display materials, grid and camera settings only affect the preview.
6. Download the original GLB, a scaled Z-up STL, or a prepared FDM STL. Both STL formats omit materials. The standard STL preserves the original surface.

## FDM printing

To try print preparation for free, open a sample and select **Export → FDM STL**. Set total height (20–300 mm, including the base) and nozzle diameter. Select **Prepare FDM STL**, rotate the prepared file to check the details and base, then download. This also works on existing models in History.

For a new print, enable **Optimize for FDM**. Meshy builds an untextured triangle mesh. Choose a reference style before generation.

| Sculpt style | What goes to Meshy |
| --- | --- |
| Caricature | A bust with an oversized head and exaggerated features |
| Clay Bust | A natural-proportioned portrait with simplified detail |
| Mini Figure | A compact full-body figure with connected limbs |
| Original | The uploaded views, with optional background removal |

The three styled options use [Nano Banana Edit](https://fal.ai/models/fal-ai/nano-banana/edit/api) on fal to turn all views into one reference. A preview costs about $0.04, plus any requested background removal. Review the likeness and silhouette before approving the [$0.80 Meshy build](https://fal.ai/models/meshy/v7.1/image-to-3d/api). **Save for Later** keeps the preview available through History for the remainder of the 24-hour job window. Original skips preview generation and keeps multi-view reconstruction.

The viewport shows the original mesh. Preparing an FDM STL sends the geometry to the local Next.js server, which runs [the Blender script](apps/web/scripts/prepare_fdm.py) in a temporary directory. It fills open boundaries where possible, offsets the surface according to nozzle size, voxel-remeshes it and fuses a flat circular base. It can discard small disconnected fragments totaling up to 2% of remeshed vertices. Larger splits fail preparation. The script reopens the exported STL to check for one closed, consistently oriented surface, positive volume, a flat bottom and the requested height. The print preview uses those same STL bytes.

Use this mode for upright figures. Remeshing can smooth out features, merge nearby parts or close intentional openings. It does not guarantee minimum wall thickness or support-free printing. Inspect the sliced layers, overhangs, base contact and build volume in your slicer before printing.

## Implementation

- [apps/web](apps/web) contains the App Router UI, Three.js viewport, exporters and local server routes. The studio binds to loopback for local use. Before public hosting, isolate Blender in a resource-limited worker and add authentication, job ownership checks, spending limits, request throttling and durable shared storage.
- [packages/generation](packages/generation) owns input validation and the fal SDK workflow. A small state machine handles optional parallel background removal, an optional style preview and approval, then single-image or multi-image Meshy 7.1 generation. SQLite conditional updates prevent multiple tabs from submitting the same paid transition twice.
- The server decodes images, normalizes orientation, strips metadata, resizes to fit 2048 pixels and transmits PNGs to fal. The app does not write original uploads to its database. It requests one-hour expiration for input and cleanup files, one day for output files, and disables fal request payload history with `X-Fal-Store-IO`. See [fal data retention](https://fal.ai/docs/documentation/model-apis/media-expiration) for the scope of those controls. Use only images you have permission to send.
- Job states, including preview and model links, live in `apps/web/.data/jobs.sqlite`. Browser history stores job IDs, project names, timestamps, print style and the texture flag. Jobs are accessible for 24 hours from creation. Expired rows are pruned on new submissions. Removing a browser entry only forgets its local shortcut. Download files you want to keep.

## Credits

The public-domain sample scans come from SMK, the National Gallery of Denmark. [Head of David](https://open.smk.dk/artwork/image/KAS2232), [Niobe’s daughter](https://open.smk.dk/artwork/image/KAS568), [Cosimo I](https://open.smk.dk/artwork/image/DEP48) and [Athena](https://open.smk.dk/artwork/image/KAS275) were reoriented, simplified, shaded with baked ambient occlusion, rendered for previews and compressed as GLBs.

The interface research used Mobbin references for [Krea’s viewport tools](https://mobbin.com/screens/d08a0883-a2c2-4f05-8d58-c21811fe026a), [Weavy’s image-to-3D controls](https://mobbin.com/screens/a643f672-5587-48b7-8a1e-6ca5a630a20d), [Adobe Express reference tiles](https://mobbin.com/screens/d97f3fe6-5e81-4f09-855e-d7f4476eb726) and [Runway’s generation progress](https://mobbin.com/screens/51e747f2-bd84-4894-97f3-c8c4fbbf0a88).
