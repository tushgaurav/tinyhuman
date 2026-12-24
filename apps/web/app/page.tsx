"use client";

import { useEffect, useRef, useState } from "react";
import { Box, ChevronDown, CircleHelp, Download, History, Pencil, Trash2 } from "lucide-react";
import { defaults, price, usesReference, type Options, type Status } from "@tinyhuman/generation";
import { sampleModel, type Model } from "@/lib/models";
import type { Studio } from "@/lib/scene";
import { Viewport } from "@/components/viewport";
import { Controls, Photo } from "@/components/controls";
import { Dialog } from "@/components/ui";

type Entry = {
  id: string;
  name: string;
  created: number;
  textured: boolean;
  printStyle?: Options["style"];
};
type Modal = "help" | "history" | "export" | "generate";
const storageKey = "tinyhuman:history";
const initialName = "Untitled Project";
const labels = {
  cleaning: "Removing Background…",
  styling: "Creating Preview…",
  queued: "In Queue…",
  building: "Building Model…",
};

function fallbackTitle(created: number) {
  const date = new Date(created);
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return "Model " + day + " " + date.toTimeString().slice(0, 8).replaceAll(":", "-");
}

function recent(): Entry[] {
  try {
    const all: Entry[] = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return all
      .filter((item) => Date.now() - item.created < 86400000)
      .map((item) =>
        /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(item.name)
          ? { ...item, name: fallbackTitle(item.created) }
          : item,
      );
  } catch {
    return [];
  }
}

export default function Home() {
  const [draftName, setDraftName] = useState("");
  const [title, setTitle] = useState("");
  const [editing, setEditing] = useState(false);
  const [model, setModel] = useState<Model>(() => sampleModel(0));
  const [options, setOptions] = useState(defaults);
  const [expanded, setExpanded] = useState(false);
  const [modal, setModal] = useState<Modal>();
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [job, setJob] = useState<Entry>();
  const [review, setReview] = useState<{ entry: Entry; url: string }>();
  const approve = useRef<string | null>(null);
  const styled = usesReference(options);
  const project = job?.name ?? (model.jobId ? model.name : draftName || initialName);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [format, setFormat] = useState<"stl" | "glb">("glb");
  const [height, setHeight] = useState("100");
  const [loaded, setLoaded] = useState(false);
  const [revision, setRevision] = useState(0);
  const studio = useRef<Studio | null>(null);
  const close = () => {
    setModal(undefined);
    setFiles([]);
  };

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) setExpanded(false);
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);

  function show(next: Model) {
    if (model.url !== next.url) setLoaded(false);
    setModel(next);
    if (window.matchMedia("(max-width: 760px)").matches) window.scrollTo(0, 0);
  }
  function remember(list: Entry[]) {
    setEntries(list);
    try {
      localStorage.setItem(storageKey, JSON.stringify(list));
    } catch {
      setError("Browser history is unavailable. Download your model before leaving.");
    }
  }
  function rename(value: string) {
    const name = value.trim();
    if (name === project) return;
    const id = job?.id ?? model.jobId;
    if (!id) {
      setDraftName(name);
      return;
    }
    if (!name) return;
    if (job) setJob({ ...job, name });
    else setModel({ ...model, name });
    remember(recent().map((item) => (item.id === id ? { ...item, name } : item)));
  }
  function open(entry: Entry) {
    close();
    setReview(undefined);
    setError("");
    setProgress("Checking Job…");
    window.scrollTo(0, 0);
    setDraftName("");
    setJob(entry);
  }
  async function start() {
    close();
    setError("");
    setProgress("Uploading…");
    const body = new FormData();
    body.set("options", JSON.stringify(options));
    body.set("autoTitle", String(!title.trim()));
    for (const file of files) body.append("images", file);
    try {
      const res = await fetch("/api/jobs", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setProgress("");
        setError(data.message);
        return;
      }
      const created = Date.now();
      const name = title.trim() || data.title || fallbackTitle(created);
      const entry = {
        name,
        id: data.id,
        created,
        textured: !options.fdm && options.texture,
        printStyle: options.fdm ? options.style : undefined,
      };
      open(entry);
      remember([entry, ...recent()]);
    } catch {
      setError("Lost contact with the server. Check fal before retrying.");
      setProgress("");
    }
  }

  useEffect(() => {
    if (!job) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let retries = 0;
    function finish(message = "") {
      setError(message);
      setProgress("");
      setJob(undefined);
    }
    async function poll(entry: Entry) {
      try {
        const url = "/api/jobs/" + entry.id + (approve.current === entry.id ? "?approve=true" : "");
        approve.current = null;
        const res = await fetch(url, { method: "POST", signal: controller.signal });
        if (res.status >= 500) throw Error();
        const status: Status = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok || status.stage === "failed")
          return finish("message" in status ? status.message : "Job unavailable.");
        if (status.stage === "review") {
          setReview({ entry, url: status.url });
          finish();
          return;
        }
        if (status.stage === "ready") {
          setLoaded(false);
          setFormat(entry.printStyle ? "stl" : "glb");
          setModel({ url: status.url, name: entry.name, textured: entry.textured, jobId: entry.id });
          window.scrollTo(0, 0);
          setRevision((n) => n + 1);
          finish();
          return;
        }
        setProgress(labels[status.stage]);
        retries = 0;
      } catch {
        if (controller.signal.aborted) return;
        if (++retries >= 5)
          return finish("Connection interrupted. Reopen this job in History to resume.");
        setProgress("Reconnecting…");
      }
      timer = setTimeout(() => poll(entry), 3000);
    }
    poll(job);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [job]);

  function download() {
    if (!studio.current) return;
    try {
      const blob = studio.current.exportFile(format, Number(height));
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download =
        (project === initialName ? model.name : project).replace(/[^\p{L}\p{N}_ -]/gu, "_") +
        "." +
        format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      close();
    } catch {
      close();
      setError("Unable to export this model. Try the original GLB.");
    }
  }

  return (
    <main className={expanded ? "studio expanded" : "studio"}>
      <header inert={expanded}>
        <img className="wordmark" src="/tinyhuman.svg" alt="TinyHuman" />
        <i />
        {editing ? (
          <input
            className="project-input"
            autoFocus
            maxLength={50}
            defaultValue={project}
            onFocus={(e) => e.target.select()}
            aria-label="Project Name"
            onBlur={(e) => {
              rename(e.target.value);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.currentTarget.value = project;
                e.currentTarget.blur();
              }
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        ) : (
          <button
            className="project"
            disabled={!!progress && !job}
            onClick={() => setEditing(true)}
            title="Rename Project"
          >
            <span>
              {project === initialName ? (
                <>
                  Untitled<span className="suffix"> Project</span>
                </>
              ) : (
                project
              )}
            </span>
            <Pencil size={14} />
          </button>
        )}
        <nav>
          <button
            aria-label="History"
            onClick={() => {
              setEntries(recent());
              setModal("history");
            }}
          >
            <History />
            <span>History</span>
          </button>
          <button aria-label="Help" onClick={() => setModal("help")}>
            <CircleHelp />
            <span>Help</span>
          </button>
          <i />
          <button className="export" disabled={!loaded || !!progress} onClick={() => setModal("export")}>
            <Download />
            <span>Export</span>
            <ChevronDown size={15} />
          </button>
        </nav>
      </header>

      <Controls
        expanded={expanded}
        options={options}
        update={setOptions}
        progress={progress}
        error={error}
        report={setError}
        sample={(index) => show(sampleModel(index))}
        generate={(images) => {
          setFiles(images);
          setTitle(draftName);
          setModal("generate");
        }}
      />
      <Viewport
        key={model.url + revision}
        model={model}
        studio={studio}
        expanded={expanded}
        ready={setLoaded}
        expand={() => setExpanded(!expanded)}
        progress={progress}
      />

      {modal === "generate" && (
        <Dialog title={styled ? "Create a sculpt preview?" : "Generate a 3D model?"} close={close}>
          <div className="references">
            {files.map((file, i) => (
              <Photo file={file} key={i} />
            ))}
          </div>
          <label className="title-field">
            Project Title
            <input
              value={title}
              maxLength={50}
              placeholder="Auto-generate from first image"
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          {!title.trim() && (
            <p>
              For an automatic title, OpenRouter receives a small preview of the first image. Enter a
              title to skip this step.
            </p>
          )}
          {styled ? (
            <>
              <p>
                fal will combine {files.length === 1 ? "your photo" : "all views"} into one{" "}
                {options.style} reference with Nano Banana. Use photos you have permission to share.
              </p>
              <div className="summary row">
                <strong>Preview</strong>
                <span>≈ $0.04{options.removeBackground ? " + background removal" : ""}</span>
              </div>
              <p>
                Review the preview before spending $0.80 on a 3D model. You can return to it from History
                for 24 hours.
              </p>
            </>
          ) : (
            <>
              <p>
                TinyHuman will send{" "}
                {files.length === 1 ? "this image" : "these " + files.length + " images"} to fal for{" "}
                {options.removeBackground ? "background removal and " : ""}3D generation. Use photos you
                have permission to share.
              </p>
              <div className="summary row">
                <strong>Meshy 7.1</strong>
                <span>
                  {price(options)}
                  {options.removeBackground ? " + background removal" : ""}
                </span>
              </div>
              <p>
                Generation uses fal credits. Keep this tab open until the model loads. Completed models
                stay in History for 24 hours.
              </p>
            </>
          )}
          <button className="primary" onClick={start}>
            {styled ? "Create Preview" : "Start Generation"}
          </button>
        </Dialog>
      )}
      {review && (
        <Dialog
          title={(review.entry.printStyle || "Sculpt") + " Preview"}
          close={() => setReview(undefined)}
        >
          <img
            className="sculpt-preview"
            referrerPolicy="no-referrer"
            src={review.url}
            alt="Generated sculpt reference"
          />
          <p>
            Meshy will use this image to build an untextured 3D model. Check the likeness and look for
            thin or detached details before continuing.
          </p>
          <button
            className="primary"
            onClick={() => {
              approve.current = review.entry.id;
              open(review.entry);
            }}
          >
            Generate 3D · $0.80
          </button>
          <button className="link" onClick={() => setReview(undefined)}>
            Save for Later
          </button>
        </Dialog>
      )}
      {modal === "export" && (
        <Dialog title="Export model" close={close}>
          <p>
            {model.poster ? model.name + " · Sample model" : model.name} · Preview shading won’t change
            the file.
          </p>
          <div className="segments">
            <button aria-pressed={format === "glb"} onClick={() => setFormat("glb")}>
              GLB
            </button>
            <button aria-pressed={format === "stl"} onClick={() => setFormat("stl")}>
              STL
            </button>
          </div>
          {format === "stl" ? (
            <>
              <label className="row size-label">
                Model height (mm)
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={height}
                  onChange={(e) => setHeight(e.target.value)}
                />
              </label>
              <p>Geometry only. Check for holes and thin walls in a slicer before printing.</p>
            </>
          ) : (
            <p>
              Original model with any embedded textures and materials. Best for 3D editors and the web.
            </p>
          )}
          <button
            className="primary"
            disabled={format === "stl" && !(Number(height) >= 1 && Number(height) <= 1000)}
            onClick={download}
          >
            <Download size={18} />
            Download {format.toUpperCase()}
          </button>
        </Dialog>
      )}
      {modal === "history" && (
        <Dialog title="Generation history" close={close}>
          <p>
            Jobs from this browser stay here for 24 hours. Reopen a job promptly to resume it. Temporary
            files can expire before it finishes.
          </p>
          {entries.length === 0 && (
            <div className="empty">
              <Box />
              <strong>No generations yet</strong>
              <span>Generate your first model to see it here.</span>
            </div>
          )}
          {entries.map((item) => (
            <div className="history-item row" key={item.id}>
              <button disabled={!!progress} onClick={() => open(item)}>
                <Box />
                <span>
                  {item.name}
                  <small>
                    {item.printStyle && "FDM · " + item.printStyle + " · "}
                    {new Date(item.created).toLocaleString()}
                  </small>
                </span>
              </button>
              <button
                className="icon"
                aria-label="Remove from History"
                disabled={!!progress}
                onClick={() => remember(entries.filter((x) => x.id !== item.id))}
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
        </Dialog>
      )}
      {modal === "help" && (
        <Dialog title="Studio guide" close={close}>
          <h3>Choose a reference</h3>
          <p>
            Use a sharp, well-lit photo with a single subject. For a head, crop around the head and
            shoulders. Multi-View takes up to four angles, starting with the front.
          </p>
          <h3>Build the mesh</h3>
          <p>
            Remove a busy background, or leave it off for a clean cutout. Enable texture to include
            color. Expert Mode adjusts the polygon target, topology and symmetry.
          </p>
          <h3>Inspect and export</h3>
          <p>
            Generated models rotate until you take control. Use the pause button to turn off rotation for
            future models. Drag to rotate, right-drag to pan, and pinch or scroll to zoom. Double-click
            or press F to fit. Use the colored axes to snap to a view.
          </p>
          <p>
            The samples are public-domain scans from{" "}
            <a href="https://open.smk.dk/" target="_blank" rel="noreferrer">
              SMK
            </a>
            . Viewing or exporting them is free. Generating a new model from a sample uses fal credits.
          </p>
        </Dialog>
      )}
    </main>
  );
}
