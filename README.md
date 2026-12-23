# nqpp-working-styles

Two working style questionnaires for NQ Project Partners, with saved results.

- `disc.html`: DISC working style, 24 most/least blocks. Shows combined scores, most and least tallies, and an answer check.
- `four-letter.html`: four-letter type (E/I, S/N, T/F, J/P), 48 statements, with an answer check.
- `index.html`: landing page. `results.html`: passcode-protected list of saved results.
- `server.js`: serves the pages and saves results. No dependencies.

## How saving works

When a person finishes a test and has left the save box ticked, the page posts the result to `/api/results`.
The server writes one JSON file per result to the private repository named in `RESULTS_REPO`, under `results/`.
If the save box is unticked nothing is sent. If the site is hosted as plain static files, saving is unavailable and the page tells the person to copy their result.

## Link tags

Add these to any link to label who the result belongs to:

- `?g=staff`, `?g=candidate` or `?g=sample`
- `&team=Cowley` (any short team name)

Example: `/index.html?g=staff&team=Cowley`

## Deploy on Render (web service)

Create a Web Service from this repo. Runtime Node, build `npm install`, start `node server.js`.
Environment variables:

- `GITHUB_TOKEN`: a fine-grained token with Contents read and write on the results repository only.
- `ADMIN_KEY`: the passcode for `results.html`, at least 8 characters.
- `RESULTS_REPO`: defaults to `NQPP4870/nqpp-working-styles-results`.

`/api/health` reports whether storage and the passcode are set.

## Notes

Items are home-built on public models and are not validated instruments. Use results for conversations about working style. Do not use them on their own to decide a hire. Results are personal information: collect them with consent and keep the results repository private.
