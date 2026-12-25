"use client";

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

    try {
      const account = getAppwriteAccount();
      const cleanEmail = email.trim().toLowerCase();

      if (mode === "signup") {
        await account.create({
          userId: ID.unique(),
          email: cleanEmail,
          password,
          name: name.trim()
        });
      }

      await account.createEmailPasswordSession({
        email: cleanEmail,
        password
      });

      router.replace("/dashboard");
    } catch (cause) {
      const rawMessage = cause instanceof Error ? cause.message.toLowerCase() : "";

      if (rawMessage.includes("user_already_exists") || rawMessage.includes("user already exists")) {
        setError("An account already uses this email address. Switch to Sign in.");
      } else if (rawMessage.includes("invalid_credentials") || rawMessage.includes("invalid credentials")) {
        setError("That email and password do not match. Check them and try again.");
      } else {
        setError(mode === "signup"
          ? "We couldn't create your account. Check your details and try again."
          : "We couldn't sign you in. Check your details and try again.");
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
    <main className="auth-v2-shell">
      <section className="auth-v2-card" aria-labelledby="auth-title">
        <header className="auth-v2-header">
          <Link href="/login" className="auth-v2-wordmark" aria-label="Modi sign in">
            modi<span>.</span>
          </Link>
          <p className="auth-v2-audience">STUDENT STUDY SPACE</p>
        </header>

        <div className="auth-v2-intro">
          <p className="auth-v2-kicker">{mode === "login" ? "WELCOME BACK" : "GET STARTED"}</p>
          <h1 id="auth-title">{mode === "login" ? "Sign in to Modi" : "Create your account"}</h1>
          <p>{mode === "login"
            ? "Pick up where you left off and get back to learning."
            : "Create an account to start your study space."}</p>
        </div>

        <button
          type="button"
          className="auth-v2-google"
          disabled={Boolean(oauthBusy) || busy}
          onClick={startGoogleSignIn}
        >
          <GoogleMark />
          <span>{oauthBusy ? "Opening Google…" : "Continue with Google"}</span>
        </button>

        <div className="auth-v2-divider"><span>or use your email</span></div>

        <form onSubmit={submit} className="auth-v2-form">
          {mode === "signup" && (
            <label>
              Full name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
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
            <span className="auth-v2-input">
              <Mail size={18} aria-hidden="true" />
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
              />
            </span>
          </label>

          <label>
            Password
            <span className="auth-v2-input">
              <LockKeyhole size={18} aria-hidden="true" />
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={mode === "signup" ? "At least 8 characters" : "Enter your password"}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
                minLength={8}
              />
              <button
                type="button"
                className="auth-v2-password-toggle"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </span>
          </label>

          {mode === "login" && (
            <div className="auth-v2-forgot">
              <Link href="/reset-password">Forgot password?</Link>
            </div>
          )}

          {(error || oauthFailed) && (
            <p className="auth-v2-error" role="alert">
              {error || "Google sign-in was not completed. Try again or use your email and password."}
            </p>
          )}

          <button className="auth-v2-submit" disabled={busy || Boolean(oauthBusy)} type="submit">
            <span>{busy ? "Please wait…" : mode === "login" ? "Sign in" : "Create account"}</span>
            <ArrowRight size={18} aria-hidden="true" />
          </button>
        </form>

        <p className="auth-v2-switch">
          {mode === "login" ? "New to Modi?" : "Already have an account?"}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "login" ? "signup" : "login");
              setError("");
            }}
          >
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>

        <p className="auth-v2-privacy">
          Your account is managed securely by Appwrite. Read the{" "}
          <Link href="/privacy">privacy information</Link>.
        </p>
      </section>

      <footer className="auth-v2-footer">Modi by Modupath · Made for learning in Scotland</footer>
    </main>
  );
}
