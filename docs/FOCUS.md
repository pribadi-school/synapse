# Class Focus

Class Focus gives one or more classes different website rules for a set time, using a **mode**. Teachers and school leadership use it in Synapse → **Class Focus**.

## What it needs

- The Google connection from [WHITELIST.md](WHITELIST.md), already connected to the students' org unit.
- One org unit per class under it, named like `7A` or `12B`. Synapse finds them by name. Students must be moved into them; anyone elsewhere is not affected.

## Modes

- **Normal** (no mode running): the class follows the rules it inherits from its year unit, as before.
- **Whitelist:** only these websites open; everything else is blocked. The school's **EASE** mode is this kind.
- **Blacklist:** the usual rules, without these websites. It is not possible for a class that already blocks 1,000 sites (Google's limit).

School modes are changed by administrators. Teachers make their own, which only they see.

## How it ends

Synapse writes the mode to the class's own org unit. When the time is up, or someone presses **End now**, the unit is set back to *Inherit*. Do not set website rules by hand on a class unit: Synapse refuses to start a focus there, so that nothing of yours is lost.

The timer runs inside Synapse. While a focus is running, Synapse visits its own health page every minute so the server does not stop it. If the whole server restarts and nobody opens Synapse, a focus ends at the next visit.

**If a class stays restricted:** Admin console → Devices → Chrome → Settings → Users & browsers → choose the class unit → URL blocking → **Inherit**.

## Try it first

Start **EASE** on one class. On a Chromebook of that class, open `chrome://policy`, press **Reload policies**, then check that latihan.id and EduNav open and sign-in works. Then press **End now** and check the usual sites are back.
