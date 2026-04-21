import React, { createContext, useState, useEffect, useContext } from 'react';
import { auth, firestore } from '../config/firebase';
import { 
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut, 
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail   // ✅ ADDED
} from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const AuthContext = createContext({});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  // ---------------- REGISTER ----------------
  const register = async (email, password, role, fullName) => {
    setLoading(true);
    setAuthError(null);

    try {
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      await updateProfile(user, {
        displayName: fullName
      });

      await setDoc(doc(firestore, 'users', user.uid), {
        fullName,
        email,
        role,
        createdAt: new Date().toISOString(),
        uid: user.uid
      });

      setCurrentUser(user);
      setUserRole(role);
      setLoading(false);

      return { user, role };

    } catch (err) {
      setCurrentUser(null);
      setUserRole(null);
      setLoading(false);
      setAuthError(err.message);
      throw err;
    }
  };

  // ---------------- LOGIN ----------------
  const login = async (email, password) => {
    setLoading(true);
    setAuthError(null);

    try {
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      setCurrentUser(user);

      const userDoc = await getDoc(doc(firestore, 'users', user.uid));

      if (userDoc.exists()) {
        const userData = userDoc.data();
        setUserRole(userData.role);
        setLoading(false);
        return { user, role: userData.role };
      } else {
        setUserRole(null);
        setLoading(false);
        throw new Error("User document not found in Firestore");
      }

    } catch (err) {
      setCurrentUser(null);
      setUserRole(null);
      setLoading(false);
      setAuthError(err.message);
      throw err;
    }
  };

  // ---------------- RESET PASSWORD ✅ ----------------
  const resetPassword = async (email) => {
    try {
      await sendPasswordResetEmail(auth, email);
      console.log("✅ Password reset email sent");
      return true;
    } catch (err) {
      console.error("❌ Reset password error:", err);
      throw err;
    }
  };

  // ---------------- LOGOUT ----------------
  const logout = async () => {
    try {
      setUserRole(null);
      setCurrentUser(null);
      await signOut(auth);
    } catch (err) {
      console.error('Logout error:', err);
      throw err;
    }
  };

  // ---------------- GET USER DATA ----------------
  const getUserData = async (uid) => {
    try {
      const userDoc = await getDoc(doc(firestore, 'users', uid));
      return userDoc.exists() ? userDoc.data() : null;
    } catch (err) {
      console.error(err);
      return null;
    }
  };

  // ---------------- UPDATE PROFILE ----------------
  const updateUserProfile = async (updates) => {
    try {
      if (currentUser) {
        if (updates.displayName || updates.photoURL) {
          await updateProfile(currentUser, updates);
        }

        await setDoc(doc(firestore, 'users', currentUser.uid), updates, { merge: true });
        return true;
      }
      return false;
    } catch (err) {
      console.error(err);
      throw err;
    }
  };

  // ---------------- AUTH STATE ----------------
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);

      if (user) {
        try {
          const userDoc = await getDoc(doc(firestore, 'users', user.uid));

          if (userDoc.exists()) {
            setUserRole(userDoc.data().role);
          } else {
            setUserRole(null);
            setAuthError("User role not found");
          }
        } catch (err) {
          setUserRole(null);
          setAuthError(err.message);
        }
      } else {
        setUserRole(null);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // ---------------- LOADING UI ----------------
  if (loading) {
    return (
      <div style={{
        width: "100%",
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 24
      }}>
        Loading authentication...
      </div>
    );
  }

  // ---------------- ERROR UI ----------------
  if (authError) {
    return (
      <div style={{ color: "red", textAlign: "center", marginTop: "50px" }}>
        <h2>Authentication Error</h2>
        <p>{authError}</p>
        <button onClick={() => window.location.reload()}>
          Retry
        </button>
      </div>
    );
  }

  const value = {
    currentUser,
    userRole,
    login,
    logout,
    register,
    getUserData,
    updateUserProfile,
    resetPassword   // ✅ INCLUDED
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};