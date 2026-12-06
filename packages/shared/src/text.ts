/** PostgreSQL cannot store the NUL character in text, so no text field may contain it. */
export const hasNoNul = (value: string): boolean => !value.includes("\0");
