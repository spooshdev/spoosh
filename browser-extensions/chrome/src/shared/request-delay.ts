export function formatRequestDelay(ms: number): string {
  if (ms <= 0) return "Off";

  if (ms < 1000) return `${ms}ms`;

  return `${Number((ms / 1000).toFixed(2))}s`;
}

export function formatRequestDelayBadge(ms: number): string {
  if (ms <= 0) return "";

  return `${Number((ms / 1000).toFixed(1))}s`;
}
