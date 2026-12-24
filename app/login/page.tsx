"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ID, OAuthProvider } from "appwrite";
import { getAppwriteAccount } from "@/lib/appwrite-client";
import { ArrowRight, BookOpen, Eye, EyeOff, LockKeyhole, Mail, Sparkles, ShieldCheck } from "lucide-react";

const APPLE_AUTH_ENABLED = process.env.NEXT_PUBLIC_ENABLE_APPLE_AUTH === "true";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const account = getAppwriteAccount();
      if (mode === "signup") {
        await account.create({
          userId: ID.unique(),
          email: email.trim().toLowerCase(),
          password,
          name: name.trim()
        });
      }
      await account.createEmailPasswordSession({
        email: email.trim().toLowerCase(),
        password
      });
      router.replace("/dashboard");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Authentication failed. Please try again.";
      setError(message.includes("user_already_exists")
        ? "An account already exists for this email. Switch to Sign in."
        : message);
    } finally {
      setBusy(false);
    }
  }

  function startOAuth(provider: OAuthProvider, label: string) {
    setError("");
    setOauthBusy(label);
    const origin = window.location.origin;
    try {
      getAppwriteAccount().createOAuth2Session({
        provider,
        success: origin + "/dashboard",
        failure: origin + "/login?auth=failed"
      });
    } catch (cause) {
      setOauthBusy("");
      setError(cause instanceof Error ? cause.message : "The sign-in provider could not be opened.");
    }
  }

  const oauthFailed = typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("auth") === "failed";

  return (
    <main className="auth-shell">
      <div className="auth-card auth-card-modern">
        <Link href="/" className="brand-lockup">
          <span className="brand-mark"><BookOpen size={19} /></span>
          <span>modi<span className="brand-dot">.</span></span>
        </Link>

        <div className="auth-intro">
          <span className="eyebrow"><Sparkles size={14} /> YOUR PATHWAY TO EXCELLENCE</span>
          <h1>{mode === "signup" ? "Start your learning journey." : "Welcome back."}</h1>
          <p>{mode === "signup"
            ? "Create your free Modi account and build a study space around your Scottish qualifications."
            : "Sign in to return to your subjects, study threads and exam history."}</p>
        </div>

        <div className="auth-provider-grid">
          <button type="button" className="auth-provider-button" disabled={Boolean(oauthBusy) || busy}
            onClick={() => startOAuth(OAuthProvider.Google, "Google")}>
            <span className="provider-monogram provider-google">G</span>
            <span>Continue with Google</span>
            {oauthBusy === "Google" && <span className="provider-spinner" />}
          </button>
          <button type="button" className="auth-provider-button" disabled={Boolean(oauthBusy) || busy}
            onClick={() => startOAuth(OAuthProvider.Microsoft, "Microsoft")}>
            <span className="provider-monogram provider-microsoft"><i /><i /><i /><i /></span>
            <span>Continue with Microsoft / eligible school account</span>
            {oauthBusy === "Microsoft" && <span className="provider-spinner" />}
          </button>
          {APPLE_AUTH_ENABLED && (
            <button type="button" className="auth-provider-button" disabled={Boolean(oauthBusy) || busy}
              onClick={() => startOAuth(OAuthProvider.Apple, "Apple")}>
              <span className="provider-monogram provider-apple">●</span>
              <span>Continue with Apple</span>
              {oauthBusy === "Apple" && <span className="provider-spinner" />}
            </button>
          )}
        </div>

        <div className="auth-divider"><span>or use your email</span></div>

        <form onSubmit={submit} className="auth-form">
          {mode === "signup" && (
            <label>Full name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name"
                autoComplete="name" required minLength={2} maxLength={120} />
            </label>
          )}
          <label>Email address
            <div className="input-with-icon"><Mail size={17} />
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com" autoComplete="email" required />
            </div>
          </label>
          <label>Password
            <div className="input-with-icon"><LockKeyhole size={17} />
              <input type={showPassword ? "text" : "password"} value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required minLength={8} />
              <button type="button" className="icon-button" aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((value) => !value)}>
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </label>
          {mode === "login" && <p className="auth-recovery-link"><Link href="/reset-password">Forgot your password?</Link></p>}
          {(error || oauthFailed) && <p className="form-error" role="alert">
            {error || "Microsoft or school sign-in could not be completed. For an existing email account, sign in with email first, then link Microsoft in Settings."}
          </p>}
          <button className="primary-button full-width" disabled={busy || Boolean(oauthBusy)} type="submit">
            {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
            <ArrowRight size={17} />
          </button>
        </form>

        <p className="auth-switch">
          {mode === "signup" ? "Already have an account?" : "New to Modi?"}
          <button type="button" onClick={() => { setMode(mode === "signup" ? "login" : "signup"); setError(""); }}>
            {mode === "signup" ? "Sign in" : "Create an account"}
          </button>
        </p>

        <p className="auth-note"><ShieldCheck size={14} />
          <span>School Microsoft accounts can sign in when the school identity provider is configured for Microsoft Entra ID. Some Glow aliases are Google identities rather than Microsoft sign-in addresses. See Settings to link a provider to an existing account.</span>
        </p>
        <p className="auth-note">Your account is secured by Appwrite. New accounts complete a short study and privacy setup before entering Modi.</p>
      </div>
      <footer className="auth-footer">Modi · Your Pathway to Excellence · by Modupath</footer>
    </main>
  );
}
