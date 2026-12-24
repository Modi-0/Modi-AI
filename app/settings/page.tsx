"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { OAuthProvider } from "appwrite";
import { ArrowLeft, BookOpen, Check, Download, Link2, Plus, Save, ShieldCheck, Trash2, UserRound, X } from "lucide-react";
import { getAppwriteAccount } from "@/lib/appwrite-client";
import { authenticatedFetch } from "@/lib/client-api";
import { QUALIFICATION_LEVELS, SECONDARY_YEAR_GROUPS, SQA_SUBJECTS, type QualificationLevel, type SecondaryYearGroup, type SqaSubject } from "@/lib/sqa-subjects";

type Subject = { $id: string; name: SqaSubject; qualification: string };
type Profile = { $id: string; fullName: string; yearGroup?: SecondaryYearGroup; targetGoal?: string };
type SettingsData = { user: { name: string; email: string }; profile: Profile | null; subjects: Subject[] };

const APPLE_AUTH_ENABLED = process.env.NEXT_PUBLIC_ENABLE_APPLE_AUTH === "true";

function canonicalSubjectName(value: string): SqaSubject | null {
  return SQA_SUBJECTS.find((subject) => value === subject || value.endsWith(" " + subject)) ?? null;
}

function legacyQualification(name: string, stored: string): QualificationLevel {
  if (QUALIFICATION_LEVELS.includes(stored as QualificationLevel)) return stored as QualificationLevel;
  return QUALIFICATION_LEVELS.find((level) => name.startsWith(level + " ")) ?? "National 5";
}

export default function SettingsPage() {
  const router = useRouter();
  const [data, setData] = useState<SettingsData | null>(null);
  const [fullName, setFullName] = useState("");
  const [yearGroup, setYearGroup] = useState<SecondaryYearGroup>("S4");
  const [targetGoal, setTargetGoal] = useState("");
  const [subjects, setSubjects] = useState<Array<{ name: SqaSubject; qualification: QualificationLevel }>>([]);
  const [subjectToAdd, setSubjectToAdd] = useState("");
  const [newLevel, setNewLevel] = useState<QualificationLevel>("BGE");
  const [search, setSearch] = useState("");
  const [deleteText, setDeleteText] = useState("");
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const availableSubjects = useMemo(() => SQA_SUBJECTS.filter((subject) =>
    !subjects.some((selected) => selected.name === subject)
    && subject.toLowerCase().includes(search.trim().toLowerCase())
  ), [search, subjects]);

  const load = useCallback(async () => {
    const response = await authenticatedFetch("/api/student-settings");
    const result = await response.json() as SettingsData & { error?: string };
    if (!response.ok) throw new Error(result.error ?? "Your settings could not be loaded.");
    setData(result);
    setFullName(result.profile?.fullName ?? result.user.name ?? "");
    setYearGroup(result.profile?.yearGroup ?? "S4");
    setTargetGoal(result.profile?.targetGoal ?? "");
    setSubjects(result.subjects.map((subject) => {
      const name = canonicalSubjectName(subject.name);
      return name ? { name, qualification: legacyQualification(subject.name, subject.qualification) } : null;
    }).filter((subject): subject is { name: SqaSubject; qualification: QualificationLevel } => subject !== null));
  }, []);

  useEffect(() => {
    let active = true;
    void load().catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Your settings could not be loaded.");
    });
    return () => { active = false; };
  }, [load]);

  function addSubject() {
    if (!subjectToAdd) return;
    const name = subjectToAdd as SqaSubject;
    if (!SQA_SUBJECTS.includes(name) || subjects.some((subject) => subject.name === name)) return;
    setSubjects((current) => [...current, { name, qualification: newLevel }]);
    setSubjectToAdd("");
    setSearch("");
  }

  function setLevel(name: SqaSubject, qualification: QualificationLevel) {
    setSubjects((current) => current.map((subject) => subject.name === name ? { ...subject, qualification } : subject));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await authenticatedFetch("/api/student-settings", {
        method: "PATCH",
        body: JSON.stringify({ fullName, yearGroup, targetGoal, subjects })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Your changes could not be saved.");
      await load();
      setNotice("Your profile and subject workspaces have been updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your changes could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  async function exportData() {
    setExportBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch("/api/privacy/export");
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error ?? "Your data export could not be prepared.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "modi-personal-data.json";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setNotice("Your personal-data export has been downloaded.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your data export could not be prepared.");
    } finally {
      setExportBusy(false);
    }
  }

  async function deleteAccount() {
    if (deleteText !== "DELETE") return;
    setDeleteBusy(true);
    setError("");
    try {
      const response = await authenticatedFetch("/api/privacy/delete", {
        method: "DELETE",
        body: JSON.stringify({ confirmation: "DELETE" })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Account deletion could not be completed.");
      await getAppwriteAccount().deleteSession({ sessionId: "current" }).catch(() => undefined);
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Account deletion could not be completed.");
      setDeleteBusy(false);
    }
  }

  function linkProvider(provider: OAuthProvider, label: string) {
    setError("");
    const origin = window.location.origin;
    try {
      getAppwriteAccount().createOAuth2Session({
        provider,
        success: origin + "/settings?linked=" + encodeURIComponent(label),
        failure: origin + "/settings?link=failed"
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The provider could not be linked.");
    }
  }

  return (
    <main className="modi-settings-shell">
      <header className="modi-settings-topbar">
        <Link href="/dashboard" className="modi-settings-brand"><span><BookOpen size={17} /></span>modi<span>.</span></Link>
        <Link href="/dashboard" className="modi-settings-back"><ArrowLeft size={15} /> Study workspace</Link>
      </header>

      <div className="modi-settings-content">
        <div className="modi-settings-heading">
          <span className="eyebrow">YOUR ACCOUNT</span>
          <h1>Settings</h1>
          <p>Keep your learning profile and subject workspaces up to date.</p>
        </div>

        {error && <p className="modi-form-error" role="alert">{error}</p>}
        {notice && <p className="modi-form-success" role="status"><Check size={15} />{notice}</p>}

        <form onSubmit={save} className="modi-settings-form">
          <section className="modi-settings-panel">
            <div className="modi-settings-panel-title"><span><UserRound size={17} /></span><div><h2>Student profile</h2><p>{data?.user.email ?? "Loading your account…"}</p></div></div>
            <div className="modi-settings-grid">
              <label>Full name<input value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} maxLength={120} /></label>
              <label>Year group
                <select value={yearGroup} onChange={(event) => setYearGroup(event.target.value as SecondaryYearGroup)}>
                  {SECONDARY_YEAR_GROUPS.map((year) => <option key={year}>{year}</option>)}
                </select>
              </label>
            </div>
            <label>Learning goal <span>Optional</span><textarea rows={2} value={targetGoal} onChange={(event) => setTargetGoal(event.target.value)} maxLength={500} placeholder="What would you like to improve?" /></label>
          </section>

          <section className="modi-settings-panel">
            <div className="modi-settings-panel-title"><span><BookOpen size={17} /></span><div><h2>Subjects and levels</h2><p>Changes are applied to the matching subject workspace.</p></div></div>
            <div className="modi-subject-add-row">
              <label>Find a subject<input value={search} onChange={(event) => { setSearch(event.target.value); setSubjectToAdd(""); }} placeholder="Search National Qualifications subjects…" /></label>
              <label>Level<select value={newLevel} onChange={(event) => setNewLevel(event.target.value as QualificationLevel)}>{QUALIFICATION_LEVELS.map((level) => <option key={level}>{level}</option>)}</select></label>
            </div>
            <div className="modi-subject-add-control">
              <select aria-label="Choose a subject to add" value={subjectToAdd} onChange={(event) => setSubjectToAdd(event.target.value)}>
                <option value="">Select a subject to add</option>
                {availableSubjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
              </select>
              <button type="button" className="modi-outline-button" onClick={addSubject} disabled={!subjectToAdd}><Plus size={15} /> Add subject</button>
            </div>
            <div className="modi-selected-subjects">
              {subjects.map((subject) => (
                <div className="modi-selected-subject" key={subject.name}>
                  <span><Check size={14} />{subject.name}</span>
                  <select aria-label={subject.name + " level"} value={subject.qualification} onChange={(event) => setLevel(subject.name, event.target.value as QualificationLevel)}>
                    {QUALIFICATION_LEVELS.map((level) => <option key={level}>{level}</option>)}
                  </select>
                  <button type="button" onClick={() => setSubjects((current) => current.filter((item) => item.name !== subject.name))} aria-label={"Remove " + subject.name}><X size={15} /></button>
                </div>
              ))}
            </div>
            <p className="modi-settings-hint">Removing a subject also removes its chat workspace and messages. Saved assessment records are retained in your account export until you delete your account.</p>
          </section>

          <button type="submit" className="modi-onboarding-submit" disabled={busy || !data || subjects.length === 0}>
            {busy ? "Saving changes…" : "Save settings"} <Save size={16} />
          </button>
        </form>

        <section className="modi-settings-panel">
          <div className="modi-settings-panel-title"><span><Link2 size={17} /></span><div><h2>Connected sign-in methods</h2><p>Link providers while you are signed in to preserve this exact Modi account and its study history.</p></div></div>
          <div className="modi-link-buttons">
            <button type="button" className="modi-outline-button" onClick={() => linkProvider(OAuthProvider.Google, "google")}><span className="provider-google-dot">G</span> Link Google</button>
            <button type="button" className="modi-outline-button" onClick={() => linkProvider(OAuthProvider.Microsoft, "microsoft")}><span className="provider-microsoft-dot" /> Link Microsoft / school account</button>
            {APPLE_AUTH_ENABLED && <button type="button" className="modi-outline-button" onClick={() => linkProvider(OAuthProvider.Apple, "apple")}>Link Apple</button>}
          </div>
          <p className="modi-settings-hint">Appwrite may auto-match verified provider email addresses. Microsoft reports its account principal name as unverified, so link it from this signed-in Settings page rather than trying to merge accounts by email.</p>
        </section>

        <section className="modi-settings-panel">
          <div className="modi-settings-panel-title"><span><ShieldCheck size={17} /></span><div><h2>Privacy controls</h2><p>Exercise your data access and erasure rights.</p></div></div>
          <div className="modi-privacy-action">
            <div><strong>Download your data</strong><p>Get a JSON export of your profile, subjects, conversations, practice papers, answers, marking reports and progress records.</p></div>
            <button type="button" className="modi-outline-button" onClick={exportData} disabled={exportBusy}><Download size={15} />{exportBusy ? "Preparing…" : "Download JSON"}</button>
          </div>
          <div className="modi-danger-zone">
            <div><strong>Delete your Modi account</strong><p>This permanently removes your Modi profile, study workspaces, conversations, assessment records and Appwrite account. This cannot be undone.</p></div>
            <label>Type DELETE to confirm<input value={deleteText} onChange={(event) => setDeleteText(event.target.value)} autoComplete="off" /></label>
            <button type="button" className="modi-danger-button" onClick={deleteAccount} disabled={deleteText !== "DELETE" || deleteBusy}><Trash2 size={15} />{deleteBusy ? "Deleting account…" : "Permanently delete account"}</button>
          </div>
        </section>

        <p className="modi-settings-footer">Modi · Your Pathway to Excellence · by Modupath</p>
      </div>
    </main>
  );
}
