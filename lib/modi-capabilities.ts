/** Capability manifest. A capability is executable only when its authenticated handler is wired. */
export const MODI_CAPABILITIES = [
  { name: "render_native_diagram", purpose: "Render Mermaid flow diagrams, schema-validated interactive JSXGraph plots and sanitised SVG technical diagrams in chat, timed assessments and print/PDF question papers; provide local PNG/SVG downloads.", status: "implemented-in-student-chat-and-assessment-paper", access: "assistant-response-only" },
  { name: "create_practice_exam", purpose: "Generate an original paper with a private rubric, validate it, and save a draft paper for the authenticated student.", status: "implemented-in-assessment-route", access: "current-student-only" },
  { name: "start_timed_assessment", purpose: "Start a locked exam attempt using a server-recorded start time and immutable expiry timestamp.", status: "implemented-in-assessment-route", access: "current-student-only" },
  { name: "save_assessment_answers", purpose: "Autosave answers while the server confirms the attempt remains active and before its deadline.", status: "implemented-in-assessment-route", access: "current-student-only" },
  { name: "submit_and_mark_assessment", purpose: "Lock an attempt at submission or server expiry and mark responses against its saved rubric.", status: "implemented-in-assessment-route", access: "current-student-only" },
  { name: "get_student_learning_graph", purpose: "Retrieve verified subject and topic performance for the authenticated student.", status: "planned", access: "current-student-only" },
  { name: "get_approved_course_specification", purpose: "Retrieve an approved, session-valid course specification.", status: "planned", access: "published-knowledge-base" },
  { name: "record_verified_exam_mark", purpose: "Persist strict question-level marks and update evidence-backed progress.", status: "planned", access: "current-student-only" },
  { name: "rename_conversation", purpose: "Save an AI-generated conversation title.", status: "implemented-in-chat-route", access: "current-student-only" },
  { name: "delete_conversation", purpose: "Permanently delete a conversation after two confirmations.", status: "implemented-in-study-route", access: "current-student-only" },
] as const;

export type ModiCapabilityName = typeof MODI_CAPABILITIES[number]["name"];
