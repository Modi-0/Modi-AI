import Link from "next/link";
import { ArrowLeft, BookOpen, ShieldCheck } from "lucide-react";

export const metadata = {
  title: "Privacy notice | Modi",
  description: "How Modi by Modupath handles student account, learning and assessment data."
};

export default function PrivacyNoticePage() {
  return (
    <main className="modi-settings-shell">
      <header className="modi-settings-topbar">
        <Link href="/" className="modi-settings-brand"><span><BookOpen size={17} /></span>modi<span>.</span></Link>
        <Link href="/login" className="modi-settings-back"><ArrowLeft size={15} /> Back to Modi</Link>
      </header>
      <article className="modi-privacy-content">
        <span className="eyebrow"><ShieldCheck size={14} /> PRIVACY AND STUDENT SAFEGUARDING</span>
        <h1>Privacy notice</h1>
        <p className="modi-privacy-lead">Modi is a learning service created by Modupath for Scottish secondary pupils. This notice explains the information the current application needs to operate.</p>

        <section><h2>Information collected</h2>
          <p>Modi may store your account identifier and email address, display name, S1–S6 year group, chosen subjects and qualification levels, optional learning goal, study conversations, practice exam questions and answers, marking feedback, scores, progress summaries and relevant timestamps.</p>
        </section>
        <section><h2>Why it is used</h2>
          <p>The information is used to authenticate your account, maintain subject workspaces, personalise explanations to your selected subject and level, generate practice learning content, mark completed practice assessments, show progress and protect the service from misuse.</p>
        </section>
        <section><h2>Where information is processed</h2>
          <p>The configured Appwrite project uses the Frankfurt (EU) endpoint. The application is hosted through Vercel and uses Cloudflare services where configured.</p>
          <p>When you send a message, Modi may send your question and relevant recent conversation context to more than one AI provider at the same time so a provider can generate a response. Depending on Modupath&apos;s deployment configuration, these providers may include Google Gemini, Groq, Cerebras, Cloudflare Workers AI and OpenRouter. Each provider processes information under its own service terms and privacy arrangements. Modi cannot use its own account-deletion function to erase a provider&apos;s independent security or operational records.</p>
        </section>
        <section><h2>Keep personal information out of chat</h2>
          <p>Do not enter passwords, payment details, home addresses, private contact details or sensitive personal information into Modi chat. Use only the information needed for your learning question.</p>
        </section>
        <section><h2>Children and young people</h2>
          <p>Modi is designed for S1–S6 learners. The onboarding flow asks the pupil to confirm they are at least 13, or records a parent/guardian attestation for a pupil under 13. The current form records that attestation but does not independently verify the adult&apos;s identity. Modupath must put an appropriate verified parental-authorisation process in place before enabling accounts for under-13 pupils at public launch.</p>
          <p>Modupath should apply the Children&apos;s Code principles of best interests, age-appropriate transparency, data minimisation, high privacy by default and limiting unnecessary profiling or sharing.</p>
        </section>
        <section><h2>Your choices and rights</h2>
          <p>From Settings, you can update your name, year group, subjects and levels; download a JSON copy of Modi account and assessment records; or request permanent deletion of your Modi account and its stored records. These controls do not remove copies retained independently by third-party AI providers or infrastructure providers under their own policies.</p>
        </section>
        <section><h2>Retention and contact</h2>
          <p>Modi account data remains in the service until the account is deleted, subject to backups, security logs and provider retention rules. Modupath must publish a specific retention schedule, data-controller contact details, lawful-basis explanation, processor list and international-transfer safeguards before public launch.</p>
          <p>This is an application-facing plain-language notice, not a legal certification. Modupath should have the complete privacy framework reviewed before inviting pupils to use the live service.</p>
        </section>
        <p className="modi-privacy-version">Privacy notice version: modi-privacy-2026-12-24</p>
        <Link href="/settings" className="modi-privacy-settings-link">Open privacy controls in Settings →</Link>
      </article>
      <footer className="modi-settings-footer">Modi · Your Pathway to Excellence · by Modupath</footer>
    </main>
  );
}
