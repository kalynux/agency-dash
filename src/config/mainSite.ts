/**
 * The main Wi-Mall site (`wi-mall.com` — hyphenated; `wimall.com` is someone
 * else's). Where a browser signs in, and the storefront a former team member is
 * sent to once the server has made them a shopper (O-24).
 */
export const MAIN_SITE_LINKS = {
  login: 'https://wi-mall.com/fr/login?role=agency',
  home: 'https://wi-mall.com',
  market: 'https://wi-mall.com/fr/shop',
} as const;

/**
 * The main site's sign-in, coming back to `returnTo` afterwards. The main site
 * accepts `?return=` for the Wi-Mall hosts only (`ALLOWED_RETURN_HOSTS`). No
 * `role`: whoever signs in here is not necessarily an agency yet — an invitee
 * accepting a seat signs in with whatever account holds the invited address.
 */
export function mainSiteLoginUrl(returnTo?: string): string {
  const url = new URL(MAIN_SITE_LINKS.login);
  url.searchParams.delete('role');
  if (returnTo) url.searchParams.set('return', returnTo);
  return url.toString();
}
