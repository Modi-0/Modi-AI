import { z } from "zod";
import { MODI_DIAGRAM_SYMBOLS } from "@/lib/diagrams/symbols";

const coordinate = z.number().finite().min(-2000).max(2000);
const safeColour = z.string().regex(/^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|none)$/);
const dashPattern = z.string().max(64).regex(/^(\d+(?:\.\d+)?)(\s+\d+(?:\.\d+)?)*$/);
const common = {
  id: z.string().trim().min(1).max(32).regex(/^[a-zA-Z0-9_-]+$/),
  stroke: safeColour.optional(),
  fill: safeColour.optional(),
  strokeWidth: z.number().finite().min(0).max(24).optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  strokeDasharray: dashPattern.optional(),
  strokeLinecap: z.enum(["butt", "round", "square"]).optional(),
  strokeLinejoin: z.enum(["miter", "round", "bevel"]).optional(),
};
const point = z.object({ x: coordinate, y: coordinate }).strict();
const points = z.array(point).min(2).max(80);

const elementSchema = z.discriminatedUnion("type", [
  z.object({ ...common, type: z.literal("rect"), x: coordinate, y: coordinate, width: z.number().finite().min(0).max(2000), height: z.number().finite().min(0).max(2000), radius: z.number().finite().min(0).max(200).optional() }).strict(),
  z.object({ ...common, type: z.literal("circle"), cx: coordinate, cy: coordinate, radius: z.number().finite().min(0.1).max(1000) }).strict(),
  z.object({ ...common, type: z.literal("ellipse"), cx: coordinate, cy: coordinate, rx: z.number().finite().min(0.1).max(1000), ry: z.number().finite().min(0.1).max(1000) }).strict(),
  z.object({ ...common, type: z.literal("line"), x1: coordinate, y1: coordinate, x2: coordinate, y2: coordinate, arrowStart: z.boolean().optional(), arrowEnd: z.boolean().optional() }).strict(),
  z.object({ ...common, type: z.literal("polyline"), points, arrowStart: z.boolean().optional(), arrowEnd: z.boolean().optional() }).strict(),
  z.object({ ...common, type: z.literal("polygon"), points: z.array(point).min(3).max(80) }).strict(),
  z.object({
    ...common, type: z.literal("text"), x: coordinate, y: coordinate, text: z.string().trim().min(1).max(240),
    fontSize: z.number().finite().min(7).max(64).default(16),
    anchor: z.enum(["start", "middle", "end"]).default("start"),
    weight: z.enum(["normal", "medium", "bold"]).default("normal"),
    fontFamily: z.enum(["sans-serif", "serif", "monospace"]).default("sans-serif"),
    rotation: z.number().finite().min(-360).max(360).optional(),
  }).strict(),
  z.object({
    ...common, type: z.literal("path"),
    d: z.string().trim().min(1).max(2400).regex(/^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\s-]+$/),
  }).strict().superRefine((value, ctx) => {
    const numbers = value.d.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
    if (numbers.length > 500 || numbers.some((entry) => !Number.isFinite(Number(entry)) || Math.abs(Number(entry)) > 2000)) {
      ctx.addIssue({ code: "custom", message: "Path geometry contains too many or out-of-range values.", path: ["d"] });
    }
    if (!/^[\s]*[Mm]/.test(value.d)) {
      ctx.addIssue({ code: "custom", message: "A vector path must begin with a move command.", path: ["d"] });
    }
  }),
  z.object({
    ...common, type: z.literal("connector"), points,
    arrowStart: z.boolean().optional(), arrowEnd: z.boolean().optional(),
    label: z.string().trim().max(80).optional(),
  }).strict(),
  z.object({
    ...common, type: z.literal("symbol"), symbol: z.enum(MODI_DIAGRAM_SYMBOLS),
    x: coordinate, y: coordinate, width: z.number().finite().min(12).max(500),
    height: z.number().finite().min(12).max(500), rotation: z.number().finite().min(-360).max(360).optional(),
    label: z.string().trim().max(80).optional(),
  }).strict(),
]);

const vectorSceneSchema = z.object({
  type: z.literal("vector"),
  title: z.string().trim().min(2).max(100),
  altText: z.string().trim().min(8).max(240),
  caption: z.string().trim().max(200).optional(),
  width: z.number().finite().int().min(300).max(1600),
  height: z.number().finite().int().min(200).max(1600),
  background: safeColour.optional(),
  elements: z.array(elementSchema).min(1).max(180),
}).strict().superRefine((scene, ctx) => {
  const ids = scene.elements.map((item) => item.id);
  if (new Set(ids).size !== ids.length) {
    ctx.addIssue({ code: "custom", message: "Each drawing element must have a unique ID.", path: ["elements"] });
  }

  const inside = (x: number, y: number) => x >= 0 && x <= scene.width && y >= 0 && y <= scene.height;
  scene.elements.forEach((element, index) => {
    let valid = true;
    switch (element.type) {
      case "rect":
        valid = inside(element.x, element.y) && element.x + element.width <= scene.width && element.y + element.height <= scene.height;
        break;
      case "circle":
        valid = element.cx - element.radius >= 0 && element.cy - element.radius >= 0 && element.cx + element.radius <= scene.width && element.cy + element.radius <= scene.height;
        break;
      case "ellipse":
        valid = element.cx - element.rx >= 0 && element.cy - element.ry >= 0 && element.cx + element.rx <= scene.width && element.cy + element.ry <= scene.height;
        break;
      case "line":
        valid = inside(element.x1, element.y1) && inside(element.x2, element.y2);
        break;
      case "polyline":
      case "polygon":
      case "connector":
        valid = element.points.every((item) => inside(item.x, item.y));
        break;
      case "text":
        valid = inside(element.x, element.y);
        break;
      case "symbol":
        valid = inside(element.x, element.y) && element.x + element.width <= scene.width && element.y + element.height <= scene.height;
        break;
      case "path": {
        const numbers = element.d.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? [];
        valid = numbers.every((item) => Math.abs(Number(item)) <= Math.max(scene.width, scene.height));
        break;
      }
    }
    if (!valid) {
      ctx.addIssue({ code: "custom", message: "An element extends beyond the declared diagram canvas. Keep all geometry and labels inside the canvas.", path: ["elements", index] });
    }
  });
});

export const ModiDiagramSchema = vectorSceneSchema;
export type ModiDiagramSpec = z.infer<typeof ModiDiagramSchema>;
export type ModiVectorSceneSpec = ModiDiagramSpec;
export type ModiVectorElement = z.infer<typeof elementSchema>;

export function parseModiDiagram(input: string):
  | { success: true; data: ModiDiagramSpec }
  | { success: false; error: string } {
  if (input.length > 40_000) return { success: false, error: "Diagram specification is too large." };
  try {
    const parsed = ModiDiagramSchema.safeParse(JSON.parse(input) as unknown);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Diagram specification is invalid." };
    return { success: true, data: parsed.data };
  } catch {
    return { success: false, error: "The diagram block must contain valid JSON." };
  }
}
