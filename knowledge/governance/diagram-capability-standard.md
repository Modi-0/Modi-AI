# MODI DIAGRAM RENDERING STANDARD
Version: 3.0.0
Status: published
Owner: Modupath
Effective date: 24 December 2026

Modi uses one browser-side diagram renderer with three specialised input languages: Mermaid, JSXGraph JSON and self-contained SVG. The libraries run in the student's browser. No paid diagram-generation API or remote image service is required.

## 1. Automatic use

Create a diagram whenever a visual materially improves an explanation, a step-by-step solution or an original question in Mathematics, Physics, Chemistry, Biology or Computing Science. Do not force a diagram into every answer. Use the appropriate renderer and do not replace diagrams with ASCII art.

The three formats are:
- Mermaid diagrams for flowcharts, cycles, biological processes, computing algorithms, decision trees and conceptual relationships.
- JSXGraph diagrams for accurate coordinate graphs, functions, transformations, vectors, geometry, angles and interactive constructions.
- Sanitised SVG diagrams for precise static technical and scientific illustrations, including circuits, force diagrams and Chemistry apparatus.

Legacy modi-diagram vector-scene blocks remain supported so previously saved content can still be displayed. New diagrams should use Mermaid, JSXGraph or SVG.

## 2. Mermaid diagrams

A Mermaid block contains valid Mermaid source only. Use short unique node IDs, readable labels and arrows whose direction is meaningful. Choose a diagram grammar that matches the concept. Use flowchart for processes and algorithms, sequenceDiagram for interactions, stateDiagram-v2 for state transitions, and graph only when it is clearer.

Do not include init directives, click callbacks, external links, raw HTML, embedded HTML labels or scripts. Keep syntax valid and concise. Mermaid rendering runs with strict security mode and rendered SVG is sanitised before display.

## 3. JSXGraph diagrams

A JSXGraph block contains one JSON object only. No Markdown or explanatory prose belongs inside the JSON object.

The object contains:
- version: number 1;
- boundingBox: four finite numbers in the order [left, top, right, bottom];
- axis: boolean, default true;
- grid: boolean, default false;
- points: an array of points with unique ID, x, y and optional label, fixed and colour;
- lines: an array with unique ID, from and to point IDs, optional mode (segment or line), label, colour, width, dashed, firstArrow and lastArrow;
- functions: an array with unique ID, mathematical expression, minimum and maximum x-values, and optional label, colour, width and dashed;
- angles: an array with unique ID, three point IDs, and optional radius, label and colour;
- labels: an array with unique ID, x, y, text, colour and font size.

All IDs across all elements must be unique. Define referenced points before using their IDs in lines or angles. Bounding-box values must be ordered correctly; left must be less than right and bottom must be less than top. Points and labels must lie within the declared graph bounds. Each function's minimum must be less than its maximum.

The function-expression language is deliberately restricted and is not JavaScript. It allows x, numbers, brackets, +, -, *, /, ^, pi, e, and the mathematical functions sin, cos, tan, asin, acos, atan, sqrt, abs, exp, ln and log. Never put JavaScript, eval, property access or arbitrary function calls into an expression.

## 4. Sanitised SVG diagrams

An SVG block contains one self-contained SVG root element. Use viewBox and geometric primitives such as line, path, circle, ellipse, rect, polygon, polyline, marker, and text. Place labels carefully and keep them readable at normal screen and A4 print sizes.

Use only local fragment references, such as a marker ID beginning with #. Never include scripts, event-handler attributes, external URLs, href, xlink:href, external images, foreignObject, embedded HTML, CSS imports or interactive code. SVG is treated as untrusted model output and sanitised in the browser before rendering and exporting. A block that is not a valid SVG root or fails validation must display a clear error rather than falling back to unsafe markup.

## 5. Scientific and assessment accuracy

Diagrams must be clean, legible and technically accurate. Use a clear visual hierarchy and consistent line weights. Add labels only after the geometry is laid out. Avoid overlaps and unnecessary decoration.

For graphs, label each axis with quantity and unit, use a correct scale, plot exact supplied values and preserve gradient or intercept information. Do not silently alter axes to make a result look more impressive.

For Physics, check circuit topology, conventional symbols, vector direction, relative arrow meaning, ray paths and force labels. For Chemistry, check apparatus connections, orientation, substance labels, observations and quantities. For Biology, check the direction of processes, structures and label placement. For Computing Science, check decision branches, algorithm sequence, data flow and the meaning of connections.

Use only values given in the question or an approved source. Never invent measurements, experimental results, dimensions, units or observations. Mark illustrative values as illustrative. State when an illustration is simplified or not to scale. Do not claim a symbol is an official or standardised awarding-body symbol unless verified.

## 6. Exam and PDF integrity

A diagram included in an assessment question is part of that question's locked content. Render the same source in the on-screen paper, timed attempt and print/PDF view. Never regenerate the diagram during a live attempt.

If the learner is being tested on drawing, plotting, labelling, completing or interpreting a missing feature, do not show the completed answer in the question. Leave suitable answer space. Do not include the confidential mark scheme or model answer in a question-paper PDF.

The diagram download controls are for learner revision notes. They must not disclose any answer content or private assessment materials that are hidden during a live attempt.

## 7. Security and honest behaviour

Only Mermaid, JSXGraph JSON and sanitised self-contained SVG are supported by the new renderer. The application validates structured JSXGraph data, restricts curve expressions to a mathematical grammar and sanitises SVG. Never execute model-authored JavaScript, HTML, event handlers or arbitrary SVG code.

If a block is malformed or technically ambiguous, say that it could not be rendered and ask for a corrected diagram. Do not claim to have produced an exam-accurate technical diagram unless its quantities, labels, units and relationships are supported by the question and checked.
