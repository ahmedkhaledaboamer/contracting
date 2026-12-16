export function initials(name: string): string {
  const parts = name
    .replace(/^(Dr\.|Eng\.|Mr\.|Mrs\.|د\.|م\.|أ\.)\s*/, '')
    .split(/\s+/)
    .filter(Boolean);
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`;
}
