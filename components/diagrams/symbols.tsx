"use client";

import type { ReactNode } from "react";

export const MODI_DIAGRAM_SYMBOLS = [
  "cell", "battery", "lamp", "resistor", "switch-open", "switch-closed",
  "ammeter", "voltmeter", "motor", "capacitor",
  "convex-lens", "concave-lens", "plane-mirror",
  "beaker", "test-tube", "conical-flask", "measuring-cylinder", "thermometer", "funnel", "bunsen-burner",
  "atom", "dna",
  "logic-and", "logic-or", "logic-not",
  "computer", "router", "server", "database", "cloud",
] as const;

export type ModiDiagramSymbolName = typeof MODI_DIAGRAM_SYMBOLS[number];

type Props = {
  name: ModiDiagramSymbolName;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
  opacity?: number;
  label?: string;
};

function SymbolBody({ name }: { name: ModiDiagramSymbolName }): ReactNode {
  switch (name) {
    case "cell":
      return <g><path d="M0 50 H43 M57 50 H100" /><path d="M44 30 V70" strokeWidth="3" /><path d="M56 12 V88" strokeWidth="5" /></g>;
    case "battery":
      return <g><path d="M0 50 H29 M71 50 H100" /><path d="M32 32 V68 M42 18 V82 M58 32 V68 M68 18 V82" strokeWidth="3" /><path d="M42 18 V82 M68 18 V82" strokeWidth="5" /></g>;
    case "lamp":
      return <g><path d="M0 50 H22 M78 50 H100" /><circle cx="50" cy="50" r="28" /><path d="M32 32 L68 68 M32 68 L68 32" /></g>;
    case "resistor":
      return <g><path d="M0 50 H23 M77 50 H100" /><rect x="23" y="35" width="54" height="30" rx="2" /></g>;
    case "switch-open":
      return <g><path d="M0 58 H24 M76 58 H100" /><circle cx="24" cy="58" r="3" fill="currentColor" /><circle cx="76" cy="58" r="3" fill="currentColor" /><path d="M24 58 L70 25" /></g>;
    case "switch-closed":
      return <g><path d="M0 58 H24 M76 58 H100" /><circle cx="24" cy="58" r="3" fill="currentColor" /><circle cx="76" cy="58" r="3" fill="currentColor" /><path d="M24 58 H76" /></g>;
    case "ammeter":
      return <g><path d="M0 50 H20 M80 50 H100" /><circle cx="50" cy="50" r="30" /><text x="50" y="58" textAnchor="middle" stroke="none" fill="currentColor" fontSize="25" fontWeight="700">A</text></g>;
    case "voltmeter":
      return <g><path d="M0 50 H20 M80 50 H100" /><circle cx="50" cy="50" r="30" /><text x="50" y="58" textAnchor="middle" stroke="none" fill="currentColor" fontSize="25" fontWeight="700">V</text></g>;
    case "motor":
      return <g><path d="M0 50 H20 M80 50 H100" /><circle cx="50" cy="50" r="30" /><text x="50" y="58" textAnchor="middle" stroke="none" fill="currentColor" fontSize="25" fontWeight="700">M</text></g>;
    case "capacitor":
      return <g><path d="M0 50 H43 M57 50 H100" /><path d="M43 20 V80 M57 20 V80" strokeWidth="4" /></g>;
    case "convex-lens":
      return <g><path d="M50 7 C13 32 13 68 50 93 C87 68 87 32 50 7 Z" fill="#88bce8" fillOpacity=".16" /><path d="M50 7 C13 32 13 68 50 93 M50 7 C87 32 87 68 50 93" /></g>;
    case "concave-lens":
      return <g><path d="M14 7 C48 32 48 68 14 93 M86 7 C52 32 52 68 86 93" /><path d="M14 7 L86 7 M14 93 L86 93" strokeDasharray="3 5" opacity=".35" /></g>;
    case "plane-mirror":
      return <g><path d="M50 5 V95" strokeWidth="4" /><path d="M54 12 L67 3 M54 27 L67 18 M54 42 L67 33 M54 57 L67 48 M54 72 L67 63 M54 87 L67 78" /></g>;
    case "beaker":
      return <g><path d="M23 8 V78 Q50 94 77 78 V8 M23 8 H77" /><path d="M25 58 Q50 68 75 58" strokeDasharray="3 3" /><path d="M65 25 H77 M65 38 H77 M65 51 H77" strokeWidth="1.5" /></g>;
    case "test-tube":
      return <g><path d="M34 8 V64 A16 16 0 0 0 66 64 V8" /><path d="M34 8 H66" /><path d="M36 53 Q50 58 64 53" strokeDasharray="3 3" /></g>;
    case "conical-flask":
      return <g><path d="M39 8 V42 L15 82 Q12 90 23 90 H77 Q88 90 85 82 L61 42 V8 M39 8 H61" /><path d="M21 71 Q50 78 79 71" strokeDasharray="3 3" /></g>;
    case "measuring-cylinder":
      return <g><path d="M34 8 H66 V82 H34 Z M25 91 H75" /><path d="M66 20 H56 M66 31 H60 M66 42 H56 M66 53 H60 M66 64 H56 M66 75 H60" strokeWidth="1.5" /><path d="M35 60 Q50 65 65 60" strokeDasharray="2 3" /></g>;
    case "thermometer":
      return <g><path d="M43 12 A7 7 0 0 1 57 12 V67 A18 18 0 1 1 43 67 Z" /><path d="M50 34 V78" strokeWidth="5" /><circle cx="50" cy="78" r="10" fill="#e88d79" stroke="currentColor" /><path d="M60 24 H72 M60 39 H68 M60 54 H72" strokeWidth="1.5" /></g>;
    case "funnel":
      return <g><path d="M12 12 H88 L57 54 V88 H43 V54 Z" /><path d="M19 22 H81" strokeDasharray="3 3" /></g>;
    case "bunsen-burner":
      return <g><path d="M24 83 H76 L68 91 H32 Z M39 83 V39 H61 V83 M29 39 H71" /><path d="M50 34 C30 17 49 7 50 1 C68 17 68 28 50 34 Z" fill="#e9a95e" fillOpacity=".3" stroke="#e9a95e" /></g>;
    case "atom":
      return <g><ellipse cx="50" cy="50" rx="42" ry="17" /><ellipse cx="50" cy="50" rx="42" ry="17" transform="rotate(60 50 50)" /><ellipse cx="50" cy="50" rx="42" ry="17" transform="rotate(-60 50 50)" /><circle cx="50" cy="50" r="7" fill="#e8b86e" /><circle cx="88" cy="50" r="3.5" fill="#9bc9f0" /></g>;
    case "dna":
      return <g><path d="M22 8 C82 28 18 72 78 92 M78 8 C18 28 82 72 22 92" /><path d="M31 20 H69 M25 34 H75 M29 49 H71 M25 65 H75 M31 80 H69" strokeWidth="2" /></g>;
    case "logic-and":
      return <g><path d="M13 10 H48 A40 40 0 0 1 48 90 H13 Z" /><path d="M0 32 H13 M0 68 H13 M88 50 H100" /></g>;
    case "logic-or":
      return <g><path d="M13 10 Q39 50 13 90 Q54 83 88 50 Q54 17 13 10 Z" /><path d="M0 32 Q22 32 34 39 M0 68 Q22 68 34 61 M88 50 H100" /></g>;
    case "logic-not":
      return <g><path d="M13 12 L80 50 L13 88 Z" /><circle cx="87" cy="50" r="7" /><path d="M0 50 H13 M94 50 H100" /></g>;
    case "computer":
      return <g><rect x="8" y="10" width="84" height="60" rx="4" /><rect x="14" y="16" width="72" height="48" rx="2" fill="#88bce8" fillOpacity=".12" /><path d="M50 70 V85 M32 90 H68" /></g>;
    case "router":
      return <g><rect x="12" y="43" width="76" height="36" rx="7" /><path d="M26 43 V17 M74 43 V17 M22 17 L26 9 L30 17 M70 17 L74 9 L78 17" /><circle cx="31" cy="61" r="3" fill="#70c6a9" /><circle cx="44" cy="61" r="3" fill="#70c6a9" /><path d="M61 61 H78" /></g>;
    case "server":
      return <g>{[12, 39, 66].map((y) => <g key={y}><rect x="13" y={y} width="74" height="21" rx="4" /><circle cx="24" cy={y + 10.5} r="3" fill="#70c6a9" /><path d={`M34 ${y + 10.5} H77`} strokeWidth="1.5" /></g>)}</g>;
    case "database":
      return <g><path d="M18 18 C18 4 82 4 82 18 V80 C82 94 18 94 18 80 Z" /><ellipse cx="50" cy="18" rx="32" ry="12" /><path d="M18 47 C18 61 82 61 82 47" /><path d="M18 66 C18 80 82 80 82 66" /></g>;
    case "cloud":
      return <g><path d="M22 76 C4 76 4 49 23 43 C23 19 54 8 70 27 C92 22 101 51 84 64 C84 75 72 78 62 78 Z" /></g>;
  }
}

export function ModiDiagramSymbol({
  name, x, y, width, height, rotation = 0, stroke = "#c9d9ec",
  fill = "none", strokeWidth = 3, opacity = 1, label,
}: Props) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotation} ${width / 2} ${height / 2}) scale(${width / 100} ${height / 100})`} opacity={opacity}>
      <g stroke={stroke} fill={fill} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        <SymbolBody name={name} />
      </g>
      {label ? (
        <text x="50" y="98" textAnchor="middle" fontSize="11" fill={stroke} stroke="none" fontWeight="650">
          {label}
        </text>
      ) : null}
    </g>
  );
}
