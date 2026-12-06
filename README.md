# DK

DraftKings tools from [G-Fro Analytics](https://gfroanalytics.com), published with GitHub Pages from the `main` branch at [dk.gfroanalytics.com](https://dk.gfroanalytics.com).

The site is static HTML, CSS, and JavaScript. There is no build step. Draft Kong reads CSV files in the browser.

## Add an app

1. Create a folder at the repository root, for example `another-app/`.
2. Put an `index.html` in that folder, plus a short `README.md` that says what it is.
3. Add a card to the shelf in the root `index.html`, linking to the folder.
4. Keep shared images and site-wide CSS in `assets/`.

## Layout

- `index.html` — DK hub. Draft Kong is the first card.
- `assets/` — shared styles and the site icon.
- `draft-kong/` — the weekly NFL league. See `draft-kong/README.md`.
- `CNAME` — `dk.gfroanalytics.com`. Leave this file as it is.
- `.nojekyll` — tells GitHub Pages not to run Jekyll.
- `robots.txt` — asks crawlers not to index the site.

## Publish

In the GitHub repository settings, set Pages to deploy from the `main` branch root. The `CNAME` file attaches `dk.gfroanalytics.com`.

At the DNS host for `gfroanalytics.com`, add:

| Type | Host | Value |
| --- | --- | --- |
| CNAME | `dk` | `GFroelich-coder.github.io` |

GitHub shows the exact target when the custom domain is saved. It is usually `<user>.github.io`.

## Crawlers

`robots.txt` contains `User-agent: *` and `Disallow: /`. Every HTML page has `<meta name="robots" content="noindex, nofollow">`. GitHub Pages cannot set an `X-Robots-Tag` response header, so that header is not part of this site. These tags stop well-behaved crawlers. They do not hide the site from someone who has the link, and they do not hide the files in a public GitHub repository.

## Privacy

This repository is public so GitHub Pages can serve it for free. The league CSVs are world-readable. The admin page is unlisted, and the GitHub token never leaves Gregg's browser, but the scores themselves are in the public repo.
