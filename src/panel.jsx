// panel.jsx — Claude Assistant Editor main UI

const { useState, useEffect, useRef, useCallback } = React;

const QUICK_ACTIONS = [
  { label: "Sync audio", prompt: "Sync all dual-system audio to video using slate metadata" },
  { label: "Read markers", prompt: "Read all my markers and tell me what editorial decisions you see" },
  { label: "Rough cut selects", prompt: "Assemble a rough cut using only the clips marked as hero takes or selects" },
  { label: "Cut at markers", prompt: "Make cuts at all markers labeled 'cut here'" },
  { label: "Label rejects", prompt: "Find all clips or sections marked as rejects and label them red" },
];

// ─── SUB COMPONENTS ──────────────────────────────────────────────────────────

function ThinkingIndicator() {
  return (
    <div className="message assistant">
      <div className="message-label">Claude</div>
      <div className="bubble">
        <div className="thinking">
          Thinking
          <div className="thinking-dots">
            <span /><span /><span />
          </div>
        </div>
      </div>
    </div>
  );
}

function ActionResults({ results }) {
  if (!results || results.length === 0) return null;
  return (
    <div className="action-results">
      {results.map((r, i) => (
        <div key={i} className={`action-result ${r.success !== false ? "success" : "error"}`}>
          <span className="action-tag">{r.action}</span>
          <span>{r.message || r.error || (r.success ? "Done" : "Failed")}</span>
        </div>
      ))}
    </div>
  );
}

function SyncPreview({ syncData, onConfirm, onCancel }) {
  if (!syncData) return null;
  const { matches = [], unmatched = {}, strategy } = syncData;

  return (
    <div style={{ marginTop: 8 }}>
      <div className="sync-preview">
        <div className="sync-preview-header">
          Sync Preview — {strategy} — {matches.length} pairs
        </div>
        {matches.slice(0, 8).map((m, i) => (
          <div className="sync-pair" key={i}>
            <span className="vid" title={m.video?.name}>▶ {(m.video?.name || "").slice(0, 22)}</span>
            <span style={{ color: "var(--text-muted)" }}>↔</span>
            <span className="aud" title={m.audio?.name}>♪ {(m.audio?.name || "").slice(0, 22)}</span>
            <span className="method">{m.method === "timecode" ? "TC" : "Slate"}</span>
          </div>
        ))}
        {matches.length > 8 && (
          <div style={{ padding: "5px 10px", fontSize: 11, color: "var(--text-muted)" }}>
            +{matches.length - 8} more pairs...
          </div>
        )}
      </div>
      {(unmatched.video?.length > 0 || unmatched.audio?.length > 0) && (
        <div style={{ fontSize: 11, color: "var(--amber)", padding: "5px 2px" }}>
          ⚠ {unmatched.video?.length || 0} video / {unmatched.audio?.length || 0} audio clips unmatched
        </div>
      )}
      <div className="confirm-block">
        <div className="confirm-label">Apply sync?</div>
        <div className="confirm-actions">
          <button className="btn btn-confirm" onClick={onConfirm}>Apply {matches.length} pairs</button>
          <button className="btn btn-cancel" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function Message({ msg, onConfirm, onCancel }) {
  return (
    <div className={`message ${msg.role}`}>
      <div className="message-label">{msg.role === "user" ? "You" : "Claude"}</div>
      <div className="bubble">
        <div style={{ whiteSpace: "pre-wrap" }}>{msg.text}</div>
        {msg.syncPreview && (
          <SyncPreview
            syncData={msg.syncPreview}
            onConfirm={() => onConfirm(msg.id)}
            onCancel={() => onCancel(msg.id)}
          />
        )}
        {msg.pendingCommand && !msg.syncPreview && (
          <div className="confirm-block">
            <div className="confirm-label">Confirm action?</div>
            <div style={{ fontSize: 11, color: "var(--text-secondary)", marginBottom: 4 }}>
              {msg.pendingCommand.actions?.length || 0} operation(s) will be applied to your timeline.
            </div>
            <div className="confirm-actions">
              <button className="btn btn-confirm" onClick={() => onConfirm(msg.id)}>Execute</button>
              <button className="btn btn-cancel" onClick={() => onCancel(msg.id)}>Cancel</button>
            </div>
          </div>
        )}
      </div>
      {msg.results && <ActionResults results={msg.results} />}
    </div>
  );
}

// ─── SETUP SCREEN ─────────────────────────────────────────────────────────────

function SetupScreen({ onSave }) {
  const [key, setKey] = useState("");
  return (
    <div className="setup-screen">
      <div className="setup-icon">🎬</div>
      <div className="setup-title">Claude Assistant Editor</div>
      <div className="setup-subtitle">
        Enter your Anthropic API key to begin. Your key is stored locally and never leaves your machine.
      </div>
      <input
        className="api-input"
        type="password"
        placeholder="sk-ant-..."
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && key.startsWith("sk-") && onSave(key)}
      />
      <button
        className="setup-btn"
        disabled={!key.startsWith("sk-")}
        onClick={() => onSave(key)}
      >
        Connect
      </button>
    </div>
  );
}

// ─── MAIN PANEL ───────────────────────────────────────────────────────────────

function Panel() {
  const [apiKey, setApiKey] = useState(() => {
    try { return localStorage.getItem("claude_ae_key") || ""; } catch { return ""; }
  });
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text: "Hey — I'm your AI assistant editor. I can read your timeline, sync dual-system audio, cut and trim clips, and act on your marker notes.\n\nTell me what you need, or pick a quick action below.",
    },
  ]);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [sequenceName, setSequenceName] = useState("No sequence");
  const [history, setHistory] = useState([]);

  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  // Scroll to bottom when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, thinking]);

  // Load sequence name
  useEffect(() => {
    if (!apiKey) return;
    const loadSeq = async () => {
      try {
        const seq = await window.Premiere?.getActiveSequence?.();
        if (seq?.name) setSequenceName(seq.name);
      } catch {}
    };
    loadSeq();
    const interval = setInterval(loadSeq, 5000);
    return () => clearInterval(interval);
  }, [apiKey]);

  const saveKey = useCallback((key) => {
    setApiKey(key);
    try { localStorage.setItem("claude_ae_key", key); } catch {}
  }, []);

  const clearKey = useCallback(() => {
    setApiKey("");
    try { localStorage.removeItem("claude_ae_key"); } catch {}
  }, []);

  const addMessage = useCallback((msg) => {
    const id = Date.now().toString();
    setMessages((prev) => [...prev, { id, ...msg }]);
    return id;
  }, []);

  const updateMessage = useCallback((id, updates) => {
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...updates } : m)));
  }, []);

  const handleSend = useCallback(async (text) => {
    const msg = (text || input).trim();
    if (!msg || thinking) return;
    setInput("");

    // Add user message
    addMessage({ role: "user", text: msg });

    // Add to API history
    const newHistory = [...history, { role: "user", content: msg }];

    setThinking(true);

    try {
      const response = await window.ClaudeAPI.send(msg, history, apiKey);
      const { text: responseText, command } = response;

      // Update history with assistant response
      setHistory([...newHistory, { role: "assistant", content: responseText }]);

      // Handle sync command specially — show preview first
      if (command?.actions?.some((a) => a.type === "SYNC")) {
        const syncPreviewData = await window.Sync.autoSync(true); // dry run
        const msgId = addMessage({
          role: "assistant",
          text: command.message || responseText,
          syncPreview: { ...syncPreviewData, strategy: syncPreviewData.strategy },
          pendingCommand: command,
        });
      }
      // Destructive operations — confirm first
      else if (command && requiresConfirmation(command)) {
        addMessage({
          role: "assistant",
          text: command.message || responseText,
          pendingCommand: command,
        });
      }
      // Safe to execute directly
      else if (command) {
        const execResult = await window.Commands.execute(command);
        addMessage({
          role: "assistant",
          text: command.message || responseText,
          results: execResult.results,
        });
      }
      // Conversational response
      else {
        addMessage({ role: "assistant", text: responseText });
      }
    } catch (err) {
      addMessage({
        role: "assistant",
        text: `Error: ${err.message}\n\nCheck your API key and try again.`,
      });
    } finally {
      setThinking(false);
    }
  }, [input, thinking, history, apiKey, addMessage]);

  const handleConfirm = useCallback(async (msgId) => {
    const msg = messages.find((m) => m.id === msgId);
    if (!msg) return;

    // Execute sync
    if (msg.syncPreview) {
      try {
        const result = await window.Sync.autoSync(false);
        updateMessage(msgId, {
          syncPreview: null,
          pendingCommand: null,
          results: result.results?.map((r) => ({
            action: "SYNC",
            success: r.success,
            message: r.action === "moved"
              ? `Synced ${r.audio} → ${r.video}`
              : r.action || r.error,
          })),
        });
      } catch (err) {
        updateMessage(msgId, { syncPreview: null, results: [{ action: "SYNC", success: false, error: err.message }] });
      }
      return;
    }

    // Execute pending command
    if (msg.pendingCommand) {
      try {
        const result = await window.Commands.execute(msg.pendingCommand);
        updateMessage(msgId, { pendingCommand: null, results: result.results });
      } catch (err) {
        updateMessage(msgId, { pendingCommand: null, results: [{ action: "CMD", success: false, error: err.message }] });
      }
    }
  }, [messages, updateMessage]);

  const handleCancel = useCallback((msgId) => {
    updateMessage(msgId, {
      syncPreview: null,
      pendingCommand: null,
      text: messages.find((m) => m.id === msgId)?.text + "\n\n(Cancelled)",
    });
  }, [messages, updateMessage]);

  const handleKeyDown = useCallback((e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }, [handleSend]);

  const autoResize = useCallback((e) => {
    e.target.style.height = "auto";
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
  }, []);

  if (!apiKey) {
    return (
      <div className="panel">
        <div className="panel-header">
          <div className="panel-title"><span className="dot" />Claude Editor</div>
        </div>
        <SetupScreen onSave={saveKey} />
      </div>
    );
  }

  return (
    <div className="panel">
      {/* Header */}
      <div className="panel-header">
        <div className="panel-title">
          <span className="dot" />
          Claude Editor
        </div>
        <div className="header-actions">
          <button className="icon-btn" onClick={() => setMessages([messages[0]])}>Clear</button>
          <button className="icon-btn" onClick={clearKey}>Key</button>
        </div>
      </div>

      {/* Sequence status */}
      <div className="sequence-bar">
        <span>Sequence:</span>
        <span className="seq-name">{sequenceName}</span>
        <span className={`seq-badge ${sequenceName !== "No sequence" ? "active" : ""}`}>
          {sequenceName !== "No sequence" ? "● Live" : "○ None"}
        </span>
      </div>

      {/* Messages */}
      <div className="messages">
        {messages.map((msg) => (
          <Message
            key={msg.id}
            msg={msg}
            onConfirm={handleConfirm}
            onCancel={handleCancel}
          />
        ))}
        {thinking && <ThinkingIndicator />}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="input-area">
        <div className="quick-actions">
          {QUICK_ACTIONS.map((qa) => (
            <button
              key={qa.label}
              className="quick-btn"
              onClick={() => handleSend(qa.prompt)}
              disabled={thinking}
            >
              {qa.label}
            </button>
          ))}
        </div>
        <div className="input-row">
          <div className="input-wrap">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => { setInput(e.target.value); autoResize(e); }}
              onKeyDown={handleKeyDown}
              placeholder="Tell me what to edit…"
              rows={1}
              disabled={thinking}
            />
          </div>
          <button
            className="send-btn"
            onClick={() => handleSend()}
            disabled={!input.trim() || thinking}
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function requiresConfirmation(command) {
  const destructive = ["DELETE", "MOVE", "TRIM", "CUT"];
  return command.actions?.some((a) => destructive.includes(a.type));
}

// ─── RENDER ───────────────────────────────────────────────────────────────────

ReactDOM.createRoot(document.getElementById("root")).render(<Panel />);
