"use client";

import { FormEvent, useMemo, useState } from "react";
import { BookOpen, Check, ChevronDown, GraduationCap, Plus, ShieldCheck, Sparkles, X } from "lucide-react";
import { authenticatedFetch } from "@/lib/client-api";
import { QUALIFICATION_LEVELS, SECONDARY_YEAR_GROUPS, SQA_SUBJECTS, type QualificationLevel, type SecondaryYearGroup, type SqaSubject } from "@/lib/sqa-subjects";

type SelectedSubject = { name: SqaSubject; qualification: QualificationLevel };

type Props = {
  initialName?: string;
  onComplete: () => Promise<void>;
};

const DEFAULT_LEVEL: QualificationLevel = "BGE";

export function OnboardingModal({ initialName = "", onComplete }: Props) {
  const [fullName, setFullName] = useState(initialName);
  const [yearGroup, setYearGroup] = useState<SecondaryYearGroup>("S4");
  const [targetGoal, setTargetGoal] = useState("");
  const [search, setSearch] = useState("");
  const [subjectToAdd, setSubjectToAdd] = useState("");
  const [newLevel, setNewLevel] = useState<QualificationLevel>(DEFAULT_LEVEL);
  const [subjects, setSubjects] = useState<SelectedSubject[]>([]);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [ageAttestation, setAgeAttestation] = useState<"13_or_older" | "under_13_guardian">("13_or_older");
  const [guardianAttestation, setGuardianAttestation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const availableSubjects = useMemo(() => SQA_SUBJECTS.filter((subject) =>
    !subjects.some((selected) => selected.name === subject)
    && subject.toLowerCase().includes(search.trim().toLowerCase())
  ), [search, subjects]);

  function addSubject() {
    if (!subjectToAdd) return;
    const subject = subjectToAdd as SqaSubject;
    if (!SQA_SUBJECTS.includes(subject) || subjects.some((item) => item.name === subject)) return;
    setSubjects((current) => [...current, { name: subject, qualification: newLevel }]);
    setSubjectToAdd("");
    setSearch("");
  }

  function updateLevel(name: SqaSubject, qualification: QualificationLevel) {
    setSubjects((current) => current.map((subject) => subject.name === name ? { ...subject, qualification } : subject));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (subjects.length === 0) {
      setError("Add at least one subject to create your study space.");
      return;
    }
    if (!privacyAccepted) {
      setError("Read the privacy information and confirm your consent before continuing.");
      return;
    }
    if (ageAttestation === "under_13_guardian" && !guardianAttestation) {
      setError("A parent or guardian must complete the consent confirmation for a pupil under 13.");
      return;
    }

    setBusy(true);
    try {
      const response = await authenticatedFetch("/api/student-settings", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          yearGroup,
          targetGoal,
          subjects,
          privacyAccepted,
          ageAttestation,
          guardianAttestation
        })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Your study profile could not be saved.");
      await onComplete();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your study profile could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modi-onboarding-backdrop" role="presentation">
      <section className="modi-onboarding-card" role="dialog" aria-modal="true" aria-labelledby="modi-onboarding-title">
        <div className="modi-onboarding-topline">
          <LinkBrand />
          <span className="modi-step-tag">STUDENT SETUP · 1 OF 1</span>
        </div>
        <div className="modi-onboarding-intro">
          <span className="modi-onboarding-icon"><Sparkles size={20} /></span>
          <p className="eyebrow">WELCOME TO MODI</p>
          <h1 id="modi-onboarding-title">Your study space starts here.</h1>
          <p>Welcome to Modi — Your Pathway to Excellence by Modupath. Let&apos;s set up your S1–S6 study profile so Modi can tailor everything to you.</p>
        </div>

        <form onSubmit={submit} className="modi-onboarding-form">
          <div className="modi-onboarding-grid">
            <label>Full name
              <input value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} maxLength={120} autoComplete="name" />
            </label>
            <label>Year group
              <span className="modi-select-wrap"><select value={yearGroup} onChange={(event) => setYearGroup(event.target.value as SecondaryYearGroup)}>
                {SECONDARY_YEAR_GROUPS.map((year) => <option key={year} value={year}>{year}</option>)}
              </select><ChevronDown size={15} /></span>
            </label>
          </div>

          <div className="modi-subject-picker">
            <div className="modi-section-heading">
              <span className="modi-section-icon"><GraduationCap size={17} /></span>
              <div><strong>Your subjects and levels</strong><small>Choose every subject you currently study, then set its level.</small></div>
            </div>
            <div className="modi-subject-add-row">
              <label className="modi-subject-search">Find a subject
                <input value={search} onChange={(event) => { setSearch(event.target.value); setSubjectToAdd(""); }} placeholder="Search the National Qualifications list…" />
              </label>
              <label>Level
                <span className="modi-select-wrap"><select value={newLevel} onChange={(event) => setNewLevel(event.target.value as QualificationLevel)}>
                  {QUALIFICATION_LEVELS.map((level) => <option key={level}>{level}</option>)}
                </select><ChevronDown size={15} /></span>
              </label>
            </div>
            <div className="modi-subject-add-control">
              <select aria-label="Choose a subject to add" value={subjectToAdd} onChange={(event) => setSubjectToAdd(event.target.value)}>
                <option value="">Select a subject</option>
                {availableSubjects.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
              </select>
              <button type="button" className="modi-outline-button" onClick={addSubject} disabled={!subjectToAdd}><Plus size={15} /> Add</button>
            </div>
            {subjects.length > 0 ? (
              <div className="modi-selected-subjects">
                {subjects.map((subject) => (
                  <div className="modi-selected-subject" key={subject.name}>
                    <span><Check size={14} />{subject.name}</span>
                    <select aria-label={subject.name + " level"} value={subject.qualification} onChange={(event) => updateLevel(subject.name, event.target.value as QualificationLevel)}>
                      {QUALIFICATION_LEVELS.map((level) => <option key={level}>{level}</option>)}
                    </select>
                    <button type="button" onClick={() => setSubjects((current) => current.filter((item) => item.name !== subject.name))} aria-label={"Remove " + subject.name}><X size={15} /></button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="modi-subject-empty">No subjects added yet. Start by selecting one above.</div>
            )}
          </div>

          <label className="modi-goal-field">What are you working towards? <span>Optional</span>
            <textarea value={targetGoal} onChange={(event) => setTargetGoal(event.target.value)} rows={2} maxLength={500} placeholder="For example, build confidence before your National 5 assessments." />
          </label>

          <div className="modi-privacy-panel">
            <div className="modi-section-heading"><span className="modi-section-icon"><ShieldCheck size={17} /></span><div><strong>Privacy and your learning data</strong><small>Read the <a href="/privacy" target="_blank" rel="noreferrer">Modi privacy notice</a> before continuing.</small></div></div>
            <p>Modi stores your profile, subjects, study conversations and practice assessment records in its Appwrite EU project. The text you send to Modi may also be processed by the AI providers configured by Modupath to generate a reply. Do not enter passwords or sensitive personal information in chat.</p>
            <label className="modi-consent-check">
              <input type="checkbox" checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} />
              <span>I have read the privacy notice and agree to the processing of my personal data for my Modi learning account.</span>
            </label>
            <label className="modi-age-select">Age confirmation
              <select value={ageAttestation} onChange={(event) => { setAgeAttestation(event.target.value as "13_or_older" | "under_13_guardian"); setGuardianAttestation(false); }}>
                <option value="13_or_older">I am 13 or older</option>
                <option value="under_13_guardian">I am under 13 — parent/guardian is completing consent</option>
              </select>
            </label>
            {ageAttestation === "under_13_guardian" && (
              <label className="modi-consent-check">
                <input type="checkbox" checked={guardianAttestation} onChange={(event) => setGuardianAttestation(event.target.checked)} />
                <span>I am the pupil&apos;s parent or guardian and I confirm that I have read the privacy notice and authorise this account setup.</span>
              </label>
            )}
          </div>

          {error && <p className="modi-form-error" role="alert">{error}</p>}
          <button className="modi-onboarding-submit" type="submit" disabled={busy || subjects.length === 0}>
            {busy ? "Creating your study space…" : "Create my study space"} <span>→</span>
          </button>
          <p className="modi-onboarding-footnote">Your subjects and levels can be changed at any time in Settings.</p>
        </form>
      </section>
    </div>
  );
}

function LinkBrand() {
  return <a href="/" className="modi-onboarding-brand"><span><BookOpen size={16} /></span>modi<span>.</span></a>;
}
