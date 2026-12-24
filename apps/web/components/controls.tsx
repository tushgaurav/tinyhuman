import { useEffect, useRef, useState } from "react";
import {
  Box,
  Check,
  Image as ImageIcon,
  Images,
  Layers,
  LoaderCircle,
  Plus,
  Printer,
  ScanLine,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import {
  defaults,
  formats,
  imageError,
  maxViews,
  price,
  printStyles,
  usesReference,
  type Options,
} from "@tinyhuman/generation";
import { samples } from "@/lib/models";
import { Toggle } from "./ui";

type Props = {
  expanded: boolean;
  options: Options;
  update: (settings: Options) => void;
  sample: (index: number) => void;
  progress: string;
  generate: (files: File[]) => void;
  error: string;
  report: (message: string) => void;
};
export function Photo({ file }: { file: File }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img src={src} alt={file.name} />;
}

export function Controls({
  expanded,
  options,
  update,
  sample,
  progress,
  generate,
  error,
  report,
}: Props) {
  const [multi, setMulti] = useState(false);
  const [expert, setExpert] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [example, setExample] = useState<number>();
  const sampleFetch = useRef<AbortController | null>(null);
  useEffect(() => () => sampleFetch.current?.abort(), []);
  const resetExpert = () =>
    change({ target: defaults.target, topology: defaults.topology, symmetry: defaults.symmetry });
  const picker = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const busy = !!progress;
  const limit = multi ? maxViews : 1;
  const change = (patch: Partial<Options>) => update({ ...options, ...patch });
  const browse = () => picker.current?.click();
  function add(added: File[]) {
    if (!added.length || busy) return;
    const next = multi && example === undefined ? [...files, ...added] : added;
    const problem = imageError(next);
    if (problem) return report(problem);
    if (new Set(next.map((f) => f.name + ":" + f.size + ":" + f.lastModified)).size !== next.length)
      return report("This image is already selected. Add a different angle.");
    if (next.length > 1) setMulti(true);
    sampleFetch.current?.abort();
    setFiles(next);
    setExample(undefined);
    report("");
  }
  useEffect(() => {
    function drag(event: DragEvent) {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      if (busy || expanded || document.querySelector("dialog[open]")) return;
      if (event.type === "drop") {
        setDragging(false);
        add(Array.from(event.dataTransfer.files));
      } else setDragging(true);
    }
    function leave(event: DragEvent) {
      if (!event.relatedTarget) setDragging(false);
    }
    function paste(e: ClipboardEvent) {
      if (expanded || e.target instanceof HTMLInputElement || document.querySelector("dialog[open]"))
        return;
      add(Array.from(e.clipboardData?.files ?? []));
    }
    document.addEventListener("paste", paste);
    document.addEventListener("dragover", drag);
    document.addEventListener("drop", drag);
    document.addEventListener("dragleave", leave);
    return () => {
      document.removeEventListener("paste", paste);
      document.removeEventListener("dragover", drag);
      document.removeEventListener("drop", drag);
      document.removeEventListener("dragleave", leave);
    };
  });

  const selection = multi ? files : files.slice(0, 1);
  const choosing = selection.length > 0 && example === undefined;
  async function preview(index: number) {
    report("");
    sampleFetch.current?.abort();
    const controller = new AbortController();
    sampleFetch.current = controller;
    sample(index);
    setExample(index);
    setMulti(false);
    setFiles([]);
    try {
      const { slug } = samples[index];
      const response = await fetch("/models/" + slug + ".webp", { signal: controller.signal });
      if (!response.ok) throw Error();
      const file = new File([await response.blob()], slug + ".webp", { type: "image/webp" });
      if (!controller.signal.aborted) setFiles([file]);
    } catch {
      if (!controller.signal.aborted) report("Couldn’t load this example. Try another one.");
    }
  }

  return (
    <aside inert={expanded} className="panel" aria-label="Generation settings">
      {dragging && (
        <div className="file-overlay">
          <span className="floating">
            <Images />
            Drop to Add Reference Images
          </span>
        </div>
      )}
      <div className="scroll" ref={scroller}>
        <h1>Image to 3D</h1>
        <fieldset disabled={busy}>
          <div className="segments">
            <button
              onClick={() => {
                setMulti(false);
                report("");
              }}
              aria-pressed={!multi}
            >
              <ImageIcon />
              Single Image
            </button>
            <button
              onClick={() => {
                setMulti(true);
                setExample(undefined);
                report("");
              }}
              aria-pressed={multi}
            >
              <Images />
              Multi-View
            </button>
          </div>
          <input
            hidden
            type="file"
            ref={picker}
            accept={formats.join(",")}
            multiple={multi}
            onChange={(event) => {
              add(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          <div className={"drop" + (dragging ? " over" : "") + (choosing ? " chosen" : "")}>
            {choosing ? (
              <div className={multi ? "photo-grid" : "photo-single"}>
                {selection.map((file, index) => (
                  <div key={index} className="photo">
                    <Photo file={file} />
                    <button
                      className="remove"
                      aria-label={"Remove " + file.name}
                      onClick={() => {
                        setFiles(files.filter((_, i) => i !== index));
                        report("");
                      }}
                    >
                      <X size={15} />
                    </button>
                    {multi &&
                      (index === 0 ? (
                        <span>Front</span>
                      ) : (
                        <button
                          className="front"
                          onClick={() => setFiles([file, ...files.filter((f) => f !== file)])}
                        >
                          Set Front
                        </button>
                      ))}
                    {!multi && (
                      <button className="replace" onClick={browse}>
                        Replace Image
                      </button>
                    )}
                  </div>
                ))}
                {selection.length < limit && (
                  <button className="add" onClick={browse}>
                    <Plus size={18} />
                    Add View
                  </button>
                )}
              </div>
            ) : (
              <button className="dropzone" onClick={browse}>
                <span className="upload-art" aria-hidden="true">
                  <span />
                  <svg viewBox="0 0 40 35" fill="none">
                    <rect
                      x="1"
                      y="1"
                      width="38"
                      height="33"
                      rx="6"
                      fill="#fff"
                      stroke="currentColor"
                      strokeWidth="2"
                    />
                    <path
                      d="m2 24 8-8a3 3 0 0 1 4 0l7 7 4-4a3 3 0 0 1 4 0l9 9v1a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4Z"
                      fill="currentColor"
                      opacity=".32"
                    />
                    <circle cx="27.5" cy="10.5" r="3.6" fill="currentColor" />
                  </svg>
                  <i>
                    <Plus size={14} strokeWidth={2.6} />
                  </i>
                </span>
                <strong>
                  {dragging ? (
                    "Drop to Add"
                  ) : (
                    <>
                      <span>Click to Upload</span> or Drag and Drop
                    </>
                  )}
                </strong>
                <span>
                  {multi ? "2–4 images · " : ""}JPG, PNG, WebP · 10 MB{multi ? " each" : " max"}
                </span>
              </button>
            )}
          </div>
          {multi && (
            <p className="note">Use 2–4 angles of the same subject. Put the front view first.</p>
          )}
          {!multi && !choosing && (
            <div className="examples">
              <div className="row">
                <span>Try an Example</span>
                {example !== undefined && (
                  <button
                    className="link"
                    onClick={() => {
                      sampleFetch.current?.abort();
                      setExample(undefined);
                      setFiles([]);
                      report("");
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div>
                {samples.map((item, i) => (
                  <button
                    key={item.slug}
                    title={item.name}
                    aria-label={"Try " + item.name}
                    aria-pressed={example === i}
                    style={{ backgroundColor: item.color }}
                    onClick={() => preview(i)}
                  >
                    <img alt="" src={"/models/" + item.slug + ".webp"} />
                    {example === i && <Check size={15} />}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="options">
            <Toggle
              active={options.removeBackground}
              label="Remove Background"
              change={() => change({ removeBackground: !options.removeBackground })}
            >
              <ScanLine />
            </Toggle>
            <Toggle
              active={options.fdm}
              label="Optimize for FDM"
              change={() => change({ fdm: !options.fdm })}
            >
              <Printer />
            </Toggle>
            {options.fdm ? (
              <div className="advanced print-settings">
                <label>
                  Sculpt Style
                  <select
                    value={options.style}
                    onChange={(e) => change({ style: e.target.value as Options["style"] })}
                  >
                    {printStyles.map((style) => (
                      <option key={style}>{style}</option>
                    ))}
                  </select>
                </label>
                <p className="note">
                  {usesReference(options)
                    ? "Review one clay reference before building the mesh."
                    : "Build directly from your photos."}{" "}
                  Includes an untextured mesh and flat-base STL export.
                </p>
              </div>
            ) : (
              <Toggle
                active={options.texture}
                label="Generate Texture"
                change={() => change({ texture: !options.texture })}
              >
                <Layers />
              </Toggle>
            )}
          </div>
          <Toggle
            label="Expert Mode"
            active={expert}
            change={() => {
              if (expert) resetExpert();
              setExpert(!expert);
              if (!expert)
                requestAnimationFrame(() =>
                  scroller.current?.scrollTo({ top: scroller.current.scrollHeight }),
                );
            }}
          >
            <SlidersHorizontal />
          </Toggle>
          {expert && (
            <div className="advanced">
              <label>
                Target Polygons{" "}
                <select
                  value={options.target}
                  onChange={(e) => change({ target: Number(e.target.value) })}
                >
                  {[10000, 30000, 60000, 100000, 200000, 300000].map((p) => (
                    <option key={p} value={p}>
                      {p.toLocaleString("en-US")}
                    </option>
                  ))}
                </select>
              </label>
              {!options.fdm && (
                <label>
                  Topology{" "}
                  <select
                    value={options.topology}
                    onChange={(e) => change({ topology: e.target.value as Options["topology"] })}
                  >
                    <option value="triangle">Triangle</option>
                    <option value="quad">Quad</option>
                  </select>
                </label>
              )}
              <label>
                Symmetry{" "}
                <select
                  value={options.symmetry}
                  onChange={(e) => change({ symmetry: e.target.value as Options["symmetry"] })}
                >
                  <option value="auto">Auto</option>
                  <option value="on">On</option>
                  <option value="off">Off</option>
                </select>
              </label>
              <button className="link" onClick={resetExpert}>
                Reset Expert Settings
              </button>
            </div>
          )}
        </fieldset>
      </div>
      <div className={"action" + (selection.length || error || progress ? " pinned" : "")}>
        {error && (
          <div className="alert" role="alert">
            {error}
            <button aria-label="Dismiss" onClick={() => report("")}>
              <X size={16} />
            </button>
          </div>
        )}
        <button
          className="primary"
          disabled={busy || (example !== undefined && !selection.length)}
          onClick={() => {
            if (!selection.length) return browse();
            if (multi && selection.length < 2) return report("Add another view or choose Single Image.");
            generate(selection);
          }}
        >
          {busy ? (
            <>
              <LoaderCircle className="spin" />
              {progress}
            </>
          ) : (
            <>
              <Sparkles size={18} />
              {usesReference(options) ? "Create Preview" : "Generate 3D"}
            </>
          )}
        </button>
        <div className="footnote">
          <Box size={14} />
          {usesReference(options) ? "Preview + 3D" : "Meshy 7.1"} <span>·</span> {price(options)}
          {options.removeBackground ? " + background removal" : " per model"}
        </div>
      </div>
    </aside>
  );
}
