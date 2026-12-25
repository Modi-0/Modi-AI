"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import ReactMarkdown from "react-markdown";
import {
  BookOpen, GraduationCap, Menu, MessageSquare, Send, Settings,
  Sparkles, SquarePen, X
} from "lucide-react";

type DemoMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

const subjects = [
  { name: "Biology", qualification: "National 5" },
  { name: "Chemistry", qualification: "National 5" },
  { name: "Mathematics", qualification: "National 5" },
  { name: "Computing Science", qualification: "National 5" },
];

const quickPrompts = [
  "Explain this step by step",
  "Give me an SQA-style question",
  "Check my answer",
  "Build a revision plan",
];

const sampleMessages: DemoMessage[] = [
  {
    id: "sample-user",
    role: "user",
    content: "Why is osmosis important in plant cells?",
  },
  {
    id: "sample-modi",
    role: "assistant",
    content: "Osmosis is the net movement of water molecules through a selectively permeable membrane from a region of higher water concentration to a region of lower water concentration.\n\nIn plant cells, water entering by osmosis helps the cell become turgid. The cell contents push against the cell wall, helping the plant stay firm and supported.",
  },
];

export default function ModiDemo() {
  const [activeSubject, setActiveSubject] = useState("Biology");
  const [messages, setMessages] = useState<DemoMessage[]>(sampleMessages);
  const [input, setInput] = useState("");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  function startNewThread() {
    setMessages([]);
    setMobileSidebarOpen(false);
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content) return;
    const messageId = crypto.randomUUID();
    setMessages((current) => [
      ...current,
      { id: "demo-user-" + messageId, role: "user", content },
      {
        id: "demo-reply-" + messageId,
        role: "assistant",
        content: "This is the no-login interface preview. Your message is displayed locally only; it has not been sent to Modi's AI and has not been saved. Use the sign-in page to test live responses once your account is working.",
      },
    ]);
    setInput("");
  }

  return (
    <main className="dashboard-shell modi-demo-light">
      {mobileSidebarOpen && (
        <button
          className="sidebar-scrim"
          aria-label="Close sidebar"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <aside className={`study-sidebar ${mobileSidebarOpen ? "sidebar-open" : ""}`}>
        <div className="sidebar-head">
          <Link href="/demo" className="brand-lockup" aria-label="Modi demo">
            <Image src="/modi-icon.svg" width={32} height={32} alt="" priority />
            <span>modi<span className="brand-dot">.</span></span>
          </Link>
          <button className="icon-button mobile-close" onClick={() => setMobileSidebarOpen(false)} aria-label="Close sidebar">
            <X size={18} />
          </button>
        </div>

        <button className="sidebar-new" onClick={startNewThread}>
          <SquarePen size={16} /> New study thread <span>DEMO</span>
        </button>

        <div className="sidebar-section-head">
          <span>SUBJECTS</span>
          <span>PREVIEW</span>
        </div>

        <nav className="subject-list" aria-label="Demo subjects">
          {subjects.map((subject) => (
            <div className="subject-group" key={subject.name}>
              <button
                className={`subject-item ${activeSubject === subject.name ? "subject-active" : ""}`}
                onClick={() => {
                  setActiveSubject(subject.name);
                  setMessages([]);
                  setMobileSidebarOpen(false);
                }}
              >
                <span className="subject-icon"><GraduationCap size={16} /></span>
                <span>{subject.name}</span>
                <span className="subject-count">1</span>
              </button>
              {activeSubject === subject.name && (
                <div className="thread-list">
                  <button className="thread-item thread-active" onClick={startNewThread}>
                    <MessageSquare size={13} />
                    <span>Getting started</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-promo">
            <div className="promo-icon"><Sparkles size={16} /></div>
            <strong>Preview workspace</strong>
            <span>Try the interface without creating an account.</span>
          </div>
          <div className="user-row">
            <div className="avatar">G</div>
            <div className="user-detail">
              <strong>Guest preview</strong>
              <span>Demo only · not signed in</span>
            </div>
            <Link href="/login" className="icon-button" aria-label="Sign in" title="Sign in">
              <Settings size={16} />
            </Link>
          </div>
        </div>
      </aside>

      <section className="chat-workspace">
        <header className="workspace-header">
          <div className="workspace-heading">
            <button className="icon-button mobile-menu" aria-label="Open sidebar" onClick={() => setMobileSidebarOpen(true)}>
              <Menu size={19} />
            </button>
            <div>
              <span className="workspace-kicker">DEMO STUDY WORKSPACE</span>
              <h1>{activeSubject}</h1>
            </div>
          </div>
          <div className="header-actions">
            <span className="availability-dot" />
            <span className="availability-label">Interface preview</span>
            <Link href="/login" className="primary-button">Sign in</Link>
          </div>
        </header>

        <div className="notice-banner" role="status">
          <span>DEMO ONLY — messages stay in this browser. No AI request or account data is used.</span>
        </div>

        <div className="chat-scroll">
          <div className="chat-content">
            {messages.length === 0 ? (
              <div className="welcome-panel">
                <div className="welcome-orb"><Sparkles size={25} /></div>
                <p className="eyebrow">YOUR PATHWAY TO EXCELLENCE</p>
                <h2>What are we working on today?</h2>
                <p className="welcome-copy">
                  Explore the Modi study workspace. This preview demonstrates the interface only; it does not send questions to the AI service.
                </p>
                <div className="welcome-tags">
                  <span><GraduationCap size={14} /> {subjects.find((item) => item.name === activeSubject)?.qualification}</span>
                  <span><BookOpen size={14} /> Scottish-first study support</span>
                </div>
              </div>
            ) : (
              <div className="message-list">
                {messages.map((message) => (
                  <article key={message.id} className={`message-row ${message.role === "user" ? "message-user" : "message-assistant"}`}>
                    <div className={`message-avatar ${message.role === "assistant" ? "modi-avatar" : "student-avatar"}`}>
                      {message.role === "assistant" ? <Sparkles size={15} /> : "G"}
                    </div>
                    <div className="message-main">
                      <div className="message-meta">
                        <strong>{message.role === "assistant" ? "Modi · sample" : "Guest preview"}</strong>
                      </div>
                      <div className="markdown-body">
                        <ReactMarkdown>{message.content}</ReactMarkdown>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="composer-wrap">
          <div className="coach-head">
            <span><Sparkles size={14} /> SCOTTISH EXAM COACH</span>
            <span className="coach-sub">Preview actions</span>
          </div>
          <div className="quick-actions">
            {quickPrompts.map((prompt) => (
              <button key={prompt} type="button" onClick={() => setInput(prompt)}>{prompt}</button>
            ))}
          </div>
          <form className="composer" onSubmit={sendMessage}>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Type a message to test the interface…"
              rows={2}
              maxLength={4000}
            />
            <div className="composer-foot">
              <span>Local preview only · messages are not saved</span>
              <button className="send-button" type="submit" disabled={!input.trim()}>
                <Send size={17} /><span>Send</span>
              </button>
            </div>
          </form>
          <p className="composer-disclaimer">
            This demo does not contact Modi&apos;s AI service. <Link href="/login">Sign in for live chat.</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
