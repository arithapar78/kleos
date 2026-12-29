// The account store: who the users are, their sessions, their recent AI
// uses, and (once they pay) their Stripe customer id. That is the whole
// list of what the server keeps. Achievements and photos never come here.
//
// Two versions: an in-memory one for tests and local development, and a
// Redis one (Upstash) for the live site. Both implement the same Store.

import type { Redis } from '@upstash/redis'

import type { BuddyApplication, BuddyItem, BuddyKind, BuddyMessageStatus, BuddyPlan, BuddyProfileStatus } from '../src/lib/buddyTypes.js'

export type Plan = 'free' | 'pro'

export interface User {
  id: string
  email: string
  plan: Plan
  createdAt: number
  // Set once the user has been through Stripe's payment page. It is how a
  // message from Stripe finds its way back to the right account. Never a
  // card number: Stripe keeps those, we never see them.
  stripeCustomerId?: string
  // Stripe's own word for the subscription: active, canceled, past_due...
  subscriptionStatus?: string
  // Which subscription that word is about (Phase 23), so news about an old,
  // ended one cannot touch a new one.
  stripeSubscriptionId?: string
  // Phase 22: the STEAM Buddy plan. Missing means free. Set by Stripe's
  // message when someone pays, or by an admin as a gift.
  buddyPlan?: BuddyPlan
}

export interface Consent {
  at: number
  version: string
}

// Phase 22: someone who enrolled as a STEAM Buddy.
export interface BuddyProfile extends BuddyApplication {
  userId: string
  status: BuddyProfileStatus
  createdAt: number
}

// One chat between a student and a buddy. Its messages are kept apart, so
// two people writing at the same moment can never overwrite each other.
export interface BuddyThread {
  id: string
  studentId: string
  buddyId: string
  buddyName: string
  kind: BuddyKind
  collegeId?: string
  interests: string[]
  grade: number
  createdAt: number
  closed: boolean
  reportedBy?: 'student' | 'buddy'
}

// The only place a student's words are ever kept on the server, and only
// what they chose to send.
export interface BuddyMessage {
  id: string
  from: 'student' | 'buddy'
  text: string
  items?: BuddyItem[]
  at: number
  status: BuddyMessageStatus
  note?: string
}

export const BUDDY_TTL_SECONDS = 90 * 24 * 60 * 60 // 90 days after the last thing that happened in it

export const SESSION_TTL_SECONDS = 90 * 24 * 60 * 60 // 90 days
const USAGE_TTL_SECONDS = 5 * 60 * 60
// A month's credit count only matters until the month ends; 40 days covers it.
const CREDITS_TTL_SECONDS = 40 * 24 * 60 * 60
// Stripe retries a failed delivery for up to three days, so we only need to
// remember which messages we have handled for a little longer than that.
export const EVENT_TTL_SECONDS = 7 * 24 * 60 * 60

export interface Store {
  getUser(id: string): Promise<User | undefined>
  getUserByEmail(email: string): Promise<User | undefined>
  putUser(user: User): Promise<void>
  deleteUser(id: string): Promise<void>
  createSession(userId: string, token: string): Promise<void>
  getSessionUserId(token: string): Promise<string | undefined>
  deleteSession(token: string): Promise<void>
  readUsage(userId: string): Promise<number[]>
  writeUsage(userId: string, times: number[]): Promise<void>
  // Phase 14: AI credits used in one month ("2026-11"). addCredits returns the new total.
  readCredits(userId: string, month: string): Promise<number>
  addCredits(userId: string, month: string, amount: number): Promise<number>
  // Phase 15: a parent's permission to use AI for one child profile. Only
  // the random profile id, when, and which wording; never a name.
  getConsent(userId: string, profileId: string): Promise<Consent | undefined>
  putConsent(userId: string, profileId: string, consent: Consent): Promise<void>
  deleteConsent(userId: string, profileId: string): Promise<void>
  listConsents(userId: string): Promise<string[]>
  getUserByStripeCustomer(customerId: string): Promise<User | undefined>
  putBuddyProfile(profile: BuddyProfile): Promise<void>
  getBuddyProfile(userId: string): Promise<BuddyProfile | undefined>
  listBuddyProfiles(): Promise<BuddyProfile[]>
  deleteBuddyProfile(userId: string): Promise<void>
  putBuddyThread(thread: BuddyThread): Promise<void>
  getBuddyThread(id: string): Promise<BuddyThread | undefined>
  // Every chat, or only the ones this person is in.
  listBuddyThreads(userId?: string): Promise<BuddyThread[]>
  deleteBuddyThread(id: string): Promise<void>
  putBuddyMessage(threadId: string, message: BuddyMessage): Promise<void>
  listBuddyMessages(threadId: string): Promise<BuddyMessage[]> // oldest first
  deleteBuddyMessage(threadId: string, messageId: string): Promise<void>
  // Stripe can deliver the same message twice. An id is marked only after
  // the message has been acted on, so if saving fails, Stripe's retry works.
  wasEventSeen(eventId: string): Promise<boolean>
  markEventSeen(eventId: string): Promise<void>
}

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase()
}

export function memoryStore(): Store {
  const users = new Map<string, User>()
  const sessions = new Map<string, string>()
  const usage = new Map<string, number[]>()
  const credits = new Map<string, number>()
  const consents = new Map<string, Consent>()
  const seenEvents = new Set<string>()
  const buddyProfiles = new Map<string, BuddyProfile>()
  const buddyThreads = new Map<string, { thread: BuddyThread; messages: Map<string, BuddyMessage>; goneAt: number }>()
  const aliveThread = (id: string) => {
    const row = buddyThreads.get(id)
    return row && row.goneAt > Date.now() ? row : undefined
  }
  const goneAt = () => Date.now() + BUDDY_TTL_SECONDS * 1000
  return {
    async getUser(id) {
      return users.get(id)
    },
    async getUserByEmail(email) {
      for (const u of users.values()) if (u.email === normaliseEmail(email)) return u
      return undefined
    },
    async putUser(user) {
      users.set(user.id, user)
    },
    async deleteUser(id) {
      users.delete(id)
      usage.delete(id)
      for (const key of credits.keys()) if (key.startsWith(`${id}:`)) credits.delete(key)
      for (const key of consents.keys()) if (key.startsWith(`${id}:`)) consents.delete(key)
      for (const [token, userId] of sessions) if (userId === id) sessions.delete(token)
    },
    async createSession(userId, token) {
      sessions.set(token, userId)
    },
    async getSessionUserId(token) {
      return sessions.get(token)
    },
    async deleteSession(token) {
      sessions.delete(token)
    },
    async readUsage(userId) {
      return usage.get(userId) ?? []
    },
    async writeUsage(userId, times) {
      usage.set(userId, times)
    },
    async readCredits(userId, month) {
      return credits.get(`${userId}:${month}`) ?? 0
    },
    async addCredits(userId, month, amount) {
      const total = (credits.get(`${userId}:${month}`) ?? 0) + amount
      credits.set(`${userId}:${month}`, total)
      return total
    },
    async getConsent(userId, profileId) {
      return consents.get(`${userId}:${profileId}`)
    },
    async putConsent(userId, profileId, consent) {
      consents.set(`${userId}:${profileId}`, consent)
    },
    async deleteConsent(userId, profileId) {
      consents.delete(`${userId}:${profileId}`)
    },
    async listConsents(userId) {
      return [...consents.keys()].filter((k) => k.startsWith(`${userId}:`)).map((k) => k.slice(userId.length + 1))
    },
    async getUserByStripeCustomer(customerId) {
      for (const u of users.values()) if (u.stripeCustomerId === customerId) return u
      return undefined
    },
    async putBuddyProfile(profile) {
      buddyProfiles.set(profile.userId, structuredClone(profile))
    },
    async getBuddyProfile(userId) {
      return structuredClone(buddyProfiles.get(userId))
    },
    async listBuddyProfiles() {
      return structuredClone([...buddyProfiles.values()])
    },
    async deleteBuddyProfile(userId) {
      buddyProfiles.delete(userId)
    },
    async putBuddyThread(thread) {
      buddyThreads.set(thread.id, { thread: structuredClone(thread), messages: aliveThread(thread.id)?.messages ?? new Map(), goneAt: goneAt() })
    },
    async getBuddyThread(id) {
      return structuredClone(aliveThread(id)?.thread)
    },
    async listBuddyThreads(userId) {
      const all = [...buddyThreads.keys()].flatMap((id) => aliveThread(id)?.thread ?? [])
      return structuredClone(all.filter((t) => !userId || t.studentId === userId || t.buddyId === userId))
    },
    async deleteBuddyThread(id) {
      buddyThreads.delete(id)
    },
    async putBuddyMessage(threadId, message) {
      const row = aliveThread(threadId)
      if (!row) return
      row.messages.set(message.id, structuredClone(message))
      row.goneAt = goneAt()
    },
    async listBuddyMessages(threadId) {
      return structuredClone([...(aliveThread(threadId)?.messages.values() ?? [])].sort((a, b) => a.at - b.at))
    },
    async deleteBuddyMessage(threadId, messageId) {
      aliveThread(threadId)?.messages.delete(messageId)
    },
    async wasEventSeen(eventId) {
      return seenEvents.has(eventId)
    },
    async markEventSeen(eventId) {
      seenEvents.add(eventId)
    },
  }
}

// Keys: user:<id>, email:<email> -> id, session:<token> -> id (expires),
// sessions:<id> = set of tokens, usage:<id> = JSON list of timestamps
// (expires), credits:<id>:<YYYY-MM> = AI credits used that month (expires),
// consent:<id>:<profile id> = a parent's permission for one child profile,
// buddy-profiles = hash of user id -> someone enrolled as a STEAM Buddy,
// buddy-thread:<id> = one chat, buddy-messages:<id> = hash of its messages
// (both expire 90 days after the last change), buddy-threads = set of every
// chat id, buddy-threads:<user id> = set of that person's chat ids,
// customer:<stripe id> -> id, event:<stripe id> (expires).
export function redisStore(redis: Redis): Store {
  return {
    async getUser(id) {
      return (await redis.get<User>(`user:${id}`)) ?? undefined
    },
    async getUserByEmail(email) {
      const id = await redis.get<string>(`email:${normaliseEmail(email)}`)
      return id ? this.getUser(id) : undefined
    },
    async putUser(user) {
      await redis.set(`user:${user.id}`, user)
      await redis.set(`email:${user.email}`, user.id)
      if (user.stripeCustomerId) await redis.set(`customer:${user.stripeCustomerId}`, user.id)
    },
    async deleteUser(id) {
      const user = await this.getUser(id)
      const tokens = await redis.smembers(`sessions:${id}`)
      const creditKeys = await redis.keys(`credits:${id}:*`)
      const consentKeys = await redis.keys(`consent:${id}:*`)
      const keys = [`user:${id}`, `sessions:${id}`, `usage:${id}`, ...creditKeys, ...consentKeys, ...tokens.map((t) => `session:${t}`)]
      if (user) keys.push(`email:${user.email}`)
      if (user?.stripeCustomerId) keys.push(`customer:${user.stripeCustomerId}`)
      await redis.del(...keys)
    },
    async createSession(userId, token) {
      await redis.set(`session:${token}`, userId, { ex: SESSION_TTL_SECONDS })
      await redis.sadd(`sessions:${userId}`, token)
    },
    async getSessionUserId(token) {
      return (await redis.get<string>(`session:${token}`)) ?? undefined
    },
    async deleteSession(token) {
      const userId = await redis.get<string>(`session:${token}`)
      await redis.del(`session:${token}`)
      if (userId) await redis.srem(`sessions:${userId}`, token)
    },
    async readUsage(userId) {
      return (await redis.get<number[]>(`usage:${userId}`)) ?? []
    },
    async writeUsage(userId, times) {
      await redis.set(`usage:${userId}`, times, { ex: USAGE_TTL_SECONDS })
    },
    async readCredits(userId, month) {
      return Number((await redis.get<number>(`credits:${userId}:${month}`)) ?? 0)
    },
    async addCredits(userId, month, amount) {
      // incrby is atomic, so two answers landing at once both count.
      const key = `credits:${userId}:${month}`
      const total = await redis.incrby(key, amount)
      await redis.expire(key, CREDITS_TTL_SECONDS)
      return total
    },
    async getConsent(userId, profileId) {
      return (await redis.get<Consent>(`consent:${userId}:${profileId}`)) ?? undefined
    },
    async putConsent(userId, profileId, consent) {
      await redis.set(`consent:${userId}:${profileId}`, consent)
    },
    async deleteConsent(userId, profileId) {
      await redis.del(`consent:${userId}:${profileId}`)
    },
    async listConsents(userId) {
      const prefix = `consent:${userId}:`
      return (await redis.keys(`${prefix}*`)).map((k) => k.slice(prefix.length))
    },
    async getUserByStripeCustomer(customerId) {
      const id = await redis.get<string>(`customer:${customerId}`)
      return id ? this.getUser(id) : undefined
    },
    async putBuddyProfile(profile) {
      await redis.hset('buddy-profiles', { [profile.userId]: profile })
    },
    async getBuddyProfile(userId) {
      return (await redis.hget<BuddyProfile>('buddy-profiles', userId)) ?? undefined
    },
    async listBuddyProfiles() {
      return Object.values((await redis.hgetall<Record<string, BuddyProfile>>('buddy-profiles')) ?? {})
    },
    async deleteBuddyProfile(userId) {
      await redis.hdel('buddy-profiles', userId)
    },
    async putBuddyThread(thread) {
      await redis.set(`buddy-thread:${thread.id}`, thread, { ex: BUDDY_TTL_SECONDS })
      await redis.expire(`buddy-messages:${thread.id}`, BUDDY_TTL_SECONDS)
      for (const key of ['buddy-threads', `buddy-threads:${thread.studentId}`, `buddy-threads:${thread.buddyId}`]) await redis.sadd(key, thread.id)
    },
    async getBuddyThread(id) {
      return (await redis.get<BuddyThread>(`buddy-thread:${id}`)) ?? undefined
    },
    async listBuddyThreads(userId) {
      const key = userId ? `buddy-threads:${userId}` : 'buddy-threads'
      const ids = await redis.smembers(key)
      if (ids.length === 0) return []
      const rows = await redis.mget<(BuddyThread | null)[]>(...ids.map((id) => `buddy-thread:${id}`))
      const gone = ids.filter((_, i) => !rows[i])
      for (const id of gone) await redis.srem(key, id) // expired by itself
      return rows.filter((r): r is BuddyThread => r !== null)
    },
    async deleteBuddyThread(id) {
      const thread = await this.getBuddyThread(id)
      await redis.del(`buddy-thread:${id}`, `buddy-messages:${id}`)
      await redis.srem('buddy-threads', id)
      if (thread) for (const who of [thread.studentId, thread.buddyId]) await redis.srem(`buddy-threads:${who}`, id)
    },
    async putBuddyMessage(threadId, message) {
      await redis.hset(`buddy-messages:${threadId}`, { [message.id]: message })
      for (const key of [`buddy-messages:${threadId}`, `buddy-thread:${threadId}`]) await redis.expire(key, BUDDY_TTL_SECONDS)
    },
    async listBuddyMessages(threadId) {
      const rows = (await redis.hgetall<Record<string, BuddyMessage>>(`buddy-messages:${threadId}`)) ?? {}
      return Object.values(rows).sort((a, b) => a.at - b.at)
    },
    async deleteBuddyMessage(threadId, messageId) {
      await redis.hdel(`buddy-messages:${threadId}`, messageId)
    },
    async wasEventSeen(eventId) {
      return (await redis.exists(`event:${eventId}`)) > 0
    },
    async markEventSeen(eventId) {
      await redis.set(`event:${eventId}`, 1, { ex: EVENT_TTL_SECONDS })
    },
  }
}
