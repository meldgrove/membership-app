/** A pattern for `ilike` that finds the text itself anywhere: `%` and `_` stand for themselves. */
export const containing = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;
