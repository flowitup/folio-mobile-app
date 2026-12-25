---
name: verify
description: Prove that a change to the Folio phone app works, with the checks, the real app bundle, the API it will talk to, and a simulator when there is one. Use it before opening or merging a pull request, before saying that a change is done, and when asked to test or check the app.
---

# Verify a change

A cloud thread has no simulator. It can prove that the code is right, that the app builds and that it matches the API.
Only a device shows how a screen looks and feels. Say in the pull request which of the two you did.

## 1. Anywhere

```bash
npm ci
npx prettier --check $(git diff --name-only --diff-filter=d origin/master)
npm run lint && npm run type-check
npx jest --ci                                                # about 2 minutes
npx expo export -p android --output-dir /tmp/folio-bundle    # builds the app's JavaScript as a release does
```

For a changed screen, write a test that renders it and presses what a person presses: with data, empty, and when the
API says no. `src/__tests__/accept-invite-screen.test.tsx` is a good model. For a bug fix, run the new test
without the fix first. It has to fail.

## 2. Against the real API

The web app's repo has a script that starts the API with a seeded database on port 5100:

```bash
[ -d ../folio-front-end ] || git clone --depth 1 https://github.com/flowitup/folio-front-end ../folio-front-end
(cd ../folio-front-end && npm ci && scripts/e2e/stack.sh up)      # it uses ../folio-back-end when that folder exists
```

Does the app still match what the API answers?

```bash
curl -s localhost:5100/openapi.json -o /tmp/folio-api.json
npx openapi-typescript /tmp/folio-api.json -o src/api/generated/schema.d.ts && npm run type-check
git checkout src/api/generated/schema.d.ts
```

An error here is a screen that breaks for people. If your change needs a new route or field, keep the new files instead:
copy the JSON to `openapi/folio-openapi.json`, run `npx prettier --write` on it and `npm run api:types`.

## 3. On a simulator, when you are on the Mac

```bash
EXPO_PUBLIC_API_BASE_URL=http://localhost:5100 npm run ios
EXPO_PUBLIC_API_BASE_URL=http://10.0.2.2:5100 npm run android
```

Sign in with +33 6 12 34 56 78 (admin), +33 6 00 00 00 03 (manager) or +33 6 00 00 00 07 (member). The code is 424242.
Go through what you changed on both systems and take screenshots: the longest French text, the largest text size, the
keyboard open, no network.

## 4. Say what you proved

In the pull request, under "Proof": the commands, what you saw, and what you could not check. When no device was used,
write "not checked on a device". Without this the pull request does not get merged.
