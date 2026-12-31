import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { ApiError, getCurrentUser, logoutUser } from '../services/api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState(null)
  const sessionRequestId = useRef(0)

  const refreshSession = useCallback(async () => {
    const requestId = ++sessionRequestId.current
    setStatus('loading')
    setError(null)

    try {
      const response = await getCurrentUser()
      if (requestId !== sessionRequestId.current) {
        return null
      }
      setUser(response.user)
      setStatus('authenticated')
      return response.user
    } catch (requestError) {
      if (requestId !== sessionRequestId.current) {
        return null
      }

      if (requestError instanceof ApiError && requestError.status === 401) {
        setUser(null)
        setStatus('anonymous')
        return null
      }

      const sessionError =
        requestError instanceof Error
          ? requestError
          : new Error('Could not verify the current session.')
      setUser(null)
      setError(sessionError)
      setStatus('error')
      return null
    }
  }, [])

  useEffect(() => {
    void refreshSession()
  }, [refreshSession])

  const setAuthenticatedUser = useCallback((authenticatedUser) => {
    sessionRequestId.current += 1
    setUser(authenticatedUser)
    setError(null)
    setStatus('authenticated')
  }, [])

  const logout = useCallback(async () => {
    const requestId = ++sessionRequestId.current
    await logoutUser()
    if (requestId !== sessionRequestId.current) {
      return
    }
    setUser(null)
    setError(null)
    setStatus('anonymous')
  }, [])

  const value = useMemo(
    () => ({
      error,
      logout,
      refreshSession,
      setAuthenticatedUser,
      status,
      user,
    }),
    [error, logout, refreshSession, setAuthenticatedUser, status, user],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider.')
  }
  return context
}
