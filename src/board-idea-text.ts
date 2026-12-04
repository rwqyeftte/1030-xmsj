export function ideaTitleFromBody(body:string) {
  const firstLine=body.trimStart().split(/[\r\n]/,1)[0].trimEnd();
  return Array.from(firstLine).slice(0,32).join('');
}
