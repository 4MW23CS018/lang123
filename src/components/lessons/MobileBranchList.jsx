import { useState, useEffect, useMemo, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Lock,
  Play,
  GitFork,
  RotateCcw,
} from "lucide-react";
import ListenButton from "../speech/ListenButton";
import { useUiLanguage } from "../hooks/useUiLanguage";
import { getUiStrings } from "../../lib/uiStrings";
import { useTransliteration } from "../../hooks/useTransliteration";

function MobilePhraseRow({
  node,
  parentNode,
  language,
  uiLanguage,
  lt,
  categoryColor,
  onOpenDetails,
  onOpenBranch,
}) {
  const helperPhonetics = useTransliteration({
    text: node?.phrase,
    phonetics: node?.phonetics,
    sourceLang: language,
    uiLanguage,
  });

  const status = node.status || "locked";
  const isCompleted = status === "completed";
  const isLocked = status === "locked";
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;

  const statusLabel = isCompleted
    ? lt.mastered || "Mastered"
    : isLocked
    ? lt.locked || "Locked"
    : lt.readyToPractice || "Ready";

  const statusColor = isCompleted
    ? "#22c55e"
    : isLocked
    ? "var(--text-muted)"
    : categoryColor;

  const StatusIcon = isCompleted ? CheckCircle2 : isLocked ? Lock : Play;

  return (
    <div
      className="glass-card"
      style={{
        padding: "14px 14px",
        background: "var(--glass-bg-strong)",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        borderLeft: `4px solid ${statusColor}`,
      }}
    >
      {/* Top row: status badge + branch indicator */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontSize: 12,
            fontWeight: 700,
            color: statusColor,
          }}
        >
          <StatusIcon size={15} />
          <span>{statusLabel}</span>
        </span>

        {hasChildren && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenBranch(node);
            }}
            style={{
              minHeight: 36,
              padding: "4px 10px",
              borderRadius: 999,
              background: "var(--glass-surface-bg)",
              border: "1px solid var(--glass-border)",
              color: "var(--text-primary)",
              fontSize: 12,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              cursor: "pointer",
            }}
          >
            <GitFork size={13} />
            <span>
              {node.children.length} {lt.responses || "Replies"}
            </span>
          </button>
        )}
      </div>

      {/* Main phrase content (never truncated for Indian scripts) */}
      <button
        type="button"
        onClick={() => (hasChildren ? onOpenBranch(node) : onOpenDetails(node))}
        style={{
          background: "none",
          border: "none",
          padding: 0,
          textAlign: "left",
          cursor: "pointer",
          width: "100%",
        }}
      >
        <div
          style={{
            fontSize: 19,
            fontWeight: 800,
            lineHeight: 1.5,
            color: "var(--text-primary)",
            whiteSpace: "normal",
            wordBreak: "break-word",
          }}
        >
          {node.phrase}
        </div>
        {(helperPhonetics || node.phonetics) && (
          <div
            style={{
              fontSize: 14,
              fontWeight: 600,
              lineHeight: 1.5,
              color: "var(--text-secondary)",
              marginTop: 2,
              whiteSpace: "normal",
              wordBreak: "break-word",
            }}
          >
            {helperPhonetics || node.phonetics}
          </div>
        )}
        {node.meaning && (
          <div
            style={{
              fontSize: 14,
              lineHeight: 1.45,
              color: "var(--text-muted)",
              marginTop: 4,
              whiteSpace: "normal",
              wordBreak: "break-word",
            }}
          >
            {node.meaning}
          </div>
        )}
      </button>

      {/* Locked explanation */}
      {isLocked && parentNode && (
        <div
          style={{
            fontSize: 12,
            lineHeight: 1.45,
            color: "var(--text-secondary)",
            background: "var(--glass-surface-bg)",
            border: "1px solid var(--glass-border)",
            borderRadius: 10,
            padding: "8px 10px",
            whiteSpace: "normal",
            wordBreak: "break-word",
          }}
        >
          <Lock
            size={12}
            style={{ display: "inline", marginRight: 5, verticalAlign: "-1px" }}
          />
          {lt.goToParent || "Finish first:"} <strong>{parentNode.phrase}</strong>
        </div>
      )}

      {/* Action buttons (min 48px touch targets; audio stops propagation) */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginTop: 2,
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            minWidth: 48,
            minHeight: 48,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ListenButton
            text={node.phrase}
            language={language}
            size="md"
          />
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetails(node);
          }}
          style={{
            flex: 1,
            minHeight: 48,
            padding: "0 16px",
            borderRadius: 14,
            background: isLocked ? "var(--glass-surface-bg)" : "var(--accent)",
            color: isLocked ? "var(--text-primary)" : "#fff",
            border: isLocked ? "1px solid var(--glass-border)" : "none",
            fontSize: 14,
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            cursor: "pointer",
          }}
        >
          <span>{isCompleted ? lt.practiceAgain || "Practice Again" : "Open"}</span>
          <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}

export default function MobileBranchList({
  categoryTree,
  category,
  language = "Kannada",
  onSelectNode,
}) {
  const { uiLanguage } = useUiLanguage();
  const lt = getUiStrings(uiLanguage).lessons;
  const roots = useMemo(() => categoryTree?.roots || [], [categoryTree]);
  const allNodes = useMemo(() => categoryTree?.allNodes || [], [categoryTree]);
  const categoryColor = category?.color || "#22c55e";

  const storageKey = `lb_mobile_tree_${language}_${category?.id || "default"}`;
  const restoredRef = useRef(false);

  const [activeRootKey, setActiveRootKey] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
      if (saved.rootKey && roots.some((r) => r.nodeKey === saved.rootKey)) {
        return saved.rootKey;
      }
    } catch {
      // Ignore unavailable or malformed sessionStorage.
    }
    return roots[0]?.nodeKey || null;
  });

  const [branchStack, setBranchStack] = useState(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
      if (Array.isArray(saved.branchStack)) return saved.branchStack;
    } catch {
      // Ignore unavailable or malformed sessionStorage.
    }
    return [];
  });

  // Persist tree, branch & scroll position
  useEffect(() => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          rootKey: activeRootKey,
          branchStack,
          scrollY: window.scrollY || 0,
        })
      );
    } catch {
      // Ignore quota/privacy mode errors in sessionStorage.
    }
  }, [storageKey, activeRootKey, branchStack]);

  // Restore scroll position once on mount
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
      if (typeof saved.scrollY === "number" && saved.scrollY > 0) {
        requestAnimationFrame(() => window.scrollTo(0, saved.scrollY));
      }
    } catch {
      // Ignore unavailable or malformed sessionStorage.
    }
  }, [storageKey]);

  // Handle phone Back button to pop one branch level before leaving page
  useEffect(() => {
    const onPopState = () => {
      if (window.history.state?.mobileBranch) return;
      setBranchStack((prev) => (prev.length > 0 ? prev.slice(0, -1) : prev));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const activeRoot = useMemo(
    () => roots.find((r) => r.nodeKey === activeRootKey) || roots[0] || null,
    [roots, activeRootKey]
  );

  const currentParent = useMemo(() => {
    if (!branchStack.length) return null;
    const lastKey = branchStack[branchStack.length - 1];
    return allNodes.find((n) => n.nodeKey === lastKey) || null;
  }, [branchStack, allNodes]);

  const visibleNodes = useMemo(() => {
    if (currentParent) return currentParent.children || [];
    return activeRoot ? [activeRoot] : [];
  }, [currentParent, activeRoot]);

  const nextUnfinished = useMemo(
    () =>
      allNodes.find((n) => n.status === "current") ||
      allNodes.find((n) => n.status === "available") ||
      null,
    [allNodes]
  );

  const allComplete =
    allNodes.length > 0 && allNodes.every((n) => n.status === "completed");

  const handleOpenBranch = (node) => {
    setBranchStack((prev) => [...prev, node.nodeKey]);
    try {
      window.history.pushState({ mobileBranch: node.nodeKey }, "");
    } catch {
      // Ignore history API restrictions.
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleBackBranch = () => {
    setBranchStack((prev) => prev.slice(0, -1));
    if (window.history.state?.mobileBranch) {
      try {
        window.history.back();
      } catch {
        // Ignore history API restrictions.
      }
    }
  };

  const handleOpenDetails = (node) => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          rootKey: activeRootKey,
          branchStack,
          scrollY: window.scrollY || 0,
        })
      );
    } catch {
      // Ignore quota/privacy mode errors in sessionStorage.
    }
    onSelectNode(node);
  };

  if (!roots.length) {
    return (
      <div
        className="glass-panel"
        style={{ padding: 24, textAlign: "center", color: "var(--text-secondary)" }}
      >
        No conversation phrases yet for this category.
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 12,
        paddingBottom: 96,
        overflowX: "hidden",
      }}
    >
      {/* Tree Switcher (tabs when multiple root conversations exist) */}
      {roots.length > 1 && (
        <div
          className="glass-modal-tabs"
          style={{
            padding: "4px 0",
            borderBottom: "none",
          }}
        >
          {roots.map((r, idx) => {
            const selected = r.nodeKey === activeRoot?.nodeKey;
            return (
              <button
                key={r.nodeKey}
                type="button"
                onClick={() => {
                  setActiveRootKey(r.nodeKey);
                  setBranchStack([]);
                }}
                className={`glass-modal-tab${selected ? " glass-modal-tab--active" : ""}`}
                style={{ minHeight: 44 }}
              >
                {r.phrase || `Conversation ${idx + 1}`}
              </button>
            );
          })}
        </div>
      )}

      {/* Branch header + breadcrumb when viewing replies */}
      {currentParent && (
        <div
          className="glass-surface"
          style={{
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 6,
          }}
        >
          <button
            type="button"
            onClick={handleBackBranch}
            style={{
              minHeight: 44,
              alignSelf: "flex-start",
              padding: "0 12px 0 6px",
              borderRadius: 12,
              background: "var(--glass-bg-strong)",
              border: "1px solid var(--glass-border)",
              color: "var(--text-primary)",
              fontSize: 13,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              cursor: "pointer",
            }}
          >
            <ChevronLeft size={16} />
            <span>Back</span>
          </button>
          <div style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 700 }}>
            You might hear back
          </div>
          <div
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: "var(--text-primary)",
              lineHeight: 1.45,
              whiteSpace: "normal",
              wordBreak: "break-word",
            }}
          >
            {currentParent.phrase}
          </div>
        </div>
      )}

      {/* Current branch level rows */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {visibleNodes.map((node) => {
          const parentNode = node.parentKey
            ? allNodes.find((n) => n.nodeKey === node.parentKey)
            : null;
          return (
            <MobilePhraseRow
              key={node.nodeKey}
              node={node}
              parentNode={parentNode}
              language={language}
              uiLanguage={uiLanguage}
              lt={lt}
              categoryColor={categoryColor}
              onOpenDetails={handleOpenDetails}
              onOpenBranch={handleOpenBranch}
            />
          );
        })}
      </div>

      {/* Fixed bottom Continue practising / Review button (offset clear of mascot) */}
      <div
        style={{
          position: "fixed",
          left: 16,
          right: 84,
          bottom: "max(16px, env(safe-area-inset-bottom))",
          zIndex: 45,
        }}
      >
        <button
          type="button"
          onClick={() => {
            const target = nextUnfinished || roots[0];
            if (target) handleOpenDetails(target);
          }}
          style={{
            width: "100%",
            minHeight: 50,
            borderRadius: 999,
            background: allComplete ? "var(--glass-bg-strong)" : "var(--accent)",
            color: allComplete ? "var(--text-primary)" : "#fff",
            border: allComplete ? "1.5px solid var(--accent)" : "none",
            boxShadow: "0 10px 28px rgba(0, 0, 0, 0.28)",
            fontSize: 15,
            fontWeight: 800,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            cursor: "pointer",
            backdropFilter: "blur(18px)",
            WebkitBackdropFilter: "blur(18px)",
          }}
        >
          {allComplete ? <RotateCcw size={17} /> : <Play size={17} />}
          <span>
            {allComplete
              ? lt.practiceAgain || "Review phrases"
              : lt.startPractice || "Continue practising"}
          </span>
        </button>
      </div>
    </div>
  );
}
