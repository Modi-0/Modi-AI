/**
 * Capability manifest for Modi's agent orchestration layer.
 * A listed capability is not executable until a matching authenticated handler is wired.
 */
export const MODI_CAPABILITIES = [
  { name: "render_native_diagram", purpose: "Render an assistant-authored, schema-validated modi-diagram block as a responsive SVG diagram in chat.", status: "implemented-in-student-chat", access: "assistant-response-only" },
  { name: "get_student_learning_graph", purpose: "Retrieve verified subject and topic performance for the authenticated student.", status: "planned", access: "current-student-only" },
  { name: "get_approved_course_specification", purpose: "Retrieve an approved, session-valid course specification.", status: "planned", access: "published-knowledge-base" },
  { name: "create_practice_exam", purpose: "Generate and save a paper and private marking scheme, then create an attempt.", status: "planned", access: "current-student-only" },
  { name: "get_submitted_exam_for_marking", purpose: "Retrieve answers and rubric after submit or server timeout.", status: "planned", access: "current-student-only" },
  { name: "record_verified_exam_mark", purpose: "Persist strict question-level marks and update evidence-backed progress.", status: "planned", access: "current-student-only" },
  { name: "rename_conversation", purpose: "Save an AI-generated conversation title.", status: "implemented-in-chat-route", access: "current-student-only" },
  { name: "delete_conversation", purpose: "Permanently delete a conversation after two confirmations.", status: "implemented-in-study-route", access: "current-student-only" },
] as const;

export type ModiCapabilityName = typeof MODI_CAPABILITIES[number]["name"];
