"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WebAudioService } from "@/game/AudioService";
import { GameConfig } from "@/game/config";
import { Counter } from "@/game/Counter";
import { WaveDifficultyPolicy } from "@/game/DifficultyPolicy";
import { ChaiTapriEngine } from "@/game/GameEngine";
import { KettleStation } from "@/game/KettleStation";
import { HttpLeaderboardClient } from "@/game/LeaderboardClient";
import { BrowserStorageService } from "@/game/StorageService";
import type {
  ChaiId,
  FeedbackEvent,
  GameOverSummary,
  GameSnapshot,
  KettleSnapshot,
  PourEvent
} from "@/game/types";
import type { LeaderboardSnapshot } from "@/lib/db/LeaderboardRepository";
import { LeaderboardPanel } from "./LeaderboardPanel";

const USERNAME_REGEX = /^[a-zA-Z0-9 _-]+$/;
const DESKTOP_BREAKPOINT_PX = 860;
const SEAT_HOTKEYS = ["A", "S", "D", "F", "G"];
const CHAI_HOTKEYS: Record<ChaiId, string> = {
  kadak: "1",
  kam_cheeni: "2",
  adrak: "3"
};
const REFILL_HOTKEYS: Record<ChaiId, string> = {
  kadak: "Q",
  kam_cheeni: "W",
  adrak: "E"
};

function createInitialKettles(): readonly KettleSnapshot[] {
  return GameConfig.CHAI_TYPES.map((chai) => ({
    chaiId: chai.id,
    label: chai.label,
    cups: GameConfig.KETTLE_CAPACITY,
    maxCups: GameConfig.KETTLE_CAPACITY,
    status: "ready",
    brewProgress: 1,
    brewRemainingSec: 0
  }));
}

function createInitialSnapshot(bestScore: number, seatCount: number): GameSnapshot {
  return {
    phase: "START",
    score: 0,
    bestScore,
    lives: GameConfig.MAX_LIVES,
    maxLives: GameConfig.MAX_LIVES,
    wave: 1,
    nextWaveSec: 30,
    rushHourActive: false,
    rushHourRemainingSec: 0,
    servedCount: 0,
    seatCount,
    selectedChaiId: null,
    seats: new Array(seatCount).fill(null),
    kettles: createInitialKettles(),
    lifeLostSerial: 0
  };
}

function detectSeatCount(): number {
  if (typeof window === "undefined") return GameConfig.MOBILE_SEAT_COUNT;
  return window.innerWidth >= DESKTOP_BREAKPOINT_PX
    ? GameConfig.DESKTOP_SEAT_COUNT
    : GameConfig.MOBILE_SEAT_COUNT;
}

export function ChaiTapriGame() {
  const storageRef = useRef<BrowserStorageService | null>(null);
  const audioRef = useRef<WebAudioService | null>(null);
  const leaderboardClientRef = useRef<HttpLeaderboardClient | null>(null);
  const engineRef = useRef<ChaiTapriEngine | null>(null);
  // Server-issued game session for the current run; the score submit must reference it
  const sessionPromiseRef = useRef<Promise<string | null> | null>(null);

  const [snapshot, setSnapshot] = useState<GameSnapshot>(() =>
    createInitialSnapshot(0, GameConfig.MOBILE_SEAT_COUNT)
  );
  const [feedbacks, setFeedbacks] = useState<FeedbackEvent[]>([]);
  const [pours, setPours] = useState<PourEvent[]>([]);
  const [glassSteams, setGlassSteams] = useState<PourEvent[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [gameOverSummary, setGameOverSummary] = useState<GameOverSummary | null>(null);
  const [muted, setMuted] = useState(false);

  // One-time username onboarding & live leaderboard state
  const [savedUsername, setSavedUsername] = useState("");
  const [usernameInput, setUsernameInput] = useState("");
  const [editingUsername, setEditingUsername] = useState(true);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);

  const [showStartLeaderboard, setShowStartLeaderboard] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardSnapshot | null>(null);
  const [lbLoading, setLbLoading] = useState(false);
  const [lbError, setLbError] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const prevLifeSerialRef = useRef(0);
  const [lostHeartIndex, setLostHeartIndex] = useState<number | null>(null);

  const loadLeaderboard = useCallback(async (usernameForRank?: string) => {
    const client = leaderboardClientRef.current;
    if (!client) return;
    setLbLoading(true);
    const res = await client.fetchLeaderboard(usernameForRank);
    setLbLoading(false);
    if (res.ok && res.leaderboard) {
      setLeaderboard(res.leaderboard);
      setLbError(null);
    } else {
      setLbError(res.error ?? "Leaderboard abhi available nahi hai.");
    }
  }, []);

  useEffect(() => {
    const storage = new BrowserStorageService();
    const audio = new WebAudioService();
    const client = new HttpLeaderboardClient();
    storageRef.current = storage;
    audioRef.current = audio;
    leaderboardClientRef.current = client;

    const existingName = storage.getUsername().trim();
    if (existingName) {
      setSavedUsername(existingName);
      setUsernameInput(existingName);
      setEditingUsername(false);
    }

    const initialSeatCount = detectSeatCount();

    const engine = new ChaiTapriEngine({
      counter: new Counter(initialSeatCount),
      kettles: new KettleStation(
        GameConfig.KETTLE_CAPACITY,
        GameConfig.BREW_DURATION_MS
      ),
      difficulty: new WaveDifficultyPolicy(GameConfig),
      audio,
      storage,
      callbacks: {
        onSnapshot: (next) => {
          setSnapshot(next);
        },
        onFeedback: (evt) => {
          setFeedbacks((prev) => [...prev, evt]);
          window.setTimeout(() => {
            setFeedbacks((prev) => prev.filter((item) => item.id !== evt.id));
          }, 760);
        },
        onPour: (evt) => {
          setPours((prev) => [...prev, evt]);
          setGlassSteams((prev) => [...prev, evt]);
          window.setTimeout(() => {
            setPours((prev) => prev.filter((item) => item.id !== evt.id));
          }, GameConfig.POUR_ANIMATION_MS);
          window.setTimeout(() => {
            setGlassSteams((prev) => prev.filter((item) => item.id !== evt.id));
          }, 800);
        },
        onToast: (msg) => {
          setToastMessage(msg);
          if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
          }
          toastTimerRef.current = window.setTimeout(() => {
            setToastMessage(null);
          }, 1600);
        },
        onGameOver: (summary) => {
          setGameOverSummary(summary);
          const activeUser = storage.getUsername().trim();
          const sessionPromise = sessionPromiseRef.current;
          sessionPromiseRef.current = null;
          if (activeUser && sessionPromise) {
            setLbLoading(true);
            void sessionPromise
              .then((sessionId) =>
                sessionId
                  ? client.submitScore({
                      username: activeUser,
                      score: summary.score,
                      servedCount: summary.servedCount,
                      wave: summary.wave,
                      sessionId
                    })
                  : { ok: false, error: "Score sync nahi ho paaya." }
              )
              .then((res) => {
                setLbLoading(false);
                if (res.ok && res.leaderboard) {
                  setLeaderboard(res.leaderboard);
                  setLbError(null);
                } else if (res.error) {
                  setLbError(res.error);
                }
                if (res.profile && res.profile.bestScore > summary.bestScore) {
                  engine.syncBestScore(res.profile.bestScore);
                }
              });
          }
        }
      }
    });

    engineRef.current = engine;
    setSnapshot(engine.getSnapshot());
    void loadLeaderboard(existingName || undefined);

    const handleResize = () => {
      if (engineRef.current?.getPhase() !== "PLAYING") {
        engineRef.current?.setSeatCount(detectSeatCount());
      }
    };

    const preventDoubleTapZoom = (e: Event) => e.preventDefault();
    window.addEventListener("resize", handleResize);
    document.addEventListener("dblclick", preventDoubleTapZoom, { passive: false });
    document.addEventListener("gesturestart", preventDoubleTapZoom, { passive: false });

    return () => {
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("dblclick", preventDoubleTapZoom);
      document.removeEventListener("gesturestart", preventDoubleTapZoom);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, [loadLeaderboard]);

  // Desktop keyboard controls (1/2/3 pick chai, Q/W/E refill stove, A/S/D/F/G serve seats)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const engine = engineRef.current;
      if (!engine || engine.getPhase() !== "PLAYING") return;

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "1") {
        engine.selectChai("kadak");
      } else if (key === "2") {
        engine.selectChai("kam_cheeni");
      } else if (key === "3") {
        engine.selectChai("adrak");
      } else if (key === "q") {
        engine.brewChai("kadak");
      } else if (key === "w") {
        engine.brewChai("kam_cheeni");
      } else if (key === "e") {
        engine.brewChai("adrak");
      } else {
        const seatIndex = SEAT_HOTKEYS.findIndex((hk) => hk.toLowerCase() === key);
        if (seatIndex !== -1 && seatIndex < engine.getSnapshot().seatCount) {
          engine.tapSeat(seatIndex);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // 60fps delta-time game loop while PLAYING
  useEffect(() => {
    if (snapshot.phase !== "PLAYING") return;

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = now - lastTime;
      lastTime = now;
      engineRef.current?.update(dt);
      if (engineRef.current?.getPhase() === "PLAYING") {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [snapshot.phase]);

  // Trigger heart pulse animation when a life is lost
  useEffect(() => {
    if (snapshot.lifeLostSerial > prevLifeSerialRef.current) {
      prevLifeSerialRef.current = snapshot.lifeLostSerial;
      setLostHeartIndex(snapshot.lives);
      const timer = window.setTimeout(() => setLostHeartIndex(null), 420);
      return () => window.clearTimeout(timer);
    }
  }, [snapshot.lifeLostSerial, snapshot.lives]);

  const handleStartWithUsername = async () => {
    const engine = engineRef.current;
    const storage = storageRef.current;
    const client = leaderboardClientRef.current;
    if (!engine || !storage || !client) return;

    const targetSeats = detectSeatCount();

    if (!editingUsername && savedUsername) {
      setGameOverSummary(null);
      setFeedbacks([]);
      setPours([]);
      setGlassSteams([]);
      beginServerSession();
      engine.startGame(targetSeats);
      return;
    }

    const cleaned = usernameInput.trim().replace(/\s+/g, " ");
    if (cleaned.length < 2 || cleaned.length > 20 || !USERNAME_REGEX.test(cleaned)) {
      setUsernameError("Naam 2 se 20 akshar ka rakho (letters, numbers, space, _ ya -).");
      return;
    }

    setUsernameError(null);
    setIsRegistering(true);
    const res = await client.registerPlayer(cleaned);
    setIsRegistering(false);

    if (!res.ok && res.status === 400) {
      setUsernameError(res.error ?? "Naam sahi nahi hai, dobara try karo.");
      return;
    }

    storage.saveUsername(cleaned);
    setSavedUsername(cleaned);
    setUsernameInput(cleaned);
    setEditingUsername(false);

    if (!res.ok && res.error) {
      setLbError(res.error);
    } else if (res.profile && res.profile.bestScore > 0) {
      engine.syncBestScore(res.profile.bestScore);
    }

    setGameOverSummary(null);
    setFeedbacks([]);
    setPours([]);
    setGlassSteams([]);
    beginServerSession();
    engine.startGame(targetSeats);
  };

  const beginServerSession = () => {
    const username = storageRef.current?.getUsername().trim();
    const client = leaderboardClientRef.current;
    sessionPromiseRef.current = username && client ? client.startSession(username) : null;
  };

  const handleReplay = () => {
    setGameOverSummary(null);
    setFeedbacks([]);
    setPours([]);
    setGlassSteams([]);
    beginServerSession();
    engineRef.current?.startGame(detectSeatCount());
  };

  const handleToggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.unlock();
    setMuted(audio.toggleMute());
  };

  const selectedChai = GameConfig.CHAI_TYPES.find((c) => c.id === snapshot.selectedChaiId);

  return (
    <main className="game-shell">
      <div className="tapri-awning" aria-hidden="true" />

      {/* Top HUD */}
      <header className="hud">
        <div className="hud-lives" aria-label="Bachi hui jaan">
          {Array.from({ length: snapshot.maxLives }, (_, i) => {
            const isAlive = i < snapshot.lives;
            const pulseHit = lostHeartIndex === i;
            return (
              <span
                key={i}
                className={`heart ${isAlive ? "" : "lost"} ${pulseHit ? "pulse-hit" : ""}`}
              >
                ❤️
              </span>
            );
          })}
        </div>

        <div className="hud-center">
          <div className="wave-pill">Bheed {snapshot.wave}x</div>
          <div className="wave-timer">Tezi mein {snapshot.nextWaveSec}s</div>
        </div>

        <div className="hud-right">
          <div className="score-box">
            <div className="score-label">Score</div>
            <div className="score-value">{snapshot.score}</div>
          </div>
          <button
            className="icon-btn"
            type="button"
            onClick={handleToggleMute}
            aria-label="Awaaz band ya chalu karo"
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
      </header>

      {/* Responsive Tapri Workspace: single column mobile, 2 columns desktop */}
      <div className="tapri-workspace">
        <div className="tapri-main">
          {/* Roadside Tapri Stage */}
          <section className="tapri-stage">
            <div className="stall-backdrop">
              <div className="fairy-lights" aria-hidden="true">
                <span className="bulb" />
                <span className="bulb" />
                <span className="bulb" />
                <span className="bulb" />
                <span className="bulb" />
                <span className="bulb" />
                <span className="bulb" />
              </div>
              <div className="stall-sign-row">
                <div className="stall-board">
                  <span>☕</span>
                  <span className="stall-board-title">CHAI TAPRI</span>
                </div>
                <div className="kettle-decor">
                  <span className="steam-wisp">♨️</span>
                  <span>{savedUsername ? `@${savedUsername}` : "Garma-Garam"}</span>
                </div>
              </div>
            </div>

            {snapshot.rushHourActive ? (
              <div className="rush-hour-banner">
                🔥 RUSH HOUR! 2x Tezi • 2x Points ({snapshot.rushHourRemainingSec}s)
              </div>
            ) : (
              <div className={`stage-toast ${toastMessage ? "visible" : ""}`}>
                {toastMessage ?? ""}
              </div>
            )}

            <div className="counter-zone">
              <div
                className="seats-row"
                style={{ ["--seat-count" as string]: String(snapshot.seatCount) }}
              >
                {snapshot.seats.map((customer, seatIndex) => {
                  const seatFeedbacks = feedbacks.filter((f) => f.seatIndex === seatIndex);
                  const seatPours = pours.filter((p) => p.seatIndex === seatIndex);
                  const hasWrongShake = seatFeedbacks.some(
                    (f) => f.tone === "bad" || f.tone === "timeout"
                  );
                  const serveReady = Boolean(
                    customer && snapshot.selectedChaiId && customer.state === "waiting"
                  );

                  const patienceClass =
                    customer && customer.patienceRatio <= 0.28
                      ? "danger"
                      : customer && customer.patienceRatio <= 0.55
                        ? "warn"
                        : "";

                  return (
                    <div
                      key={seatIndex}
                      className={`seat-slot ${customer ? "occupied" : ""} ${serveReady ? "serve-ready" : ""} ${hasWrongShake ? "shake" : ""}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        engineRef.current?.tapSeat(seatIndex);
                      }}
                    >
                      <span className="seat-hotkey">{SEAT_HOTKEYS[seatIndex] ?? seatIndex + 1}</span>

                      {customer ? (
                        <>
                          <div className={`order-bubble chai-${customer.orderType.id}`}>
                            <div className={`mini-cup ${customer.orderType.id}`} />
                            <div className="order-name">{customer.orderType.label}</div>
                          </div>

                          <div
                            className={`customer-figure ${customer.state === "leaving_happy" ? "happy" : ""} ${customer.reactionEmoji === "😠" || customer.state === "leaving_timeout" ? "angry" : ""}`}
                          >
                            <div className="customer-avatar">{customer.avatar}</div>
                            {customer.reactionEmoji && (
                              <div className="customer-reaction-badge">
                                {customer.reactionEmoji}
                              </div>
                            )}
                          </div>

                          <div className="patience-wrap">
                            <div
                              className={`patience-fill ${patienceClass}`}
                              style={{ transform: `scaleX(${customer.patienceRatio.toFixed(4)})` }}
                            />
                          </div>
                          <div className="tapri-stool" />
                        </>
                      ) : (
                        <>
                          <span className="seat-empty-label">Khaali</span>
                          <div className="tapri-stool" />
                        </>
                      )}

                      {seatPours.map((pour) => (
                        <div key={pour.id} className="pour-overlay">
                          <div className="pour-kettle" />
                          <div className={`pour-stream ${pour.chaiId}`} />
                        </div>
                      ))}

                      {seatFeedbacks.map((fb) => (
                        <div key={fb.id} className={`float-feedback ${fb.tone}`}>
                          {fb.text}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>

              <div className="wood-counter" aria-hidden="true">
                <span className="counter-grain" />
                <span className="counter-grain" />
                <span className="counter-grain" />
              </div>
            </div>
          </section>

          {/* Bottom Live Stove & Kettle Dock */}
          <section className="chai-dock">
            <div className={`dock-hint ${selectedChai ? "active-chai" : ""}`}>
              {selectedChai
                ? `${selectedChai.label} chuni! Ab customer pe tap karo 👆`
                : "Ketli se chai chuno (ya khaali hone par gas pe chadhaao 🔥)"}
            </div>

            <div className="stove-burners">
              {snapshot.kettles.map((kettle) => {
                const isSelected = snapshot.selectedChaiId === kettle.chaiId;
                const isBrewing = kettle.status === "brewing";
                const isEmpty = kettle.cups === 0 && !isBrewing;
                const isFull = kettle.cups >= kettle.maxCups && !isBrewing;
                const fillPct = isBrewing
                  ? Math.round(kettle.brewProgress * 100)
                  : Math.round((kettle.cups / kettle.maxCups) * 100);
                const hasServeSteam = glassSteams.some((s) => s.chaiId === kettle.chaiId);

                return (
                  <div key={kettle.chaiId} className="burner-unit">
                    <button
                      type="button"
                      data-chai={kettle.chaiId}
                      className={`chai-btn ${isSelected ? "selected" : ""} ${isEmpty ? "empty" : ""} ${isBrewing ? "brewing" : ""}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        engineRef.current?.selectChai(kettle.chaiId);
                      }}
                    >
                      <span className="hotkey-badge">{CHAI_HOTKEYS[kettle.chaiId]}</span>

                      {isBrewing ? (
                        <div className="stove-kettle-scene" aria-label="Ketli stove pe ubal rahi hai">
                          <div className="kettle-graphic boiling">
                            <span className="kettle-steam">♨️</span>
                            <div
                              className="kettle-liquid"
                              style={{ height: `${fillPct}%` }}
                            />
                          </div>
                          <div className="gas-stove-base" aria-hidden="true">
                            <span className="gas-flame" />
                            <span className="gas-flame" />
                            <span className="gas-flame" />
                          </div>
                        </div>
                      ) : (
                        <div className="glass-stage">
                          {hasServeSteam && (
                            <div className="glass-steam-burst" aria-hidden="true">
                              <span className="glass-steam-line" />
                              <span className="glass-steam-line" />
                              <span className="glass-steam-line" />
                            </div>
                          )}
                          <div className="chai-glass-unit">
                            <div
                              className="chai-glass-fill"
                              style={{ height: `${fillPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <span className="chai-btn-label">{kettle.label}</span>

                      <div className="cup-pips" aria-label={`${kettle.cups} cup bache`}>
                        {Array.from({ length: kettle.maxCups }, (_, idx) => (
                          <span
                            key={idx}
                            className={`cup-pip ${idx < kettle.cups ? "full" : ""}`}
                          />
                        ))}
                      </div>
                    </button>

                    <div className="stove-flame-bar" aria-hidden="true">
                      <div
                        className="stove-flame-fill"
                        style={{ width: isBrewing ? `${fillPct}%` : "0%" }}
                      />
                    </div>

                    <button
                      type="button"
                      disabled={isFull || isBrewing}
                      className={`refill-btn ${isEmpty ? "urgent" : ""} ${isBrewing ? "brewing-now" : ""}`}
                      onPointerDown={(e) => {
                        e.preventDefault();
                        engineRef.current?.brewChai(kettle.chaiId);
                      }}
                    >
                      {isBrewing
                        ? `Ubal rahi ${kettle.brewRemainingSec.toFixed(1)}s`
                        : isFull
                          ? `Full 5/5 (${REFILL_HOTKEYS[kettle.chaiId]})`
                          : isEmpty
                            ? `Chadhao 🔥 (${REFILL_HOTKEYS[kettle.chaiId]})`
                            : `Refill 🔥 (${REFILL_HOTKEYS[kettle.chaiId]})`}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Desktop Sidebar: Live Stats, Controls & Leaderboard */}
        <aside className="desktop-sidebar">
          <div className="sidebar-card">
            <h3 className="sidebar-heading">☕ Aapki Tapri</h3>
            <div className="sidebar-stats">
              <div className="sidebar-stat">
                <div className="sidebar-stat-label">Khiladi</div>
                <div className="sidebar-stat-val">{savedUsername || "Mehmaan"}</div>
              </div>
              <div className="sidebar-stat">
                <div className="sidebar-stat-label">Sabse Best</div>
                <div className="sidebar-stat-val">{snapshot.bestScore}</div>
              </div>
              <div className="sidebar-stat">
                <div className="sidebar-stat-label">Pilaayi Chai</div>
                <div className="sidebar-stat-val">{snapshot.servedCount}</div>
              </div>
              <div className="sidebar-stat">
                <div className="sidebar-stat-label">Seats</div>
                <div className="sidebar-stat-val">{snapshot.seatCount}</div>
              </div>
            </div>
          </div>

          <div className="sidebar-card">
            <h3 className="sidebar-heading">⌨️ Laptop / Web Controls</h3>
            <div className="controls-list">
              <div>
                <span className="kbd">1</span> <span className="kbd">2</span>{" "}
                <span className="kbd">3</span> — Ketli se chai chuno
              </div>
              <div>
                <span className="kbd">A</span> <span className="kbd">S</span>{" "}
                <span className="kbd">D</span> <span className="kbd">F</span>{" "}
                <span className="kbd">G</span> — Seat pe serve karo (ya Click)
              </div>
              <div>
                <span className="kbd">Q</span> <span className="kbd">W</span>{" "}
                <span className="kbd">E</span> — Stove pe ketli chadhaao 🔥
              </div>
            </div>
          </div>

          <LeaderboardPanel
            snapshot={leaderboard}
            loading={lbLoading}
            errorMessage={lbError}
            currentUsername={savedUsername}
            onRefresh={() => void loadLeaderboard(savedUsername || undefined)}
          />
        </aside>
      </div>

      {/* Start Screen Overlay */}
      {snapshot.phase === "START" && (
        <div className="overlay">
          <div className="overlay-card">
            <span className="hero-steam" aria-hidden="true">
              ♨️
            </span>
            <div className="hero-kulhad" aria-hidden="true" />
            <h1 className="overlay-title">Chai Tapri Rush</h1>
            <p className="overlay-subtitle">
              Har ketli mein 5 cup garma-garam chai hai! Serve karo aur khatam hone par stove pe chadhaao.
            </p>

            <div className="rules-list">
              <div className="rule-item">
                <span>🫖</span>
                <span>
                  Stove se <strong>Kadak</strong>, <strong>Kam Cheeni</strong> ya{" "}
                  <strong>Adrak</strong> chuno (5-5 cup ready!).
                </span>
              </div>
              <div className="rule-item">
                <span>🔥</span>
                <span>
                  Ketli khaali ho toh <strong>Chadhao / Refill</strong> dabao — 3s mein 5 cup taiyaar!
                </span>
              </div>
              <div className="rule-item">
                <span>⏳</span>
                <span>
                  Sahi: <strong>+10</strong>, Galat: <strong>-5</strong>. Sabr khatam toh jaan gayi! Har <strong>30s</strong> mein bheed tez hogi.
                </span>
              </div>
            </div>

            {editingUsername ? (
              <div className="username-box">
                <label className="username-label" htmlFor="tapri-username">
                  Apna Tapri Naam Daalo (sirf ek baar)
                </label>
                <input
                  id="tapri-username"
                  className="username-input"
                  type="text"
                  maxLength={20}
                  placeholder="jaise: Raju_Chaiwala"
                  value={usernameInput}
                  onChange={(e) => {
                    setUsernameInput(e.target.value);
                    if (usernameError) setUsernameError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      void handleStartWithUsername();
                    }
                  }}
                />
                {usernameError && <p className="username-error">{usernameError}</p>}
              </div>
            ) : (
              <div className="player-chip">
                <span>☕ Namaste, {savedUsername}!</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setEditingUsername(true);
                    setUsernameInput(savedUsername);
                  }}
                >
                  Naam badlo
                </button>
              </div>
            )}

            <button
              className="primary-btn"
              type="button"
              disabled={isRegistering}
              onClick={() => void handleStartWithUsername()}
            >
              {isRegistering ? "Tapri khul rahi hai..." : "Shuru karo"}
            </button>

            <button
              className="secondary-btn"
              type="button"
              onClick={() => {
                const next = !showStartLeaderboard;
                setShowStartLeaderboard(next);
                if (next) {
                  void loadLeaderboard(savedUsername || undefined);
                }
              }}
            >
              {showStartLeaderboard ? "Leaderboard band karo" : "🏆 Tapri Toppers Dekho"}
            </button>

            {showStartLeaderboard && (
              <LeaderboardPanel
                snapshot={leaderboard}
                loading={lbLoading}
                errorMessage={lbError}
                currentUsername={savedUsername}
                onRefresh={() => void loadLeaderboard(savedUsername || undefined)}
              />
            )}
          </div>
        </div>
      )}

      {/* Game Over Overlay */}
      {snapshot.phase === "GAMEOVER" && gameOverSummary && (
        <div className="overlay">
          <div className="overlay-card">
            <h2 className="overlay-title">Tapri Band! 🫖</h2>
            <p className="overlay-subtitle">
              {savedUsername ? `Shabaash ${savedUsername}!` : "Badhiya khele!"} Aaj ki
              kamai dekho:
            </p>

            {gameOverSummary.isNewRecord && (
              <div className="new-record-pill">🎉 Naya Record!</div>
            )}

            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-card-label">Aapka Score</div>
                <div className="stat-card-val">{gameOverSummary.score}</div>
              </div>
              <div className="stat-card">
                <div className="stat-card-label">Sabse Best</div>
                <div className="stat-card-val">{snapshot.bestScore}</div>
              </div>
              <div className="stat-card">
                <div className="stat-card-label">Pilaayi Chai</div>
                <div className="stat-card-val secondary">
                  {gameOverSummary.servedCount}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-card-label">Bheed Level</div>
                <div className="stat-card-val secondary">{gameOverSummary.wave}x</div>
              </div>
            </div>

            <button className="primary-btn" type="button" onClick={handleReplay}>
              Phir se khelo
            </button>

            <LeaderboardPanel
              snapshot={leaderboard}
              loading={lbLoading}
              errorMessage={lbError}
              currentUsername={savedUsername}
              onRefresh={() => void loadLeaderboard(savedUsername || undefined)}
            />
          </div>
        </div>
      )}
    </main>
  );
}
