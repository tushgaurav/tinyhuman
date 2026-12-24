import { useEffect, useRef, useState, type RefObject } from "react";
import {
  Check,
  ChevronDown,
  Focus,
  Grid2x2,
  Hand,
  Maximize,
  Minimize,
  Minus,
  Orbit,
  Pause,
  Plus,
  Rotate3D,
  Box,
  LoaderCircle,
} from "lucide-react";
import type { Info, Studio, Style } from "@/lib/scene";
import type { Model } from "@/lib/models";

type Props = {
  model: Model;
  studio: RefObject<Studio | null>;
  expanded: boolean;
  expand: () => void;
  progress: string;
  ready: (ok: boolean) => void;
};

const rotationKey = "tinyhuman:autoRotate";
const reducedMotion = "(prefers-reduced-motion: reduce)";

function startRotating(model: Model) {
  if (!model.jobId || window.matchMedia(reducedMotion).matches) return false;
  try {
    return localStorage.getItem(rotationKey) !== "off";
  } catch {
    return true;
  }
}

export function Viewport({ model, studio, expanded, expand, progress, ready }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const axes = useRef<SVGSVGElement>(null);
  const picker = useRef<HTMLDetailsElement>(null);
  const [zoom, setZoom] = useState(100);
  const [style, setStyle] = useState<Style>(model.textured ? "Original" : "Clay");
  const [pan, setPan] = useState(false);
  const [spin, setSpin] = useState(() => startRotating(model));
  const [dots, setDots] = useState(true);
  const [info, setInfo] = useState<Info>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const settings = useRef({ style, pan, spin });
  function toggleSpin() {
    setSpin(!spin);
    try {
      localStorage.setItem(rotationKey, spin ? "off" : "on");
    } catch {
      // The toggle still works in browsers that block local storage.
    }
  }
  useEffect(() => {
    const media = window.matchMedia(reducedMotion);
    const stop = () => {
      if (media.matches) setSpin(false);
    };
    media.addEventListener("change", stop);
    return () => media.removeEventListener("change", stop);
  }, []);

  useEffect(() => {
    settings.current = { style, pan, spin: spin && !progress && !failed };
    studio.current?.update(settings.current);
  }, [pan, spin, style, studio, progress, failed]);

  useEffect(() => {
    let disposed = false;
    const error = () => {
      setFailed(true);
      ready(false);
    };
    import("@/lib/scene")
      .then(({ createStudio }) => {
        if (disposed) return;
        studio.current = createStudio(
          host.current!,
          model.url,
          !!model.poster,
          settings.current,
          (data) => {
            setInfo(data);
            ready(true);
          },
          setZoom,
          (points) => {
            points.forEach(({ x, y, z }, i) => {
              const g = axes.current?.children[i];
              if (!g) return;
              // Keep the depth axis reachable even when looking directly down it.
              const short = Math.hypot(x, y) < 0.52;
              const dx = (short ? -0.57 : x) * 29,
                dy = (short ? 0.61 : -y) * 29;
              g.children[0].setAttribute("x2", String(dx));
              g.children[0].setAttribute("y2", String(dy));
              g.children[1].setAttribute("transform", "translate(" + dx + " " + dy + ")");
              g.setAttribute("opacity", z < -0.05 ? ".7" : "1");
            });
          },
          () => setSpin(false),
          error,
        );
      })
      .catch(() => {
        if (!disposed) error();
      });
    return () => {
      disposed = true;
      studio.current?.dispose();
      studio.current = null;
    };
  }, [model.url, model.poster, attempt, ready, studio]);

  useEffect(() => {
    function close(event: Event) {
      if (picker.current && !picker.current.contains(event.target as Node)) picker.current.open = false;
    }
    function key(event: KeyboardEvent) {
      if (event.key === "Escape" && picker.current) picker.current.open = false;
      if (
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLInputElement ||
        document.querySelector("dialog[open]")
      )
        return;
      if (event.key === "f" && !event.ctrlKey && !event.metaKey) {
        setSpin(false);
        studio.current?.look();
      }
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [studio]);

  const styles: Style[] = ["Clay", "Terracotta", "Graphite", "Wireframe", "Original"];
  function cameraMode(panning: boolean) {
    setSpin(false);
    setPan(panning);
  }
  function changeZoom(factor: number) {
    setSpin(false);
    studio.current?.zoom(factor);
  }
  const fit = () => {
    setSpin(false);
    studio.current?.look();
  };
  return (
    <section aria-label="Model preview" className={"viewport" + (dots ? " dots" : "")}>
      {model.poster && (!info || failed) && <img className="poster" alt="" src={model.poster} />}
      <div className={"canvas" + (pan ? " pan" : "")} ref={host} hidden={failed} onDoubleClick={fit} />
      <div className="corner">
        <details className="material" ref={picker}>
          <summary className="floating inline" aria-label={"Shading: " + style}>
            <span data-style={style} className="sphere" />
            {style}
            <ChevronDown size={14} />
          </summary>
          <div className="material-list floating">
            {styles.map((s) => (
              <button
                key={s}
                onClick={() => {
                  setStyle(s);
                  picker.current!.open = false;
                }}
              >
                <span data-style={s} className="sphere" />
                {s}
                {style === s && <Check size={15} />}
              </button>
            ))}
          </div>
        </details>
        <button
          title="Toggle Grid"
          aria-label="Toggle Grid"
          aria-pressed={dots}
          onClick={() => setDots(!dots)}
          className="floating grid-button"
        >
          <Grid2x2 size={17} />
        </button>
      </div>
      <svg className="axes" ref={axes} viewBox="-42 -42 84 84" aria-label="Snap view to axis">
        {["X", "Y", "Z"].map((letter, i) => {
          const color = ["#ec6961", "#51ab7d", "#588de8"][i];
          const snap = () => {
            setSpin(false);
            studio.current?.look(i);
          };
          return (
            <g
              key={letter}
              role="button"
              tabIndex={0}
              aria-label={"View along " + letter}
              onClick={snap}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  snap();
                }
              }}
            >
              <line stroke={color} strokeWidth="2" />
              <g>
                <circle fill={color} r="9.5" />
                <text y="3.6" fill="#fff" textAnchor="middle">
                  {letter}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
      <div className="model-info">
        <div className="inline">
          <Box size={16} />
          {model.name}
          {model.poster && <span className="tag">Sample</span>}
        </div>
        {info && (
          <span className="numbers">
            {info.vertices.toLocaleString("en-US")} vertices <b>·</b>{" "}
            {info.triangles.toLocaleString("en-US")} faces
          </span>
        )}
      </div>
      <div className="dock floating" role="group" aria-label="Camera controls">
        <button title="Orbit" aria-label="Orbit" aria-pressed={!pan} onClick={() => cameraMode(false)}>
          <Orbit />
        </button>
        <button title="Pan" aria-label="Pan" aria-pressed={pan} onClick={() => cameraMode(true)}>
          <Hand />
        </button>
        <i />
        <button
          title="Zoom Out"
          aria-label="Zoom Out"
          onClick={() => changeZoom(zoom / 125)}
          disabled={zoom <= 25}
        >
          <Minus />
        </button>
        <button className="percentage" title="Reset Zoom" onClick={() => changeZoom(1)}>
          {zoom}%
        </button>
        <button
          title="Zoom In"
          aria-label="Zoom In"
          onClick={() => changeZoom(zoom / 80)}
          disabled={zoom >= 500}
        >
          <Plus />
        </button>
        <i />
        <button title="Fit Model (F)" aria-label="Fit Model" onClick={fit}>
          <Focus />
        </button>
        <button
          title={spin ? "Pause Rotation" : "Auto-Rotate"}
          aria-label="Auto-Rotate"
          aria-pressed={spin}
          onClick={toggleSpin}
        >
          {spin ? <Pause /> : <Rotate3D />}
        </button>
      </div>
      <button
        className="floating expand"
        title={expanded ? "Exit Full View" : "Full View"}
        aria-label={expanded ? "Exit Full View" : "Full View"}
        onClick={expand}
      >
        {expanded ? <Minimize /> : <Maximize />}
      </button>
      {(progress || (!info && !model.poster && !failed)) && (
        <div className="progress" role="status">
          <span className="floating">
            <LoaderCircle className="spin" />
            {progress || "Loading preview…"}
          </span>
        </div>
      )}
      {failed && !progress && (
        <div className="failure floating" role="alert">
          Preview unavailable.{" "}
          <a href={model.url} download target="_blank" rel="noreferrer">
            Open GLB
          </a>
          <button
            className="link"
            onClick={() => {
              setFailed(false);
              setInfo(undefined);
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
    </section>
  );
}
