# Cadenzra

A weekly social media planner. People create an account, answer one question at a time about their business, and get social media post ideas plus a Monday to Sunday plan.

Static site, no build step. Open `index.html`, or host the folder on GitHub Pages.

## Pages
- `index.html` landing page (piano keys, pink accents)
- `index.html` the whole site: landing, sign in, setup, planner (hash routes #start #signin #app, no page loads)
- `login.html` / `app.html` redirect stubs to index.html
- `js/voice.js` reads past posts; `js/writer.js` writes finished posts; `js/router.js` routing

## Accounts and data (Firebase)
Uses the same Firebase project as Aquanauts (`aquanauts-46de3`). Each person's data is one document at `cadenzra_users/{uid}`.

One-time setup in the Firebase console:
1. **Firestore rules:** publish `firestore.rules` from this repo (it keeps the Aquanauts rule and adds `cadenzra_users`).
2. **Authentication > Settings > Authorized domains:** add the domain Cadenzra is hosted on (needed for Google sign-in).
3. Email/Password and Google sign-in are already enabled for the project.

If cloud save is unavailable, the app still saves on the device.

## Post ideas
`js/engine.js` builds ideas from the person's own answers (questions, problems, myths, results, what is different, price, who it is not for) and drops hype words. If an AI endpoint is set in `js/config.js` (see `worker/`), it writes the ideas instead and the same filter applies.
