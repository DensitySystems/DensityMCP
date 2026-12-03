export const snowflakePattern = /^\d{17,20}$/;

export function assertSnowflake(value: string, label: string): string {
  if (!snowflakePattern.test(value)) {
    throw new Error(`${label} must be a Discord snowflake.`);
  }
  return value;
}

export function threadName(name: string): string {
  const cleaned = name.replace(/\s+/g, " ").trim();
  const base = cleaned.length > 0 ? cleaned : "thread";
  return base.slice(0, 100);
}
