export const PATIENT_WARNING = "This looks like it contains patient names; the AI shouldn't see them. Remove them, or use made-up names?";
/** Conservative local pattern check; DEMO does not bypass it. No request text leaves the server here. */
export function hasPatientDetails(text: string): boolean {
  const identifiers = /\b(?:DOB|date of birth|member\s*(?:id|number|#)|MRN|diagnos(?:is|ed)|COPD|diabetes|ICD[- ]?10)\b/i;
  if (!identifiers.test(text)) return false;
  const company = /\b(?:Inc|LLC|Ltd|Corp|Corporation|Company|Health|Healthcare|Hospital|Clinic|Medical|Harmony)\b/i;
  return [...text.matchAll(/\b[A-Z][a-z]{1,30}[-']?[a-z]*\s+[A-Z][a-z]{1,30}[-']?[a-z]*\b/g)]
    .some(m => !company.test(m[0]));
}
