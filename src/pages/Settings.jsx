import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ChevronRight,
  Globe,
  Camera,
  Sparkles,
  Image,
  Server,
  Sun,
  Moon,
  LogOut,
  Check,
  Lock,
  RefreshCw,
  ShoppingBag,
  Wifi,
} from "lucide-react";
import { api } from "../../convex/_generated/api";
import { FRAMES, BANNERS } from "../lib/cosmetics";
import {
  SOUTH_INDIAN_LANGUAGES,
  HIDDEN_HELPER_LANGUAGES,
  getLocalizedLanguageName,
  useLanguage,
} from "../components/hooks/useLanguage";
import { useUiLanguage } from "../components/hooks/useUiLanguage";
import { HELPER_LANGUAGES, BACK_LABELS } from "../lib/uiStrings";
import {
  getFlaskUrl,
  setFlaskUrl,
  ACTIVE_NGROK_URL,
  ACTIVE_RENDER_URL,
  ACTIVE_CLOUDFLARE_URL,
} from "../lib/flaskConfig";

const SECTIONS = [
  { id: "languages", label: "Languages", icon: Globe },
  { id: "avatar", label: "Avatar Photo", icon: Camera },
  { id: "frames", label: "Avatar Frames", icon: Sparkles },
  { id: "banners", label: "Profile Banners", icon: Image },
  { id: "server", label: "AI Speech Server", icon: Server },
  { id: "theme", label: "Theme", icon: Sun },
];

export default function Settings() {
  const userId = localStorage.getItem("userId");
  const user = useQuery(api.users.get, userId ? { userId } : "skip");
  const { language, setLanguage } = useLanguage();
  const { uiLanguage, setUiLanguage } = useUiLanguage();
  const savePrefs = useMutation(api.preferences.saveOnboarding);
  const generateAvatarUploadUrl = useMutation(api.users.generateAvatarUploadUrl);
  const saveAvatar = useMutation(api.users.saveAvatar);
  const removeAvatar = useMutation(api.users.removeAvatar);
  const updateBestLanguage = useMutation(api.users.updateBestLanguage);
  const equipBorder = useMutation(api.shop.equipBorder);
  const equipBanner = useMutation(api.shop.equipBanner);

  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [isPhone, setIsPhone] = useState(
    () => typeof window !== "undefined" && window.innerWidth < 768
  );
  const [activeSection, setActiveSection] = useState(() =>
    typeof window !== "undefined" && window.innerWidth < 768 ? null : "languages"
  );
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(getFlaskUrl());
  const [serverTesting, setServerTesting] = useState(false);
  const [serverStatusResult, setServerStatusResult] = useState(null);
  const [theme, setTheme] = useState(
    () => document.documentElement.getAttribute("data-theme") || "dark"
  );

  useEffect(() => {
    const onResize = () => {
      const narrow = window.innerWidth < 768;
      setIsPhone(narrow);
      if (!narrow) setActiveSection((prev) => prev || "languages");
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const toggleTheme = (nextTheme) => {
    setTheme(nextTheme);
    document.documentElement.setAttribute("data-theme", nextTheme);
    localStorage.setItem("langbridge_theme", nextTheme);
  };

  const handleLogout = () => {
    localStorage.removeItem("userId");
    navigate("/");
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;
    if (!file.type.startsWith("image/")) {
      alert("Please select a valid image file (PNG, JPG, WebP).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      alert("Image size exceeds 5MB. Please choose a smaller photo.");
      return;
    }
    setUploadingAvatar(true);
    try {
      const uploadUrl = await generateAvatarUploadUrl();
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Upload failed");
      const { storageId } = await res.json();
      await saveAvatar({ userId, storageId });
    } catch {
      alert("Failed to upload profile photo. Please try again.");
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAvatar = async () => {
    if (!userId) return;
    setUploadingAvatar(true);
    try {
      await removeAvatar({ userId });
    } catch {
      alert("Failed to remove avatar photo.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSelectLanguage = async (langName) => {
    setLanguage(langName);
    if (userId) {
      await updateBestLanguage({ userId, language: langName });
    }
  };

  const handleSelectUiLanguage = async (langName) => {
    setUiLanguage(langName);
    if (userId) {
      await savePrefs({ userId, preferences: JSON.stringify({ uiLanguage: langName }) });
    }
  };

  const handleSaveServerUrl = () => {
    setFlaskUrl(serverUrlInput);
    setServerStatusResult({ ok: true, msg: "Saved! Endpoint updated in browser." });
  };

  const handleTestServer = async () => {
    setServerTesting(true);
    setServerStatusResult(null);
    const targetUrl = (serverUrlInput || getFlaskUrl()).replace(/\/$/, "");
    try {
      const res = await fetch(`${targetUrl}/health`, {
        headers: {
          "Bypass-Tunnel-Reminder": "true",
          "ngrok-skip-browser-warning": "true",
        },
      });
      if (res.ok) {
        setServerStatusResult({ ok: true, msg: "Connected successfully! Server is online." });
      } else {
        setServerStatusResult({ ok: false, msg: `Server returned HTTP ${res.status}.` });
      }
    } catch (err) {
      setServerStatusResult({ ok: false, msg: `Connection failed: ${err.message}` });
    } finally {
      setServerTesting(false);
    }
  };

  if (!user) {
    return (
      <div style={{ minHeight: "60vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ color: "var(--text-secondary)", fontSize: 14 }}>Loading settings…</p>
      </div>
    );
  }

  const equippedBannerId = user.equippedBanner || "banner_default";
  const equippedBorderId = user.equippedBorder || "border_default";
  const unlockedBorders = user.unlockedBorders || ["border_default"];
  const unlockedBanners = user.unlockedBanners || ["banner_default"];
  const currentFrameObj = FRAMES.find((f) => f.id === equippedBorderId) || FRAMES[0];
  const currentLang = user.bestLanguage || language || "Kannada";
  const backLabel = BACK_LABELS[uiLanguage] || BACK_LABELS.English;

  const renderContent = () => {
    switch (activeSection) {
      case "languages":
        return (
          <div>
            <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 800, color: "var(--text-primary)" }}>
              I&apos;m learning
            </h2>
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-secondary)" }}>
              Choose your primary focus language.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 10 }}>
              {SOUTH_INDIAN_LANGUAGES.map((l) => {
                const isSelected = currentLang === l.label;
                return (
                  <button
                    key={l.code}
                    type="button"
                    onClick={() => handleSelectLanguage(l.label)}
                    className={`glass-tile${isSelected ? " glass-tile-selected" : ""}`}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px" }}
                  >
                    <div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: isSelected ? "var(--accent)" : "var(--text-primary)" }}>
                        {l.emoji} {getLocalizedLanguageName(l.label, uiLanguage)}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                        {l.script}
                      </div>
                    </div>
                    {isSelected && <Check size={18} color="var(--accent)" />}
                  </button>
                );
              })}
            </div>

            <div style={{ height: 1, background: "var(--glass-divider)", margin: "22px 0" }} />

            <h2 style={{ margin: "0 0 4px", fontSize: 18, fontWeight: 800, color: "var(--text-primary)" }}>
              Explain things in
            </h2>
            {HIDDEN_HELPER_LANGUAGES.includes(uiLanguage) && (
              <div
                style={{
                  marginBottom: 12,
                  padding: "10px 12px",
                  borderRadius: 12,
                  background: "rgba(245, 158, 11, 0.14)",
                  border: "1px solid rgba(245, 158, 11, 0.35)",
                  color: "var(--text-primary)",
                  fontSize: 13,
                }}
              >
                <strong>{uiLanguage}</strong> is no longer available as a helping language, so explanations fall back to English.
              </div>
            )}
            <p style={{ margin: "0 0 14px", fontSize: 13, color: "var(--text-secondary)" }}>
              Choose the language used for UI labels and translations.
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 10 }}>
              {HELPER_LANGUAGES.map((l) => {
                const isSelected = uiLanguage === l.label;
                return (
                  <button
                    key={`ui-${l.code}`}
                    type="button"
                    onClick={() => handleSelectUiLanguage(l.label)}
                    className={`glass-tile${isSelected ? " glass-tile-selected" : ""}`}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px" }}
                  >
                    <div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: isSelected ? "var(--accent)" : "var(--text-primary)" }}>
                        {l.emoji} {l.label}
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                        {l.script}
                      </div>
                      {l.partial && (
                        <div style={{ fontSize: 10, fontWeight: 600, color: "var(--amber)", marginTop: 3 }}>
                          Some text in English
                        </div>
                      )}
                    </div>
                    {isSelected && <Check size={18} color="var(--accent)" />}
                  </button>
                );
              })}
            </div>
          </div>
        );

      case "avatar":
        return (
          <div style={{ textAlign: "center", padding: "8px 0" }}>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleAvatarUpload}
              accept="image/*"
              style={{ display: "none" }}
            />
            <div
              className={currentFrameObj.class}
              style={{ width: 96, height: 96, borderRadius: "50%", margin: "0 auto 16px", overflow: "hidden" }}
            >
              {user.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    background: "linear-gradient(135deg, #7c3aed, #4f46e5)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 36,
                    fontWeight: 800,
                    color: "#fff",
                  }}
                >
                  {user.name?.[0]?.toUpperCase()}
                </div>
              )}
            </div>
            <p style={{ color: "var(--text-secondary)", fontSize: 13, marginBottom: 18 }}>
              Upload a JPG, PNG, or WebP image (max 5 MB).
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingAvatar}
                style={{
                  minHeight: 44,
                  padding: "0 18px",
                  borderRadius: 12,
                  background: "var(--accent)",
                  color: "#fff",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  cursor: "pointer",
                }}
              >
                {uploadingAvatar ? <RefreshCw size={16} className="spin" /> : <Camera size={16} />}
                <span>{uploadingAvatar ? "Uploading…" : "Upload Photo"}</span>
              </button>
              {user.avatarUrl && (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  disabled={uploadingAvatar}
                  className="glass-pill"
                  style={{ minHeight: 44, padding: "0 16px", color: "var(--coral)", fontWeight: 700, cursor: "pointer" }}
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        );

      case "frames":
        return (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 12 }}>
            {FRAMES.map((f) => {
              const isOwned = Boolean(f.isDefault || f.price === 0 || unlockedBorders.includes(f.id));
              const isEquipped = equippedBorderId === f.id;
              return (
                <div
                  key={f.id}
                  className="glass-surface"
                  style={{
                    padding: 14,
                    textAlign: "center",
                    border: isEquipped ? "2px solid var(--accent)" : undefined,
                  }}
                >
                  <div
                    className={f.class}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "50%",
                      margin: "0 auto 10px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "var(--glass-bg)",
                    }}
                  >
                    <span style={{ fontSize: 18, fontWeight: 800, color: "var(--accent)" }}>
                      {user.name?.[0]?.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "var(--text-primary)" }}>{f.name}</div>
                  <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 10 }}>{f.desc}</div>
                  {isOwned ? (
                    <button
                      type="button"
                      onClick={() => equipBorder({ userId, borderId: f.id })}
                      style={{
                        width: "100%",
                        minHeight: 40,
                        borderRadius: 10,
                        background: isEquipped ? "var(--accent)" : "var(--glass-bg)",
                        color: isEquipped ? "#fff" : "var(--text-primary)",
                        border: isEquipped ? "none" : "1px solid var(--glass-border)",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {isEquipped ? "Equipped" : "Equip"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate("/shop")}
                      style={{
                        width: "100%",
                        minHeight: 40,
                        borderRadius: 10,
                        background: "rgba(14, 165, 233, 0.14)",
                        color: "#0ea5e9",
                        border: "1px solid rgba(14, 165, 233, 0.35)",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 4,
                      }}
                    >
                      <Lock size={12} /> {f.price} Gems
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );

      case "banners":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {BANNERS.map((b) => {
              const isOwned = Boolean(b.isDefault || b.price === 0 || unlockedBanners.includes(b.id));
              const isEquipped = equippedBannerId === b.id;
              return (
                <div
                  key={b.id}
                  className="glass-surface"
                  style={{ overflow: "hidden", border: isEquipped ? "2px solid var(--accent)" : undefined }}
                >
                  <div className={`profile-banner-base ${b.class}`} style={{ height: 56 }} />
                  <div style={{ padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 800, color: "var(--text-primary)" }}>{b.name}</div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{b.desc}</div>
                    </div>
                    {isOwned ? (
                      <button
                        type="button"
                        onClick={() => equipBanner({ userId, bannerId: b.id })}
                        style={{
                          minHeight: 40,
                          padding: "0 16px",
                          borderRadius: 10,
                          background: isEquipped ? "var(--accent)" : "var(--glass-bg)",
                          color: isEquipped ? "#fff" : "var(--text-primary)",
                          border: isEquipped ? "none" : "1px solid var(--glass-border)",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {isEquipped ? "Equipped" : "Equip"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => navigate("/shop")}
                        style={{
                          minHeight: 40,
                          padding: "0 14px",
                          borderRadius: 10,
                          background: "rgba(14, 165, 233, 0.14)",
                          color: "#0ea5e9",
                          border: "1px solid rgba(14, 165, 233, 0.35)",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Lock size={12} /> {b.price} Gems
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        );

      case "server":
        return (
          <div className="glass-surface" style={{ padding: 16 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 6 }}>
              Active Endpoint URL
            </label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder={ACTIVE_NGROK_URL}
                style={{
                  flex: 1,
                  minWidth: 180,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid var(--glass-border)",
                  background: "var(--glass-bg)",
                  color: "var(--text-primary)",
                  fontSize: 13,
                  fontFamily: "monospace",
                }}
              />
              <button
                type="button"
                onClick={handleSaveServerUrl}
                style={{ minHeight: 42, padding: "0 16px", borderRadius: 10, background: "var(--accent)", color: "#fff", fontWeight: 700, cursor: "pointer" }}
              >
                Save
              </button>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
              <button
                type="button"
                onClick={handleTestServer}
                disabled={serverTesting}
                className="glass-pill"
                style={{ minHeight: 40, padding: "0 12px", color: "var(--text-primary)", fontWeight: 600, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}
              >
                <Wifi size={14} /> {serverTesting ? "Testing…" : "Test Connection"}
              </button>
              <button
                type="button"
                onClick={() => { setServerUrlInput(ACTIVE_NGROK_URL); setFlaskUrl(ACTIVE_NGROK_URL); }}
                className="glass-pill"
                style={{ minHeight: 40, padding: "0 12px", color: "var(--accent)", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
              >
                Ngrok
              </button>
              <button
                type="button"
                onClick={() => { setServerUrlInput(ACTIVE_RENDER_URL); setFlaskUrl(ACTIVE_RENDER_URL); }}
                className="glass-pill"
                style={{ minHeight: 40, padding: "0 12px", color: "#0ea5e9", fontWeight: 700, fontSize: 12, cursor: "pointer" }}
              >
                Render Cloud
              </button>
              <button
                type="button"
                onClick={() => { setServerUrlInput(ACTIVE_CLOUDFLARE_URL); setFlaskUrl(ACTIVE_CLOUDFLARE_URL); }}
                className="glass-pill"
                style={{ minHeight: 40, padding: "0 12px", color: "var(--text-secondary)", fontWeight: 600, fontSize: 12, cursor: "pointer" }}
              >
                Cloudflare
              </button>
            </div>
            {serverStatusResult && (
              <div
                style={{
                  marginTop: 12,
                  padding: "10px 12px",
                  borderRadius: 10,
                  fontSize: 12,
                  background: serverStatusResult.ok ? "rgba(34, 197, 94, 0.14)" : "rgba(239, 68, 68, 0.14)",
                  color: serverStatusResult.ok ? "#22c55e" : "#ef4444",
                }}
              >
                {serverStatusResult.msg}
              </div>
            )}
          </div>
        );

      case "theme":
        return (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 10 }}>
            {[
              { id: "light", label: "Light", icon: Sun },
              { id: "dark", label: "Dark", icon: Moon },
            ].map((item) => {
              const Icon = item.icon;
              const selected = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleTheme(item.id)}
                  className={`glass-tile${selected ? " glass-tile-selected" : ""}`}
                  style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 16px" }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}>
                    <Icon size={18} /> {item.label}
                  </span>
                  {selected && <Check size={18} color="var(--accent)" />}
                </button>
              );
            })}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div style={{ padding: "24px 16px 64px", maxWidth: 880, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 18, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            onClick={() => (isPhone && activeSection ? setActiveSection(null) : navigate("/profile"))}
            className="glass-pill"
            style={{ minHeight: 44, padding: "0 14px", color: "var(--text-primary)", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}
          >
            <ArrowLeft size={16} />
            <span>{isPhone && activeSection ? backLabel : "Profile"}</span>
          </button>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: "var(--text-primary)" }}>
            Settings
          </h1>
        </div>

        <button
          type="button"
          onClick={() => navigate("/shop")}
          className="glass-pill"
          style={{ minHeight: 44, padding: "0 14px", color: "#0ea5e9", fontWeight: 700, fontSize: 13, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}
        >
          <ShoppingBag size={15} />
          <span>{user.gems || 0} Gems · Shop</span>
        </button>
      </div>

      {/* Phone: list view opening one section at a time */}
      {isPhone ? (
        !activeSection ? (
          <div className="glass-panel" style={{ overflow: "hidden" }}>
            {SECTIONS.map((sec, idx) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  style={{
                    width: "100%",
                    minHeight: 54,
                    padding: "12px 18px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    background: "none",
                    borderTop: idx === 0 ? "none" : "1px solid var(--glass-divider)",
                    color: "var(--text-primary)",
                    fontSize: 15,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                    <Icon size={18} color="var(--accent)" />
                    {sec.label}
                  </span>
                  <ChevronRight size={18} color="var(--text-muted)" />
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              style={{
                width: "100%",
                minHeight: 54,
                padding: "12px 18px",
                display: "flex",
                alignItems: "center",
                gap: 10,
                background: "none",
                borderTop: "1px solid var(--glass-divider)",
                color: "var(--coral)",
                fontSize: 15,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              <LogOut size={18} /> Log out
            </button>
          </div>
        ) : (
          <div className="glass-panel" style={{ padding: 18 }}>
            {renderContent()}
          </div>
        )
      ) : (
        /* Desktop: sidebar + content panel */
        <div style={{ display: "grid", gridTemplateColumns: "230px 1fr", gap: 18, alignItems: "start" }}>
          <aside className="glass-panel" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 4 }}>
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const selected = activeSection === sec.id;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={`glass-modal-tab${selected ? " glass-modal-tab--active" : ""}`}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", textAlign: "left" }}
                >
                  <Icon size={16} />
                  <span>{sec.label}</span>
                </button>
              );
            })}
            <div style={{ height: 1, background: "var(--glass-divider)", margin: "6px 0" }} />
            <button
              type="button"
              onClick={handleLogout}
              className="glass-modal-tab"
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", color: "var(--coral)", textAlign: "left" }}
            >
              <LogOut size={16} />
              <span>Log out</span>
            </button>
          </aside>

          <main className="glass-panel" style={{ padding: 22 }}>
            {renderContent()}
          </main>
        </div>
      )}
    </div>
  );
}
