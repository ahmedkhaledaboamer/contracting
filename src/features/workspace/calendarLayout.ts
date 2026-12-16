export interface TimedEventInput {
  id: string;
  start: Date;
  end: Date;
}

export interface TimedEventLayout extends TimedEventInput {
  column: number;
  columnCount: number;
  startMinute: number;
  durationMinutes: number;
}

interface WorkingLayout extends TimedEventLayout {
  cluster: number;
}

/** Places overlapping events in the same cluster into equal side-by-side columns. */
export function layoutTimedEvents(events: TimedEventInput[]): TimedEventLayout[] {
  const sorted = [...events].sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
  const result: WorkingLayout[] = [];
  let cluster = -1;
  let clusterEnd = -Infinity;
  let columnEnds: number[] = [];

  for (const event of sorted) {
    const start = event.start.getTime();
    const end = Math.max(start + 60_000, event.end.getTime());
    if (start >= clusterEnd) {
      cluster += 1;
      clusterEnd = end;
      columnEnds = [];
    } else {
      clusterEnd = Math.max(clusterEnd, end);
    }

    let column = columnEnds.findIndex((columnEnd) => columnEnd <= start);
    if (column === -1) column = columnEnds.length;
    columnEnds[column] = end;

    const dayStart = new Date(event.start);
    dayStart.setHours(0, 0, 0, 0);
    result.push({
      ...event,
      end: new Date(end),
      cluster,
      column,
      columnCount: 1,
      startMinute: Math.max(0, (start - dayStart.getTime()) / 60_000),
      durationMinutes: Math.max(1, (end - start) / 60_000)
    });
  }

  const widths = new Map<number, number>();
  result.forEach((event) => widths.set(event.cluster, Math.max(widths.get(event.cluster) ?? 1, event.column + 1)));
  return result.map(({ cluster: eventCluster, ...event }) => ({
    ...event,
    columnCount: widths.get(eventCluster) ?? 1
  }));
}
