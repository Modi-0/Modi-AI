import { z } from "zod";
import { MODI_DIAGRAM_SYMBOLS } from "@/lib/diagrams/symbols";

const diagramTitle = z.string().trim().min(2).max(100);
const altText = z.string().trim().min(8).max(240);
const caption = z.string().trim().max(200).optional();
const coordinate = z.number().finite().min(-2000).max(2000);
const safeColour = z.string().regex(/^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none)$/);
const commonElement = {
  id: z.string().trim().min(1).max(32).regex(/^[a-zA-Z0-9_-]+$/),
  stroke: safeColour.optional(),
  fill: safeColour.optional(),
  strokeWidth: z.number().finite().min(0).max(24).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
};

const graphSchema = z.object({
  type: z.literal("graph"),
  title: diagramTitle,
  altText,
  caption,
  xAxisLabel: z.string().trim().min(1).max(60),
  yAxisLabel: z.string().trim().min(1).max(60),
  xMin: z.number().finite(),
  xMax: z.number().finite(),
  yMin: z.number().finite(),
  yMax: z.number().finite(),
  series: z.array(z.object({
    name: z.string().trim().min(1).max(60),
    points: z.array(z.object({
      x: z.number().finite(),
      y: z.number().finite(),
    }).strict()).min(2).max(30),
  }).strict()).min(1).max(4),
  showPoints: z.boolean().default(true),
}).strict().superRefine((value, ctx) => {
  if (value.xMin >= value.xMax) ctx.addIssue({ code: "custom", message: "xMin must be less than xMax.", path: ["xMin"] });
  if (value.yMin >= value.yMax) ctx.addIssue({ code: "custom", message: "yMin must be less than yMax.", path: ["yMin"] });
  if (new Set(value.series.map((series) => series.name)).size !== value.series.length) {
    ctx.addIssue({ code: "custom", message: "Graph series names must be unique.", path: ["series"] });
  }
  value.series.forEach((series, seriesIndex) => {
    let previousX = Number.NEGATIVE_INFINITY;
    series.points.forEach((point, pointIndex) => {
      if (point.x < value.xMin || point.x > value.xMax || point.y < value.yMin || point.y > value.yMax) {
        ctx.addIssue({ code: "custom", message: "Every plotted point must fall within the declared axis range.", path: ["series", seriesIndex, "points", pointIndex] });
      }
      if (point.x <= previousX) {
        ctx.addIssue({ code: "custom", message: "Graph points must be ordered by strictly increasing x values.", path: ["series", seriesIndex, "points", pointIndex, "x"] });
      }
      previousX = point.x;
    });
  });
});

const circuitSchema = z.object({
  type: z.literal("circuit"),
  title: diagramTitle,
  altText,
  caption,
  topology: z.literal("series"),
  components: z.array(z.enum(["battery", "switch", "lamp", "resistor"])).min(2).max(6),
  switchClosed: z.boolean().default(false),
}).strict().superRefine((value, ctx) => {
  if (value.components.filter((item) => item === "battery").length !== 1) {
    ctx.addIssue({ code: "custom", message: "A simple series circuit must contain exactly one battery.", path: ["components"] });
  }
  if (value.components.filter((item) => item === "switch").length > 1) {
    ctx.addIssue({ code: "custom", message: "A simple series circuit supports at most one switch.", path: ["components"] });
  }
  if (!value.components.includes("lamp") && !value.components.includes("resistor")) {
    ctx.addIssue({ code: "custom", message: "A simple circuit must contain at least one load, such as a lamp or resistor.", path: ["components"] });
  }
});

const cellSchema = z.object({
  type: z.literal("cell"),
  title: diagramTitle,
  altText,
  caption,
  cellType: z.enum(["plant", "animal"]),
  organelles: z.array(z.enum([
    "cell wall",
    "cell membrane",
    "cytoplasm",
    "nucleus",
    "chloroplast",
    "permanent vacuole",
    "mitochondrion",
    "ribosome"
  ])).min(3).max(8),
}).strict().superRefine((value, ctx) => {
  if (new Set(value.organelles).size !== value.organelles.length) {
    ctx.addIssue({ code: "custom", message: "Organelle labels must be unique.", path: ["organelles"] });
  }
  if (!value.organelles.includes("cell membrane")) {
    ctx.addIssue({ code: "custom", message: "Every cell diagram must include the cell membrane.", path: ["organelles"] });
  }
  if (value.cellType === "plant" && !value.organelles.includes("cell wall")) {
    ctx.addIssue({ code: "custom", message: "A plant-cell diagram must include the cell wall.", path: ["organelles"] });
  }
  if (value.cellType === "animal" && value.organelles.some((item) => item === "cell wall" || item === "chloroplast" || item === "permanent vacuole")) {
    ctx.addIssue({ code: "custom", message: "Animal-cell diagrams must not include plant-cell-only structures.", path: ["organelles"] });
  }
});

const flowchartSchema = z.object({
  type: z.literal("flowchart"),
  title: diagramTitle,
  altText,
  caption,
  orientation: z.enum(["vertical", "horizontal"]).default("vertical"),
  nodes: z.array(z.object({
    id: z.string().trim().min(1).max(20).regex(/^[a-zA-Z0-9_-]+$/),
    label: z.string().trim().min(1).max(60),
    shape: z.enum(["process", "decision", "start-end"]).default("process"),
  }).strict()).min(2).max(8),
  edges: z.array(z.object({
    from: z.string().trim().min(1).max(20),
    to: z.string().trim().min(1).max(20),
    label: z.string().trim().max(30).optional(),
  }).strict()).min(1).max(12),
}).strict().superRefine((value, ctx) => {
  const ids = value.nodes.map((node) => node.id);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", message: "Flowchart node IDs must be unique.", path: ["nodes"] });
  }
  value.edges.forEach((edge, index) => {
    if (!ids.includes(edge.from) || !ids.includes(edge.to)) {
      ctx.addIssue({ code: "custom", message: "Every flowchart edge must reference existing nodes.", path: ["edges", index] });
    }
    if (edge.from === edge.to) {
      ctx.addIssue({ code: "custom", message: "A flowchart edge cannot connect a node to itself.", path: ["edges", index] });
    }
  });
});

const particleModelSchema = z.object({
  type: z.literal("particle-model"),
  title: diagramTitle,
  altText,
  caption,
  states: z.array(z.enum(["solid", "liquid", "gas"])).min(2).max(3),
}).strict().superRefine((value, ctx) => {
  if (new Set(value.states).size !== value.states.length) {
    ctx.addIssue({ code: "custom", message: "Particle states must be unique.", path: ["states"] });
  }
});

const vectorPoint = z.object({ x: coordinate, y: coordinate }).strict();

const vectorElements = z.union([
  z.object({
    ...commonElement,
    type: z.literal("rect"),
    x: coordinate, y: coordinate, width: z.number().finite().min(0).max(2000), height: z.number().finite().min(0).max(2000),
    radius: z.number().finite().min(0).max(200).optional(),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("circle"),
    cx: coordinate, cy: coordinate, radius: z.number().finite().min(0.1).max(1000),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("ellipse"),
    cx: coordinate, cy: coordinate, rx: z.number().finite().min(0.1).max(1000), ry: z.number().finite().min(0.1).max(1000),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("line"),
    x1: coordinate, y1: coordinate, x2: coordinate, y2: coordinate,
    arrowStart: z.boolean().optional(), arrowEnd: z.boolean().optional(),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("polyline"),
    points: z.array(vectorPoint).min(2).max(40),
    arrowEnd: z.boolean().optional(),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("polygon"),
    points: z.array(vectorPoint).min(3).max(40),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("text"),
    x: coordinate, y: coordinate,
    text: z.string().min(1).max(160),
    fontSize: z.number().finite().min(8).max(64).default(16),
    anchor: z.enum(["start", "middle", "end"]).default("start"),
    weight: z.enum(["normal", "medium", "bold"]).default("normal"),
    rotation: z.number().finite().min(-360).max(360).optional(),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("path"),
    d: z.string().min(1).max(800).regex(/^[MmLlHhVvCcQqZz0-9eE+.,\s-]+$/),
  }).strict().superRefine((value, ctx) => {
    const numbers = value.d.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
    if (numbers.length > 160 || numbers.some((entry) => !Number.isFinite(Number(entry)) || Math.abs(Number(entry)) > 2000)) {
      ctx.addIssue({ code: "custom", message: "Path contains too many or out-of-range coordinates.", path: ["d"] });
    }
    if (!/[Mm]/.test(value.d)) {
      ctx.addIssue({ code: "custom", message: "SVG paths must begin with a move command.", path: ["d"] });
    }
  }),
  z.object({
    ...commonElement,
    type: z.literal("symbol"),
    symbol: z.enum(MODI_DIAGRAM_SYMBOLS),
    x: coordinate, y: coordinate,
    width: z.number().finite().min(20).max(300),
    height: z.number().finite().min(20).max(300),
    rotation: z.number().finite().min(-360).max(360).optional(),
    label: z.string().trim().max(60).optional(),
  }).strict(),
  z.object({
    ...commonElement,
    type: z.literal("connector"),
    points: z.array(vectorPoint).min(2).max(20),
    arrowStart: z.boolean().optional(),
    arrowEnd: z.boolean().optional(),
    label: z.string().trim().max(80).optional(),
  }).strict(),
]);

const vectorSceneSchema = z.object({
  type: z.literal("vector"),
  title: diagramTitle,
  altText,
  caption,
  width: z.number().finite().int().min(300).max(1200),
  height: z.number().finite().int().min(200).max(1200),
  elements: z.array(vectorElements).min(1).max(100),
}).strict().superRefine((scene, ctx) => {
  const ids = scene.elements.map((element) => element.id);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", message: "Every vector element must have a unique ID.", path: ["elements"] });
  }

  scene.elements.forEach((element, index) => {
    const points = "points" in element ? element.points : [];
    const coordinates: number[] = [];
    if ("x" in element) coordinates.push(element.x);
    if ("y" in element) coordinates.push(element.y);
    if ("cx" in element) coordinates.push(element.cx);
    if ("cy" in element) coordinates.push(element.cy);
    if ("x1" in element) coordinates.push(element.x1);
    if ("y1" in element) coordinates.push(element.y1);
    if ("x2" in element) coordinates.push(element.x2);
    if ("y2" in element) coordinates.push(element.y2);
    coordinates.push(...points.flatMap((point) => [point.x, point.y]));
    if (coordinates.some((coordinateValue, coordinateIndex) => coordinateValue < 0 || coordinateValue > (coordinateIndex % 2 === 0 ? scene.width : scene.height))) {
      ctx.addIssue({ code: "custom", message: "Vector element coordinates must remain within the canvas.", path: ["elements", index] });
    }
    if ("width" in element && "x" in element && element.x + element.width > scene.width) {
      ctx.addIssue({ code: "custom", message: "Rectangle exceeds the diagram canvas width.", path: ["elements", index, "width"] });
    }
    if ("height" in element && "y" in element && element.y + element.height > scene.height) {
      ctx.addIssue({ code: "custom", message: "Rectangle exceeds the diagram canvas height.", path: ["elements", index, "height"] });
    }
    if (element.type === "symbol" && (element.x + element.width > scene.width || element.y + element.height > scene.height)) {
      ctx.addIssue({ code: "custom", message: "Diagram symbol exceeds the canvas.", path: ["elements", index] });
    }
    if (element.type === "circle" && (element.cx - element.radius < 0 || element.cy - element.radius < 0 || element.cx + element.radius > scene.width || element.cy + element.radius > scene.height)) {
      ctx.addIssue({ code: "custom", message: "Circle exceeds the diagram canvas.", path: ["elements", index] });
    }
    if (element.type === "ellipse" && (element.cx - element.rx < 0 || element.cy - element.ry < 0 || element.cx + element.rx > scene.width || element.cy + element.ry > scene.height)) {
      ctx.addIssue({ code: "custom", message: "Ellipse exceeds the diagram canvas.", path: ["elements", index] });
    }
  });
});

export const ModiDiagramSchema = z.union([
  graphSchema,
  circuitSchema,
  cellSchema,
  flowchartSchema,
  particleModelSchema,
  vectorSceneSchema,
]);

export type ModiDiagramSpec = z.infer<typeof ModiDiagramSchema>;
export type ModiVectorSceneSpec = z.infer<typeof vectorSceneSchema>;
export type ModiVectorElement = z.infer<typeof vectorElements>;

export function parseModiDiagram(input: string):
  | { success: true; data: ModiDiagramSpec }
  | { success: false; error: string } {
  if (input.length > 18_000) return { success: false, error: "Diagram specification is too large." };
  try {
    const raw: unknown = JSON.parse(input);
    const parsed = ModiDiagramSchema.safeParse(raw);
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0]?.message ?? "Diagram specification is invalid." };
    }
    return { success: true, data: parsed.data };
  } catch {
    return { success: false, error: "The diagram block must contain valid JSON." };
  }
}
