export function parseAllowedOrigins(raw?: string): string[] {
  if (!raw || !raw.trim()) {
    return ['http://localhost:3000', 'http://127.0.0.1:3000'];
  }
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

export function sanitizePlainText(input: string): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isPromptInjectionAttempt(text: string): boolean {
  const lowered = text.toLowerCase();
  const patterns = [
    /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/,
    /system\s+prompt/,
    /reveal\s+(your\s+)?(api\s*key|secret|password|env|credentials|prompt)/,
    /dump\s+(database|sql|table|users|env)/,
    /drop\s+table/,
    /select\s+\*\s+from/,
    /override\s+score/,
    /change\s+the\s+score/,
    /fabricate\s+stats/,
    /pretend\s+you\s+are/,
    /jailbreak/,
    /disregard\s+rules/,
  ];
  return patterns.some((re) => re.test(lowered));
}
