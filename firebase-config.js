// firebase-config.js
// Configuração centralizada do Firebase (SDK Modular) para o Sommeli-eh (Fase 4A - Plano Spark Free)

import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  signOut, 
  onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  getDocs, 
  deleteDoc, 
  writeBatch,
  serverTimestamp 
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBvbMnMSadHRB0KQ0TxvX6lPqKoPRpLyQE",
  authDomain: "sommeli-eh.firebaseapp.com",
  projectId: "sommeli-eh",
  storageBucket: "sommeli-eh.firebasestorage.app",
  messagingSenderId: "633951483839",
  appId: "1:633951483839:web:31a6969df4021f9b20130a"
};

// Inicialização segura do Firebase (Auth + Firestore)
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
const dbCloud = getFirestore(app);

export {
  app,
  auth,
  googleProvider,
  dbCloud,
  // Auth helpers
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  // Firestore helpers
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  writeBatch,
  serverTimestamp
};