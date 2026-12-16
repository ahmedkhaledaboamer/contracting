/** Submittal drawings and documents: PDF, images, or CAD drawings (DWG / DXF), up to 10 MB each. */
export const SUBMITTAL_FILE_MAX_BYTES = 10 * 1024 * 1024;

export const SUBMITTAL_FILE_ACCEPT = 'application/pdf,image/*,.dwg,.dxf';

/** Browsers often give CAD files no type, so the extension decides for them. */
export const isAllowedSubmittalFile = (name: string, type: string) =>
  type === 'application/pdf' || type.startsWith('image/') || /\.(dwg|dxf)$/i.test(name.trim());
