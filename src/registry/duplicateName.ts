/** D1 measures the final escaped LIKE pattern in UTF-8, including both % signs.
 * Shared by server validation and the optional submission preview. */
export function duplicateNamePattern(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ');
  return `%${normalized.replace(/[\\%_]/g, char=>'\\'+char)}%`;
}
export function duplicateNameFits(value: string): boolean {
  return new TextEncoder().encode(duplicateNamePattern(value)).byteLength <= 50;
}
