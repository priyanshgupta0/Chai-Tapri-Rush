import { GameConfig } from "./config";

export interface IStorageService {
  getBestScore(): number;
  saveBestScore(score: number): void;
  getUsername(): string;
  saveUsername(username: string): void;
}

/**
 * Safe localStorage wrapper for player username & offline best score (SRP).
 */
export class BrowserStorageService implements IStorageService {
  getBestScore(): number {
    if (typeof window === "undefined") return 0;
    try {
      const raw = window.localStorage.getItem(GameConfig.STORAGE_BEST_KEY);
      const parsed = Number.parseInt(raw ?? "", 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  saveBestScore(score: number): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(GameConfig.STORAGE_BEST_KEY, String(score));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  getUsername(): string {
    if (typeof window === "undefined") return "";
    try {
      return window.localStorage.getItem(GameConfig.STORAGE_USERNAME_KEY) ?? "";
    } catch {
      return "";
    }
  }

  saveUsername(username: string): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(GameConfig.STORAGE_USERNAME_KEY, username);
    } catch {
      // Ignore storage errors
    }
  }
}
