# joinpier.com newsletter signup ("Index")

Replaces the beehiiv iframe embed on the joinpier.com homepage with a two-step form in the site's own style.

- **Step 1:** work email only. Creates the beehiiv subscription (welcome email on, UTM and referrer captured).
- **Step 2 (optional):** role (raising / allocating / both / following), LP type for allocators, name, firm, city, LinkedIn. Written to beehiiv custom fields.
- Every signup is mirrored to `public.newsletter_signups` in Supabase for the CRM.

Files:

| File | What it is |
| --- | --- |
| `newsletter-signup.html` | The Webflow embed (HTML + scoped CSS + JS). Paste into an Embed element. |
| `preview.html` | Local preview: `python3 -m http.server` in this folder, open `/preview.html`. |
| `supabase/functions/newsletter-subscribe/` | Edge function the form posts to (`lib.ts` is unit tested). |
| `supabase/migrations/20261208190000_newsletter_signups.sql` | Signup table (RLS on, service role only). |

## Go-live checklist

1. In beehiiv, create two custom fields (text): **Pier Role** and **LP Type**. The function also writes the existing fields First Name, Last Name, Company, Location and LinkedIn.
2. Run the migration SQL in Supabase.
3. Set edge function secrets: `BEEHIIV_API_KEY`, `BEEHIIV_PUBLICATION_ID` (`pub_c961a1ef-…`), `NEWSLETTER_TOKEN_SECRET` (any long random string). Optional `NEWSLETTER_ALLOWED_ORIGINS` (default: joinpier.com, www.joinpier.com, *.webflow.io).
4. Deploy: `supabase functions deploy newsletter-subscribe` (JWT verification is off for this function in `config.toml`).
5. In Webflow, replace the beehiiv embed with `newsletter-signup.html`, publish to the webflow.io staging domain, and test one real signup.
6. Publish to joinpier.com.

Events fired (PostHog if present on the page, else GA via gtag): `newsletter_subscribed`, `newsletter_profile_saved`, `newsletter_profile_skipped`, `newsletter_signup_failed`.
