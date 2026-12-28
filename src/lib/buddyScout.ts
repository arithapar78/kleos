// Phase 22, Feature 49: how Scout works out what to look for in a STEAM
// Buddy. It reads what is already on this phone and looks for words. No AI
// and no network, so it is free, works offline and shares nothing.

import { listAchievementsWithPhotos } from './achievements'
import { BUDDY_GRADES, BUDDY_INTERESTS, MAX_BUDDY_COLLEGES, MAX_BUDDY_INTERESTS } from './buddyTypes'
import { db } from './db'
import { getGoal } from './goal'
import { getHelperProfile, gradeFromGradYear } from './helperProfile'
import type { HelperProfile } from './helperTypes'
import { getResumeDetails } from './resumeDetails'
import type { Achievement } from './types'

type Interest = (typeof BUDDY_INTERESTS)[number]

const WORDS: Record<Interest, RegExp> = {
  Robotics: /\brobot|\bvex\b|\bfll\b|\bftc\b|\bfrc\b|\bfirst lego|\bdrone/i,
  Coding: /\bcoding\b|\bcoder?\b|\bcoded\b|\bprogramm|\bpython\b|\bjava(script)?\b|(?<!from )\bscratch\b|\bhackathon|\bcomputer science\b|\bsoftware\b|\bweb ?site|\bapp (?:dev|design)|\bdata science\b|\bUSACO\b/i,
  Engineering: /\bengineer|\bmaker ?space|\b3d print|\barchitect|\binvent(?:ion|or|ed)\b|\bcad\b|\bbridge build/i,
  Math: /\bmath|\balgebra\b|\bgeometry\b|\bcalculus\b|\bstatistics\b|\bamc ?\d|\bkumon\b/i,
  Biology: /\bbiolog|\bbiotech|\bbiomed|\bneuro|\bpre-?med|\bnurs(?:e|ing)\b|\bmedicine\b|\bgenetic|\banatomy\b|\bpublic health\b/i,
  Chemistry: /\bchemis|\bchemical/i,
  Physics: /\bphysics|\bastronom|\baerospace|\bastrophys/i,
  Environment: /\benvironment|\bclimate\b|\bsustainab|\brecycl|\bconservation\b|\becolog|\bcompost|\btree plant|\bclean ?up\b/i,
  Art: /\bart(?:s|ist|istic|work)?\b|\bpaint|\bdrawing\b|\bsculpt|\bphotograph|\bgraphic design|\bceramic|\billustrat|\banimation\b/i,
  Music: /\bmusic|\bpiano\b|\bviolin\b|\bcello\b|\bguitar\b|\borchestra\b|\bchoir\b|\bchorus\b|\bjazz\b|\bdrum|\bflute\b|\btrumpet\b|\bclarinet\b|\bsaxophone\b|\bsinging\b/i,
}

export interface ScoutFind {
  interest: string
  from: string[] // titles of achievements, or "your goal" and so on
}

export interface ScoutReading {
  achievementCount: number
  finds: ScoutFind[] // strongest first
  grade?: number
  colleges: string[]
}

export interface ScoutSources {
  achievements: Pick<Achievement, 'title' | 'note' | 'organisation' | 'role'>[]
  goal: string
  headline: string
  survey: Pick<HelperProfile, 'majors' | 'gradYear'>
  resumeGradYear: string
  colleges: string[]
}

export function readForBuddy(s: ScoutSources, now: Date = new Date()): ScoutReading {
  const texts = [
    { text: (s.survey.majors ?? []).join(', '), from: 'your college survey' },
    { text: s.goal, from: 'your goal' },
    { text: s.headline, from: 'your résumé headline' },
    ...s.achievements.map((a) => ({ text: [a.title, a.note, a.organisation, a.role].join('\n'), from: a.title })),
  ]
  const finds = BUDDY_INTERESTS.map((interest) => ({ interest, from: texts.filter((t) => WORDS[interest].test(t.text)).map((t) => t.from) }))
    .filter((f) => f.from.length > 0)
    .sort((a, b) => b.from.length - a.from.length)
    .slice(0, MAX_BUDDY_INTERESTS)
  const grade = gradeFromGradYear(s.survey.gradYear ?? (Number(s.resumeGradYear) || undefined), now)
  return {
    achievementCount: s.achievements.length,
    finds,
    grade: BUDDY_GRADES.find((g) => g === grade),
    colleges: s.colleges.slice(0, MAX_BUDDY_COLLEGES),
  }
}

export async function scoutForBuddy(): Promise<ScoutReading> {
  const [rows, goal, survey, resume, saved] = await Promise.all([
    listAchievementsWithPhotos(), getGoal(), getHelperProfile(), getResumeDetails(), db.savedColleges.toArray(),
  ])
  return readForBuddy({
    achievements: rows.map((r) => r.achievement), goal, survey,
    headline: resume?.headline ?? '', resumeGradYear: resume?.gradYear ?? '', colleges: saved.map((c) => c.id),
  })
}
