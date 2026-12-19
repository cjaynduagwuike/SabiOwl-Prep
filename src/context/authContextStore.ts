import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type {
  Department,
  Institution,
  ProfileRow,
} from '../types/database'

export type AppRole = 'student' | 'admin' | 'judge_demo'

export interface ProfileWithCatalog extends ProfileRow {
  institution: Institution | null
  department: Department | null
}

export interface AuthContextValue {
  session: Session | null
  user: User | null
  isAnonymous: boolean
  profile: ProfileWithCatalog | null
  role: AppRole
  isAdmin: boolean
  loading: boolean
  actionLoading: boolean
  error: string | null
  refreshProfile: (userId?: string) => Promise<void>
  startJudgeDemo: () => Promise<void>
  resetJudgeDemo: () => Promise<void>
  signOut: () => Promise<void>
  clearError: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
