/**
 * The facts the Privacy Policy and the Terms and Conditions quote. They live here so both
 * documents agree with each other, and so a change of operator, contact address or
 * governing law is one edit. `effectiveDate` must move whenever the text of either
 * document changes in a way that matters to a reader.
 */
export const LEGAL = {
  /** Who runs the service: the "we" of both documents. */
  operator: 'Jezz Lucena',
  /** Where privacy requests, legal notices and questions go. */
  contactEmail: 'support@a-rss.com',
  /** Completes "governed by the laws of …" and "the courts located in …". */
  jurisdiction: 'the State of California, United States',
  effectiveDate: 'December 3, 2026',
} as const;
