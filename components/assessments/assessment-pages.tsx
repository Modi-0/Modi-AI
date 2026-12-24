"use client";

import { FormEvent, isValidElement, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import ReactMarkdown, { type Components } from "react-markdown";
import { authenticatedFetch } from "@/lib/client-api";
import { ModiDiagram } from "@/components/diagrams/modi-diagram";
import { DiagramRenderer } from "@/components/DiagramRenderer";
import { parseModiDiagram, type ModiDiagramSpec } from "@/lib/diagrams/schema";
import { ArrowLeft, BookOpen, CheckCircle2, Clock3, LoaderCircle, LockKeyhole, Printer, ShieldCheck } from "lucide-react";

type SubjectChoice = { $id: string; name: string; qualification: string };
type Question = { id: string; number: number; topic: string; prompt: string; marks: number; diagram?: ModiDiagramSpec };
type Paper = {
  id: string; title: string; instructions: string; subject: string; stage: string; difficulty: string; mode: string;
  durationSeconds: number; maxMarks: number; questions: Question[]; paperLabel: string;
};
type PaperResponse = { paper: Paper; existingAttempt: { id: string; status: string; markStatus: string } | null };
type CriterionResult = { criterionId: string; description: string; awardedMarks: number; maxMarks: number; feedback: string };
type QuestionResult = {
  questionId: string; number: number; topic: string; awardedMarks: number; maxMarks: number;
  feedback: string; criteria: CriterionResult[]; modelAnswer: string;
};
type AttemptPayload = {
  paper: Paper;
  attempt: {
    id: string; status: "active" | "submitted" | "expired"; markStatus: "pending" | "marked" | "failed";
    startedAt: string; expiresAt: string; submittedAt: string | null; remainingSeconds: number;
    answers: Record<string, string>; score: number | null; maxMarks: number;
    markReport: QuestionResult[] | null; review: Array<{questionId: string; criteria: Array<{id: string; description: string; marks: number}>; modelAnswer: string}> | null;
  };
  serverNow: string;
};
type ApiError = { error?: string; code?: string };

async function apiPost<T>(body: Record<string, unknown>): Promise<T> {
  const response = await authenticatedFetch("/api/assessments", { method: "POST", body: JSON.stringify(body) });
  const data = await response.json() as T & ApiError;
  if (!response.ok) throw Object.assign(new Error(data.error || "The assessment request failed."), { code: data.code });
  return data;
}
async function apiGet<T>(url: string): Promise<T> {
  const response = await authenticatedFetch(url);
  const data = await response.json() as T & ApiError;
  if (!response.ok) throw new Error(data.error || "The assessment could not be loaded.");
  return data;
}
function formatTime(seconds: number) {
  const safe = Math.max(0, seconds);
  return String(Math.floor(safe / 60)).padStart(2, "0") + ":" + String(safe % 60).padStart(2, "0");
}
function QuestionContent({ question }: { question: Question }) {
  const components: Components = {
    code({ className, children, ...props }) {
      const language = /language-([\w-]+)/.exec(className ?? "")?.[1];
      const source = String(children).replace(/\n$/, "");
      if (language === "mermaid" || language === "jsxgraph" || language === "svg") {
        return <DiagramRenderer language={language} source={source} />;
      }
      if (language !== "modi-diagram") return <code className={className} {...props}>{children}</code>;
      const parsed = parseModiDiagram(source);
      return parsed.success
        ? <ModiDiagram spec={parsed.data} />
        : <p className="assessment-diagram-error">This question diagram failed validation and was not rendered.</p>;
    },
    pre({ children }) {
      if (isValidElement(children) && (children.type === ModiDiagram || children.type === DiagramRenderer)) return <>{children}</>;
      return <pre>{children}</pre>;
    },
  };
  return (
    <>
      <ReactMarkdown components={components}>{question.prompt}</ReactMarkdown>
      {question.diagram ? <ModiDiagram spec={question.diagram} /> : null}
    </>
  );
}
function AssessmentFrame({ children }: { children: ReactNode }) {
  return (
    <main className="assessment-shell">
      <header className="assessment-topbar">
        <a href="/dashboard" className="assessment-brand"><span className="assessment-brand-mark"><BookOpen size={17} /></span><span>modi<span>.</span></span></a>
        <span className="assessment-topbar-label">ASSESSMENT WORKSPACE</span>
      </header>
      {children}
    </main>
  );
}

export function NewAssessmentPage() {
  const router = useRouter();
  const search = useSearchParams();
  const requestedSubject = search.get("subjectId") ?? "";
  const [subjects, setSubjects] = useState<SubjectChoice[]>([]);
  const [subjectId, setSubjectId] = useState(requestedSubject);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [difficulty, setDifficulty] = useState<"accessible" | "standard" | "challenging">("standard");
  const [mode, setMode] = useState<"theory" | "mixed">("mixed");
  const [topics, setTopics] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void apiGet<{ subjects: SubjectChoice[] }>("/api/study").then((data) => {
      if (cancelled) return;
      setSubjects(data.subjects ?? []);
      setSubjectId((current) => current || requestedSubject || data.subjects?.[0]?.$id || "");
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Your subjects could not be loaded.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [requestedSubject]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subjectId) { setError("Choose a subject first."); return; }
    setBusy(true);
    setError("");
    try {
      const result = await apiPost<{ paperId: string }>({
        action: "create", subjectId, durationMinutes, difficulty, mode, topics,
      });
      router.push("/assessments/" + result.paperId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The assessment could not be created.");
    } finally { setBusy(false); }
  }

  return (
    <AssessmentFrame>
      <section className="assessment-builder">
        <a className="assessment-back-link" href="/dashboard"><ArrowLeft size={15} /> Back to study workspace</a>
        <div className="assessment-eyebrow"><ShieldCheck size={14} /> ORIGINAL MODI PRACTICE</div>
        <h1>Create a timed assessment</h1>
        <p className="assessment-intro">Create a new question paper for your saved subject. The paper and marking criteria are fixed before the timer starts.</p>
        {loading ? <div className="assessment-loading"><LoaderCircle className="spin" size={18} /> Loading your subjects…</div> : (
          <form className="assessment-form" onSubmit={create}>
            <label>Subject
              <select required value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
                {subjects.length === 0 ? <option value="">No saved subjects</option> : subjects.map((subject) => <option key={subject.$id} value={subject.$id}>{subject.name} · {subject.qualification}</option>)}
              </select>
            </label>
            <div className="assessment-form-grid">
              <label>Time allowed
                <select value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))}>
                  {[10, 20, 30, 45, 60, 90, 120].map((value) => <option key={value} value={value}>{value} minutes</option>)}
                </select>
              </label>
              <label>Difficulty
                <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as typeof difficulty)}>
                  <option value="accessible">Accessible</option>
                  <option value="standard">Standard</option>
                  <option value="challenging">Challenging</option>
                </select>
              </label>
            </div>
            <label>Question style
              <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)}>
                <option value="mixed">Mixed knowledge and application</option>
                <option value="theory">Theory-focused</option>
              </select>
            </label>
            <label>Topics <span className="assessment-optional">Optional</span>
              <textarea value={topics} onChange={(event) => setTopics(event.target.value)} placeholder="For example: chemical changes, rates of reaction, acids and bases…" rows={3} maxLength={700} />
            </label>
            <div className="assessment-notice"><LockKeyhole size={16} /><span>Questions, marks, difficulty and marking criteria are locked once you start. Your answers are saved as you work. The marking scheme stays hidden until submission or expiry.</span></div>
            {error ? <p className="assessment-error" role="alert">{error}</p> : null}
            <button className="assessment-primary" type="submit" disabled={busy || !subjectId || subjects.length === 0}>
              {busy ? <><LoaderCircle className="spin" size={17} /> Creating paper…</> : <>Create question paper <span>→</span></>}
            </button>
            <p className="assessment-footnote">This is an original Modi general-practice assessment, not an official SQA or Qualifications Scotland examination. Current specification retrieval is not yet connected.</p>
          </form>
        )}
      </section>
    </AssessmentFrame>
  );
}

export function AssessmentPaperPage() {
  const params = useParams<{ assessmentId: string }>();
  const router = useRouter();
  const assessmentId = params.assessmentId;
  const [data, setData] = useState<PaperResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void apiGet<PaperResponse>("/api/assessments?paperId=" + encodeURIComponent(assessmentId)).then((result) => {
      if (!cancelled) setData(result);
    }).catch((reason: unknown) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "The paper could not be loaded.");
    }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [assessmentId]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const result = await apiPost<{ attemptId: string }>({ action: "start", paperId: assessmentId });
      router.push("/assessments/" + assessmentId + "/attempt/" + result.attemptId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The timed assessment could not start.");
    } finally { setBusy(false); }
  }

  if (loading) return <AssessmentFrame><div className="assessment-loading"><LoaderCircle className="spin" size={18} /> Loading question paper…</div></AssessmentFrame>;
  if (error && !data) return <AssessmentFrame><div className="assessment-builder"><p className="assessment-error">{error}</p><a className="assessment-back-link" href="/dashboard">Return to dashboard</a></div></AssessmentFrame>;
  if (!data) return null;
  const existing = data.existingAttempt;
  const active = existing?.status === "active";
  const completed = existing && existing.status !== "active";

  return (
    <AssessmentFrame>
      <article className="assessment-paper">
        <div className="assessment-paper-actions">
          <a className="assessment-back-link" href="/dashboard"><ArrowLeft size={15} /> Dashboard</a>
          <button className="assessment-secondary" type="button" onClick={() => window.print()}><Printer size={16} /> Print / Save as PDF</button>
        </div>
        <div className="assessment-paper-header">
          <p className="assessment-eyebrow">MODI · PRACTICE PAPER</p>
          <h1>{data.paper.title}</h1>
          <div className="assessment-paper-meta">
            <span>{data.paper.subject}</span><span>{data.paper.stage}</span>
            <span><Clock3 size={14} /> {Math.round(data.paper.durationSeconds / 60)} minutes</span>
            <span>{data.paper.maxMarks} marks</span>
          </div>
          <p className="assessment-general-label">{data.paper.paperLabel}</p>
          <p className="assessment-instructions">{data.paper.instructions || "Read each question carefully. Answer every question. The maximum marks for each question are shown in brackets."} Your answers are autosaved during the timed attempt.</p>
        </div>
        <div className="assessment-print-questions">
          {data.paper.questions.map((question) => (
            <section className="assessment-question" key={question.id}>
              <div className="assessment-question-head"><h2>Question {question.number}</h2><strong>[{question.marks}]</strong></div>
              <p className="assessment-topic-label">{question.topic}</p>
              <div className="assessment-question-content"><QuestionContent question={question} /></div>
              <div className="assessment-answer-space" aria-hidden="true"><span>Answer</span><div /></div>
            </section>
          ))}
        </div>
        {error ? <p className="assessment-error">{error}</p> : null}
        <div className="assessment-start-panel">
          {active ? (
            <><p>An attempt is already active. Your original server deadline is unchanged.</p><button className="assessment-primary" onClick={() => router.push("/assessments/" + assessmentId + "/attempt/" + existing!.id)}>Resume timed assessment →</button></>
          ) : completed ? (
            <><p>This paper has already been attempted. A second attempt cannot be started on the same paper.</p><button className="assessment-secondary" onClick={() => router.push("/assessments/" + assessmentId + "/attempt/" + existing!.id)}>View result and feedback →</button></>
          ) : (
            <><p>Starting the assessment begins the server-controlled timer. You cannot change the paper after this point.</p><button className="assessment-primary" onClick={() => void start()} disabled={busy}>{busy ? <><LoaderCircle className="spin" size={17} /> Starting…</> : <>Start timed assessment <span>→</span></>}</button></>
          )}
        </div>
      </article>
    </AssessmentFrame>
  );
}

export function TimedAssessmentPage() {
  const params = useParams<{ assessmentId: string; attemptId: string }>();
  const attemptId = params.attemptId;
  const router = useRouter();
  const [payload, setPayload] = useState<AttemptPayload | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const latestAnswers = useRef<Record<string, string>>({});
  const lastSaved = useRef("");
  const submitLock = useRef(false);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const ready = useRef(false);

  const refresh = useCallback(async () => {
    const next = await apiGet<AttemptPayload>("/api/assessments?attemptId=" + encodeURIComponent(attemptId));
    setPayload(next);
    setAnswers(next.attempt.answers);
    latestAnswers.current = next.attempt.answers;
    lastSaved.current = JSON.stringify(next.attempt.answers);
    setRemaining(next.attempt.remainingSeconds);
    ready.current = true;
    return next;
  }, [attemptId]);

  useEffect(() => {
    let cancelled = false;
    void apiGet<AttemptPayload>("/api/assessments?attemptId=" + encodeURIComponent(attemptId))
      .then((next) => {
        if (cancelled) return;
        setPayload(next);
        setAnswers(next.attempt.answers);
        latestAnswers.current = next.attempt.answers;
        lastSaved.current = JSON.stringify(next.attempt.answers);
        setRemaining(next.attempt.remainingSeconds);
        ready.current = true;
      })
      .catch((reason: unknown) => {
        if (!cancelled) setNotice(reason instanceof Error ? reason.message : "The attempt could not be loaded.");
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [attemptId]);

  useEffect(() => {
    if (!payload || payload.attempt.status !== "active") return;
    const timer = window.setInterval(() => setRemaining((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [payload]);

  const submitAttempt = useCallback(async (expiredAutomatically = false) => {
    if (submitLock.current || !payload) return;
    submitLock.current = true;
    setBusy(true);
    setNotice(expiredAutomatically ? "Time has ended. The server is locking your saved answers…" : "Submitting and marking your assessment…");
    try {
      await saveQueue.current.catch(() => undefined);
      const result = await apiPost<AttemptPayload>({
        action: "submit",
        attemptId,
        ...(expiredAutomatically ? {} : { answers: latestAnswers.current }),
      });
      setPayload(result);
      setAnswers(result.attempt.answers);
      lastSaved.current = JSON.stringify(result.attempt.answers);
      setRemaining(0);
      setNotice(result.attempt.markStatus === "marked"
        ? "Your assessment has been submitted and marked."
        : "Your answers are locked. Marking is pending and can be retried.");
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Submission failed. Your last server-saved answers remain stored.");
      submitLock.current = false;
    } finally { setBusy(false); }
  }, [attemptId, payload]);

  useEffect(() => {
    if (payload?.attempt.status === "active" && remaining <= 0 && ready.current) void submitAttempt(true);
  }, [payload, remaining, submitAttempt]);

  const queueSave = useCallback((snapshot: Record<string, string>) => {
    const snapshotJson = JSON.stringify(snapshot);
    saveQueue.current = saveQueue.current.catch(() => undefined).then(async () => {
      if (snapshotJson === lastSaved.current) return;
      await apiPost<{ saved: boolean }>({ action: "save", attemptId, answers: JSON.parse(snapshotJson) as Record<string, string> });
      lastSaved.current = snapshotJson;
    }).catch((reason: unknown) => {
      const code = (reason as { code?: string })?.code;
      setNotice(reason instanceof Error ? reason.message : "Autosave failed.");
      if (code === "TIME_EXPIRED") void refresh().catch(() => undefined);
    });
    return saveQueue.current;
  }, [attemptId, refresh]);

  useEffect(() => {
    if (!payload || payload.attempt.status !== "active" || !ready.current) return;
    const snapshot = { ...answers };
    if (JSON.stringify(snapshot) === lastSaved.current) return;
    const timer = window.setTimeout(() => { void queueSave(snapshot); }, 700);
    return () => window.clearTimeout(timer);
  }, [answers, payload, queueSave]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && payload?.attempt.status === "active") {
        void queueSave({ ...latestAnswers.current });
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [payload, queueSave]);

  async function retryMarking() {
    setBusy(true);
    setNotice("Marking your locked answers…");
    try {
      const result = await apiPost<AttemptPayload>({ action: "mark", attemptId });
      setPayload(result);
      setNotice(result.attempt.markStatus === "marked" ? "Your assessment has been marked." : "Marking is still pending. Please retry.");
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : "Marking could not be completed.");
    } finally { setBusy(false); }
  }

  function updateAnswer(questionId: string, value: string) {
    setAnswers((current) => {
      const next = { ...current, [questionId]: value };
      latestAnswers.current = next;
      return next;
    });
  }

  if (loading) return <AssessmentFrame><div className="assessment-loading"><LoaderCircle className="spin" size={18} /> Loading your attempt…</div></AssessmentFrame>;
  if (!payload) return <AssessmentFrame><div className="assessment-builder"><p className="assessment-error">{notice || "The attempt could not be found."}</p><a className="assessment-back-link" href="/dashboard">Return to dashboard</a></div></AssessmentFrame>;

  const active = payload.attempt.status === "active";
  const marked = payload.attempt.markStatus === "marked";
  const report = payload.attempt.markReport ?? [];

  return (
    <AssessmentFrame>
      <article className="assessment-paper assessment-live-paper">
        <header className="assessment-live-header">
          <div><p className="assessment-eyebrow">TIMED ASSESSMENT</p><h1>{payload.paper.title}</h1><p>{payload.paper.subject} · {payload.paper.stage}</p></div>
          <div className={"assessment-countdown" + (remaining <= 300 && active ? " assessment-countdown-warning" : "")}>
            <Clock3 size={17} /><span>{active ? formatTime(remaining) : payload.attempt.status.toUpperCase()}</span>
            {active ? <small>TIME REMAINING</small> : null}
          </div>
        </header>
        {active ? (
          <div className="assessment-active-note"><LockKeyhole size={15} /> Paper, difficulty and marking standard are locked. Your answers autosave.</div>
        ) : (
          <div className="assessment-submitted-note"><CheckCircle2 size={16} /> {payload.attempt.status === "expired" ? "Time expired. Your saved answers have been locked." : "Assessment submitted. Your answers are locked."}</div>
        )}
        {payload.paper.questions.map((question) => (
          <section className="assessment-question" key={question.id}>
            <div className="assessment-question-head"><h2>Question {question.number}</h2><strong>[{question.marks}]</strong></div>
            <p className="assessment-topic-label">{question.topic}</p>
            <div className="assessment-question-content"><QuestionContent question={question} /></div>
            <label className="assessment-answer-label">Your answer
              <textarea value={answers[question.id] ?? ""} onChange={(event) => updateAnswer(question.id, event.target.value)} disabled={!active || busy} rows={Math.max(3, Math.min(8, 2 + Math.ceil(question.marks / 2)))} maxLength={8000} placeholder="Write your answer here…" />
            </label>
            {!active && marked ? (
              <div className="assessment-feedback">
                {report.filter((item) => item.questionId === question.id).map((item) => (
                  <div key={item.questionId}>
                    <strong className="assessment-mark-score">{item.awardedMarks} / {item.maxMarks} marks</strong>
                    <p>{item.feedback}</p>
                    <div className="assessment-criteria">
                      {item.criteria.map((criterion) => <div key={criterion.criterionId}><span>{criterion.awardedMarks}/{criterion.maxMarks}</span><p><strong>{criterion.description}</strong><br />{criterion.feedback}</p></div>)}
                    </div>
                    <div className="assessment-model-answer"><strong>Indicative answer</strong><p>{item.modelAnswer}</p></div>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ))}
        {notice ? <p className="assessment-status-message" role="status">{notice}</p> : null}
        {active ? (
          <div className="assessment-submit-panel">
            <p>Maximum {payload.paper.maxMarks} marks. Submit when you are ready; you cannot edit answers afterwards.</p>
            <button className="assessment-primary" onClick={() => void submitAttempt(false)} disabled={busy}>
              {busy ? <><LoaderCircle className="spin" size={17} /> Saving and submitting…</> : <>Submit assessment <span>→</span></>}
            </button>
          </div>
        ) : marked ? (
          <div className="assessment-result-panel">
            <span>FINAL PRACTICE RESULT</span><strong>{payload.attempt.score} / {payload.attempt.maxMarks}</strong>
            <p>This is a Modi practice mark, not an official awarding-body grade.</p>
            <button className="assessment-secondary" onClick={() => router.push("/dashboard")}>Return to study workspace</button>
          </div>
        ) : (
          <div className="assessment-submit-panel">
            <p>Your attempt is locked. The mark report is not available yet.</p>
            <button className="assessment-primary" onClick={() => void retryMarking()} disabled={busy}>
              {busy ? <><LoaderCircle className="spin" size={17} /> Marking…</> : <>Retry marking <span>→</span></>}
            </button>
          </div>
        )}
      </article>
    </AssessmentFrame>
  );
}
