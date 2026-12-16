/** Kinds of project document, in the order the upload form lists them. */
export const PROJECT_DOCUMENT_TYPES = [
  'contract',
  'drawing',
  'shopDrawing',
  'submittal',
  'methodStatement',
  'testReport',
  'handover',
  'photo',
  'other'
] as const;

export type ProjectDocumentType = (typeof PROJECT_DOCUMENT_TYPES)[number];

/** Each stored file is at most 10 MB. Without a backend the file travels and is kept as a data URL. */
export const PROJECT_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Documents, drawings (including CAD), spreadsheets and photos. */
export const PROJECT_DOCUMENT_ACCEPT = 'application/pdf,image/*,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.zip';

export const isProjectDocumentType = (value: unknown): value is ProjectDocumentType =>
  PROJECT_DOCUMENT_TYPES.includes(value as ProjectDocumentType);

/** Revisions of one document share its title, compared without case or extra spaces. */
export const sameDocumentTitle = (a: string, b: string) =>
  a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
