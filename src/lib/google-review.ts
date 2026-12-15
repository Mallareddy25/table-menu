export function validReviewLink(value: string): boolean {
  if (!value || value.length > 2048 || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;

  switch (url.hostname) {
    case "g.page":
      return /^\/(?:r\/)?[\w-]+\/review\/?$/.test(url.pathname);
    case "search.google.com":
      return /^\/local\/writereview\/?$/.test(url.pathname) && !!url.searchParams.get("placeid");
    case "maps.app.goo.gl":
    case "share.google":
      return /^\/[\w-]+\/?$/.test(url.pathname);
    case "goo.gl":
      return /^\/maps\/[\w-]+\/?$/.test(url.pathname);
    case "maps.google.com":
    case "maps.google.co.in":
      return url.pathname !== "/" || !!url.search;
    case "google.com":
    case "www.google.com":
    case "google.co.in":
    case "www.google.co.in":
      return url.pathname.startsWith("/maps/") || (url.pathname === "/maps" && !!url.search);
    default:
      return false;
  }
}
