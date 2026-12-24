"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { getAppwriteAccount } from "@/lib/appwrite-client";
import { ArrowLeft, BookOpen, CheckCircle2, KeyRound, Mail } from "lucide-react";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recovery, setRecovery] = useState<{ userId: string; secret: string } | null>(null);
  const [sent, setSent] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const userId = params.get("userId");
    const secret = params.get("secret");
    // The URL fragment is external browser state; sync it once after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (userId && secret) setRecovery({ userId, secret });
  }, []);

  async function sendRecovery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await getAppwriteAccount().createRecovery({
        email: email.trim().toLowerCase(),
        url: window.location.origin + "/reset-password"
      });
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The recovery email could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!recovery) return;
    if (password.length < 8 || password !== confirmPassword) {
      setError(password !== confirmPassword ? "The passwords do not match." : "Use at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      await getAppwriteAccount().updateRecovery({
        userId: recovery.userId,
        secret: recovery.secret,
        password
      });
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The password could not be reset. Request a new link.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card auth-card-modern">
        <Link href="/login" className="brand-lockup"><span className="brand-mark"><BookOpen size={19} /></span><span>modi<span className="brand-dot">.</span></span></Link>
        <div className="auth-intro">
          <span className="eyebrow"><KeyRound size={14} /> ACCOUNT RECOVERY</span>
          <h1>{done ? "Password updated." : recovery ? "Choose a new password." : "Reset your password."}</h1>
          <p>{done ? "Your password has been changed. You can now sign in with your new password." : recovery ? "Choose a new password for your Modi account." : "Enter the email address associated with your account. We’ll send a secure recovery link if an account exists."}</p>
        </div>

        {done ? (
          <div className="auth-success"><CheckCircle2 size={22} /><Link href="/login">Return to sign in</Link></div>
        ) : recovery ? (
          <form className="auth-form" onSubmit={updatePassword}>
            <label>New password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="new-password" required /></label>
            <label>Confirm new password<input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} autoComplete="new-password" required /></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="primary-button full-width" type="submit" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={sendRecovery}>
            <label>Email address<div className="input-with-icon"><Mail size={17} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></div></label>
            {error && <p className="form-error" role="alert">{error}</p>}
            {sent && <p className="auth-success">If an account exists for that address, a recovery link has been sent.</p>}
            <button className="primary-button full-width" type="submit" disabled={busy}>{busy ? "Sending…" : "Send recovery link"}</button>
          </form>
        )}
        <Link href="/login" className="auth-back-link"><ArrowLeft size={15} /> Back to sign in</Link>
      </section>
      <footer className="auth-footer">Modi · Your Pathway to Excellence · by Modupath</footer>
    </main>
  );
}
