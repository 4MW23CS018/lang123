import { useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import {
  Zap,
  Sprout,
  Rocket,
  Sparkles,
  Flame,
  Gem,
  Star,
  Settings as SettingsIcon,
  Award,
  Trophy,
  BookOpen,
  ChevronRight,
  Lock,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import { FRAMES, BANNERS } from "../lib/cosmetics";
import { SOUTH_INDIAN_LANGUAGES, useLanguage } from "../components/hooks/useLanguage";
import shopGemIcon from "../assets/shop-gem.png";

// Confirmed greetings only — Tulu & Kodava intentionally show language name until confirmed by a fluent speaker.
const GREETINGS = {
  Kannada: "ನಮಸ್ಕಾರ",
  Tamil: "வணக்கம்",
  Telugu: "నమస్కారం",
  Malayalam: "നമസ്കാരം",
  Tulu: "Tulu",
  Kodava: "Kodava",
};

function getLevel(xp) {
  return Math.floor(Math.sqrt(xp / 100)) + 1;
}
function xpForLevel(lvl) {
  return Math.pow(lvl - 1, 2) * 100;
}
function xpProgress(xp) {
  const lvl = getLevel(xp);
  const curr = xpForLevel(lvl);
  const next = xpForLevel(lvl + 1);
  const pct = next > curr ? Math.round(((xp - curr) / (next - curr)) * 100) : 0;
  return { lvl, curr, next, pct: Math.max(0, Math.min(100, pct)) };
}

function getAchievements(user) {
  const xp = user?.totalXp || user?.xp || 0;
  const streak = Math.max(user?.maxStreak || 0, user?.streak || 0);
  return [
    { id: "first_xp", icon: Zap, label: "First Spark", desc: "Earn your first XP", unlocked: xp >= 1, color: "var(--accent)" },
    { id: "xp_100", icon: Sprout, label: "Seedling", desc: "Reach 100 XP", unlocked: xp >= 100, color: "#22c55e" },
    { id: "xp_500", icon: Rocket, label: "Accelerating", desc: "Reach 500 XP", unlocked: xp >= 500, color: "#0ea5e9" },
    { id: "xp_1000", icon: Sparkles, label: "Scholar", desc: "Reach 1,000 XP", unlocked: xp >= 1000, color: "#8b5cf6" },
    { id: "streak_3", icon: Flame, label: "On Fire", desc: "3-day streak", unlocked: streak >= 3, color: "#f59e0b" },
    { id: "streak_7", icon: Gem, label: "Diamond Habit", desc: "7-day streak", unlocked: streak >= 7, color: "#3b82f6" },
    { id: "streak_30", icon: Star, label: "Legendary", desc: "30-day streak", unlocked: streak >= 30, color: "#ec4899" },
  ];
}

export default function Profile() {
  const userId = localStorage.getItem("userId");
  const user = useQuery(api.users.get, userId ? { userId } : "skip");
  const stats = useQuery(api.users.getProfileStats, userId ? { userId } : "skip");
  const { language } = useLanguage();
  const navigate = useNavigate();

  if (!user) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ textAlign: "center" }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: "50%",
              border: "2.5px solid var(--border-subtle)",
              borderTopColor: "var(--accent)",
              animation: "spin 0.8s linear infinite",
              margin: "0 auto 12px",
            }}
          />
          <p style={{ color: "var(--text-secondary)", fontSize: 14 }}>Loading your profile…</p>
        </div>
      </div>
    );
  }

  const xp = user.totalXp || user.xp || 0;
  const { lvl, next, pct } = xpProgress(xp);
  const achievements = getAchievements(user);

  const equippedBannerId = user.equippedBanner || "banner_default";
  const equippedBorderId = user.equippedBorder || "border_default";
  const currentBannerObj = BANNERS.find((b) => b.id === equippedBannerId) || BANNERS[0];
  const currentFrameObj = FRAMES.find((f) => f.id === equippedBorderId) || FRAMES[0];

  const currentLang = user.bestLanguage || language || "Kannada";
  const langMeta =
    SOUTH_INDIAN_LANGUAGES.find((l) => l.label === currentLang) || SOUTH_INDIAN_LANGUAGES[0];
  const heroGreeting = GREETINGS[currentLang] || currentLang;

  // SVG level progress ring around avatar
  const ringSize = 104;
  const stroke = 5;
  const r = (ringSize - stroke * 2) / 2;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - pct / 100);

  return (
    <div style={{ padding: "24px 16px 64px", maxWidth: 680, margin: "0 auto" }}>
      {/* Language Passport Hero */}
      <section className="glass-panel" style={{ overflow: "hidden", marginBottom: 18 }}>
        <div className={`profile-banner-base ${currentBannerObj.class}`} style={{ position: "relative" }}>
          <div style={{ position: "absolute", top: 12, right: 12, zIndex: 10 }}>
            <button
              type="button"
              onClick={() => navigate("/settings")}
              aria-label="Open Settings"
              style={{
                minHeight: 42,
                padding: "0 14px",
                borderRadius: 999,
                background: "rgba(0, 0, 0, 0.55)",
                backdropFilter: "blur(12px)",
                WebkitBackdropFilter: "blur(12px)",
                border: "1px solid rgba(255, 255, 255, 0.25)",
                color: "#fff",
                fontSize: 13,
                fontWeight: 700,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                cursor: "pointer",
              }}
            >
              <SettingsIcon size={16} />
              <span>Settings</span>
            </button>
          </div>
        </div>

        <div style={{ padding: "0 22px 22px" }}>
          {/* Overlapping Avatar with Level Progress Ring + Gems Pill */}
          <div
            style={{
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: 12,
              marginTop: -52,
              marginBottom: 14,
              flexWrap: "wrap",
            }}
          >
            <div style={{ position: "relative", width: ringSize, height: ringSize }}>
              <svg
                width={ringSize}
                height={ringSize}
                style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}
                aria-hidden="true"
              >
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={r}
                  fill="none"
                  stroke="var(--glass-border)"
                  strokeWidth={stroke}
                />
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={r}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={stroke}
                  strokeLinecap="round"
                  strokeDasharray={circ}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div
                className={currentFrameObj.class}
                style={{
                  position: "absolute",
                  top: 8,
                  left: 8,
                  width: ringSize - 16,
                  height: ringSize - 16,
                  borderRadius: "50%",
                  overflow: "hidden",
                  background: "var(--glass-bg-strong)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      background: "linear-gradient(135deg, #7c3aed, #4f46e5)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 32,
                      fontWeight: 800,
                      color: "#fff",
                    }}
                  >
                    {user.name?.[0]?.toUpperCase() || "L"}
                  </div>
                )}
              </div>
              <span
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: "50%",
                  transform: "translateX(-50%)",
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "var(--accent)",
                  color: "#fff",
                  fontSize: 10,
                  fontWeight: 800,
                  whiteSpace: "nowrap",
                }}
              >
                LVL {lvl}
              </span>
            </div>

            <button
              type="button"
              onClick={() => navigate("/shop")}
              className="glass-pill"
              style={{
                minHeight: 38,
                padding: "0 14px",
                color: "var(--text-primary)",
                fontSize: 13,
                fontWeight: 800,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                cursor: "pointer",
              }}
            >
              <img src={shopGemIcon} alt="Gems" style={{ width: 16, height: 16, objectFit: "contain" }} />
              <span>{user.gems || 0} Gems</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Large Greeting + Name + Learning Language Chip */}
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h1 style={{ margin: "0 0 6px", fontSize: 24, fontWeight: 800, color: "var(--text-primary)" }}>
                {user.name}
              </h1>
              <button
                type="button"
                onClick={() => navigate("/settings")}
                className="glass-pill"
                style={{
                  padding: "4px 12px",
                  color: "var(--text-secondary)",
                  fontSize: 12,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 6,
                  cursor: "pointer",
                }}
              >
                <span>{langMeta.emoji}</span>
                <span>{langMeta.label} ({langMeta.script})</span>
              </button>
            </div>

            <div style={{ textAlign: "right" }}>
              <div
                style={{
                  fontSize: "clamp(24px, 5vw, 34px)",
                  fontWeight: 800,
                  lineHeight: 1.35,
                  color: "var(--accent)",
                }}
              >
                {heroGreeting}
              </div>
              <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)" }}>
                {pct}% to Level {lvl + 1} · {Math.max(0, next - xp).toLocaleString()} XP left
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Compact 2x2 Stats Grid (real data only, Streak highlighted) */}
      <section
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, 1fr)",
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div
          className="glass-card"
          style={{
            padding: "16px 16px",
            border: "1.5px solid rgba(245, 158, 11, 0.45)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#f59e0b", marginBottom: 6 }}>
            <Flame size={16} />
            <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Streak
            </span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: "#f59e0b", lineHeight: 1 }}>
            {user.streak || 0}
          </div>
          <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 4 }}>
            <Trophy size={12} color="#f59e0b" />
            <span>Best: {user.maxStreak || user.streak || 0} days</span>
          </div>
        </div>

        <div className="glass-card" style={{ padding: "16px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--accent)", marginBottom: 6 }}>
            <Zap size={16} />
            <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Total XP
            </span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: "var(--text-primary)", lineHeight: 1 }}>
            {xp.toLocaleString()}
          </div>
          <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-secondary)" }}>
            Level {lvl}
          </div>
        </div>

        <div className="glass-card" style={{ padding: "16px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#0ea5e9", marginBottom: 6 }}>
            <Award size={16} />
            <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Average match score
            </span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: "var(--text-primary)", lineHeight: 1 }}>
            {stats ? `${stats.avgAccuracy}%` : "—"}
          </div>
          <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-secondary)" }}>
            Across recorded attempts
          </div>
        </div>

        <div className="glass-card" style={{ padding: "16px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#8b5cf6", marginBottom: 6 }}>
            <BookOpen size={16} />
            <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Completed
            </span>
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: "var(--text-primary)", lineHeight: 1 }}>
            {stats ? stats.completedLessons : "—"}
          </div>
          <div style={{ marginTop: 6, fontSize: 11, color: "var(--text-secondary)" }}>
            Lessons finished
          </div>
        </div>
      </section>

      {/* Passport-style Achievement Stamps */}
      <section className="glass-panel" style={{ padding: 20 }}>
        <h2 style={{ margin: "0 0 14px", fontSize: 16, fontWeight: 800, color: "var(--text-primary)" }}>
          Passport Stamps
        </h2>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))",
            gap: 10,
          }}
        >
          {achievements.map((a) => {
            const Icon = a.icon;
            return (
              <div
                key={a.id}
                className="glass-surface"
                style={{
                  padding: "14px 12px",
                  textAlign: "center",
                  opacity: a.unlocked ? 1 : 0.55,
                  borderStyle: a.unlocked ? "solid" : "dashed",
                  borderColor: a.unlocked ? a.color : "var(--glass-border)",
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: "50%",
                    margin: "0 auto 8px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    border: `1.5px solid ${a.unlocked ? a.color : "var(--glass-border)"}`,
                    color: a.unlocked ? a.color : "var(--text-muted)",
                  }}
                >
                  {a.unlocked ? <Icon size={20} /> : <Lock size={16} />}
                </div>
                <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text-primary)" }}>
                  {a.label}
                </div>
                <div style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 2 }}>
                  {a.desc}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
