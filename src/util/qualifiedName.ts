export function makeEntityKey(filePath: string, qualifiedName: string): string {
  return `${filePath}::${qualifiedName}`;
}
