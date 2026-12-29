import { useState } from 'react'
import BuddyAbout from './BuddyAbout'
import AccessPanel from './AccessPanel'
import BuddyCheckout from './BuddyCheckout'
import BuddyAdmin, { adminToDo } from './BuddyAdmin'
import BuddyChat, { chatTitle } from './BuddyChat'
import BuddyEnroll from './BuddyEnroll'
import BuddyFind from './BuddyFind'
import BuddyStart from './BuddyStart'
import { BuddyError, cardClass, mainButton, quietButton, useBuddyAction } from './BuddyParts'
import { useAccount } from '../lib/account'
import { pauseBuddy, stopBeingBuddy, useBuddy } from '../lib/buddyClient'
import { BUDDY_PLAN_INFO, type BuddyMatch, type BuddySearch, type BuddyState, type BuddyThreadView, type PaidPlan } from '../lib/buddyTypes'
import { currentChild, isUnder13 } from '../lib/family'

type Screen = { at: 'checkout'; plan: PaidPlan } | { at: 'home' | 'about' | 'find' | 'enroll' | 'admin' } | { at: 'start'; match: BuddyMatch; search: BuddySearch } | { at: 'chat'; id: string }

// The Buddies tab (Phase 22).
export default function BuddiesView({ onOpenSettings }: { onOpenSettings: () => void }) {
  const [screen, setScreen] = useState<Screen>({ at: 'home' })
  const child = currentChild()
  const tooYoung = child !== undefined && isUnder13(child)
  const { user } = useAccount()
  const { status, state, billing } = useBuddy(!tooYoung)
  const home = () => setScreen({ at: 'home' })

  const thread = screen.at === 'chat' ? state?.threads.find((t) => t.id === screen.id) : undefined
  // A chat deleted from the other side sends you back to the start.
  const at = screen.at === 'chat' && !thread ? 'home' : screen.at

  return (
    <div className="flex flex-col gap-4" data-testid="buddies-view">
      {at !== 'home' && <button type="button" onClick={home} className={`${quietButton} self-start`}>← Buddies</button>}
      {at === 'about' && <BuddyAbout billing={billing} />}
      {state && at === 'find' && <BuddyFind plan={state.plan} onUpgrade={(plan) => setScreen({ at: 'checkout', plan })} taken={state.threads.filter((t) => t.me === 'student' && !t.closed).map((t) => t.kind)} onStart={(match, search) => setScreen({ at: 'start', match, search })} />}
      {state && screen.at === 'start' && <BuddyStart match={screen.match} search={screen.search} onSent={home} />}
      {thread && <BuddyChat thread={thread} onGone={home} />}
      {state && screen.at === 'checkout' && <BuddyCheckout firstPick={screen.plan} billing={billing} />}
      {state && at === 'enroll' && <BuddyEnroll profile={state.profile} onDone={home} />}
      {state?.admin && at === 'admin' && <BuddyAdmin admin={state.admin} />}

      {at === 'home' && (
        <>
          <div className="flex flex-col gap-3 rounded-3xl bg-panel p-5 text-panel-ink">
            <h2 className="text-2xl">STEAM Buddies</h2>
            <p className="text-panel-ink/85">Talk to an older student who likes what you like. Scout finds the match.</p>
            {tooYoung ? (
              <p className="text-sm font-semibold" data-testid="buddies-too-young">STEAM Buddies is for 13 and over.</p>
            ) : status === 'off' ? (
              <p className="text-sm font-semibold" data-testid="buddies-soon">Opening soon. We're signing up the first buddies.</p>
            ) : state?.plan === 'free' ? (
              <div className="flex flex-col gap-3 rounded-2xl bg-panel-ink/10 p-4" data-testid="buddy-blocker">
                <p className="font-bold"><span aria-hidden="true">🔒 </span>Talking to a STEAM Buddy is part of Pro</p>
                <p className="text-sm text-panel-ink/85">{BUDDY_PLAN_INFO.buddy.price}. Scout finds your high school buddy and opens a chat with them.</p>
                <button type="button" onClick={() => setScreen({ at: 'checkout', plan: 'buddy' })} data-testid="upgrade-pro" className={mainButton}>Upgrade to Pro</button>
                <button type="button" onClick={() => setScreen({ at: 'find' })} data-testid="look-for-buddy" className="min-h-11 text-sm font-semibold underline underline-offset-2">See who I'd match with, free</button>
              </div>
            ) : state ? (
              <button type="button" onClick={() => setScreen({ at: 'find' })} data-testid="look-for-buddy" className={mainButton}>Look for my STEAM Buddy</button>
            ) : user === null ? (
              <button type="button" onClick={onOpenSettings} data-testid="buddies-signin" className={mainButton}>Sign in to start</button>
            ) : (
              <p className="text-sm" role="status">Loading…</p>
            )}
          </div>

          {state && <ChatList threads={state.threads} onOpen={(id) => setScreen({ at: 'chat', id })} />}
          {state?.admin && (
            <button type="button" onClick={() => setScreen({ at: 'admin' })} data-testid="open-buddy-admin" className={`${cardClass} !gap-0 text-left`}>
              <span className="font-bold">Run STEAM Buddies</span>
              <span className="text-sm text-ink/70">{adminToDo(state.admin)} waiting for you</span>
            </button>
          )}

          <button type="button" onClick={() => setScreen({ at: 'about' })} data-testid="open-buddy-about" className={`${cardClass} !gap-0 text-left`}>
            <span className="font-bold">What is a STEAM Buddy?</span>
            <span className="text-sm text-ink/70">How it works, plans and safety{state && `. You're on ${BUDDY_PLAN_INFO[state.plan].name}`}</span>
          </button>
          {state && <BeABuddy state={state} onEnroll={() => setScreen({ at: 'enroll' })} />}
          {state?.codePanel && <AccessPanel plan={state.plan} />}
        </>
      )}
    </div>
  )
}

function ChatList({ threads, onOpen }: { threads: BuddyThreadView[]; onOpen: (id: string) => void }) {
  if (threads.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h3 className="label-mono">Your chats</h3>
      {threads.map((t) => {
        const last = t.messages.at(-1)
        return (
          <button key={t.id} type="button" onClick={() => onOpen(t.id)} data-testid="buddy-chat-row" className={`${cardClass} !gap-1 text-left`}>
            <span className="font-bold">{chatTitle(t)}{t.closed && ' (ended)'}</span>
            <span className="line-clamp-1 text-sm text-ink/70">{last ? `${last.from === t.me ? 'You: ' : ''}${last.text}` : 'A student wants to talk to you. Their message is being checked.'}</span>
          </button>
        )
      })}
    </section>
  )
}

function BeABuddy({ state, onEnroll }: { state: BuddyState; onEnroll: () => void }) {
  const { busy, error, run } = useBuddyAction()
  const [sure, setSure] = useState(false)
  const profile = state.profile
  if (!profile) {
    return (
      <button type="button" onClick={onEnroll} data-testid="open-enroll" className={`${cardClass} !gap-0 text-left`}>
        <span className="font-bold">Enroll as a STEAM Buddy</span>
        <span className="text-sm text-ink/70">In high school or college? Help someone younger.</span>
      </button>
    )
  }
  const words = {
    pending: 'An adult is checking your application.',
    approved: 'You are a STEAM Buddy. Students can match with you.',
    paused: 'Paused. No new students can match with you.',
    declined: "Your application wasn't approved.",
  }[profile.status]
  return (
    <section className={cardClass} data-testid="my-buddy-profile">
      <h3 className="font-bold">Being a buddy</h3>
      <p className="text-sm">{words}</p>
      <BuddyError>{error}</BuddyError>
      {profile.status !== 'declined' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={onEnroll} className={quietButton}>Edit</button>
          {profile.status !== 'pending' && (
            <button type="button" disabled={busy} onClick={() => void run(() => pauseBuddy(profile.status === 'approved'))} className={quietButton}>{profile.status === 'approved' ? 'Pause' : 'Start again'}</button>
          )}
          <button type="button" disabled={busy} onClick={() => (sure ? void run(stopBeingBuddy) : setSure(true))} className={`${quietButton} !text-red-600`}>{sure ? 'Tap again: this ends your chats' : 'Stop being a buddy'}</button>
        </div>
      )}
    </section>
  )
}
