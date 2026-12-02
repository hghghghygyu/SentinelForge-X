import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { BLUEPRINT_LIMITS, UserAccount, UserRole } from '../types/sentinelforge';

const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
  'wlalaw289@gmail.com',
  'wassimna0@gmail.com',
]);

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserAccount | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  canOperateSecurity: boolean;
  canOperateDevOps: boolean;
  isSuperAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    void testConnection();

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const privateRef = doc(db, 'users', user.uid, 'private', 'info');
        const safeName = (user.displayName || user.email?.split('@')[0] || 'Operator')
          .trim()
          .slice(0, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
        const isBootAdmin =
          Boolean(user.emailVerified && user.email && BOOTSTRAPPED_ADMIN_EMAILS.has(user.email));

        const snap = await getDoc(userRef).catch((err) =>
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
        );

        let resolvedProfile: UserAccount;

        if (!snap.exists()) {
          const initialRole: UserRole = isBootAdmin ? 'SUPER_ADMIN' : 'VIEWER';
          const newDoc = {
            uid: user.uid,
            displayName: safeName,
            role: initialRole,
            enabled: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newDoc).catch((err) =>
            handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`)
          );
          resolvedProfile = {
            id: user.uid,
            uid: user.uid,
            displayName: safeName,
            role: initialRole,
            enabled: true,
          };
        } else {
          const data = snap.data();
          const currentRole = (data.role as UserRole) || 'VIEWER';
          const resolvedRole: UserRole =
            isBootAdmin && currentRole !== 'SUPER_ADMIN' ? 'SUPER_ADMIN' : currentRole;

          if (isBootAdmin && currentRole !== 'SUPER_ADMIN') {
            await updateDoc(userRef, {
              role: 'SUPER_ADMIN',
              enabled: true,
              updatedAt: serverTimestamp(),
            }).catch((err) =>
              handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`)
            );
          }

          resolvedProfile = {
            id: snap.id,
            uid: String(data.uid),
            displayName: String(data.displayName || safeName),
            role: resolvedRole,
            enabled: isBootAdmin ? true : Boolean(data.enabled),
            createdAt: data.createdAt,
            updatedAt: data.updatedAt,
          };
        }

        const privateSnap = await getDoc(privateRef).catch((err) =>
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}/private/info`)
        );

        const safeEmail = (user.email || 'operator@sentinelforge.local').slice(0, 160);
        if (!privateSnap.exists()) {
          await setDoc(privateRef, {
            uid: user.uid,
            email: safeEmail,
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) =>
            handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/private/info`)
          );
        } else {
          await updateDoc(privateRef, {
            email: safeEmail,
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }).catch((err) =>
            handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/private/info`)
          );
        }

        setProfile(resolvedProfile);
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to synchronize operator profile.'
        );
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.'
      );
    }
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
  };

  const role = profile?.role || 'VIEWER';
  const isSuperAdmin = role === 'SUPER_ADMIN';
  const canOperateSecurity = role === 'SUPER_ADMIN' || role === 'SECURITY_ADMIN';
  const canOperateDevOps = role === 'SUPER_ADMIN' || role === 'DEVOPS_ENGINEER';

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        authError,
        signInWithGoogle,
        signOut,
        canOperateSecurity,
        canOperateDevOps,
        isSuperAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
