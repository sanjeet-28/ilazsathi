import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { setAccessToken, setUnauthorizedHandler } from '../services/apiClient';
import {
  fetchCurrentUserRequest,
  loginRequest,
  logoutRequest,
  registerDoctorRequest,
  registerPatientRequest,
  restoreSessionRequest,
  type RegistrationOutcome,
} from '../services/authService';
import type {
  AuthUser,
  LoginPayload,
  RegisterDoctorPayload,
  RegisterPatientPayload,
} from '../types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  photoNotice: string | null;
  clearPhotoNotice: () => void;
  login: (payload: LoginPayload) => Promise<AuthUser>;
  registerPatient: (payload: RegisterPatientPayload) => Promise<RegistrationOutcome>;
  registerDoctor: (payload: RegisterDoctorPayload) => Promise<RegistrationOutcome>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [photoNotice, setPhotoNotice] = useState<string | null>(null);

  const clearPhotoNotice = useCallback(() => {
    setPhotoNotice(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });

    let active = true;
    restoreSessionRequest()
      .then((restoredUser) => {
        if (active) {
          setUser(restoredUser);
        }
      })
      .finally(() => {
        if (active) {
          setIsInitializing(false);
        }
      });

    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<AuthUser> => {
    const authenticatedUser = await loginRequest(payload);
    setUser(authenticatedUser);
    return authenticatedUser;
  }, []);

  const registerPatient = useCallback(
    async (payload: RegisterPatientPayload): Promise<RegistrationOutcome> => {
      const outcome = await registerPatientRequest(payload);
      setPhotoNotice(outcome.photoNotice);
      return outcome;
    },
    [],
  );

  const registerDoctor = useCallback(
    async (payload: RegisterDoctorPayload): Promise<RegistrationOutcome> => {
      const outcome = await registerDoctorRequest(payload);
      setPhotoNotice(outcome.photoNotice);
      return outcome;
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutRequest();
    } finally {
      setAccessToken(null);
      setUser(null);
      setPhotoNotice(null);
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const freshUser = await fetchCurrentUserRequest();
      setUser(freshUser);
      return freshUser;
    } catch {
      setAccessToken(null);
      setUser(null);
      return null;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      photoNotice,
      clearPhotoNotice,
      login,
      registerPatient,
      registerDoctor,
      logout,
      refreshProfile,
    }),
    [
      user,
      isInitializing,
      photoNotice,
      clearPhotoNotice,
      login,
      registerPatient,
      registerDoctor,
      logout,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
