# Folio phone app

Expo (React Native), TypeScript, NativeWind, React Query, for iOS and Android. It talks to the API in
`flowitup/folio-back-end`. The README has the layout, the setup, the conventions and how releases work.

## Rules

- **Merging does not reach a phone.** A merge to `master` makes a tag and a GitHub release. The owner builds and submits
  the app himself. Use the label `version:none` for docs, tests and CI, and add it when you open the request.
- **No proof, no merge.** Every pull request says what was run and what was seen, and whether a simulator or a phone was
  used. The `verify` skill has the steps.
- **Someone else reviews.** A pull request with more than 50 lines of code is reviewed by an agent that did not write
  it and has not read the chat: `.github/REVIEW_PROMPT.md`. It blocks only on a bug it made appear, for 2 rounds at
  most, then signs in the description. The check "Proof and separate review" stays red without it.
- **An agent may merge** docs, tests, wording, and changes behind a setting that is off, once every check is green.
  Everything else waits for the owner, and so does anything that touches money, sign-in, permissions, deletions, or a
  message sent to a person. Store builds, submissions and store listings are always his.
- **A test must still pass next year.** Build its dates from today or set the clock; never count on the month or the year
  it was written in.
- At most 3 open pull requests. After 7 days, one is merged or closed with the reason.
- This repo is public: no secret, signing key or customer data in any file, commit or pull request text.
- **People keep an old version for weeks.** The API has to serve it, so the API change goes live first, and the app copes
  with a field that is missing.
- Every text exists in English, French and Vietnamese (`src/i18n`).
