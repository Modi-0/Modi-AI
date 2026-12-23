import { z } from "zod";

const diagramTitle = z.string().trim().min(2).max(100);
const altText = z.string().trim().min(8).max(240);
const caption = z.string().trim().max(200).optional();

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
    label: z.string().trim().min(1).max(90),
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

export const ModiDiagramSchema = z.discriminatedUnion("type", [
  graphSchema,
  circuitSchema,
  cellSchema,
  flowchartSchema,
  particleModelSchema,
]);

export type ModiDiagramSpec = z.infer<typeof ModiDiagramSchema>;

export function parseModiDiagram(input: string):
  | { success: true; data: ModiDiagramSpec }
  | { success: false; error: string } {
  if (input.length > 12_000) return { success: false, error: "Diagram specification is too large." };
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
