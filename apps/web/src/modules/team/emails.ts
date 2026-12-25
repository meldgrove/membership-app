import { emailSchema } from "@membership/shared/api/common";

/**
 * Reads pasted addresses: one per line, or separated by commas, semicolons or
 * spaces, also as "Name <name@example.org>" from an email program.
 */
export function parseEmails(text: string): { valid: string[]; invalid: string[] } {
  const valid = new Set<string>();
  const invalid = new Set<string>();
  // Quoted names may hold a comma.
  const withoutNames = text.replace(/"[^"]*"\s*(?=<)/g, "");
  for (const part of withoutNames.split(/[\n\r,;]+/)) {
    const bracketed = [...part.matchAll(/<([^<>]*)>/g)].map((match) => match[1]!);
    const candidates = bracketed.length > 0 ? bracketed : part.split(/\s+/);
    for (const candidate of candidates.map((value) => value.trim()).filter(Boolean)) {
      const parsed = emailSchema.safeParse(candidate.replace(/^mailto:/i, ""));
      if (parsed.success) valid.add(parsed.data);
      else invalid.add(candidate);
    }
  }
  return { valid: [...valid], invalid: [...invalid] };
}
