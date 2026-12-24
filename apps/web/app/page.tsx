"use client";

import { useEffect, useRef, useState } from "react";
import { Box, ChevronDown, CircleHelp, Download, History, Pencil, Trash2 } from "lucide-react";
import { defaults, type Status } from "@tinyhuman/generation";
import { sampleModel, type Model } from "@/lib/models";
import type { Studio } from "@/lib/scene";
import { Viewport } from "@/components/viewport";
import { Controls, Photo } from "@/components/controls";
import { Dialog } from "@/components/ui";

type Entry = { id: string; name: string; created: number; textured: boolean };
type Modal = "help" | "history" | "export" | "generate";
const storageKey = "tinyhuman:history";
const initialName = "Untitled project";
const labels = { cleaning: "Removing background…", queued: "In queue…", building: "Building model…" };

function recent(): Entry[] {
  try {
    const all: Entry[] = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return all.filter((item) => Date.now() - item.created < 86400000);
  } catch {
    return [];
  }
}

export default function Home() {
  const [project, setProject] = useState(initialName);
  const [editing, setEditing] = useState(false);
  const [model, setModel] = useState<Model>(() => sampleModel(0));
  const [options, setOptions] = useState(defaults);
  const [expanded, setExpanded] = useState(false);
  const [modal, setModal] = useState<Modal>();
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState("");
  const [job, setJob] = useState<Entry>();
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
  function open(entry: Entry) {
    close();
    setError("");
    setProgress("Checking job…");
    window.scrollTo(0, 0);
    setProject(entry.name);
    setJob(entry);
  }
  async function start() {
    close();
    setError("");
    setProgress("Uploading…");
    const body = new FormData();
    body.set("options", JSON.stringify(options));
    for (const file of files) body.append("images", file);
    try {
      const res = await fetch("/api/jobs", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        setProgress("");
        setError(data.message);
        return;
      }
      const name =
        project === initialName
          ? files[0].name.replace(/\.[^.]+$/, "").slice(0, 50) || "My model"
          : project;
      const entry = { name, id: data.id, created: Date.now(), textured: options.texture };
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
        const res = await fetch("/api/jobs/" + entry.id, { method: "POST", signal: controller.signal });
        if (res.status >= 500) throw Error();
        const status: Status = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok || status.stage === "failed")
          return finish("message" in status ? status.message : "Job unavailable.");
        if (status.stage === "ready") {
          setLoaded(false);
          setModel({ url: status.url, name: entry.name, textured: entry.textured });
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
            aria-label="Project name"
            onBlur={(e) => {
              setProject(e.target.value.trim() || initialName);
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
          <button className="project" onClick={() => setEditing(true)} title="Rename project">
            <span>
              {project === initialName ? (
                <>
                  Untitled<span className="suffix"> project</span>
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
        <Dialog title="Generate a 3D model?" close={close}>
          <div className="references">
            {files.map((file, i) => (
              <Photo file={file} key={i} />
            ))}
          </div>
          <p>
            TinyHuman will send {files.length === 1 ? "this image" : "these " + files.length + " images"}{" "}
            to fal for {options.removeBackground ? "background removal and " : ""}3D generation. Use
            photos you have permission to share.
          </p>
          <div className="summary row">
            <strong>Meshy 7.1</strong>
            <span>
              {options.texture ? "$1.20" : "$0.80"}
              {options.removeBackground ? " + background removal" : ""}
            </span>
          </div>
          <p>
            Generation uses fal credits. Keep this tab open until the model loads. Completed models stay
            in History for 24 hours.
          </p>
          <button className="primary" onClick={start}>
            Start generation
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
                  <small>{new Date(item.created).toLocaleString()}</small>
                </span>
              </button>
              <button
                className="icon"
                aria-label="Remove from history"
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
            shoulders. Multi-view takes up to four angles, starting with the front.
          </p>
          <h3>Build the mesh</h3>
          <p>
            Remove a busy background, or leave it off for a clean cutout. Enable texture to include
            color. Expert mode adjusts the polygon target, topology and symmetry.
          </p>
          <h3>Inspect and export</h3>
          <p>
            Drag to rotate, right-drag to pan, and pinch or scroll to zoom. Double-click or press F to
            fit. Use the colored axes to snap to a view.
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
