# Synapse design record (22 December 2026)

**Goal.** One place where staff sign in once and reach every school app, with a personal workspace around it. This is the first version, built from the "Pribadi Synapse" prototype.

**Decisions**

| Question | Choice | Why, and what was left out |
| --- | --- | --- |
| How apps share a sign-in | Synapse is an OpenID Connect provider | A shared cookie on `*.pribadidepok.sch.id` would let a weakness in any app expose all of them. A home-made signed link is easier to replay or forge. OpenID Connect is supported by libraries for Node (EASE uses NextAuth) and PHP |
| What Synapse tells an app | Who the person is: e-mail, name, role | Each app keeps its own permissions and matches people by e-mail |
| Interface | The prototype's own code, connected to a server | A rewrite in React would add a build step and change a design that was already chosen |
| Google access | Sign-in asks for name and e-mail only; each service is connected later | People see what they agree to. Gmail is read-only, Drive shows names only |
| Server footprint | One small process, five database connections | The hosting account has a process limit shared by all school apps |
| Students | Refused by address pattern (`.smp25`, `.sma24`, …) | They share the school domain. Administrators can also suspend any account |

**Not in this version:** the sign-in change inside each school app, an AI assistant (the current one follows simple rules on the person's own data), reminders while Synapse is closed, e-mail notifications.
