import { parseHorseDbRoute } from "../../../frontend-kit/routes";

/** Translate public links into Modern's hash router. Never forward unrelated parameters. */
export function modernDestination(pathname: string, search: string): string {
  const root = "/f/modern-horse/";
  const route = parseHorseDbRoute(pathname);
  if (route.kind === "horse") return `${root}#/horses/${route.id}`;
  if (route.kind === "browse") {
    const q = new URLSearchParams(search).get("q");
    return `${root}#/horses${q ? `?${new URLSearchParams({ q })}` : ""}`;
  }
  return root;
}
