# Audius: Rights and Permissions Before Commercial Launch

> **DRAFT — потребує юридичного погодження** (requires legal approval). Not published, not in force; does not replace any current LUNMEYO document.
> Implementation and law as of 26 December 2026. Fields in square brackets `[…]` are for the owner or the lawyer.

**Conclusion:** the official terms allow use of the API but **do not prove** that all authors', performers' and labels' rights are cleared for LUNMEYO in the EU. No written permission or agreement was found in the project materials.

## 1. Sources checked
- [API Terms](https://audius.co/documents/ApiTerms.pdf), updated 2 July 2025
- [Terms of Use](https://audius.co/documents/TermsOfUse.pdf), updated 5 October 2025
- [Open Music License (OML)](https://openaudiofoundation.org/open-music-license.pdf), updated 2 July 2025
- [Privacy Policy](https://audius.co/documents/PrivacyPolicy.pdf), updated 10 January 2025
- [Documentation](https://docs.audius.co/docs/sdk.md) · [API plans](https://api.audius.co/plans)

## 2. Findings
| Question | Status |
|---|---|
| Provider | Tiki Labs, Inc. d/b/a Audius, USA |
| API access | Limited, revocable, non-transferable licence |
| Commercial use | Neither expressly banned nor allowed in the API Terms; OML 1.5 sets conditions |
| OML 1.5 conditions | Name the artist, give the copyright and OML notices, link to the material |
| Rights in the music | Only the uploader gives a warranty; Audius does not warrant non-infringement |
| US licences (ASCAP, BMI, GMR, SESAC) | Cover the Audius client, not LUNMEYO |
| EU / Czech rights | **No confirmation found** |
| Caching | Session-based only; stored playlists and history need clarification |
| Prohibited | File downloads, sublicensing the API, scraping, AI training |
| Termination | Any time, without notice |
| Liability | The developer indemnifies; Audius's liability is capped at USD 50 |
| User documents | The app must show the Audius API Terms and Privacy Policy |
| Free plan | 10 requests/s, 500,000 a month; no Unlimited price published |

## 3. Confirm before commercial launch
- [ ] Written answer from Audius: a commercial social network with VIP, gifts, a wallet and possible advertising is permitted and is a "Music Player" under OML 1.2.
- [ ] Who pays for and clears authors', mechanical and related rights in the EU and Czech Republic.
- [ ] Answer from OSA: is an agreement needed for the Audius catalogue? Ask INTERGRAM separately.
- [ ] How the OML relates to Creative Commons NC licences and "All Rights Reserved". Until answered, NC tracks are best excluded.
- [ ] Whether IDs, metadata, artwork, playlists, favourites and history may be stored.
- [ ] Exact attribution and links, and permission to use the name and logo.
- [ ] How LUNMEYO learns about takedowns, withdrawals and territorial limits.
- [ ] Price, SLA and a signed agreement for the Unlimited plan.
- [ ] GDPR roles and the basis for transferring IP addresses to the USA.
- [ ] Who issues the OML and which law governs it.
- [ ] Separate permission for music in Stories, Reels and videos (synchronisation). The Audius terms do not expressly grant it.

Contacts: api@audius.co, legal@audius.co. No letter has been sent.

## 4. Technical checks after the answer
Artist credit and track link, display of Audius legal links, exclusion of restricted tracks, and deletion of data after withdrawal.
