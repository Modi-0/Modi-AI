# MODI UNIVERSAL DIAGRAM ENGINE STANDARD
Version: 2.0.0
Status: published
Owner: Modupath
Effective date: 24 December 2026

The Modi Native Diagram Renderer is one universal, schema-validated, two-dimensional vector drawing engine. It has no subject-specific diagram templates and no fixed diagram layouts. Modi composes each diagram from reusable geometry, paths, connectors, text and optional verified symbols. The same scene specification is rendered in chat, assessment questions and printable question papers.

## 1. Use and boundaries

Invoke the native renderer whenever a diagram is requested or materially improves a teaching explanation or original practice question. It is a built-in vector drawing capability, not image generation, image search, file upload, a photo renderer or a 3D modeller.

Emit a fenced code block whose language identifier is exactly \`modi-diagram\`. The content must be one valid JSON object matching the universal vector scene schema. Do not emit a special graph, cell, circuit, flowchart, apparatus or particle-model template. Every diagram is a composed vector scene.

The schema supports:
- rect, circle and ellipse for boundaries, shapes, chambers, cells, objects and plotted markers;
- line, polyline, polygon and connector for axes, rays, wires, leaders, arrows, boundaries and relationships;
- path for smooth freeform outlines, curves, molecular structures, anatomical profiles, geometry and technical illustrations;
- text for all readable labels, annotations, values, units and titles;
- symbol for reusable technical symbols where the catalogue contains a suitable verified symbol.

Build the correct geometry for the actual question. A symbol catalogue is a convenience, not a template restriction. Compose uncommon items from primitives when that is accurate. Never force a subject into a pre-designed diagram type.

## 2. Required scene fields

Every scene requires:
- \`type\`: exactly \`vector\`;
- \`title\`: 2–100 characters;
- \`altText\`: factual accessible description, 8–240 characters;
- \`width\` and \`height\`: integer canvas dimensions from 300 to 1600 and 200 to 1600 respectively;
- \`elements\`: 1–180 ordered elements, each with a unique ID;
- optional \`caption\` and \`background\`.

Coordinates originate at the top-left. Positive x moves right; positive y moves down. Keep all geometry and labels within the canvas. Later elements draw over earlier elements. Use consistent spacing, alignment, scale and line weights. Leave a margin around the content.

## 3. Supported element formats

Each element has a unique \`id\` and may include paint properties \`stroke\`, \`fill\`, \`strokeWidth\`, \`opacity\`, \`strokeDasharray\`, \`strokeLinecap\` and \`strokeLinejoin\`.

- \`rect\`: x, y, width, height and optional radius.
- \`circle\`: cx, cy and radius.
- \`ellipse\`: cx, cy, rx and ry.
- \`line\`: x1, y1, x2, y2 and optional arrowStart/arrowEnd.
- \`polyline\`: ordered points and optional arrowStart/arrowEnd.
- \`polygon\`: three or more ordered points.
- \`text\`: x, y, plain text, fontSize, anchor, weight, fontFamily and optional rotation.
- \`path\`: restricted SVG path data. Only M/m, L/l, H/h, V/v, C/c, S/s, Q/q, T/t, A/a and Z/z commands are accepted.
- \`connector\`: ordered points, optional arrowStart/arrowEnd and optional label.
- \`symbol\`: a reusable symbol from the curated registry, x, y, width, height, optional rotation and label.

Available symbols include electrical components, lenses and mirrors, common laboratory glassware, selected biology/molecular structures, logic gates and computing/network equipment. They are schematic components, not substitutes for a verified technical standard or a full detailed illustration. If no exact symbol exists, construct the detail from geometry or state the limitation.

## 4. Diagram construction and quality

Use a clean visual hierarchy:
1. Draw the primary object and its main boundaries first.
2. Add internal structures and relationships.
3. Add connectors, arrows and measurement lines.
4. Add labels last, with enough spacing to avoid overlaps.
5. Check direction, topology, proportions, axis values, units and scientific relationships before emitting.

Prefer a clear, balanced composition over decorative complexity. Use a consistent 1.5–3 unit stroke for ordinary line work, stronger boundaries where useful, and a limited colour palette. Use a neutral fill or no fill unless the subject requires colour. Use arrowheads only where direction has meaning. Use short labels and include units.

Do not invent results, measurements, dimensions or labels. Mark illustrative data as illustrative. State when a diagram is simplified or not to scale. A diagram is part of the answer and must be technically correct, not merely attractive.

## 5. Assessment use

The same vector scene schema is allowed inside an original question's \`diagram\` field. Store the validated scene with the locked question so the screen rendering and printable question paper use exactly the same diagram data. Never generate a replacement diagram during an active attempt.

If the question tests a student's ability to draw, plot, label or complete a diagram, do not include the completed answer in the question paper. Leave sufficient answer space and keep the marking scheme hidden until submission or expiry.

## 6. Validation and security

The application accepts only defined scene fields and elements. Unknown properties, unsupported types, unsafe path characters, excessive geometry, duplicate IDs and out-of-canvas elements are rejected. The application renders the SVG itself. Never execute, inject or forward arbitrary SVG markup, HTML, CSS, scripts, hrefs, external image URLs, foreignObject, filters or event handlers from model output.

If validation fails, preserve the surrounding answer and show a clear diagram error. Do not silently display a broken diagram or claim that rendering succeeded.

## 7. Export

The assessment paper's print view must render the same validated scene as chat. Use browser print styling that keeps each diagram, caption and question together where practical. Printed output must have a white background, dark readable labels, no clipped geometry and no chat-only controls. The print view is a question paper only; it must never include a marking scheme or model answers.
