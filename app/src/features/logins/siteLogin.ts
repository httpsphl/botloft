// Which saved login serves a site (spec 35.7).

import type { LoginList, SiteLogin } from "../../lib/protocol.gen";

/** A login has the cookies of its site and of what is under it. */
export function covers(login: string, site: string): boolean {
  return site === login || site.endsWith(`.${login}`);
}

/** The saved login for `site`, the closest one when there are several. */
export function loginFor(list: LoginList | null, site: string): SiteLogin | undefined {
  return list?.logins
    .filter((login) => covers(login.site, site))
    .sort((a, b) => b.site.length - a.site.length)[0];
}
