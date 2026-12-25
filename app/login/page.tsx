"use client";

import Image from "next/image";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { OAuthProvider, ID } from "appwrite";
import { getAppwriteAccount } from "@/lib/appwrite-client";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";

function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 48 48" width="20" height="20">
      <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2l6.6 5.1c3.9-3.6 6.1-8.8 6.1-15Z" />
      <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4l-6.8 5.2A20 20 0 0 0 24 44Z" />
      <path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2l-6.8-5.2a20 20 0 0 0 0 17.6l6.8-5.2Z" />
      <path fill="#EA4335" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.1 29.5 4 24 4A20 20 0 0 0 5.8 15.2l6.8 5.2c1.6-4.8 6.1-8.3 11.4-8.3Z" />
    </svg>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    const account = getAppwriteAccount();
    const cleanEmail = email.trim().toLowerCase();
    let accountCreated = false;

    try {
      if (mode === "signup") {
        try {
          await account.create({
            userId: ID.unique(),
            email: cleanEmail,
            password,
            name: name.trim()
          });
          accountCreated = true;
        } catch (cause) {
          const details = cause && typeof cause === "object"
            ? cause as { type?: unknown; code?: unknown; message?: unknown }
            : {};
          const type = typeof details.type === "string" ? details.type.toLowerCase() : "";
          const message = cause instanceof Error ? cause.message.toLowerCase() : "";

          if (type.includes("already_exists") || message.includes("user_already_exists")) {
            setMode("login");
            setError("An account already exists for this email. You are now on Sign in. Use Forgot password if you cannot remember its password.");
          } else if (type.includes("pwned") || type.includes("personal_data") || message.includes("pwned")) {
            setError("Choose a new, unique password that has not been used on another account.");
          } else if (type.includes("password")) {
            setError("Appwrite rejected this password. Use a new password with at least 8 characters.");
          } else {
            const code = typeof details.code === "number" ? details.code : null;
            const detail = type || (code ? "HTTP " + code : "unknown error");
            setError("Account creation could not be completed (Appwrite: " + detail + "). If you have already tried registering this email, switch to Sign in before trying again.");
          }
          return;
        }
      }

      try {
        await account.createEmailPasswordSession({
          email: cleanEmail,
          password
        });
        router.replace("/dashboard");
      } catch (cause) {
        const details = cause && typeof cause === "object"
          ? cause as { type?: unknown; code?: unknown }
          : {};
        const type = typeof details.type === "string" ? details.type.toLowerCase() : "";
        const code = typeof details.code === "number" ? details.code : null;

        if (accountCreated) {
          setMode("login");
          setError("Your account was created, but automatic sign-in did not finish. You are now on Sign in. Try the same email, and use Forgot password if the password is not accepted.");
        } else if (type.includes("invalid_credentials") || type.includes("user_invalid_credentials") || type.includes("user_not_found")) {
          setError("The email or password is not correct. Check both, or use Forgot password to reset the password.");
        } else if (type.includes("pwned") || type.includes("personal_data")) {
          setError("This password was flagged by the security check. Reset it to a new, unique password before signing in.");
        } else {
          const detail = type || (code ? "HTTP " + code : "unknown error");
          setError("Sign-in could not be completed (Appwrite: " + detail + "). Check your details or use Forgot password.");
        }
      }
    } finally {
      setBusy(false);
    }
  }

  function startGoogleSignIn() {
    setError("");
    setOauthBusy(true);

    try {
      const origin = window.location.origin;
      getAppwriteAccount().createOAuth2Session({
        provider: OAuthProvider.Google,
        success: origin + "/dashboard",
        failure: origin + "/login?auth=failed"
      });
    } catch {
      setOauthBusy(false);
      setError("Google sign-in could not start. Check the registered Appwrite web platform for this address.");
    }
  }

  const oauthFailed = typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("auth") === "failed";

  return (
    <main className="auth-v3-shell">
      <div className="auth-v3-frame">
        <aside className="auth-v3-visual">
          <Link href="/login" className="auth-v3-brand" aria-label="Modi">
            <Image src="/modi-icon.svg" width={46} height={46} alt="" priority />
            <span>modi<span className="auth-v3-brand-dot">.</span></span>
          </Link>

          <div className="auth-v3-story">
            <span className="auth-v3-eyebrow">A STUDY SPACE FOR YOU</span>
            <h2>Make room for <span>your next big idea.</span></h2>
            <p>Ask questions, get unstuck and build confidence in the subjects you are learning.</p>
          </div>

          <div className="auth-v3-subjects" aria-label="Subjects">
            <span>Mathematics</span>
            <span>Sciences</span>
            <span>English</span>
            <span>Computing</span>
          </div>

          <div className="auth-v3-student-note" aria-hidden="true">
            <span className="auth-v3-note-spark">✦</span>
            <div>
              <strong>One step at a time.</strong>
              <small>Your learning. Your progress.</small>
            </div>
          </div>
          <span className="auth-v3-decoration auth-v3-decoration-one" aria-hidden="true" />
          <span className="auth-v3-decoration auth-v3-decoration-two" aria-hidden="true" />
        </aside>

        <section className="auth-v3-panel" aria-labelledby="auth-title">
          <header className="auth-v3-mobile-brand">
            <Image src="/modi-icon.svg" width={39} height={39} alt="" priority />
            <span>modi<span>.</span></span>
          </header>

          <div className="auth-v3-intro">
            <p className="auth-v3-kicker">{mode === "signup" ? "LET'S GET STARTED" : "GOOD TO HAVE YOU BACK"}</p>
            <h1 id="auth-title">{mode === "signup" ? "Create your account" : "Sign in to Modi"}</h1>
            <p>{mode === "signup"
              ? "Set up your study space. It only takes a moment."
              : "Sign in and pick up where you left off."}</p>
          </div>

          <button
            type="button"
            className="auth-v3-google"
            disabled={Boolean(oauthBusy) || busy}
            onClick={startGoogleSignIn}
          >
            <GoogleMark />
            <span>{oauthBusy ? "Opening Google…" : "Continue with Google"}</span>
          </button>

          <div className="auth-v3-divider"><span>or use your email</span></div>

          <form onSubmit={submit} className="auth-v3-form">
            {mode === "signup" && (
              <label>
                Full name
                <input
                  value={name}
                  onChange={(event) => { setName(event.target.value); setError(""); }}
                  placeholder="Your name"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={120}
                />
              </label>
            )}

            <label>
              Email address
              <span className="auth-v3-input">
                <Mail size={18} aria-hidden="true" />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => { setEmail(event.target.value); setError(""); }}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </span>
            </label>

            <label>
              Password
              <span className="auth-v3-input">
                <LockKeyhole size={18} aria-hidden="true" />
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => { setPassword(event.target.value); setError(""); }}
                  placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  className="auth-v3-password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>

            {mode === "login" && (
              <div className="auth-v3-forgot">
                <Link href="/reset-password">Forgot password?</Link>
              </div>
            )}

            {(error || oauthFailed) && (
              <p className="auth-v3-error" role="alert">
                {error || "Google sign-in was not completed. Try again or use your email and password."}
              </p>
            )}

            <button className="auth-v3-submit" disabled={busy || Boolean(oauthBusy)} type="submit">
              <span>{busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}</span>
              <ArrowRight size={18} aria-hidden="true" />
            </button>
          </form>

          <p className="auth-v3-switch">
            {mode === "signup" ? "Already have an account?" : "New to Modi?"}
            <button
              type="button"
              onClick={() => {
                setMode(mode === "signup" ? "login" : "signup");
                setError("");
              }}
            >
              {mode === "signup" ? "Sign in" : "Create an account"}
            </button>
          </p>

          <p className="auth-v3-privacy">
            Your account is managed by Appwrite. Read the{" "}
            <Link href="/privacy">privacy information</Link>.
          </p>
        </section>
      </div>

      <footer className="auth-v3-footer">Modi by Modupath <span>·</span> Made for learning in Scotland</footer>
    </main>
  );
}
