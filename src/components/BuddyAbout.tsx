import { BUDDY_PLAN_INFO, BUDDY_PLANS } from '../lib/buddyTypes'
import type { BillingConfig } from '../lib/account'
import PrivacyLink from './PrivacyLink'
import { cardClass } from './BuddyParts'

const STEPS = [
  ['Scout looks', 'Scout reads your achievements, résumé details, goal and college survey right on this phone, and picks out what you are into.'],
  ['You match', 'It finds an approved buddy who likes the same things. For college buddies, it only looks at colleges you saved.'],
  ['You talk', 'Send a first message and pick any wins you want to show them. Then keep the chat going here in the app.'],
]
const SAFETY = [
  'An adult approves every buddy before anyone can match with them.',
  'An adult reads every message before it is delivered, so replies are not instant.',
  'Emails, phone numbers, links and usernames are blocked, both ways.',
  'Your buddy never sees your name, email or school. Leave them out of messages too.',
  'Either of you can report or end a chat at any time.',
  'STEAM Buddies is for 13 and over, and a parent has to say yes first.',
]

// Feature 48.2: what this is, in plain words. Works signed out and offline.
export default function BuddyAbout({ billing }: { billing?: BillingConfig }) {
  return (
    <div className="flex flex-col gap-4" data-testid="buddy-about">
      <div className="rounded-3xl bg-panel p-5 text-panel-ink">
        <h2 className="text-2xl">What is a STEAM Buddy?</h2>
        <p className="mt-2 text-panel-ink/85">
          An older student who likes what you like: science, tech, engineering, art or math. They were where you are a few years
          ago, and they can tell you what they would do next.
        </p>
      </div>

      <section className={cardClass}>
        <h3 className="label-mono">How it works</h3>
        <ol className="flex flex-col gap-3">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3 text-sm">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-pill bg-accent/20 font-bold text-accent-ink">{i + 1}</span>
              <span><strong>{title}.</strong> {text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className={cardClass}>
        <h3 className="label-mono">Plans</h3>
        <ul className="flex flex-col divide-y divide-line">
          {BUDDY_PLANS.map((p) => (
            <li key={p} className="flex items-start justify-between gap-4 py-3 text-sm first:pt-0 last:pb-0">
              <span><strong>{BUDDY_PLAN_INFO[p].name}.</strong> {BUDDY_PLAN_INFO[p].text}</span>
              <span className="shrink-0 font-bold">{BUDDY_PLAN_INFO[p].price}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm text-ink/70">{billing?.available
          ? 'Look for your buddy first, for free. You can only buy a plan once Scout finds someone. Plans renew every month until you cancel, in Settings.'
          : "Paying isn't set up yet, so nobody is charged today."}</p>
      </section>

      <section className={cardClass}>
        <h3 className="label-mono">How we keep it safe</h3>
        <ul className="list-disc space-y-2 pl-5 text-sm">{SAFETY.map((s) => <li key={s}>{s}</li>)}</ul>
        <p className="text-sm"><PrivacyLink label="What is stored, and for how long" /></p>
      </section>

      <section className={cardClass}>
        <h3 className="label-mono">Who can be one</h3>
        <p className="text-sm">
          High school students from grade 9 and college students who want to help someone younger. You pick your interests, an
          adult checks your application, and you can pause or stop whenever you like. You will never have more than five students.
        </p>
      </section>
    </div>
  )
}
