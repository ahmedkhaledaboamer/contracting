export type DrilldownFilter = string | number | boolean | undefined;

export function buildDrilldownHref(route: string, filters: Record<string, DrilldownFilter> = {}): string {
  const [path, existing = ''] = route.split('?');
  const query = new URLSearchParams(existing);
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== '') query.set(key, String(value));
  });
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}
