# Modi product compliance and readiness register
Version 0.1 · Internal engineering checklist · Not legal advice or a compliance certification.

## Product scope
Modi is a direct-to-learner educational AI service by Modupath, likely to be accessed by children and young people. It may process account details, profile information, chats, assessment attempts and topic-level learning analytics. Identify the real controller, legal entity, contact details and processing purposes before launch. Do not invent these details. Future school deployment needs a separate controller/processor assessment, school agreements, security review and procurement checks.

## UK GDPR and Data Protection Act 2018
Before production release:
- Document every purpose, data category, lawful basis under Article 6, retention period, recipients and transfers.
- Complete a DPIA for children's online-service data and educational performance profiling before processing. Record risks, mitigations, residual risk and sign-off.
- Publish a full privacy notice and an age-appropriate summary explaining AI providers, recipients, transfers, rights, retention and complaints.
- Implement access, correction, deletion, restriction and portability workflows where applicable. Verify all tables, files, provider records, logs and backups before confirming erasure.
- Establish retention periods for profile, chat, exams, learning evidence, logs and backups. No retention term is approved by this document.
- Keep API keys server-side. Minimise personal data sent to AI providers; never send passwords, session tokens or unnecessary identifiers. Review provider contracts, subprocessors, retention, model-training settings, locations and international transfer safeguards.
- Keep student records private by default with owner-level authorization on each request. No public student profiles, targeted advertising, sale of student data or manipulative engagement design.
- Complete threat modelling, access-control review, incident response and breach-handling procedures.

## Children and online services
Assess whether Modi is an information-society service likely to be accessed by children and therefore within scope of the ICO Children's Code. The Code has 15 standards. Complete a best-interests assessment, DPIA, age-appropriate design review, privacy-default review and child-friendly transparency assessment. Decide whether universal high-protection design or proportionate age assurance is appropriate. If relying on consent, establish age-of-digital-consent and parental authorisation requirements. Provide a safeguarding route; never block safety disclosures with the education-only chat boundary.

## AI and education
Identify Modi as AI and explain its limitations. Distinguish formative feedback from consequential decisions. Practice grades are indicative, not official qualification results. Maintain an audit trail of specification version, question set, rubric, provider, marks and date. Evaluate hallucination, bias, marking consistency, prompt injection and child-safety behaviour. Do not use practice grades for formal placement or qualification decisions.

## Qualifications Scotland and copyright
Use approved current subject/session specifications. Original Modi questions may be SQA-style but are not official. Qualifications Scotland content and past papers are copyright protected; obtain permission before commercial copying, adaptation, storage or redistribution. Maintain source metadata and use original Modupath-authored notes where full text cannot lawfully be reused.

## Accessibility and iPad
Target WCAG 2.2 AA: responsive tablet layouts, keyboard navigation, VoiceOver semantics, text resizing, readable contrast, visible focus and reduced motion. Provide PWA install metadata for direct iPad use. Do not claim a web app is a native App Store app.

## Release gate
Do not claim GDPR compliance, Children's Code conformity or legal certification until the responsible organisation has completed and signed off the DPIA, lawful-basis and role assessment, provider agreements, international-transfer review, retention schedule, user-rights workflows, published policies and appropriate legal/privacy review.
