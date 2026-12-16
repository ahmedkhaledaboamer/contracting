/** Site survey photos and documents: images or PDF, up to 5 MB each. */
export const SURVEY_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;

export const isAllowedSurveyFile = (type: string) => type.startsWith('image/') || type === 'application/pdf';
