"use client";

import { FormEvent, KeyboardEvent, isValidElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { getAppwriteAccount } from "@/lib/appwrite-client";
import { authenticatedFetch } from "@/lib/client-api";
import { ModiDiagram } from "@/components/diagrams/modi-diagram";
import { DiagramRenderer } from "@/components/DiagramRenderer";
import { parseModiDiagram } from "@/lib/diagrams/schema";
import {
  BookOpen, CircleHelp, GraduationCap, LogOut, Menu, MessageSquare, Plus, Send, Sparkles, SquarePen, Trash2, X, Zap
} from "lucide-react";

type StudyStage = "National 4" | "National 5" | "Higher" | "Advanced Higher" | "College NC" | "College HNC" | "College HND" | "University Undergraduate" | "University Postgraduate";
type Profile = { $id: string; userId: string; fullName: string; stage: StudyStage; institution?: string; targetGoal?: string };
type Subject = { $id: string; userId: string; name: string; qualification: StudyStage; createdAt: string };
type Thread = { $id: string; userId: string; subjectId: string; title: string; createdAt: string; updatedAt: string };
type ChatMessage = { $id: string; role: "user" | "assistant"; content: string; provider?: string; liveState?: "queued" | "thinking" | "generating"; position?: number };
type Bootstrap = { user: { id: string; name: string; email: string }; profile: Profile | null; subjects: Subject[]; threads: Thread[]; messages: ChatMessage[] };

const MAX_ACTIVE_PER_STUDENT = Math.max(1, Math.min(3, Number(process.env.NEXT_PUBLIC_MAX_ACTIVE_PER_STUDENT ?? "3") || 3));

const stages: StudyStage[] = ["National 4", "National 5", "Higher", "Advanced Higher", "College NC", "College HNC", "College HND", "University Undergraduate", "University Postgraduate"];
const quickPrompts = [
  { label: "Break this down step-by-step", prompt: "Break this down step by step, starting with the foundations." },
  { label: "Explain using SQA command words", prompt: "Explain how to answer this using the relevant SQA command words and mark-aware structure." },
  { label: "Give me an SQA-style practice question", prompt: "Give me one SQA-style practice question on this topic, then wait for my answer before marking it." },
  { label: "Build my prelim revision plan", prompt: "Build a realistic prelim revision plan for this subject using retrieval practice and spaced review." },
  { label: "Create timed assessment", prompt: "" }
];

function parseSseFrame(frame: string): { event: string; data: Record<string, unknown> } | null {
  const lines = frame.split("\n");
  const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() ?? "message";
  const dataLine = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).join("\n");
  if (!dataLine) return null;
  try { return { event, data: JSON.parse(dataLine) as Record<string, unknown> }; } catch { return null; }
}

function ModiDiagramErrorMessage({ message }: { message: string }) {
  return (
    <div className="modi-diagram-error" role="note">
      <strong>Modi could not render this diagram.</strong>
      <span>{message}</span>
      <span>Ask Modi to correct the diagram specification.</span>
    </div>
  );
}

const markdownComponents: Components = {
  code({ className, children, ...props }) {
    const language = /language-([\w-]+)/.exec(className ?? "")?.[1];
    const source = String(children).replace(/\n$/, "");
    if (language === "mermaid" || language === "jsxgraph" || language === "svg") {
      return <DiagramRenderer language={language} source={source} />;
    }
    if (language !== "modi-diagram") return <code className={className} {...props}>{children}</code>;
    const parsed = parseModiDiagram(source);
    if (!parsed.success) return <ModiDiagramErrorMessage message={parsed.error} />;
    return <ModiDiagram spec={parsed.data} />;
  },
  pre({ children }) {
    if (isValidElement(children) && (children.type === ModiDiagram || children.type === ModiDiagramErrorMessage || children.type === DiagramRenderer)) return <>{children}</>;
    return <pre>{children}</pre>;
  },
};

function MessageBody({ content, allowDiagrams = false }: { content: string; allowDiagrams?: boolean }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false }]]}
        components={allowDiagrams ? markdownComponents : undefined}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export default function ModiDashboard() {
  const router = useRouter();
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedSubjectId, setSelectedSubjectId] = useState("");
  const [selectedThreadId, setSelectedThreadId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [activeRequests, setActiveRequests] = useState(0);
  const activeRequestsRef = useRef(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  const [subjectName, setSubjectName] = useState("");
  const [subjectStage, setSubjectStage] = useState<StudyStage>("National 5");
  const [subjectBusy, setSubjectBusy] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingBusy, setOnboardingBusy] = useState(false);
  const [onboardingName, setOnboardingName] = useState("");
  const [onboardingStage, setOnboardingStage] = useState<StudyStage>("National 5");
  const [institution, setInstitution] = useState("");
  const [targetGoal, setTargetGoal] = useState("");
  const [notice, setNotice] = useState("");
  const activeAbortRef = useRef<Map<string, AbortController>>(new Map());
  const bottomRef = useRef<HTMLDivElement>(null);
  const selectedThread = useMemo(() => bootstrap?.threads.find((thread) => thread.$id === selectedThreadId), [bootstrap?.threads, selectedThreadId]);
  const selectedSubject = useMemo(() => bootstrap?.subjects.find((subject) => subject.$id === (selectedThread?.subjectId ?? selectedSubjectId)), [bootstrap?.subjects, selectedThread?.subjectId, selectedSubjectId]);

  const refreshBootstrap = useCallback(async () => {
    const response = await authenticatedFetch("/api/study");
    if (!response.ok) throw new Error((await response.json()).error ?? "Unable to load your study space.");
    const data = await response.json() as Bootstrap;
    setBootstrap(data);
    if (data.profile) {
      setOnboardingName(data.profile.fullName);
      setOnboardingStage(data.profile.stage);
      setInstitution(data.profile.institution ?? "");
      setTargetGoal(data.profile.targetGoal ?? "");
      setShowOnboarding(false);
    } else {
      setOnboardingName(data.user.name ?? "");
      setShowOnboarding(true);
    }
    return data;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const data = await refreshBootstrap();
        if (cancelled) return;
        if (data.profile && data.threads.length > 0) {
          setSelectedThreadId(data.threads[0].$id);
          setSelectedSubjectId(data.threads[0].subjectId);
        } else if (data.profile && data.subjects[0]) {
          const response = await authenticatedFetch("/api/study", {
            method: "POST",
            body: JSON.stringify({ action: "createThread", subjectId: data.subjects[0].$id, title: "Getting started" })
          });
          if (response.ok) {
            const result = await response.json();
            if (!cancelled) {
              setSelectedThreadId(result.thread.$id);
              setSelectedSubjectId(data.subjects[0].$id);
              await refreshBootstrap();
            }
          }
        }
      } catch (error) {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "Unable to load Modi.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [refreshBootstrap]);

  useEffect(() => {
    if (!selectedThreadId || !bootstrap?.profile) return;
    let cancelled = false;
    void (async () => {
      try {
        const response = await authenticatedFetch(`/api/study?threadId=${encodeURIComponent(selectedThreadId)}`);
        if (!response.ok) throw new Error("Could not load this study thread.");
        const data = await response.json() as Bootstrap;
        if (!cancelled) setMessages(data.messages ?? []);
      } catch (error) {
        if (!cancelled) setNotice(error instanceof Error ? error.message : "Could not load messages.");
      }
    })();
    return () => { cancelled = true; };
  }, [selectedThreadId, bootstrap?.profile]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages]);

  async function createThread(subjectId: string) {
    const response = await authenticatedFetch("/api/study", { method: "POST", body: JSON.stringify({ action: "createThread", subjectId, title: "New study session" }) });
    if (!response.ok) throw new Error((await response.json()).error ?? "Could not create a study thread.");
    const result = await response.json();
    setSelectedThreadId(result.thread.$id);
    setSelectedSubjectId(subjectId);
    setMessages([]);
    setMobileSidebarOpen(false);
    await refreshBootstrap();
  }

  async function createSubject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubjectBusy(true);
    try {
      const response = await authenticatedFetch("/api/study", { method: "POST", body: JSON.stringify({ action: "createSubject", name: subjectName, qualification: subjectStage }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not add subject.");
      setSubjectName("");
      setShowSubjectForm(false);
      await refreshBootstrap();
      await createThread(result.subject.$id);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not add subject.");
    } finally { setSubjectBusy(false); }
  }

  async function completeOnboarding(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setOnboardingBusy(true);
    try {
      const response = await authenticatedFetch("/api/study", {
        method: "POST",
        body: JSON.stringify({ action: "onboard", fullName: onboardingName, stage: onboardingStage, institution, targetGoal })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not save your profile.");
      setShowOnboarding(false);
      const data = await refreshBootstrap();
      if (data.subjects[0]) await createThread(data.subjects[0].$id);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save your profile.");
    } finally { setOnboardingBusy(false); }
  }

  async function sendMessage(event?: FormEvent<HTMLFormElement>, contentOverride?: string) {
    event?.preventDefault();
    const content = (contentOverride ?? input).trim();
    const threadId = selectedThreadId;
    if (!content || !threadId) return;
    if (activeRequestsRef.current >= MAX_ACTIVE_PER_STUDENT) {
      setNotice("You already have the maximum number of active questions. Please wait for Modi to finish or stop a response before sending another.");
      return;
    }

    if (contentOverride === undefined) setInput("");
    activeRequestsRef.current += 1;
    setActiveRequests(activeRequestsRef.current);
    const abortController = new AbortController();
    const userId = `local-user-${crypto.randomUUID()}`;
    const assistantId = `local-assistant-${crypto.randomUUID()}`;
    activeAbortRef.current.set(assistantId, abortController);
    setMessages((current) => [
      ...current,
      { $id: userId, role: "user", content },
      { $id: assistantId, role: "assistant", content: "", liveState: "thinking" }
    ]);

    try {
      const response = await authenticatedFetch("/api/chat", {
        method: "POST",
        body: JSON.stringify({ threadId, content }),
        signal: abortController.signal
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error ?? "Modi could not accept that question.");
      }
      if (!response.body) throw new Error("The streaming response was unavailable.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamEnded = false;
      while (!streamEnded) {
        const { value, done } = await reader.read();
        if (value) buffer += decoder.decode(value, { stream: !done });
        if (done) buffer += decoder.decode();
        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";
        for (const frame of frames) {
          const parsed = parseSseFrame(frame);
          if (!parsed) continue;
          if (parsed.event === "status") {
            const state = parsed.data.state as ChatMessage["liveState"];
            const position = typeof parsed.data.position === "number" ? parsed.data.position : undefined;
            setMessages((current) => current.map((message) => message.$id === assistantId ? { ...message, liveState: state, position } : message));
          } else if (parsed.event === "token" && typeof parsed.data.text === "string") {
            setMessages((current) => current.map((message) => message.$id === assistantId ? { ...message, content: message.content + parsed.data.text, liveState: "generating" } : message));
          } else if (parsed.event === "complete") {
            setMessages((current) => current.map((message) => message.$id === assistantId ? { ...message, liveState: undefined, provider: String(parsed.data.provider ?? "") } : message));
            streamEnded = true;
          } else if (parsed.event === "stopped") {
            const message = String(parsed.data.message ?? "Generation stopped.");
            setMessages((current) => current.map((item) => item.$id === assistantId ? { ...item, content: item.content || message, liveState: undefined } : item));
            streamEnded = true;
          } else if (parsed.event === "capacity" || parsed.event === "error") {
            const message = String(parsed.data.message ?? "Modi could not complete this response.");
            setMessages((current) => current.map((item) => item.$id === assistantId ? { ...item, content: item.content || message, liveState: undefined } : item));
            setNotice(message);
            streamEnded = true;
          }
        }
        if (done) break;
      }
      if (buffer.trim()) {
        const parsed = parseSseFrame(buffer);
        if (parsed?.event === "capacity" || parsed?.event === "error") {
          const message = String(parsed.data.message ?? "Modi could not complete this response.");
          setMessages((current) => current.map((item) => item.$id === assistantId ? { ...item, content: item.content || message, liveState: undefined } : item));
          setNotice(message);
        }
      }
    } catch (error) {
      const wasStopped = abortController.signal.aborted;
      const message = wasStopped
        ? "Generation stopped. You can send another question when ready."
        : error instanceof Error ? error.message : "Your question could not be sent.";
      setMessages((current) => current.map((item) => item.$id === assistantId ? { ...item, content: item.content || message, liveState: undefined } : item));
      if (!wasStopped) setNotice(message);
    } finally {
      activeAbortRef.current.delete(assistantId);
      activeRequestsRef.current = Math.max(0, activeRequestsRef.current - 1);
      setActiveRequests(activeRequestsRef.current);
      if (activeRequestsRef.current === 0) {
        void refreshBootstrap().catch(() => undefined);
      }
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  }

  async function deleteConversation(threadId: string) {
    const thread = bootstrap?.threads.find((item) => item.$id === threadId);
    const title = thread?.title || "this conversation";
    if (!window.confirm(`Delete "${title}" and all its messages? This cannot be undone.`)) return;
    if (!window.confirm("Confirm deletion again. The conversation and its messages will be permanently removed from your Modi account.")) return;
    try {
      const response = await authenticatedFetch("/api/study", {
        method: "POST",
        body: JSON.stringify({ action: "deleteThread", threadId }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "The conversation could not be deleted.");
      const data = await refreshBootstrap();
      if (selectedThreadId === threadId) {
        const next = data.threads[0];
        setSelectedThreadId(next?.$id ?? "");
        setSelectedSubjectId(next?.subjectId ?? data.subjects[0]?.$id ?? "");
        setMessages([]);
      }
      setNotice("Conversation deleted.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The conversation could not be deleted.");
    }
  }

  async function signOut() {
    try { await getAppwriteAccount().deleteSession({ sessionId: "current" }); } catch { /* a revoked session still returns to login */ }
    router.replace("/login");
  }

  const threadGroups = useMemo(() => {
    const groups = new Map<string, Thread[]>();
    for (const thread of bootstrap?.threads ?? []) {
      const list = groups.get(thread.subjectId) ?? [];
      list.push(thread);
      groups.set(thread.subjectId, list);
    }
    return groups;
  }, [bootstrap?.threads]);

  if (loading) return <main className="loading-screen"><span className="loading-mark"><BookOpen size={22} /></span><p>Preparing your study space…</p></main>;
  if (loadError) return <main className="loading-screen"><div className="empty-error"><CircleHelp size={25} /><h1>Unable to open Modi</h1><p>{loadError}</p><button className="primary-button" onClick={() => window.location.reload()}>Try again</button></div></main>;

  return (
    <main className="dashboard-shell">
      {mobileSidebarOpen && <button className="sidebar-scrim" aria-label="Close sidebar" onClick={() => setMobileSidebarOpen(false)} />}
      <aside className={`study-sidebar ${mobileSidebarOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-head"><Link href="/" className="brand-lockup"><span className="brand-mark"><BookOpen size={18} /></span><span>modi<span className="brand-dot">.</span></span></Link><button className="icon-button mobile-close" onClick={() => setMobileSidebarOpen(false)} aria-label="Close sidebar"><X size={18} /></button></div>
        <button className="sidebar-new" onClick={() => selectedSubjectId && void createThread(selectedSubjectId)} disabled={!selectedSubjectId}><SquarePen size={16} /> New study thread <span>⌘ K</span></button>
        <div className="sidebar-section-head"><span>YOUR SUBJECTS</span><button className="icon-button" aria-label="Add subject" onClick={() => setShowSubjectForm((value) => !value)}><Plus size={16} /></button></div>
        {showSubjectForm && <form className="subject-form" onSubmit={createSubject}><input value={subjectName} onChange={(e) => setSubjectName(e.target.value)} placeholder="Subject name" required maxLength={120} /><select value={subjectStage} onChange={(e) => setSubjectStage(e.target.value as StudyStage)}>{stages.map((stage) => <option key={stage}>{stage}</option>)}</select><button type="submit" disabled={subjectBusy}>{subjectBusy ? "Adding…" : "Add subject"}</button></form>}
        <nav className="subject-list" aria-label="Subjects">
          {(bootstrap?.subjects ?? []).map((subject) => {
            const subjectThreads = threadGroups.get(subject.$id) ?? [];
            const active = selectedSubjectId === subject.$id;
            return <div className="subject-group" key={subject.$id}>
              <button className={`subject-item ${active ? "subject-active" : ""}`} onClick={() => { setSelectedSubjectId(subject.$id); setMobileSidebarOpen(false); if (subjectThreads[0]) setSelectedThreadId(subjectThreads[0].$id); else void createThread(subject.$id); }}><span className="subject-icon"><GraduationCap size={16} /></span><span>{subject.name}</span><span className="subject-count">{subjectThreads.length}</span></button>
              {active && subjectThreads.length > 0 && <div className="thread-list">{subjectThreads.slice(0, 8).map((thread) => <div className="thread-item-row" key={thread.$id}><button className={`thread-item ${selectedThreadId === thread.$id ? "thread-active" : ""}`} onClick={() => { setSelectedThreadId(thread.$id); setMobileSidebarOpen(false); }}><MessageSquare size={13} /><span>{thread.title || "New study session"}</span></button><button className="thread-delete" type="button" aria-label={`Delete conversation ${thread.title}`} title="Delete conversation" onClick={() => void deleteConversation(thread.$id)}><Trash2 size={13} /></button></div>)}</div>}
            </div>;
          })}
        </nav>
        <div className="sidebar-bottom"><div className="sidebar-promo"><div className="promo-icon"><Zap size={16} /></div><strong>Built around your goals</strong><span>Keep learning, one question at a time.</span></div><div className="user-row"><div className="avatar">{(bootstrap?.profile?.fullName ?? bootstrap?.user.name ?? "M").slice(0, 1).toUpperCase()}</div><div className="user-detail"><strong>{bootstrap?.profile?.fullName ?? bootstrap?.user.name}</strong><span>{bootstrap?.profile?.stage ?? "Learner"}</span></div><button className="icon-button" aria-label="Sign out" onClick={signOut}><LogOut size={16} /></button></div></div>
      </aside>

      <section className="chat-workspace">
        <header className="workspace-header"><div className="workspace-heading"><button className="icon-button mobile-menu" aria-label="Open sidebar" onClick={() => setMobileSidebarOpen(true)}><Menu size={19} /></button><div><span className="workspace-kicker">STUDY WORKSPACE</span><h1>{selectedSubject?.name ?? "Your study space"}</h1></div></div><div className="header-actions"><span className="availability-dot" /> <span className="availability-label">Modi is ready</span><button className="icon-button" aria-label="Create a new thread" onClick={() => selectedSubjectId && void createThread(selectedSubjectId)}><Plus size={18} /></button></div></header>
        <div className="chat-scroll">
          <div className="chat-content">
            {messages.length === 0 ? <div className="welcome-panel"><div className="welcome-orb"><Sparkles size={25} /></div><p className="eyebrow">YOUR PATHWAY TO EXCELLENCE</p><h2>What are we working on today?</h2><p className="welcome-copy">Ask a question, explore a difficult concept or practise for your next assessment. Modi will help you understand the method, not just the answer.</p><div className="welcome-tags"><span><GraduationCap size={14} /> {bootstrap?.profile?.stage ?? "Scottish qualifications"}</span><span><BookOpen size={14} /> Scottish-first study support</span></div></div> : <div className="message-list">{messages.map((message) => <article key={message.$id} className={`message-row ${message.role === "user" ? "message-user" : "message-assistant"}`}><div className={`message-avatar ${message.role === "assistant" ? "modi-avatar" : "student-avatar"}`}>{message.role === "assistant" ? <Sparkles size={15} /> : (bootstrap?.profile?.fullName ?? "M").slice(0, 1).toUpperCase()}</div><div className="message-main"><div className="message-meta"><strong>{message.role === "assistant" ? "Modi" : "You"}</strong>{message.provider && <span>{message.provider}</span>}</div>{message.content ? <MessageBody content={message.content} allowDiagrams={message.role === "assistant"} /> : null}{message.liveState === "queued" && <div className="live-pill"><span className="queue-dot" /> In queue (Position #{message.position ?? "…"}) — Modi will answer shortly…</div>}{message.liveState === "thinking" && <div className="live-pill"><span className="thinking-dots"><i /><i /><i /></span> Modi is thinking…</div>}{message.liveState === "generating" && <div className="live-caption">Modi is writing your explanation…</div>}{message.liveState && <button className="message-stop" type="button" onClick={() => activeAbortRef.current.get(message.$id)?.abort()}>Stop this answer</button>}</div></article>)}</div>}
            <div ref={bottomRef} />
          </div>
        </div>
        {notice && <div className="notice-banner" role="status"><span>{notice}</span><button className="icon-button" onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={15} /></button></div>}
        <div className="composer-wrap"><div className="coach-head"><span><Sparkles size={14} /> SCOTTISH EXAM COACH</span><span className="coach-sub">Quick actions</span></div><div className="quick-actions">{quickPrompts.map((item) => <button key={item.label} onClick={() => item.label === "Create timed assessment" ? ((selectedThread?.subjectId ?? selectedSubjectId) ? router.push("/assessments/new?subjectId=" + encodeURIComponent(selectedThread?.subjectId ?? selectedSubjectId)) : setNotice("Select a subject before creating an assessment.")) : setInput((value) => value ? `${value}\n\n${item.prompt}` : item.prompt)}>{item.label}</button>)}</div><form className="composer" onSubmit={sendMessage}><textarea value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleComposerKeyDown} placeholder={selectedThread ? "Ask Modi anything about your studies…" : "Choose a subject to begin…"} rows={2} maxLength={12_000} disabled={!selectedThreadId} /><div className="composer-foot"><span>Enter to send · Shift + Enter for a new line · {activeRequests}/{MAX_ACTIVE_PER_STUDENT} active question{MAX_ACTIVE_PER_STUDENT === 1 ? "" : "s"}</span><button className="send-button" type="submit" disabled={!input.trim() || !selectedThreadId || activeRequests >= MAX_ACTIVE_PER_STUDENT}><Send size={17} /><span>Send</span></button></div></form><p className="composer-disclaimer">Modi can make mistakes. Check important information against your course materials and official guidance.</p></div>
      </section>

      {showOnboarding && <div className="modal-backdrop"><form className="onboarding-modal" onSubmit={completeOnboarding}><div className="modal-brand"><span className="brand-mark"><BookOpen size={17} /></span><span>modi<span className="brand-dot">.</span></span></div><span className="eyebrow">LET&apos;S SET UP YOUR STUDY SPACE</span><h2>First, tell Modi about your learning.</h2><p>We’ll use these details to set the right level and make your study space relevant.</p><label>Your name<input value={onboardingName} onChange={(e) => setOnboardingName(e.target.value)} required minLength={2} maxLength={120} /></label><label>Your study stage<select value={onboardingStage} onChange={(e) => setOnboardingStage(e.target.value as StudyStage)}>{stages.map((stage) => <option key={stage}>{stage}</option>)}</select></label><label>School, college or university <span className="optional-label">Optional</span><input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Institution name" maxLength={180} /></label><label>Your current goal <span className="optional-label">Optional</span><textarea value={targetGoal} onChange={(e) => setTargetGoal(e.target.value)} rows={2} placeholder="For example: build confidence in Higher Mathematics…" maxLength={500} /></label><button className="primary-button full-width" disabled={onboardingBusy}>{onboardingBusy ? "Saving your profile…" : "Create my study space"}<ArrowForwardIcon /></button><span className="modal-footnote">Your profile is private to your account.</span></form></div>}
    </main>
  );
}

function ArrowForwardIcon() { return <span aria-hidden="true">→</span>; }
