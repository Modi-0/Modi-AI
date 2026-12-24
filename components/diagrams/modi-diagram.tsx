"use client";

import { useId, type ReactNode } from "react";
import type { ModiDiagramSpec, ModiVectorElement, ModiVectorSceneSpec } from "@/lib/diagrams/schema";
import { ModiDiagramSymbol } from "@/components/diagrams/symbols";

const palette = ["#8db8f2", "#54c5a4", "#edb86b", "#c19af0"];
const numberLabel = (value: number) => Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));

function DiagramShell({ spec, children }: { spec: ModiDiagramSpec; children: ReactNode }) {
  return (
    <figure className="modi-diagram-card" aria-label={spec.altText}>
      <div className="modi-diagram-heading">
        <span className="modi-diagram-kicker">MODI DIAGRAM</span>
        <strong>{spec.title}</strong>
      </div>
      {children}
      {spec.caption ? <figcaption className="modi-diagram-caption">{spec.caption}</figcaption> : null}
      <p className="modi-diagram-description">{spec.altText}</p>
    </figure>
  );
}

function GraphDiagram({ spec }: { spec: Extract<ModiDiagramSpec, { type: "graph" }> }) {
  const left = 82;
  const right = 650;
  const top = 34;
  const bottom = 354;
  const x = (value: number) => left + ((value - spec.xMin) / (spec.xMax - spec.xMin)) * (right - left);
  const y = (value: number) => bottom - ((value - spec.yMin) / (spec.yMax - spec.yMin)) * (bottom - top);
  const xStep = (spec.xMax - spec.xMin) / 5;
  const yStep = (spec.yMax - spec.yMin) / 5;

  return (
    <DiagramShell spec={spec}>
      <svg className="modi-diagram-svg" viewBox="0 0 700 430" role="group" aria-label={spec.altText}>
        {[0, 1, 2, 3, 4, 5].map((step) => {
          const xValue = spec.xMin + xStep * step;
          const yValue = spec.yMin + yStep * step;
          const xPos = left + ((right - left) / 5) * step;
          const yPos = bottom - ((bottom - top) / 5) * step;
          return (
            <g key={step}>
              <line x1={xPos} y1={top} x2={xPos} y2={bottom} className="diagram-grid-line" />
              <line x1={left} y1={yPos} x2={right} y2={yPos} className="diagram-grid-line" />
              <text x={xPos} y={bottom + 22} className="diagram-tick" textAnchor="middle">{numberLabel(xValue)}</text>
              <text x={left - 12} y={yPos + 4} className="diagram-tick" textAnchor="end">{numberLabel(yValue)}</text>
            </g>
          );
        })}
        <line x1={left} y1={bottom} x2={right + 8} y2={bottom} className="diagram-axis" />
        <line x1={left} y1={bottom} x2={left} y2={top - 8} className="diagram-axis" />
        {spec.series.map((series, index) => {
          const points = series.points.map((point) => `${x(point.x)},${y(point.y)}`).join(" ");
          const colour = palette[index % palette.length];
          return (
            <g key={series.name}>
              <polyline points={points} fill="none" stroke={colour} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
              {spec.showPoints ? series.points.map((point, pointIndex) => (
                <circle key={pointIndex} cx={x(point.x)} cy={y(point.y)} r="5" fill={colour} stroke="#111a28" strokeWidth="2" />
              )) : null}
            </g>
          );
        })}
        <text x={(left + right) / 2} y="416" className="diagram-axis-label" textAnchor="middle">{spec.xAxisLabel}</text>
        <text x="20" y={(top + bottom) / 2} className="diagram-axis-label" textAnchor="middle" transform={`rotate(-90 20 ${(top + bottom) / 2})`}>{spec.yAxisLabel}</text>
        {spec.series.map((series, index) => (
          <g key={series.name} transform={`translate(${left + index * 150}, 12)`}>
            <line x1="0" y1="0" x2="22" y2="0" stroke={palette[index % palette.length]} strokeWidth="3" />
            <text x="29" y="4" className="diagram-legend">{series.name}</text>
          </g>
        ))}
      </svg>
    </DiagramShell>
  );
}

function CircuitSymbol({ kind, x, closed }: { kind: "battery" | "switch" | "lamp" | "resistor"; x: number; closed: boolean }) {
  return (
    <g transform={`translate(${x} 145)`}>
      <rect x="-42" y="-34" width="84" height="68" rx="8" fill="#121d2c" />
      {kind === "battery" ? (
        <g>
          <line x1="-8" y1="-23" x2="-8" y2="23" className="diagram-symbol-strong" />
          <line x1="9" y1="-12" x2="9" y2="12" className="diagram-symbol" />
          <text x="0" y="51" className="diagram-small-label" textAnchor="middle">Battery</text>
        </g>
      ) : null}
      {kind === "switch" ? (
        <g>
          <circle cx="-17" cy="0" r="3.5" fill="#e9eef7" />
          <circle cx="17" cy="0" r="3.5" fill="#e9eef7" />
          <line x1="-17" y1="0" x2={closed ? 17 : 12} y2="0" className="diagram-symbol" />
          {closed ? null : <line x1="-17" y1="0" x2="11" y2="-18" className="diagram-symbol" />}
          <text x="0" y="51" className="diagram-small-label" textAnchor="middle">Switch ({closed ? "closed" : "open"})</text>
        </g>
      ) : null}
      {kind === "lamp" ? (
        <g>
          <circle cx="0" cy="0" r="22" className="diagram-symbol" />
          <path d="M -13 -13 L 13 13 M -13 13 L 13 -13" className="diagram-symbol" />
          <text x="0" y="51" className="diagram-small-label" textAnchor="middle">Lamp</text>
        </g>
      ) : null}
      {kind === "resistor" ? (
        <g>
          <rect x="-24" y="-11" width="48" height="22" fill="#121d2c" className="diagram-symbol" />
          <text x="0" y="51" className="diagram-small-label" textAnchor="middle">Resistor</text>
        </g>
      ) : null}
    </g>
  );
}

function CircuitDiagram({ spec }: { spec: Extract<ModiDiagramSpec, { type: "circuit" }> }) {
  const positions = spec.components.map((_, index) => 145 + index * (470 / Math.max(1, spec.components.length - 1)));
  return (
    <DiagramShell spec={spec}>
      <svg className="modi-diagram-svg" viewBox="0 0 760 285" role="group" aria-label={spec.altText}>
        <path d="M 75 145 H 685 V 235 H 75 Z" fill="none" className="diagram-wire" />
        {spec.components.map((kind, index) => (
          <CircuitSymbol key={`${kind}-${index}`} kind={kind} x={positions[index]} closed={spec.switchClosed} />
        ))}
        <text x="380" y="270" className="diagram-footnote" textAnchor="middle">Simplified series-circuit schematic — not to scale</text>
      </svg>
    </DiagramShell>
  );
}

const organelleAnchors: Record<string, { x: number; y: number }> = {
  "cell wall": { x: 72, y: 82 },
  "cell membrane": { x: 60, y: 205 },
  cytoplasm: { x: 145, y: 300 },
  nucleus: { x: 350, y: 177 },
  chloroplast: { x: 155, y: 155 },
  "permanent vacuole": { x: 235, y: 228 },
  mitochondrion: { x: 335, y: 285 },
  ribosome: { x: 150, y: 265 },
};

function CellDiagram({ spec }: { spec: Extract<ModiDiagramSpec, { type: "cell" }> }) {
  const isPlant = spec.cellType === "plant";
  return (
    <DiagramShell spec={spec}>
      <svg className="modi-diagram-svg" viewBox="0 0 760 420" role="group" aria-label={spec.altText}>
        {isPlant ? (
          <g>
            <rect x="42" y="43" width="400" height="325" rx="34" fill="#18352f" stroke="#76bd91" strokeWidth="10" />
            <rect x="57" y="58" width="370" height="295" rx="25" fill="#172c35" stroke="#9bd6bc" strokeWidth="3" />
          </g>
        ) : (
          <ellipse cx="245" cy="205" rx="197" ry="157" fill="#172c35" stroke="#9bd6bc" strokeWidth="4" />
        )}
        {spec.organelles.includes("permanent vacuole") ? <rect x="175" y="139" width="130" height="160" rx="35" fill="#315b79" stroke="#83bce5" strokeWidth="3" /> : null}
        {spec.organelles.includes("nucleus") ? (
          <g>
            <circle cx={isPlant ? 350 : 260} cy="170" r="43" fill="#624d88" stroke="#c4a9f2" strokeWidth="3" />
            <circle cx={isPlant ? 361 : 270} cy="164" r="13" fill="#c4a9f2" opacity=".8" />
          </g>
        ) : null}
        {spec.organelles.includes("chloroplast") ? (
          <g fill="#2d805e" stroke="#8bd7a9" strokeWidth="3">
            <ellipse cx="125" cy="130" rx="31" ry="15" transform="rotate(-28 125 130)" />
            <ellipse cx="335" cy="105" rx="31" ry="15" transform="rotate(18 335 105)" />
            <ellipse cx="340" cy="292" rx="31" ry="15" transform="rotate(-20 340 292)" />
            <path d="M 103 130 Q 125 115 147 130 M 313 105 Q 335 90 357 105 M 318 292 Q 340 277 362 292" fill="none" />
          </g>
        ) : null}
        {spec.organelles.includes("mitochondrion") ? (
          <g fill="#8c593c" stroke="#efb18b" strokeWidth="3">
            <ellipse cx="125" cy="275" rx="35" ry="17" transform="rotate(20 125 275)" />
            <ellipse cx="345" cy="245" rx="35" ry="17" transform="rotate(-18 345 245)" />
            <path d="M 99 276 Q 109 258 120 276 T 143 276 M 320 245 Q 330 227 341 245 T 367 245" fill="none" />
          </g>
        ) : null}
        {spec.organelles.includes("ribosome") ? (
          <g fill="#d8d7a5">
            {[[170,105],[190,118],[205,96],[160,237],[185,251],[210,241],[280,315],[300,300],[150,310],[390,205]].map(([cx, cy], index) => <circle key={index} cx={cx} cy={cy} r="3.5" />)}
          </g>
        ) : null}
        {spec.organelles.map((organelle, index) => {
          const anchor = organelle === "cell membrane" && !isPlant
            ? { x: 62, y: 205 }
            : organelleAnchors[organelle] ?? { x: 100, y: 100 };
          return (
            <g key={organelle}>
              <circle cx={anchor.x} cy={anchor.y} r="12" fill="#f5c76e" stroke="#17202d" strokeWidth="2" />
              <text x={anchor.x} y={anchor.y + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#16202c">{index + 1}</text>
            </g>
          );
        })}
        <text x="510" y="68" className="diagram-panel-title">Labels</text>
        {spec.organelles.map((organelle, index) => (
          <g key={organelle} transform={`translate(510 ${103 + index * 35})`}>
            <circle cx="10" cy="0" r="10" fill="#f5c76e" />
            <text x="10" y="4" textAnchor="middle" fontSize="10" fontWeight="800" fill="#16202c">{index + 1}</text>
            <text x="29" y="4" className="diagram-label">{organelle}</text>
          </g>
        ))}
        <text x="245" y="397" className="diagram-footnote" textAnchor="middle">{isPlant ? "Plant cell — simplified biological diagram" : "Animal cell — simplified biological diagram"}</text>
      </svg>
    </DiagramShell>
  );
}

function FlowchartDiagram({ spec }: { spec: Extract<ModiDiagramSpec, { type: "flowchart" }> }) {
  const markerId = `modi-arrow-${useId().replace(/:/g, "")}`;
  const vertical = spec.orientation === "vertical";
  const nodeWidth = vertical ? 280 : 150;
  const nodeHeight = 54;
  const positions = new Map<string, { x: number; y: number }>(spec.nodes.map((node, index) => [
    node.id,
    vertical
      ? { x: 400, y: 66 + index * 88 }
      : { x: 100 + index * 175, y: 205 },
  ] as const));
  const width = vertical ? 800 : Math.max(800, 180 + spec.nodes.length * 175);
  const height = vertical ? Math.max(220, 125 + spec.nodes.length * 88) : 410;

  return (
    <DiagramShell spec={spec}>
      <svg className="modi-diagram-svg" viewBox={`0 0 ${width} ${height}`} role="group" aria-label={spec.altText}>
        <defs>
          <marker id={markerId} markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto">
            <path d="M 0 0 L 8 4 L 0 8 z" fill="#9bbde8" />
          </marker>
        </defs>
        {spec.edges.map((edge, index) => {
          const from = positions.get(edge.from);
          const to = positions.get(edge.to);
          if (!from || !to) return null;
          const dx = to.x - from.x;
          const dy = to.y - from.y;
          const length = Math.max(1, Math.hypot(dx, dy));
          const ux = dx / length;
          const uy = dy / length;
          const fromRadius = vertical ? nodeHeight / 2 : nodeWidth / 2;
          const toRadius = vertical ? nodeHeight / 2 : nodeWidth / 2;
          const startX = from.x + ux * fromRadius;
          const startY = from.y + uy * fromRadius;
          const endX = to.x - ux * toRadius;
          const endY = to.y - uy * toRadius;
          return (
            <g key={index}>
              <line x1={startX} y1={startY} x2={endX} y2={endY} stroke="#9bbde8" strokeWidth="2.5" markerEnd={`url(#${markerId})`} />
              {edge.label ? <text x={(startX + endX) / 2 + 10} y={(startY + endY) / 2 - 7} className="diagram-small-label">{edge.label}</text> : null}
            </g>
          );
        })}
        {spec.nodes.map((node) => {
          const pos = positions.get(node.id)!;
          return (
            <g key={node.id} transform={`translate(${pos.x - nodeWidth / 2} ${pos.y - nodeHeight / 2})`}>
              {node.shape === "decision" ? (
                <path d={`M ${nodeWidth / 2} 0 L ${nodeWidth} ${nodeHeight / 2} L ${nodeWidth / 2} ${nodeHeight} L 0 ${nodeHeight / 2} Z`} fill="#3a314e" stroke="#c5a6f3" strokeWidth="2" />
              ) : node.shape === "start-end" ? (
                <rect x="0" y="0" width={nodeWidth} height={nodeHeight} rx="25" fill="#1c3f3b" stroke="#78cbb2" strokeWidth="2" />
              ) : (
                <rect x="0" y="0" width={nodeWidth} height={nodeHeight} rx="10" fill="#1c2b40" stroke="#8db8f2" strokeWidth="2" />
              )}
              <text x={nodeWidth / 2} y={nodeHeight / 2 + 4} className="diagram-node-label" textAnchor="middle">{node.label}</text>
            </g>
          );
        })}
      </svg>
    </DiagramShell>
  );
}

const particlePositions = {
  solid: [[.23,.25],[.40,.25],[.57,.25],[.74,.25],[.23,.43],[.40,.43],[.57,.43],[.74,.43],[.23,.61],[.40,.61],[.57,.61],[.74,.61],[.23,.79],[.40,.79],[.57,.79],[.74,.79]],
  liquid: [[.18,.27],[.35,.22],[.55,.30],[.72,.25],[.27,.46],[.49,.43],[.68,.47],[.82,.46],[.17,.65],[.38,.62],[.57,.67],[.77,.65],[.31,.79],[.55,.82],[.72,.78],[.87,.73]],
  gas: [[.15,.18],[.53,.13],[.82,.25],[.29,.40],[.68,.42],[.92,.52],[.12,.68],[.47,.61],[.75,.79],[.34,.88],[.57,.25],[.91,.13]],
};

function ParticleModelDiagram({ spec }: { spec: Extract<ModiDiagramSpec, { type: "particle-model" }> }) {
  const panelWidth = 700 / spec.states.length;
  return (
    <DiagramShell spec={spec}>
      <svg className="modi-diagram-svg" viewBox="0 0 700 350" role="group" aria-label={spec.altText}>
        {spec.states.map((state, index) => {
          const x = index * panelWidth + 8;
          const width = panelWidth - 16;
          const points = particlePositions[state];
          return (
            <g key={state}>
              <rect x={x} y="28" width={width} height="270" rx="15" fill="#142133" stroke="#334761" />
              <text x={x + width / 2} y="58" className="diagram-panel-title" textAnchor="middle">{state[0].toUpperCase() + state.slice(1)}</text>
              {points.map(([px, py], pointIndex) => (
                <circle key={pointIndex} cx={x + 17 + px * (width - 34)} cy={78 + py * 190} r="7.5" fill="#90b9ee" stroke="#d5e8ff" strokeWidth="1.3" />
              ))}
              <text x={x + width / 2} y="325" className="diagram-small-label" textAnchor="middle">
                {state === "solid" ? "Closely packed; fixed arrangement" : state === "liquid" ? "Close together; irregular arrangement" : "Far apart; random arrangement"}
              </text>
            </g>
          );
        })}
      </svg>
    </DiagramShell>
  );
}


function vectorPaint(element: ModiVectorElement) {
  return {
    stroke: element.stroke ?? "#9bbde8",
    fill: element.fill ?? "none",
    strokeWidth: element.strokeWidth ?? 2.5,
    opacity: element.opacity ?? 1,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
}

function VectorElement({ element, markers }: { element: ModiVectorElement; markers: Map<string, string> }) {
  const paint = vectorPaint(element);
  const markerId = markers.get(element.stroke ?? "#9bbde8");
  switch (element.type) {
    case "rect":
      return <rect x={element.x} y={element.y} width={element.width} height={element.height} rx={element.radius ?? 0} {...paint} />;
    case "circle":
      return <circle cx={element.cx} cy={element.cy} r={element.radius} {...paint} />;
    case "ellipse":
      return <ellipse cx={element.cx} cy={element.cy} rx={element.rx} ry={element.ry} {...paint} />;
    case "line":
      return (
        <line
          x1={element.x1} y1={element.y1} x2={element.x2} y2={element.y2}
          {...paint}
          markerStart={element.arrowStart && markerId ? `url(#${markerId})` : undefined}
          markerEnd={element.arrowEnd && markerId ? `url(#${markerId})` : undefined}
        />
      );
    case "polyline":
      return (
        <polyline
          points={element.points.map((point) => `${point.x},${point.y}`).join(" ")}
          {...paint}
          fill="none"
          markerEnd={element.arrowEnd ? `url(#${markerId})` : undefined}
        />
      );
    case "polygon":
      return <polygon points={element.points.map((point) => `${point.x},${point.y}`).join(" ")} {...paint} />;
    case "text":
      return (
        <text
          x={element.x} y={element.y}
          fontSize={element.fontSize}
          fontWeight={element.weight}
          textAnchor={element.anchor}
          fill={element.fill ?? element.stroke ?? "#dce8f7"}
          opacity={element.opacity ?? 1}
          transform={element.rotation ? `rotate(${element.rotation} ${element.x} ${element.y})` : undefined}
        >
          {element.text}
        </text>
      );
    case "path":
      return <path d={element.d} {...paint} />;
    case "symbol":
      return (
        <ModiDiagramSymbol
          name={element.symbol}
          x={element.x}
          y={element.y}
          width={element.width}
          height={element.height}
          rotation={element.rotation}
          stroke={element.stroke}
          fill={element.fill}
          strokeWidth={element.strokeWidth}
          opacity={element.opacity}
          label={element.label}
        />
      );
    case "connector": {
      const points = element.points.map((point) => `${point.x},${point.y}`).join(" ");
      const middle = element.points[Math.floor(element.points.length / 2)];
      return (
        <g>
          <polyline
            points={points}
            {...paint}
            fill="none"
            markerStart={element.arrowStart ? `url(#${markerId})` : undefined}
            markerEnd={element.arrowEnd ? `url(#${markerId})` : undefined}
          />
          {element.label ? (
            <text x={middle.x + 8} y={middle.y - 8} className="diagram-small-label">
              {element.label}
            </text>
          ) : null}
        </g>
      );
    }
  }
}

function VectorSceneDiagram({ spec }: { spec: ModiVectorSceneSpec }) {
  const markerBase = `modi-vector-arrow-${useId().replace(/:/g, "")}`;
  const arrowColours = Array.from(new Set(spec.elements
    .filter((element) => (element.type === "line" && (element.arrowStart || element.arrowEnd)) || (element.type === "polyline" && element.arrowEnd) || (element.type === "connector" && (element.arrowStart || element.arrowEnd)))
    .map((element) => element.stroke ?? "#9bbde8")));
  const markers = new Map(arrowColours.map((colour, index) => [colour, `${markerBase}-${index}`] as const));
  return (
    <DiagramShell spec={spec}>
      <svg
        className="modi-diagram-svg"
        viewBox={`0 0 ${spec.width} ${spec.height}`}
        role="img"
        aria-label={spec.altText}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {arrowColours.map((colour, index) => (
            <marker key={colour} id={markers.get(colour)} markerWidth="8" markerHeight="8" refX="6" refY="3.5" orient="auto-start-reverse" markerUnits="strokeWidth">
              <path d="M 0 0 L 7 3.5 L 0 7 z" fill={colour} />
            </marker>
          ))}
        </defs>
        {spec.elements.map((element) => (
          <g key={element.id}>
            <VectorElement element={element} markers={markers} />
          </g>
        ))}
      </svg>
    </DiagramShell>
  );
}

export function ModiDiagram({ spec }: { spec: ModiDiagramSpec }) {
  switch (spec.type) {
    case "graph": return <GraphDiagram spec={spec} />;
    case "circuit": return <CircuitDiagram spec={spec} />;
    case "cell": return <CellDiagram spec={spec} />;
    case "flowchart": return <FlowchartDiagram spec={spec} />;
    case "particle-model": return <ParticleModelDiagram spec={spec} />;
    case "vector": return <VectorSceneDiagram spec={spec} />;
    default: return null;
  }
}
