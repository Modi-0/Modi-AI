/**
 * National Qualification subject catalogue used by Modi's student profile picker.
 * Source: Qualifications Scotland / historic SQA A–Z of National Qualification subjects:
 * https://www.sqa.org.uk/sqa/45625.html
 *
 * The catalogue is a subject-name directory, not a guarantee that every level is
 * offered for every subject in every school or examination session.
 */
export const SQA_SUBJECTS = [
  "Accounting",
  "Administration and IT",
  "Applications of Mathematics",
  "Art and Design",
  "Art and Design (Design)",
  "Art and Design (Expressive)",
  "Biology",
  "British Sign Language",
  "Business",
  "Business Management",
  "Business in Practice",
  "Cantonese",
  "Care",
  "Chemistry",
  "Childcare and Development",
  "Classical Studies",
  "Computing Science",
  "Creative Arts",
  "Dance",
  "Design and Manufacture",
  "Design and Technology",
  "Drama",
  "Economics",
  "Electronics",
  "Engineering Science",
  "English",
  "English and Communication",
  "Environmental Science",
  "ESOL",
  "Fashion and Textile Technology",
  "Food, Health and Wellbeing",
  "French",
  "Gaelic (Learners)",
  "Geography",
  "German",
  "Gàidhlig",
  "Graphic Communication",
  "Health and Food Technology",
  "History",
  "Human Biology",
  "Information and Communications Technology",
  "Italian",
  "Latin",
  "Lifeskills Mathematics",
  "Literacy and Numeracy",
  "Mandarin",
  "Mathematics",
  "Mathematics of Mechanics",
  "Media",
  "Modern Languages",
  "Modern Studies",
  "Music",
  "Music Technology",
  "People and Society",
  "Performance Arts",
  "Philosophy",
  "Photography",
  "Physical Education",
  "Physics",
  "Politics",
  "Practical Cake Craft",
  "Practical Cookery",
  "Practical Craft Skills",
  "Practical Metalworking",
  "Practical Woodworking",
  "Psychology",
  "Religious, Moral and Philosophical Studies",
  "Science",
  "Science in the Environment",
  "Scottish Baccalaureates",
  "Sociology",
  "Spanish",
  "Statistics",
  "Statistics Award (SCQF level 6)",
  "Urdu",
  "Work Placement"
] as const;

export type SqaSubject = (typeof SQA_SUBJECTS)[number];

export const QUALIFICATION_LEVELS = [
  "BGE",
  "National 4",
  "National 5",
  "Higher",
  "Advanced Higher"
] as const;

export type QualificationLevel = (typeof QUALIFICATION_LEVELS)[number];

export const SECONDARY_YEAR_GROUPS = ["S1", "S2", "S3", "S4", "S5", "S6"] as const;
export type SecondaryYearGroup = (typeof SECONDARY_YEAR_GROUPS)[number];

export function isSqaSubject(value: unknown): value is SqaSubject {
  return typeof value === "string" && (SQA_SUBJECTS as readonly string[]).includes(value);
}

export function isQualificationLevel(value: unknown): value is QualificationLevel {
  return typeof value === "string" && (QUALIFICATION_LEVELS as readonly string[]).includes(value);
}
