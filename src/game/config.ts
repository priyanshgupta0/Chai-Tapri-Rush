import type { ChaiType } from "./types";

export const GameConfig = Object.freeze({
  SEAT_COUNT: 3,
  MOBILE_SEAT_COUNT: 3,
  DESKTOP_SEAT_COUNT: 5,
  MAX_LIVES: 3,
  POINTS_RIGHT: 10,
  POINTS_WRONG: 5,
  KETTLE_CAPACITY: 5,
  BREW_DURATION_MS: 3000,
  POUR_ANIMATION_MS: 520,
  BASE_PATIENCE_MS: 8000,
  MIN_PATIENCE_MS: 3600,
  PATIENCE_STEP_MS: 900,
  BASE_SPAWN_MS: 2300,
  MIN_SPAWN_MS: 850,
  SPAWN_STEP_MS: 300,
  FIRST_SPAWN_DELAY_MS: 350,
  WAVE_DURATION_MS: 30000,
  RUSH_HOUR_INTERVAL_MS: 45000,
  RUSH_HOUR_DURATION_MS: 5000,
  CUSTOMER_EXIT_MS: 360,
  CUSTOMER_ANGRY_MS: 420,
  STORAGE_BEST_KEY: "chai_tapri_rush_best_v1",
  STORAGE_USERNAME_KEY: "chai_tapri_rush_username_v1",
  CHAI_TYPES: Object.freeze<readonly ChaiType[]>([
    { id: "kadak", label: "Kadak" },
    { id: "kam_cheeni", label: "Kam Cheeni" },
    { id: "adrak", label: "Adrak" }
  ]),
  CUSTOMER_AVATARS: Object.freeze([
    "👨🏽",
    "👩🏽",
    "🧑🏽",
    "👵🏽",
    "🧔🏽",
    "👨🏽‍💻",
    "👩🏽‍💼",
    "🧕🏽",
    "👴🏽",
    "👩🏽‍🎨"
  ]),
  HAPPY_LINES: Object.freeze(["Waah!", "Ek number!", "Mast chai!", "Shukriya!"]),
  ANGRY_LINES: Object.freeze(["Arre yaar!", "Yeh kya diya!", "Galat chai!"])
});
