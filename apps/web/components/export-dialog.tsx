import { useEffect, useRef, useState, type RefObject } from "react";
import { Check, Download, LoaderCircle, Printer } from "lucide-react";
import { minHeight, maxHeight, nozzles } from "@/lib/fdm";
import type { Studio } from "@/lib/scene";
import { Dialog } from "./ui";

export type Format = "glb" | "stl" | "fdm";
type Props = {
  name: string;
  sample: boolean;
  studio: RefObject<Studio | null>;
  format: Format;
  setFormat: (format: Format) => void;
  close: () => void;
};

const noop = () => {};
function PrintPreview({ file }: { file: Blob }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let disposed = false;
    let preview: Studio | undefined;
    const fail = () => {
      if (!disposed) setFailed(true);
    };
    import("@/lib/scene")
      .then(({ createStudio }) => {
        if (disposed) return;
        preview = createStudio(
          host.current!,
          file,
          false,
          { style: "Clay", spin: false, pan: false },
          () => preview?.zoom(1.18),
          noop,
          noop,
          noop,
          fail,
        );
      })
      .catch(fail);
    return () => {
      disposed = true;
      preview?.dispose();
    };
  }, [file]);
  return failed ? (
    <p>Preview unavailable. Inspect the file in your slicer.</p>
  ) : (
    <div className="print-preview" ref={host} />
  );
}

export function ExportDialog({ name, sample, studio, format, setFormat, close }: Props) {
  const [height, setHeight] = useState("100");
  const [nozzle, setNozzle] = useState("0.4");
  const [error, setError] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [prepared, setPrepared] = useState<{ file: Blob; size: string }>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const fdm = format === "fdm";
  const min = fdm ? minHeight : 1;
  const max = fdm ? maxHeight : 1000;
  const invalid = format !== "glb" && !(Number(height) >= min && Number(height) <= max);
  function download(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      name.replace(/[^\p{L}\p{N}_ -]/gu, "_") + (fdm ? "-fdm-" + height + "mm.stl" : "." + format);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    close();
  }
  async function submit() {
    if (!studio.current || invalid || preparing) return;
    setError("");
    try {
      if (prepared) return download(prepared.file);
      if (fdm) setPreparing(true);
      const blob = studio.current.exportFile(format === "glb" ? "glb" : "stl", Number(height));
      if (!fdm) return download(blob);
      const controller = new AbortController();
      request.current = controller;
      const params = new URLSearchParams({ height, nozzle });
      const res = await fetch("/api/fdm?" + params, {
        method: "POST",
        body: blob,
        signal: controller.signal,
      });
      if (!res.ok) {
        setError((await res.json()).message);
        return;
      }
      const size = res.headers.get("X-Size-MM")!.split("x").join(" × ");
      setPrepared({ file: await res.blob(), size });
    } catch {
      setError("Unable to export this model. Check your connection or try the original GLB.");
    } finally {
      setPreparing(false);
    }
  }

  return (
    <Dialog title={prepared ? "Inspect FDM print" : "Export model"} close={close}>
      {prepared ? (
        <>
          <PrintPreview file={prepared.file} />
          <div className="row print-summary">
            <strong className="inline">
              <Check size={16} /> One Closed Mesh
            </strong>
            <span>{prepared.size} mm</span>
          </div>
          <p>
            Drag to inspect the base and details. Check thin walls, overhangs and supports in your slicer
            before printing.
          </p>
        </>
      ) : (
        <>
          <p>
            {name}
            {sample ? " · Sample model" : ""} · Preview shading won’t change the file.
          </p>
          <div className="segments formats">
            {(["glb", "stl", "fdm"] as const).map((value) => (
              <button
                key={value}
                disabled={preparing}
                aria-pressed={format === value}
                onClick={() => {
                  setFormat(value);
                  setError("");
                }}
              >
                {value === "fdm" ? (
                  <>
                    <Printer /> FDM STL
                  </>
                ) : (
                  value.toUpperCase()
                )}
              </button>
            ))}
          </div>
          {format === "glb" ? (
            <p>
              Original model with any embedded textures and materials. Best for 3D editors and the web.
            </p>
          ) : (
            <>
              <label className="row size-label">
                {fdm ? "Height with base (mm)" : "Model height (mm)"}
                <input
                  type="number"
                  min={min}
                  max={max}
                  step="any"
                  disabled={preparing}
                  value={height}
                  onChange={(e) => {
                    setHeight(e.target.value);
                    setError("");
                  }}
                />
              </label>
              {invalid && (
                <p role="alert">
                  Enter a height between {min} and {max} mm.
                </p>
              )}
              {fdm ? (
                <>
                  <label className="row size-label">
                    Nozzle diameter
                    <select
                      disabled={preparing}
                      value={nozzle}
                      onChange={(e) => {
                        setNozzle(e.target.value);
                        setError("");
                      }}
                    >
                      {nozzles.map((n) => (
                        <option key={n} value={n}>
                          {n} mm
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    Blender rebuilds the surface locally, thickens fine features and adds a flat base.
                    Small details may merge or disappear. You’ll see a preview before downloading.
                  </p>
                </>
              ) : (
                <p>Geometry only. Check for holes and thin walls in a slicer before printing.</p>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      <button className="primary" disabled={invalid || preparing} onClick={submit}>
        {preparing ? (
          <>
            <LoaderCircle className="spin" size={18} />
            Preparing Mesh…
          </>
        ) : fdm && !prepared ? (
          <>
            <Printer size={18} />
            Prepare FDM STL
          </>
        ) : (
          <>
            <Download size={18} />
            Download {fdm ? "FDM STL" : format.toUpperCase()}
          </>
        )}
      </button>
      {prepared && (
        <button className="link" onClick={() => setPrepared(undefined)}>
          Edit Print Settings
        </button>
      )}
    </Dialog>
  );
}
