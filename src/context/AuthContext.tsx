import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { resetDemoWorkspace } from '../lib/demoWorkspace'
import { notifyStudyChanged } from '../lib/studyRefresh'
import type { Department, Institution } from '../types/database'
import {
  AuthContext,
  type AppRole,
  type AuthContextValue,
  type ProfileWithCatalog,
} from './authContextStore'

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : 'An unexpected authentication error occurred.'
}

async function loadProfile(userId: string): Promise<ProfileWithCatalog> {
  const { data: row, error } = await supabase
    .from('profiles')
    .select(
      'id, display_name, first_name, avatar_url, institution_id, department_id, level, study_pace, weekly_budget_hours, baseline_readiness, baseline_date, is_admin, created_at',
    )
    .eq('id', userId)
    .maybeSingle()

  if (error) {
    throw error
  }
  if (!row) {
    throw new Error('Your profile row is unavailable. The signup profile trigger may not have completed.')
  }

  const [institutionResult, departmentResult] = await Promise.all([
    row.institution_id
      ? supabase.from('institutions').select('id, name, slug').eq('id', row.institution_id).maybeSingle()
      : null,
    row.department_id
      ? supabase.from('departments').select('id, institution_id, name, code').eq('id', row.department_id).maybeSingle()
      : null,
  ])
  if (institutionResult?.error) throw institutionResult.error
  if (departmentResult?.error) throw departmentResult.error
  const institution: Institution | null = institutionResult?.data ?? null
  const department: Department | null = departmentResult?.data ?? null

  return { ...row, institution, department }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<ProfileWithCatalog | null>(null)
  const [profileLoadedFor, setProfileLoadedFor] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const authEventVersion = useRef(0)
  const profileRequestVersion = useRef(0)
  const authUserId = useRef<string | null>(null)

  useEffect(() => {
    let active = true
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventVersion.current += 1
      if (active) {
        const nextUserId = nextSession?.user.id ?? null
        if (nextUserId !== authUserId.current) {
          authUserId.current = nextUserId
          profileRequestVersion.current += 1
          setProfile(null)
          setProfileLoadedFor(null)
        }
        setSession(nextSession)
        setAuthLoading(false)
        setError(null)
      }
    })

    void supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active || authEventVersion.current > 0) {
          return
        }
        if (sessionError) {
          setError(sessionError.message)
          authUserId.current = null
          setSession(null)
        } else {
          authUserId.current = data.session?.user.id ?? null
          setSession(data.session)
        }
        setAuthLoading(false)
      })
      .catch((sessionError: unknown) => {
        if (active && authEventVersion.current === 0) {
          setError(messageFromError(sessionError))
          authUserId.current = null
          setSession(null)
          setAuthLoading(false)
        }
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const refreshProfile = useCallback(async (requestedUserId?: string) => {
    const userId = requestedUserId ?? session?.user.id
    const requestVersion = ++profileRequestVersion.current

    if (!userId) {
      setProfile(null)
      setProfileLoadedFor(null)
      return
    }

    setProfileLoadedFor(null)
    try {
      const nextProfile = await loadProfile(userId)
      if (profileRequestVersion.current === requestVersion) {
        setProfile(nextProfile)
        setProfileLoadedFor(userId)
        setError(null)
      }
    } catch (loadError: unknown) {
      if (profileRequestVersion.current === requestVersion) {
        setProfile(null)
        setProfileLoadedFor(userId)
        setError(messageFromError(loadError))
      }
      throw loadError
    }
  }, [session?.user.id])

  useEffect(() => {
    const userId = session?.user.id
    const requestVersion = ++profileRequestVersion.current
    let active = true

    if (!userId) {
      return () => {
        active = false
      }
    }

    void loadProfile(userId)
      .then((nextProfile) => {
        if (active && profileRequestVersion.current === requestVersion) {
          setProfile(nextProfile)
          setProfileLoadedFor(userId)
          setError(null)
        }
      })
      .catch((loadError: unknown) => {
        if (active && profileRequestVersion.current === requestVersion) {
          setProfile(null)
          setProfileLoadedFor(userId)
          setError(messageFromError(loadError))
        }
      })

    return () => {
      active = false
    }
  }, [session?.user.id])

  const user = session?.user ?? null
  const isAnonymous = Boolean(user?.is_anonymous)
  const currentProfile = profile?.id === user?.id ? profile : null
  const institutionId = currentProfile?.institution_id
  const isAdmin =
    currentProfile?.is_admin === true || user?.app_metadata.role === 'admin'
  const role: AppRole = isAnonymous
    ? 'judge_demo'
    : isAdmin
      ? 'admin'
      : 'student'

  const startJudgeDemo = useCallback(async () => {
    setError(null)
    setActionLoading(true)
    try {
      let demoUser = user?.is_anonymous ? user : null
      if (!demoUser) {
        const { data, error: signInError } = await supabase.auth.signInAnonymously()
        if (signInError) throw signInError
        if (!data.user) throw new Error('Supabase did not return an anonymous user.')
        demoUser = data.user
      }

      const { error: demoError } = await supabase.rpc('init_judge_demo')
      if (demoError) {
        throw demoError
      }
      await refreshProfile(demoUser.id)
    } catch (demoError: unknown) {
      setError(messageFromError(demoError))
      throw demoError
    } finally {
      setActionLoading(false)
    }
  }, [refreshProfile, user])

  const resetJudgeDemo = useCallback(async () => {
    if (!user?.is_anonymous || !institutionId) {
      const invalidRoleError = new Error('Restart demo is available only in an anonymous Judge Demo session.')
      setError(invalidRoleError.message)
      throw invalidRoleError
    }

    setError(null)
    setActionLoading(true)
    try {
      const { error: resetError } = await supabase.rpc('reset_judge_demo')
      if (resetError) {
        throw resetError
      }
      await resetDemoWorkspace(user.id, institutionId)
      window.sessionStorage.removeItem(`sabiowl:demo_bounty_previews:${user.id}`)
      await refreshProfile(user.id)
      notifyStudyChanged()
    } catch (resetError: unknown) {
      setError(messageFromError(resetError))
      throw resetError
    } finally {
      setActionLoading(false)
    }
  }, [institutionId, refreshProfile, user])

  const signOut = useCallback(async () => {
    setError(null)
    setActionLoading(true)
    try {
      const { error: signOutError } = await supabase.auth.signOut()
      if (signOutError) {
        throw signOutError
      }
      profileRequestVersion.current += 1
      setSession(null)
      setProfile(null)
      setProfileLoadedFor(null)
    } catch (signOutError: unknown) {
      setError(messageFromError(signOutError))
      throw signOutError
    } finally {
      setActionLoading(false)
    }
  }, [])

  const clearError = useCallback(() => setError(null), [])
  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      isAnonymous,
      profile: currentProfile,
      role,
      isAdmin,
      loading:
        authLoading || Boolean(user && profileLoadedFor !== user.id),
      actionLoading,
      error,
      refreshProfile,
      startJudgeDemo,
      resetJudgeDemo,
      signOut,
      clearError,
    }),
    [
      session,
      user,
      isAnonymous,
      currentProfile,
      role,
      isAdmin,
      authLoading,
      profileLoadedFor,
      actionLoading,
      error,
      refreshProfile,
      startJudgeDemo,
      resetJudgeDemo,
      signOut,
      clearError,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
