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
