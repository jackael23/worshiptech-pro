/**
 * 2026-11-17 (Jarvis): Firebase web config for Team sync (Google login + Firestore).
 *
 * Jack: i-paste dito ang config mula sa Firebase Console →
 *   Project settings → General → Your apps → Web app → "SDK setup and configuration" → Config.
 * These values identify the project; they are not passwords (every Firebase web app ships them).
 * What protects the data is firestore.rules. Habang walang laman ito, nakatago lang ang
 * Team sync at gumagana ang app gaya ng dati.
 */
// 2026-11-21 (Mira): project "worshiptech-pro" (Web app "WorshipTech-Pro Web").
export const firebaseConfig = {
  apiKey: "AIzaSyBgy5jwfKLH63fCot65xgkKPqGWkugy2to",
  authDomain: "worshiptech-pro.firebaseapp.com",
  projectId: "worshiptech-pro",
  appId: "1:1002359696946:web:bbcfcfd33dcdb07dabd62b",
};

export const isFirebaseConfigured = (): boolean => !!(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

/**
 * 2026-12-05 (Jarvis): Realtime Database for the ONLINE phone remote (live site, lib/remoteCloud.ts).
 * Jack: pagkatapos i-enable ang Realtime Database sa Firebase Console, ilagay ang URL nito sa `.env`:
 *   VITE_FIREBASE_DATABASE_URL=https://worshiptech-pro-default-rtdb.asia-southeast1.firebasedatabase.app
 * (hindi ito password). Kapag walang laman, walang online remote at gumagana ang lahat gaya ng dati
 * (sa web.app: "gumagana lang ang phone remote kapag naka-run ang app sa laptop").
 */
export const remoteDatabaseURL: string = (import.meta.env.VITE_FIREBASE_DATABASE_URL || "").trim();
