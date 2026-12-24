# TinyHuman

A local Next.js studio for turning one to four photos into a 3D model. Open a sample to try the editor without spending credits.

## Run locally

Use Bun 1.3.14 and Node.js 22.13 or newer. Bun manages the workspaces and runs scripts. Next.js uses Node and its built-in SQLite module.

```sh
bun install --frozen-lockfile
bun run dev
```

Open [the studio](http://127.0.0.1:3000). To enable generation on a new checkout, create `apps/web/.env.local` from [the example](apps/web/.env.example), set `FAL_KEY` to a [fal API key](https://fal.ai/dashboard/keys) and restart the server. Keep the key server-side.

For automatic titles, add [an OpenRouter key](https://openrouter.ai/settings/keys) as `OPENROUTER_API_KEY` in the same file. With the Project Title field blank, the server sends [Gemma 3 4B](https://openrouter.ai/google/gemma-3-4b-it) a single metadata-free JPEG thumbnail of the first view, up to 256 pixels across. This uses OpenRouter credits separately from fal. Fill in a title to skip OpenRouter. If the key is missing or the request fails, TinyHuman uses the local date and time. Rename a generated model with the pencil to update its History entry and download name.

| Command | Purpose |
| --- | --- |
| `bun run test` | Test the fal workflow and OpenRouter naming with mocked requests and no API charges |
| `bun run typecheck` | Type-check both workspaces |
| `bun run build` | Build the production app |
| `bun run start` | Serve the production build locally after stopping dev |

## Using the studio

1. Drop files anywhere, paste an image, or use the picker. For a head, crop to the head and shoulders. The generator reconstructs the visible subject and does not automatically crop faces. Use consistent lighting across views and select the front image first. JPG, PNG and WebP files are supported up to 10 MB per image.
2. Background removal starts enabled. Turn it off for existing cutouts. Turn on texture for color. Expert mode adds polygon target, topology and symmetry. Turning it off restores the model defaults.
3. Review the images and price before starting a paid generation. The UI uses the listed Meshy rates for the selected texture setting. [BiRefNet](https://fal.ai/models/fal-ai/birefnet/v2/api) adds a variable compute charge for each image. See fal for [single-view](https://fal.ai/models/meshy/v7.1/image-to-3d/api) and [multi-view](https://fal.ai/models/meshy/v7.1/multi-image-to-3d/api) pricing.
4. Keep the tab open until the model loads. To recover from an interruption, reopen the job promptly from History. The browser polls the server to advance from background removal to 3D. While the tab is closed, work already queued on fal can continue, but temporary inputs and uncollected results can expire.
5. Generated models rotate automatically unless your device prefers reduced motion. Drag, pan or zoom to stop the current spin. The Auto-Rotate button pauses or restarts rotation and saves your choice for future models in this browser. Double-click or press F to fit. Click an axis twice for the opposite view. Display materials, grid and camera settings only affect the preview.
6. Download the original GLB, or export a binary, Z-up STL at the requested height in millimeters. STL omits materials. Inspect the result for holes, thin parts and stability in your slicer. This version does not repair or guarantee printable geometry.

## Implementation

- [apps/web](apps/web) contains the App Router UI, Three.js viewport, exporters and two server routes. The studio binds to loopback for local use. Before public hosting, add authentication, job ownership checks, spending limits, request throttling and durable shared storage.
- [packages/generation](packages/generation) owns input validation and the fal SDK workflow. A small state machine handles optional parallel background removal, then selects the single-image or multi-image Meshy 7.1 endpoint. A SQLite conditional update claims the transition to prevent duplicate 3D submissions when several tabs poll at once. Consider a separate worker for unattended jobs. Revisit LangGraph if future workflows require branching, approvals or model selection.
- The server decodes images, normalizes orientation, strips metadata, resizes to fit 2048 pixels and transmits PNGs to fal. The app does not write original uploads to its database. It requests one-hour expiration for input and cleanup files, one day for output files, and disables fal request payload history with `X-Fal-Store-IO`. See [fal data retention](https://fal.ai/docs/documentation/model-apis/media-expiration) for the scope of those controls. Use only images you have permission to send.
- Job states, including the completed model link, live in `apps/web/.data/jobs.sqlite`. Browser history stores job IDs, project names, timestamps and the texture flag. Jobs are accessible for 24 hours from creation. Expired rows are pruned on new submissions. Removing a browser entry only forgets its local shortcut. Download files you want to keep.

## Credits

The public-domain sample scans come from SMK, the National Gallery of Denmark. [Head of David](https://open.smk.dk/artwork/image/KAS2232), [Niobe’s daughter](https://open.smk.dk/artwork/image/KAS568), [Cosimo I](https://open.smk.dk/artwork/image/DEP48) and [Athena](https://open.smk.dk/artwork/image/KAS275) were reoriented, simplified, shaded with baked ambient occlusion, rendered for previews and compressed as GLBs.

The interface research used Mobbin references for [Krea’s viewport tools](https://mobbin.com/screens/d08a0883-a2c2-4f05-8d58-c21811fe026a), [Weavy’s image-to-3D controls](https://mobbin.com/screens/a643f672-5587-48b7-8a1e-6ca5a630a20d), [Adobe Express reference tiles](https://mobbin.com/screens/d97f3fe6-5e81-4f09-855e-d7f4476eb726) and [Runway’s generation progress](https://mobbin.com/screens/51e747f2-bd84-4894-97f3-c8c4fbbf0a88).
