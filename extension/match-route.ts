// Esplay adds a readable title to the URL after loading the match.
export function matchId(path = location.pathname): string | null {
  const match = /^\/m\/([\w-]{1,64})(?:\/([^/]+))?\/?$/.exec(path);
  if (!match) return null;
  if (match[2]) {
    try {
      const title = decodeURIComponent(match[2]);
      if (
        /^(?:replay|2d-replay|live|watch)$/i.test(title) ||
        /[/\\]/.test(title)
      )
        return null;
    } catch {
      return null;
    }
  }
  return match[1];
}

export function matchFromUrl(url: string | undefined) {
  try {
    const page = new URL(url || "");
    return page.origin === "https://esplay.com" ? matchId(page.pathname) : null;
  } catch {
    return null;
  }
}

// Replacing the title alone must not abort an in-flight request or reset a veto.
export function routeKey() {
  const id = matchId();
  return id ? "/m/" + id : location.pathname;
}
