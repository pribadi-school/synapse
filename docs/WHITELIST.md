# URL Whitelist: connect Synapse to Google Admin

Synapse keeps the list of websites students may open, and sends it to Google's Chrome settings for **one org unit**. The whitelist only changes the *allowed* sites of that unit; the blocked list and every other setting stay as they are. Per-class rules for a set time are [Class Scenes](SCENES.md).

You need a Google Workspace **super administrator** for these steps. They are done once.

## Before you start

- All the students the whitelist is for must be in one org unit (for example `/Students`), or in org units under it. It should be the org unit where the current whitelist is set.
- Staff must not be in it.
- A unit under it that has its own URL list keeps its own list. To follow Synapse, set it back to *Inherit* in Admin console.

## 1. Make the robot account (Google Cloud)

1. Open [console.cloud.google.com](https://console.cloud.google.com/) and choose the school project Synapse already uses for sign-in.
2. **APIs & Services → Library:** enable **Chrome Policy API** and **Admin SDK API**.
3. **IAM & Admin → Service Accounts → Create service account.** Name it `synapse-whitelist`. Give it no project roles.
4. Open it → **Keys → Add key → Create new key → JSON.** A file downloads. It works like a password: never email or chat it. (If Google says key creation is disabled by an organization policy, ask the Google Cloud administrator.)
5. Copy the account's e-mail address.

No "domain-wide delegation" is needed. Do not turn it on.

## 2. Give it a small admin role (Admin console)

1. [admin.google.com](https://admin.google.com) → **Account → Admin roles → Create new role**, named `Synapse whitelist`.
2. Tick only:
   - **Organizational Units → Read**
   - **Services → Chrome Management → Settings → Manage User Settings** (the wording can differ a little)
3. Open the role → **Assign service accounts** → paste the e-mail address.
4. **Account → Account settings → Profile:** note the **Customer ID** (starts with `C`).

## 3. Put the key on the server

1. In cPanel File Manager, make a folder `synapse-keys` in the home folder (**not** inside `public_html` or the code folder). Upload the JSON file there and set its permissions to `600`.
2. Delete the downloaded copy from your computer.
3. Edit `repositories/synapse/.env` and add (use the real home folder path shown by File Manager):
   ```
   GOOGLE_POLICY_KEY_FILE=/home/YOURACCOUNT/synapse-keys/FILENAME.json
   GOOGLE_CUSTOMER_ID=C0xxxxxxx
   ```
4. Restart Synapse (run the update command in [DEPLOY.md](DEPLOY.md)).

## 4. Connect

1. Turn any exam mode **off** first, so the list Synapse copies is the normal one.
2. In Synapse → **URL Whitelist** (as an administrator), type the org unit, for example `/Students`, and press **Connect**. This only reads.
3. Check that the number of sites looks right.

## 5. Switch off the old sheet

Do this right after connecting, or the sheet will overwrite what Synapse sends.

1. In the old sheet: **Extensions → Apps Script → Triggers** (clock icon). Delete every trigger.
2. **Deploy → Manage deployments:** archive the web app that Synapse used.
3. Stop using the sheet's menu to push the list. Keep the sheet as a record.

Then add one test website in Synapse. On a student Chromebook, open `chrome://policy`, press **Reload policies**, and check that the site is under `URLAllowlist`.

From then on, change the list **only in Synapse**. A change made directly in Admin console is overwritten by Synapse's next change; to keep it, press **Read from Google** first.
