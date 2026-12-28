/** Which issues to open or extend for the findings of an update run (pure). */

/**
 * @param {{ title: string, intro: string, findings: string[], outro: string }[]} issues
 * @param {{ number: number, title: string, state: string, body: string, comments: { body: string }[] }[]} existing
 * @returns {{ number: number | null, title: string, body: string }[]}  number: comment on that issue; null: open a new one
 */
export function planIssues(issues, existing) {
  return issues.flatMap(({ title, intro, findings, outro }) => {
    const related = existing.filter((issue) => issue.title === title);
    const said = new Set(related.flatMap((i) => [i.body, ...i.comments.map((c) => c.body)]).flatMap((text) => text.split(/\r?\n/)));
    const fresh = findings.map((f) => `- ${f}`).filter((line) => !said.has(line));
    if (!fresh.length) return [];
    const open = related.find((issue) => issue.state === 'OPEN');
    return [{ number: open?.number ?? null, title, body: `${open ? 'New since the last check:' : intro}\n\n${fresh.join('\n')}\n\n${outro}\n` }];
  });
}
