import { useState } from "react";
import { ChevronDown, ChevronRight, CheckCircle2, Lock, Circle } from "lucide-react";
import ListenButton from "../speech/ListenButton";
import { useUiLanguage } from "../hooks/useUiLanguage";
import { getUiStrings } from "../../lib/uiStrings";
import { useTransliteration } from "../../hooks/useTransliteration";

function GlassListRow({
  node,
  depth = 0,
  parentNode,
  language,
  uiLanguage,
  lt,
  isCollapsed,
  onToggleCollapse,
  onSelectNode,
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
  const roleLabel = depth === 0 ? lt.startLabel || "Start" : lt.replyLabel || "Reply";

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 10,
        padding: "14px 16px",
        paddingLeft: depth > 0 ? 16 + Math.min(depth, 4) * 18 : 16,
        borderTop: depth === 0 ? "none" : "1px solid var(--glass-divider)",
        position: "relative",
      }}
    >
      {/* Thin guide line for replies (no nested boxes) */}
      {depth > 0 && (
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 16 + Math.min(depth, 4) * 18 - 10,
            top: 0,
            bottom: 0,
            width: 1,
            background: "var(--glass-divider)",
          }}
        />
      )}

      {/* Main row open button (sibling to audio button — no button inside button) */}
      <button
        type="button"
        onClick={() => onSelectNode(node)}
        style={{
          flex: 1,
          minWidth: 0,
          background: "none",
          border: "none",
          padding: 0,
          textAlign: "left",
          cursor: "pointer",
          display: "flex",
          flexDirection: "column",
          gap: 3,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          {isCompleted ? (
            <CheckCircle2 size={15} color="#22c55e" aria-label={lt.mastered || "Completed"} />
          ) : isLocked ? (
            <Lock size={14} color="var(--text-muted)" aria-label={lt.locked || "Locked"} />
          ) : (
            <Circle size={14} color="var(--accent)" aria-label={lt.readyToPractice || "Ready"} />
          )}
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: "var(--text-muted)",
            }}
          >
            {roleLabel}
          </span>
        </div>

        <div
          style={{
            fontSize: 20,
            fontWeight: 700,
            lineHeight: 1.5,
            color: isLocked ? "var(--text-secondary)" : "var(--text-primary)",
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
              fontWeight: 500,
              lineHeight: 1.45,
              color: "var(--text-secondary)",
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
              fontSize: 13,
              lineHeight: 1.45,
              color: "var(--text-muted)",
              whiteSpace: "normal",
              wordBreak: "break-word",
            }}
          >
            {node.meaning}
          </div>
        )}

        {isLocked && parentNode && (
          <div
            style={{
              fontSize: 12,
              lineHeight: 1.4,
              color: "var(--text-secondary)",
              marginTop: 2,
              whiteSpace: "normal",
              wordBreak: "break-word",
            }}
          >
            {lt.goToParent || "Finish first:"} {parentNode.phrase}
          </div>
        )}
      </button>

      {/* Sibling action controls: audio button, collapse/expand toggle, chevron */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          flexShrink: 0,
        }}
      >
        <div
          style={{
            minWidth: 44,
            minHeight: 44,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <ListenButton text={node.phrase} language={language} size="sm" />
        </div>

        {hasChildren && (
          <button
            type="button"
            onClick={() => onToggleCollapse(node.nodeKey)}
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? "Expand replies" : "Collapse replies"}
            style={{
              minWidth: 48,
              minHeight: 48,
              padding: "0 8px",
              borderRadius: 12,
              border: "1px solid var(--glass-border)",
              background: "var(--glass-surface-bg)",
              color: "var(--text-secondary)",
              fontSize: 12,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 3,
              cursor: "pointer",
            }}
          >
            <span>{node.children.length}</span>
            {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectNode(node)}
          aria-label="Open phrase details"
          style={{
            minWidth: 36,
            minHeight: 48,
            background: "none",
            border: "none",
            color: "var(--text-muted)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
        >
          <ChevronRight size={18} />
        </button>
      </div>
    </div>
  );
}

function ConversationBranch({
  node,
  depth,
  allNodes,
  language,
  uiLanguage,
  lt,
  collapsedKeys,
  onToggleCollapse,
  onSelectNode,
}) {
  const isCollapsed = collapsedKeys.has(node.nodeKey);
  const parentNode = node.parentKey
    ? allNodes.find((n) => n.nodeKey === node.parentKey)
    : null;
  const children = Array.isArray(node.children) ? node.children : [];

  return (
    <>
      <GlassListRow
        node={node}
        depth={depth}
        parentNode={parentNode}
        language={language}
        uiLanguage={uiLanguage}
        lt={lt}
        isCollapsed={isCollapsed}
        onToggleCollapse={onToggleCollapse}
        onSelectNode={onSelectNode}
      />
      {!isCollapsed &&
        children.map((child) => (
          <ConversationBranch
            key={child.nodeKey}
            node={child}
            depth={depth + 1}
            allNodes={allNodes}
            language={language}
            uiLanguage={uiLanguage}
            lt={lt}
            collapsedKeys={collapsedKeys}
            onToggleCollapse={onToggleCollapse}
            onSelectNode={onSelectNode}
          />
        ))}
    </>
  );
}

export default function LessonsGlassList({
  roots = [],
  allNodes = [],
  language = "Kannada",
  onSelectNode,
  onSwitchToCanvas,
}) {
  const { uiLanguage } = useUiLanguage();
  const lt = getUiStrings(uiLanguage).lessons;
  const [collapsedKeys, setCollapsedKeys] = useState(() => new Set());

  const handleToggleCollapse = (nodeKey) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(nodeKey)) next.delete(nodeKey);
      else next.add(nodeKey);
      return next;
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, margin: "16px 0" }}>
      {/* Header bar with 2D Canvas View toggle */}
      <div
        className="glass-panel"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          padding: "10px 16px",
          flexWrap: "wrap",
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)" }}>
          Showing <strong>{allNodes.length}</strong> phrases
        </span>
        <button
          type="button"
          onClick={onSwitchToCanvas}
          className="glass-pill"
          style={{
            minHeight: 40,
            padding: "6px 14px",
            color: "var(--accent)",
            fontSize: 13,
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          {lt.canvasView || "2D Canvas View"}
        </button>
      </div>

      {/* One frosted panel per conversation with thin dividers */}
      {roots.map((root) => (
        <section
          key={root.nodeKey}
          className="glass-panel"
          style={{ overflow: "hidden" }}
        >
          <ConversationBranch
            node={root}
            depth={0}
            allNodes={allNodes}
            language={language}
            uiLanguage={uiLanguage}
            lt={lt}
            collapsedKeys={collapsedKeys}
            onToggleCollapse={handleToggleCollapse}
            onSelectNode={onSelectNode}
          />
        </section>
      ))}
    </div>
  );
}
