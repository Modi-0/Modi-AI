"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Download, FileImage, FileCode2 } from "lucide-react";
import { z } from "zod";
import "@/../public/vendor/jsxgraph.css";

export type DiagramLanguage = "mermaid" | "jsxgraph" | "svg";

const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const pointSchema = z.object({
  id: z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
  x: z.number().finite().min(-1_000_000).max(1_000_000),
  y: z.number().finite().min(-1_000_000).max(1_000_000),
  label: z.string().max(40).optional(),
  fixed: z.boolean().optional(),
  color: colour.optional(),
}).strict();
const lineSchema = z.object({
  id: z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
  from: z.string().min(1).max(24),
  to: z.string().min(1).max(24),
  mode: z.enum(["segment", "line"]).default("segment"),
  label: z.string().max(60).optional(),
  color: colour.optional(),
  width: z.number().finite().min(0.5).max(8).optional(),
  dashed: z.boolean().optional(),
  firstArrow: z.boolean().optional(),
  lastArrow: z.boolean().optional(),
}).strict();
const functionSchema = z.object({
  id: z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
  expression: z.string().trim().min(1).max(180),
  min: z.number().finite().min(-1_000_000).max(1_000_000),
  max: z.number().finite().min(-1_000_000).max(1_000_000),
  label: z.string().max(80).optional(),
  color: colour.optional(),
  width: z.number().finite().min(0.5).max(8).optional(),
  dashed: z.boolean().optional(),
}).strict().refine((item) => item.min < item.max, "Each curve's minimum x-value must be less than its maximum.");
const angleSchema = z.object({
  id: z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
  points: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
  radius: z.number().finite().min(0.1).max(10_000).optional(),
  label: z.string().max(40).optional(),
  color: colour.optional(),
}).strict();
const labelSchema = z.object({
  id: z.string().min(1).max(24).regex(/^[A-Za-z][A-Za-z0-9_-]*$/),
  x: z.number().finite().min(-1_000_000).max(1_000_000),
  y: z.number().finite().min(-1_000_000).max(1_000_000),
  text: z.string().trim().min(1).max(160),
  color: colour.optional(),
  fontSize: z.number().int().min(8).max(32).optional(),
}).strict();

const jsxGraphSchema = z.object({
  version: z.literal(1).default(1),
  boundingBox: z.tuple([
    z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite(),
  ]),
  axis: z.boolean().default(true),
  grid: z.boolean().default(false),
  points: z.array(pointSchema).max(40).default([]),
  lines: z.array(lineSchema).max(40).default([]),
  functions: z.array(functionSchema).max(16).default([]),
  angles: z.array(angleSchema).max(20).default([]),
  labels: z.array(labelSchema).max(40).default([]),
}).strict().superRefine((spec, context) => {
  const [left, top, right, bottom] = spec.boundingBox;
  if (!(left < right && bottom < top)) {
    context.addIssue({ code: "custom", message: "boundingBox must be [left, top, right, bottom] with left < right and bottom < top.", path: ["boundingBox"] });
  }
  const allIds = [
    ...spec.points.map((item) => item.id),
    ...spec.lines.map((item) => item.id),
    ...spec.functions.map((item) => item.id),
    ...spec.angles.map((item) => item.id),
    ...spec.labels.map((item) => item.id),
  ];
  if (new Set(allIds).size !== allIds.length) {
    context.addIssue({ code: "custom", message: "Every point, line, curve, angle and label must have a unique ID.", path: [] });
  }
  const pointIds = new Set(spec.points.map((item) => item.id));
  spec.lines.forEach((item, index) => {
    if (!pointIds.has(item.from) || !pointIds.has(item.to)) {
      context.addIssue({ code: "custom", message: "A line references a point that has not been defined.", path: ["lines", index] });
    }
  });
  spec.angles.forEach((item, index) => {
    if (item.points.some((id) => !pointIds.has(id))) {
      context.addIssue({ code: "custom", message: "An angle references a point that has not been defined.", path: ["angles", index] });
    }
  });
  const [xmin, ymax, xmax, ymin] = spec.boundingBox;
  const inView = (x: number, y: number) => x >= xmin && x <= xmax && y >= ymin && y <= ymax;
  spec.points.forEach((item, index) => {
    if (!inView(item.x, item.y)) context.addIssue({ code: "custom", message: "A point is outside the declared graph bounds.", path: ["points", index] });
  });
  spec.labels.forEach((item, index) => {
    if (!inView(item.x, item.y)) context.addIssue({ code: "custom", message: "A label is outside the declared graph bounds.", path: ["labels", index] });
  });
});

type JSXGraphSpec = z.infer<typeof jsxGraphSchema>;
type JXGBoard = {
  create: (type: string, parents: unknown[], attributes: Record<string, unknown>) => unknown;
  update: () => void;
};
type JXGModule = {
  JSXGraph: {
    initBoard: (container: string, options: Record<string, unknown>) => JXGBoard;
    freeBoard: (board: JXGBoard) => void;
  };
};

const SVG_SANITIZER_OPTIONS = {
  USE_PROFILES: { svg: true },
  FORBID_TAGS: [
    "script", "foreignObject", "iframe", "object", "embed", "image", "use",
    "animate", "animateMotion", "animateTransform", "set", "discard", "feImage",
  ],
  FORBID_ATTR: [
    "onload", "onclick", "onerror", "onmouseover", "onfocus", "href",
    "xlink:href", "src", "formaction",
  ],
  ALLOW_DATA_ATTR: false,
  SANITIZE_NAMED_PROPS: true,
  RETURN_TRUSTED_TYPE: false,
};

async function sanitizeSvg(markup: string): Promise<string> {
  if (markup.length > 250_000) throw new Error("The SVG diagram is too large to render safely.");
  const purifierModule = await import("dompurify");
  const purifier = purifierModule.default;
  const clean = purifier.sanitize(markup, SVG_SANITIZER_OPTIONS) as string;
  const cssUrls = clean.match(/url\(\s*[^)]*\)/gi) ?? [];
  if (cssUrls.some((reference) => !/^url\(\s*['"]?#[-A-Za-z0-9_:.]+['"]?\s*\)$/i.test(reference))) {
    throw new Error("SVG diagrams may use only local fragment references; external resources are not allowed.");
  }
  const parsed = new DOMParser().parseFromString(clean, "image/svg+xml");
  if (parsed.querySelector("parsererror") || parsed.documentElement.localName !== "svg") {
    throw new Error("The diagram is not a valid self-contained SVG document.");
  }
  const svg = parsed.documentElement;
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  if (svg.querySelector("script, foreignObject, iframe, object, embed, image, use")) {
    throw new Error("The SVG contained an unsupported embedded element.");
  }
  for (const element of Array.from(svg.querySelectorAll("*"))) {
    for (const attribute of Array.from(element.attributes)) {
      if (/^on/i.test(attribute.name) || /^(href|xlink:href|src)$/i.test(attribute.name)) {
        element.removeAttribute(attribute.name);
      }
    }
  }
  return new XMLSerializer().serializeToString(svg);
}

function tokenizeExpression(expression: string): string[] {
  const tokens: string[] = [];
  const pattern = /\s*([A-Za-z][A-Za-z0-9_]*|(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[()+\-*/^,])/y;
  let cursor = 0;
  while (cursor < expression.length) {
    if (!expression.slice(cursor).trim()) break;
    pattern.lastIndex = cursor;
    const match = pattern.exec(expression);
    if (!match) throw new Error("Use only numbers, x, arithmetic operators, brackets and supported maths functions in a curve expression.");
    tokens.push(match[1]);
    cursor = pattern.lastIndex;
    if (tokens.length > 100) throw new Error("The curve expression contains too many operations.");
  }
  return tokens;
}

/** A deliberately small expression parser: it never evaluates model-supplied JavaScript. */
function compileMathExpression(expression: string): (x: number) => number {
  const tokens = tokenizeExpression(expression);
  let position = 0;
  const peek = () => tokens[position];
  const take = () => tokens[position++];
  const functions: Record<string, (value: number) => number> = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sqrt: Math.sqrt, abs: Math.abs, exp: Math.exp,
    ln: Math.log, log: Math.log10,
  };

  const parseExpression = (): ((x: number) => number) => {
    let left = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const operator = take();
      const previous = left;
      const right = parseTerm();
      left = operator === "+"
        ? (x) => previous(x) + right(x)
        : (x) => previous(x) - right(x);
    }
    return left;
  };
  const parseTerm = (): ((x: number) => number) => {
    let left = parseUnary();
    while (peek() === "*" || peek() === "/") {
      const operator = take();
      const previous = left;
      const right = parseUnary();
      left = operator === "*"
        ? (x) => previous(x) * right(x)
        : (x) => previous(x) / right(x);
    }
    return left;
  };
  const parseUnary = (): ((x: number) => number) => {
    if (peek() === "+") { take(); return parseUnary(); }
    if (peek() === "-") {
      take();
      const next = parseUnary();
      return (x) => -next(x);
    }
    return parsePower();
  };
  const parsePower = (): ((x: number) => number) => {
    const left = parsePrimary();
    if (peek() === "^") {
      take();
      const right = parseUnary();
      return (x) => Math.pow(left(x), right(x));
    }
    return left;
  };
  const parsePrimary = (): ((x: number) => number) => {
    const token = take();
    if (!token) throw new Error("The curve expression is incomplete.");
    if (/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(token)) {
      const number = Number(token);
      return () => number;
    }
    if (token === "x") return (x) => x;
    if (token === "pi") return () => Math.PI;
    if (token === "e") return () => Math.E;
    if (token === "(") {
      const inner = parseExpression();
      if (take() !== ")") throw new Error("The curve expression has unmatched brackets.");
      return inner;
    }
    if (Object.prototype.hasOwnProperty.call(functions, token)) {
      if (take() !== "(") throw new Error("A maths function must be followed by brackets.");
      const argument = parseExpression();
      if (take() !== ")") throw new Error("A maths function is missing its closing bracket.");
      const fn = functions[token];
      return (x) => fn(argument(x));
    }
    throw new Error("Unsupported curve expression token: " + token);
  };

  const evaluator = parseExpression();
  if (position !== tokens.length) throw new Error("The curve expression contains an unexpected token.");
  return (x) => {
    const value = evaluator(x);
    return Number.isFinite(value) ? value : Number.NaN;
  };
}

function escapeBoardText(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    };
    return entities[character];
  });
}

function diagramFilename(language: DiagramLanguage, extension: "svg" | "png"): string {
  return "modi-" + language + "-diagram." + extension;
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

function withComputedSvgStyles(svg: SVGSVGElement): SVGSVGElement {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const sourceElements = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const cloneElements = [clone, ...Array.from(clone.querySelectorAll("*"))];
  const styleNames = [
    "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
    "stroke-dasharray", "opacity", "font-family", "font-size", "font-weight",
    "text-anchor", "dominant-baseline",
  ];
  sourceElements.forEach((source, index) => {
    const target = cloneElements[index];
    if (!(target instanceof SVGElement)) return;
    const computed = window.getComputedStyle(source);
    const safeStyles = styleNames
      .map((name) => {
        const value = computed.getPropertyValue(name);
        return value && value !== "none" ? name + ":" + value : "";
      })
      .filter(Boolean)
      .join(";");
    if (safeStyles) target.setAttribute("style", safeStyles);
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const box = svg.getBoundingClientRect();
  const width = Math.max(320, Math.round(box.width || Number(svg.getAttribute("width")) || 1200));
  const height = Math.max(200, Math.round(box.height || Number(svg.getAttribute("height")) || 700));
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  if (!clone.getAttribute("viewBox")) clone.setAttribute("viewBox", "0 0 " + width + " " + height);
  return clone;
}

export function DiagramRenderer({ language, source }: { language: DiagramLanguage; source: string }) {
  const reactId = useId().replace(/[^A-Za-z0-9_-]/g, "");
  const boardId = "modi-jxg-" + reactId;
  const containerRef = useRef<HTMLDivElement>(null);
  const [svgMarkup, setSvgMarkup] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const boardStyle: CSSProperties = { width: "100%", height: "clamp(300px, 58vw, 520px)" };

  useEffect(() => {
    let active = true;
    let board: JXGBoard | undefined;
    let releaseBoard: ((value: JXGBoard) => void) | undefined;
    // Reset render output when the external diagram input changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    // Reset render state when the diagram input changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setError("");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSvgMarkup("");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReady(false);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDownloadError("");

    const render = async () => {
      try {
        if (language === "mermaid") {
          if (source.length > 30_000) throw new Error("The Mermaid source is too long.");
          const mermaidModule = await import("mermaid");
          const mermaid = mermaidModule.default;
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "default",
            flowchart: { useMaxWidth: true },
            themeVariables: { fontFamily: "Arial, sans-serif" },
          });
          await mermaid.parse(source);
          if (!active) return;
          const rendered = await mermaid.render("modi-mermaid-" + reactId + "-" + Date.now(), source);
          const safe = await sanitizeSvg(rendered.svg);
          if (active) {
            setSvgMarkup(safe);
            setReady(true);
          }
          return;
        }

        if (language === "svg") {
          const safe = await sanitizeSvg(source);
          if (active) {
            setSvgMarkup(safe);
            setReady(true);
          }
          return;
        }

        if (language === "jsxgraph") {
          if (source.length > 30_000) throw new Error("The JSXGraph specification is too large.");
          let decoded: unknown;
          try { decoded = JSON.parse(source) as unknown; }
          catch { throw new Error("The JSXGraph block must contain valid JSON."); }
          const validation = jsxGraphSchema.safeParse(decoded);
          if (!validation.success) throw new Error(validation.error.issues[0]?.message ?? "The JSXGraph specification is invalid.");
          const spec: JSXGraphSpec = validation.data;
          if (!spec.points.length && !spec.functions.length && !spec.labels.length) {
            throw new Error("Add at least one point, curve or label to the JSXGraph specification.");
          }
          const library = await import("jsxgraph");
          const JXG = library.default as unknown as JXGModule;
          releaseBoard = (value) => JXG.JSXGraph.freeBoard(value);
          if (!active) return;
          if (!containerRef.current) throw new Error("The graph container is unavailable.");
          board = JXG.JSXGraph.initBoard(boardId, {
            boundingbox: spec.boundingBox,
            axis: spec.axis,
            grid: spec.grid,
            showCopyright: false,
            showNavigation: false,
            renderer: "svg",
            pan: { enabled: false },
            zoom: { enabled: false, wheel: false },
          });

          const points = new Map<string, unknown>();
          for (const point of spec.points) {
            const created = board.create("point", [point.x, point.y], {
              name: escapeBoardText(point.label ?? point.id),
              withLabel: Boolean(point.label ?? point.id),
              fixed: point.fixed ?? false,
              size: 3,
              strokeColor: point.color ?? "#245d9c",
              fillColor: "#ffffff",
            });
            points.set(point.id, created);
          }
          for (const line of spec.lines) {
            const from = points.get(line.from);
            const to = points.get(line.to);
            if (!from || !to) throw new Error("A line refers to an undefined point.");
            board.create(line.mode, [from, to], {
              name: escapeBoardText(line.label ?? ""),
              withLabel: Boolean(line.label),
              straightFirst: line.mode === "line",
              straightLast: line.mode === "line",
              strokeColor: line.color ?? "#334155",
              strokeWidth: line.width ?? 2,
              dash: line.dashed ? 2 : 0,
              firstArrow: line.firstArrow ?? false,
              lastArrow: line.lastArrow ?? false,
            });
          }
          for (const curve of spec.functions) {
            const evaluate = compileMathExpression(curve.expression);
            board.create("functiongraph", [
              (x: number) => evaluate(x),
              curve.min,
              curve.max,
            ], {
              name: escapeBoardText(curve.label ?? ""),
              withLabel: Boolean(curve.label),
              strokeColor: curve.color ?? "#245d9c",
              strokeWidth: curve.width ?? 2.5,
              dash: curve.dashed ? 2 : 0,
            });
          }
          for (const angle of spec.angles) {
            const anglePoints = angle.points.map((id) => points.get(id));
            if (anglePoints.some((point) => !point)) throw new Error("An angle refers to an undefined point.");
            board.create("angle", anglePoints, {
              name: escapeBoardText(angle.label ?? ""),
              withLabel: Boolean(angle.label),
              radius: angle.radius ?? 1,
              strokeColor: angle.color ?? "#b45309",
              fillColor: "#fbbf24",
              fillOpacity: 0.18,
            });
          }
          for (const label of spec.labels) {
            board.create("text", [label.x, label.y, escapeBoardText(label.text)], {
              fixed: true,
              fontSize: label.fontSize ?? 14,
              strokeColor: label.color ?? "#172033",
            });
          }
          board.update();
          if (active) setReady(true);
          return;
        }
        throw new Error("Unsupported diagram language.");
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : "The diagram could not be rendered.");
          setReady(false);
        }
      }
    };

    void render();
    return () => {
      active = false;
      if (board) {
        try {
          if (releaseBoard) releaseBoard(board);
          else {
            const element = document.getElementById(boardId);
            if (element) element.replaceChildren();
          }
        } catch {
          const element = document.getElementById(boardId);
          if (element) element.replaceChildren();
        }
      }
    };
  }, [boardId, language, reactId, source]);

  async function getExportableSvg(): Promise<string> {
    const root = containerRef.current;
    const svg = root?.querySelector("svg");
    if (!svg) throw new Error("The diagram is not ready to export.");
    const clone = withComputedSvgStyles(svg as SVGSVGElement);
    return sanitizeSvg(new XMLSerializer().serializeToString(clone));
  }

  async function downloadSvg(): Promise<void> {
    setDownloadBusy(true);
    setDownloadError("");
    try {
      const markup = await getExportableSvg();
      downloadBlob(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }), diagramFilename(language, "svg"));
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : "SVG export failed.");
    } finally {
      setDownloadBusy(false);
    }
  }

  async function downloadPng(): Promise<void> {
    setDownloadBusy(true);
    setDownloadError("");
    let imageUrl = "";
    try {
      const markup = await getExportableSvg();
      const blob = new Blob([markup], { type: "image/svg+xml;charset=utf-8" });
      imageUrl = URL.createObjectURL(blob);
      const image = new Image();
      const loaded = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("The diagram could not be rasterised."));
      });
      image.src = imageUrl;
      await loaded;
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(640, image.naturalWidth * scale);
      canvas.height = Math.max(400, image.naturalHeight * scale);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("PNG export is not supported by this browser.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((output) => output ? resolve(output) : reject(new Error("PNG encoding failed.")), "image/png");
      });
      downloadBlob(png, diagramFilename(language, "png"));
    } catch (reason) {
      setDownloadError(reason instanceof Error ? reason.message : "PNG export failed.");
    } finally {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
      setDownloadBusy(false);
    }
  }

  return (
    <figure className="modi-rendered-diagram" data-diagram-language={language}>
      <div ref={containerRef} className="modi-rendered-diagram-canvas">
        {language === "jsxgraph"
          ? <div id={boardId} className="jxgbox modi-jxg-board" style={boardStyle} role="img" aria-label="Interactive mathematical graph" />
          : svgMarkup
            ? <div className="modi-rendered-svg" dangerouslySetInnerHTML={{ __html: svgMarkup }} />
            : null}
      </div>
      {error ? (
        <div className="modi-diagram-error" role="note">
          <strong>Modi could not render this diagram.</strong>
          <span>{error}</span>
          <span>Check the diagram syntax and try again.</span>
        </div>
      ) : null}
      {ready && !error ? (
        <figcaption className="modi-diagram-downloads">
          <span>Save to revision notes</span>
          <div>
            <button type="button" onClick={() => void downloadSvg()} disabled={downloadBusy}>
              <Download size={14} /> Download Diagram (SVG)
            </button>
            <button type="button" onClick={() => void downloadPng()} disabled={downloadBusy}>
              <FileImage size={14} /> Download Diagram (PNG)
            </button>
            {downloadBusy ? <small>Preparing export…</small> : null}
          </div>
          {downloadError ? <small role="status">{downloadError}</small> : null}
        </figcaption>
      ) : null}
      <span className="modi-diagram-format"><FileCode2 size={11} /> {language.toUpperCase()} · rendered in browser</span>
    </figure>
  );
}
