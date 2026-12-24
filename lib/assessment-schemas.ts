import { z } from "zod";
import { ModiDiagramSchema } from "@/lib/diagrams/schema";

export const AssessmentQuestionSchema = z.object({
  id: z.string().regex(/^q[0-9]{1,2}$/),
  number: z.number().int().min(1).max(20),
  topic: z.string().trim().min(2).max(100),
  prompt: z.string().trim().min(12).max(14_000),
  marks: z.number().int().min(1).max(15),
  diagram: ModiDiagramSchema.optional(),
}).strict();

const CriterionSchema = z.object({
  id: z.string().trim().min(1).max(24).regex(/^[a-zA-Z0-9_-]+$/),
  description: z.string().trim().min(3).max(240),
  marks: z.number().int().min(1).max(15),
}).strict();

export const AssessmentMarkSchemeSchema = z.object({
  questionId: z.string().regex(/^q[0-9]{1,2}$/),
  criteria: z.array(CriterionSchema).min(1).max(12),
  modelAnswer: z.string().trim().min(3).max(1800),
}).strict();

export const GeneratedAssessmentSchema = z.object({
  title: z.string().trim().min(6).max(140),
  instructions: z.string().trim().min(12).max(800),
  questions: z.array(AssessmentQuestionSchema).min(4).max(14),
  markScheme: z.array(AssessmentMarkSchemeSchema).min(4).max(14),
}).strict().superRefine((paper, ctx) => {
  const questionIds = paper.questions.map((item) => item.id);
  const schemeIds = paper.markScheme.map((item) => item.questionId);
  if (new Set(questionIds).size !== questionIds.length) {
    ctx.addIssue({ code: "custom", message: "Question IDs must be unique.", path: ["questions"] });
  }
  if (new Set(schemeIds).size !== schemeIds.length) {
    ctx.addIssue({ code: "custom", message: "Each question must have exactly one marking scheme.", path: ["markScheme"] });
  }
  if (paper.questions.some((item, index) => item.number !== index + 1)) {
    ctx.addIssue({ code: "custom", message: "Question numbers must be sequential and begin at 1.", path: ["questions"] });
  }
  if (questionIds.length !== schemeIds.length || questionIds.some((id) => !schemeIds.includes(id))) {
    ctx.addIssue({ code: "custom", message: "The marking scheme must cover every question and no others.", path: ["markScheme"] });
  }
  paper.markScheme.forEach((scheme, index) => {
    const criteriaIds = scheme.criteria.map((criterion) => criterion.id);
    if (new Set(criteriaIds).size !== criteriaIds.length) {
      ctx.addIssue({ code: "custom", message: "Criterion IDs must be unique within each question.", path: ["markScheme", index, "criteria"] });
    }
  });
  paper.questions.forEach((question, index) => {
    const scheme = paper.markScheme.find((item) => item.questionId === question.id);
    if (!scheme) return;
    const marks = scheme.criteria.reduce((sum, item) => sum + item.marks, 0);
    if (marks !== question.marks) {
      ctx.addIssue({ code: "custom", message: "Marking criteria must add up exactly to the question mark allocation.", path: ["markScheme", index, "criteria"] });
    }
  });
});

export const AssessmentMarkingResultSchema = z.object({
  results: z.array(z.object({
    questionId: z.string().regex(/^q[0-9]{1,2}$/),
    criteria: z.array(z.object({
      criterionId: z.string().trim().min(1).max(24),
      awardedMarks: z.number().int().min(0).max(15),
      feedback: z.string().trim().min(3).max(360),
    }).strict()).min(1).max(12),
    feedback: z.string().trim().min(3).max(800),
  }).strict()).min(4).max(14),
}).strict();

export type AssessmentQuestion = z.infer<typeof AssessmentQuestionSchema>;
export type GeneratedAssessment = z.infer<typeof GeneratedAssessmentSchema>;
export type AssessmentMarkScheme = z.infer<typeof AssessmentMarkSchemeSchema>;
export type AssessmentMarkingResult = z.infer<typeof AssessmentMarkingResultSchema>;
