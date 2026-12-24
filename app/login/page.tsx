"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ID } from "appwrite";
import { getAppwriteAccount } from "@/lib/appwrite-client";
import { ArrowRight, BookOpen, Eye, EyeOff, LockKeyhole, Mail, Sparkles } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const account = getAppwriteAccount();
      if (mode === "signup") {
        await account.create({ userId: ID.unique(), email: email.trim(), password, name: name.trim() });
      }
      await account.createEmailPasswordSession({ email: email.trim(), password });
      router.replace("/dashboard");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Authentication failed. Please try again.";
      setError(message.includes("user_already_exists") ? "An account already exists for this email. Sign in instead." : message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Link href="/" className="brand-lockup"><span className="brand-mark"><BookOpen size={19} /></span><span>modi<span className="brand-dot">.</span></span></Link>
        <div className="auth-intro">
          <span className="eyebrow"><Sparkles size={14} /> YOUR PATHWAY TO EXCELLENCE</span>
          <h1>{mode === "signup" ? "Start your learning journey." : "Welcome back."}</h1>
          <p>{mode === "signup" ? "Create your free Modi account and build a study space around your Scottish qualification." : "Sign in to return to your subjects, study threads and revision."}</p>
        </div>
        <form onSubmit={submit} className="auth-form">
          {mode === "signup" && <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" autoComplete="name" required minLength={2} maxLength={120} /></label>}
          <label>Email address<div className="input-with-icon"><Mail size={17} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required /></div></label>
          <label>Password<div className="input-with-icon"><LockKeyhole size={17} /><input type={showPassword ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={8} /><button type="button" className="icon-button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button full-width" disabled={busy} type="submit">{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}<ArrowRight size={17} /></button>
        </form>
        <p className="auth-switch">{mode === "signup" ? "Already have an account?" : "New to Modi?"} <button type="button" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); }}>{mode === "signup" ? "Sign in" : "Create an account"}</button></p>
        <p className="auth-note">School emails, including <strong>.glow.scot</strong> and <strong>.ac.uk</strong>, can be used like any other email address. Your account is managed securely by Appwrite.</p>
      </div>
      <footer className="auth-footer">Modi · Scottish-first learning technology</footer>
    </main>
  );
}
