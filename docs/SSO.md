# Connecting an app to Synapse sign-in

Synapse is a standard OpenID Connect provider. The app sends the person to Synapse, Synapse sends them back with a one-time code, and the app exchanges it for a signed statement of who they are. If they are already signed in to Synapse this takes a moment and shows no page.

| | |
| --- | --- |
| Issuer | `https://synapse.pribadidepok.sch.id` |
| Discovery | `/.well-known/openid-configuration` |
| Flow | Authorization code, PKCE (S256) supported |
| Scopes | `openid email profile` |
| ID token | RS256, valid 5 minutes. Claims: `sub`, `email`, `email_verified`, `name`, `picture`, `role`, `job_title` |

`role` is one of `teacher`, `staff`, `counselor`, `divhead`, `leader`. It describes the person at school. **It is not a permission in your app.** Find your own staff record by `email` and use its permissions. If there is no record, refuse; do not create administrators automatically.

## Steps

1. Synapse → Administration → Apps & Sign-in → **Sign-in key**. Enter the app's return address, for example `https://ease.pribadidepok.sch.id/api/auth/callback/synapse`. Copy the client ID and secret into the app's server settings.
2. Add the sign-in to the app (below).
3. In Synapse, **Edit** the app and set *Synapse sign-in address*: the page in the app that starts the sign-in. The tile now opens it.

Keep the app's present sign-in working until the new one has been used by real staff.

## NextAuth / Auth.js (EASE, EduReply)

```ts
{ id: "synapse", name: "Synapse", type: "oidc", issuer: process.env.SYNAPSE_ISSUER,
  clientId: process.env.SYNAPSE_CLIENT_ID, clientSecret: process.env.SYNAPSE_CLIENT_SECRET }
```

In the `signIn` callback, look up the staff record by `profile.email`. NextAuth starts a sign-in with a POST, so add a small page (for example `/staff/synapse`) that calls `signIn("synapse")`, and use its address in step 3.

## Express (STEAM, Report, Common Assessment, Conference)

With `npm install openid-client`:

```js
const oidc = require('openid-client');
let conf; const synapse = async () => conf ??= await oidc.discovery(new URL(process.env.SYNAPSE_ISSUER), process.env.SYNAPSE_CLIENT_ID, process.env.SYNAPSE_CLIENT_SECRET);
const RETURN = process.env.BASE_URL + '/auth/synapse/callback';

app.get('/auth/synapse', async (req, res) => {
  const verifier = oidc.randomPKCECodeVerifier(), state = oidc.randomState(), nonce = oidc.randomNonce();
  saveInSignedCookie(res, { verifier, state, nonce });            // short-lived, HttpOnly, SameSite=Lax
  res.redirect(oidc.buildAuthorizationUrl(await synapse(), { redirect_uri: RETURN, scope: 'openid email profile', state, nonce,
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256' }).href);
});
app.get('/auth/synapse/callback', async (req, res) => {
  const f = readSignedCookie(req);
  const tokens = await oidc.authorizationCodeGrant(await synapse(), new URL(req.originalUrl, process.env.BASE_URL),
    { pkceCodeVerifier: f.verifier, expectedState: f.state, expectedNonce: f.nonce });
  const staff = await findStaffByEmail(tokens.claims().email);     // your own table, your own permissions
  if (!staff) return res.status(403).send('Your account is not registered in this app.');
  startSession(res, staff); res.redirect('/');
});
```

`saveInSignedCookie`, `findStaffByEmail` and `startSession` stand for what the app already has.

## PHP (Nexus, Duty Board)

`composer require jumbojett/openid-connect-php`:

```php
$oidc = new Jumbojett\OpenIDConnectClient($issuer, $clientId, $clientSecret);
$oidc->setRedirectURL('https://nexus.pribadidepok.sch.id/auth/synapse');
$oidc->addScope(['email', 'profile']);
$oidc->setCodeChallengeMethod('S256');
$oidc->authenticate();                               // goes to Synapse and handles the return, on the same page
$staff = find_staff_by_email($oidc->getVerifiedClaims('email'));
if (!$staff) { http_response_code(403); exit('Your account is not registered in this app.'); }
session_regenerate_id(true);
```

## Signing out and suspending

Signing out of Synapse does not end sessions that apps already started. Suspending someone in Synapse stops new sign-ins everywhere at once; for apps they have open, end the session in that app too or keep app sessions short.
