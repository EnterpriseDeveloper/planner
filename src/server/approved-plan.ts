type Topic = { title: string; suggested_ue: number; order: number };

export function planSessions({ approvedUnits, programUnits, duration, fallbackCount, topics }: {
  approvedUnits?: number;
  programUnits?: number;
  duration: number;
  fallbackCount: number;
  topics: Topic[];
}) {
  const ordered = [...topics].sort((a, b) => a.order - b.order);
  const totalTopicUnits = ordered.reduce((total, topic) => total + topic.suggested_ue, 0);
  const standardUnits = programUnits || totalTopicUnits;
  const budget = approvedUnits ?? (standardUnits || undefined);
  const count = budget === undefined ? fallbackCount : Math.floor(budget * 45 / duration);
  const adjustment = budget !== undefined && standardUnits > 0 ? budget / standardUnits : 1;

  function assignTopics(sessionCount: number) {
    if (!totalTopicUnits || !sessionCount) return [];
    const shares = ordered.map((topic, index) => {
      const units = topic.suggested_ue * sessionCount;
      return { index, count: Math.floor(units / totalTopicUnits), remainder: units % totalTopicUnits };
    });
    let remaining = sessionCount - shares.reduce((total, share) => total + share.count, 0);
    for (const share of [...shares].sort((a, b) => b.remainder - a.remainder)) {
      if (remaining === 0) break;
      share.count += 1;
      remaining -= 1;
    }
    return shares.flatMap(({ index, count }) => Array<string>(count).fill(ordered[index].title));
  }

  return { count, adjustment, budget, assignTopics };
}
