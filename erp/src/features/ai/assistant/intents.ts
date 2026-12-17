import type { AssistantIntent } from '../types';

/**
 * Rule-based question parsing for the mock assistant (English and Arabic, including common Gulf
 * phrasing). A backend LLM replaces this; the answer shape stays the same.
 */

/** Lower-case, no Arabic diacritics or tatweel, and the common letter variants folded (أ إ آ → ا, ة → ه, ى → ي). */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[؟?!.,،:;"'()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Words of a normalized text (Latin letters, digits, dashes and Arabic letters). */
const wordsOf = (text: string) =>
  normalize(text)
    .split(/[^a-z0-9\-ء-ي]+/)
    .filter(Boolean);

const has = (text: string, patterns: RegExp[]) => patterns.some((pattern) => pattern.test(text));

// Arabic patterns are written in normalized form (no hamza on alef, ه for ة).
const PAYMENTS = [
  /\b(payments?|invoices?|receivables?|unpaid|outstanding|collections?|collect(ed)?|owes?|owed|installments?|cash)\b/,
  /(دفع|فاتور|فواتير|مستحق|تحصيل|سداد|فلوس|اقساط|قسط|مديونيه|ذمم|كاش|نقديه)/
];
const TICKETS = [
  /\b(tickets?|maintenance|sla|breach(ed|es)?|complaints?|service calls?)\b/,
  /(تذكر|تذاكر|صيانه|بلاغ|شكوي|شكاوي|اعطال)/
];
const PROFIT = [
  /\b(profit(able|ability)?|margins?|budgets?|costs?|spend|spent|overrun)\b/,
  /(ربح|هامش|ميزاني|تكلف|تكاليف|مصروف|مصاريف|خسار)/
];
const SHORTAGE = [
  /\b(shortages?|short of|missing|materials?|stock|out of stock|supply|supplies)\b/,
  /(نقص|عجز|ناقص|مواد|خامات|مخزون|توريد)/
];
const PIPELINE = [
  /\b(pipeline|sales|deals?|opportunit(y|ies)|forecast|leads?)\b/,
  /(مبيعات|صفقات|صفقه|فرص|فرصه|بايبلاين)/
];
const DELAY = [
  /\b(delay(ed|s)?|late|behind|slipp(ed|ing)|stuck|overdue|why)\b/,
  /(متاخر|تاخر|تاخير|اتاخر|متعطل|لماذا)|(^|\s)(ليه|ليش)(\s|$)/
];
const STATUS = [
  /\b(status|progress|update|how is|how's|where are we|doing|state)\b/,
  /(حاله|نسبه|انجاز|تقدم|اخبار|عامل ايه|ماشي ازاي)|(^|\s)(وضع|كيف)(\s|$)/
];

/** "this project" from the page the question was asked on. */
const THIS_PROJECT = [/\b(this|current) project\b/, /(هذا المشروع|المشروع ده|المشروع دا|المشروع الحالي|هالمشروع)/];

const PROJECT_CODE = /\bprj-\d{4}-\d{3,}\b/i;

export interface ParsedQuestion {
  intent: AssistantIntent;
  /** Upper-case project code, when one was written. */
  projectCode?: string;
  /** The question refers to the project it was asked from. */
  thisProject: boolean;
  /** Normalized words, for matching client names. */
  words: string[];
}

/**
 * Picks one intent. Specific nouns win over generic words, so "which payments are late?" is about payments and
 * "why is the project late?" is about the delay.
 */
export function parseQuestion(question: string): ParsedQuestion {
  const text = normalize(question);
  const projectCode = question.match(PROJECT_CODE)?.[0].toUpperCase();
  const thisProject = has(text, THIS_PROJECT);
  const words = wordsOf(question);
  const delay = has(text, DELAY);
  let intent: AssistantIntent = 'unknown';
  if (has(text, PAYMENTS)) intent = 'overduePayments';
  else if (has(text, TICKETS)) intent = 'maintenanceTickets';
  else if (has(text, PROFIT)) intent = 'projectProfitability';
  else if (has(text, SHORTAGE) && !/\bwhy\b|لماذا|(^|\s)(ليه|ليش)(\s|$)/.test(text)) intent = 'materialShortage';
  else if (delay) intent = 'projectDelay';
  else if (has(text, PIPELINE)) intent = 'salesPipeline';
  else if (has(text, STATUS) || projectCode || thisProject) intent = 'projectStatus';
  return { intent, projectCode, thisProject, words };
}
