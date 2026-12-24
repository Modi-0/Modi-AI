"use client";

import { useId } from "react";
import type { ModiDiagramSpec, ModiVectorElement } from "@/lib/diagrams/schema";
import { ModiDiagramSymbol } from "@/components/diagrams/symbols";

function paint(element: ModiVectorElement) {
  return {
    fill: element.fill ?? "none",
    stroke: element.stroke ?? "#27364a",
    strokeWidth: element.strokeWidth ?? 2,
    opacity: element.opacity ?? 1,
    strokeDasharray: element.strokeDasharray,
    strokeLinecap: element.strokeLinecap ?? "round",
    strokeLinejoin: element.strokeLinejoin ?? "round",
  };
}

function VectorElement({ element, markers }: { element: ModiVectorElement; markers: Map<string, string> }) {
  const style = paint(element);
  const marker = markers.get(element.stroke ?? "#27364a");
  switch (element.type) {
    case "rect":
      return <rect x={element.x} y={element.y} width={element.width} height={element.height} rx={element.radius ?? 0} {...style} />;
    case "circle":
      return <circle cx={element.cx} cy={element.cy} r={element.radius} {...style} />;
    case "ellipse":
      return <ellipse cx={element.cx} cy={element.cy} rx={element.rx} ry={element.ry} {...style} />;
    case "line":
      return <line x1={element.x1} y1={element.y1} x2={element.x2} y2={element.y2} {...style}
        markerStart={element.arrowStart && marker ? "url(#" + marker + ")" : undefined}
        markerEnd={element.arrowEnd && marker ? "url(#" + marker + ")" : undefined} />;
    case "polyline":
      return <polyline points={element.points.map((p) => p.x + "," + p.y).join(" ")} {...style}
        fill="none"
        markerStart={element.arrowStart && marker ? "url(#" + marker + ")" : undefined}
        markerEnd={element.arrowEnd && marker ? "url(#" + marker + ")" : undefined} />;
    case "polygon":
      return <polygon points={element.points.map((p) => p.x + "," + p.y).join(" ")} {...style} />;
    case "text":
      return <text x={element.x} y={element.y} fontSize={element.fontSize} fontWeight={element.weight}
        fontFamily={element.fontFamily} textAnchor={element.anchor}
        fill={element.fill ?? element.stroke ?? "#1c2735"} opacity={element.opacity ?? 1}
        transform={element.rotation ? "rotate(" + element.rotation + " " + element.x + " " + element.y + ")" : undefined}>
        {element.text}
      </text>;
    case "path":
      return <path d={element.d} {...style} />;
    case "symbol":
      return <ModiDiagramSymbol name={element.symbol} x={element.x} y={element.y} width={element.width} height={element.height}
        rotation={element.rotation} stroke={element.stroke} fill={element.fill} strokeWidth={element.strokeWidth}
        opacity={element.opacity} label={element.label} />;
    case "connector": {
      const middle = element.points[Math.floor(element.points.length / 2)];
      return <g>
        <polyline points={element.points.map((p) => p.x + "," + p.y).join(" ")} {...style} fill="none"
          markerStart={element.arrowStart && marker ? "url(#" + marker + ")" : undefined}
          markerEnd={element.arrowEnd && marker ? "url(#" + marker + ")" : undefined} />
        {element.label ? <text x={middle.x + 8} y={middle.y - 8} fontSize="13" fill={element.stroke ?? "#27364a"}>{element.label}</text> : null}
      </g>;
    }
  }
}

export function ModiDiagram({ spec }: { spec: ModiDiagramSpec }) {
  const markerBase = "modi-arrow-" + useId().replace(/:/g, "");
  const arrowColours = Array.from(new Set(spec.elements
    .filter((element) => (element.type === "line" && (element.arrowStart || element.arrowEnd))
      || ((element.type === "polyline" || element.type === "connector") && (element.arrowStart || element.arrowEnd)))
    .map((element) => element.stroke ?? "#27364a")));
  const markers = new Map(arrowColours.map((colour, index) => [colour, markerBase + "-" + index] as const));

  return (
    <figure className="modi-diagram-card" aria-label={spec.altText}>
      <div className="modi-diagram-heading">
        <span className="modi-diagram-kicker">MODI DIAGRAM</span>
        <strong>{spec.title}</strong>
      </div>
      <svg className="modi-diagram-svg" viewBox={"0 0 " + spec.width + " " + spec.height}
        role="img" aria-label={spec.altText} xmlns="http://www.w3.org/2000/svg">
        <defs>
          {arrowColours.map((colour, index) => (
            <marker key={colour} id={markers.get(colour)} markerWidth="10" markerHeight="10"
              refX="8" refY="5" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill={colour} />
            </marker>
          ))}
        </defs>
        {spec.background && spec.background !== "none"
          ? <rect x="0" y="0" width={spec.width} height={spec.height} fill={spec.background} />
          : null}
        {spec.elements.map((element) => <g key={element.id}><VectorElement element={element} markers={markers} /></g>)}
      </svg>
      {spec.caption ? <figcaption className="modi-diagram-caption">{spec.caption}</figcaption> : null}
      <p className="modi-diagram-description">{spec.altText}</p>
    </figure>
  );
}
