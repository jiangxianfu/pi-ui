import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, ChevronDown, X } from "lucide-react";
import { Pi, events } from "./mygo";
import type { Bootstrap, Settings, Thread, ThreadSnapshot } from "./mygo";
import { Sidebar } from "./components/Sidebar";
import { TitleBar } from "./components/TitleBar";
import { MessageList } from "./components/MessageList";
import { Composer } from "./components/Composer";
import { DetailsPanel } from "./components/DetailsPanel";
import { SettingsDialog } from "./components/SettingsDialog";
import { ExtensionDialog } from "./components/ExtensionDialog";
import { ExtensionCenter } from "./components/ExtensionCenter";
import type {
  AssistantStreamEvent,
  ContentBlock,
  ConversationMap,
  ConversationState,
  Message,
  PendingAttachment,
  RpcEvent,
  ToolActivity,
} from "./types";

export function snapshotConversation(snapshot: ThreadSnapshot): ConversationState {
  const state = snapshot.state as { isStreaming?: boolean };
  const messages = snapshot.messages as Message[];
  const activities: ToolActivity[] = [];
  for (const message of messages) {
    if (message.role === "assistant") {
      for (const block of typeof message.content === "string" ? [] : message.content) {
        if (block.type === "toolCall") {
          activities.push({ id: block.id, name: block.name, args: block.arguments, status: "done" });
        }
      }
    }
    if (message.role === "toolResult" && message.toolCallId) {
      const activity = activities.find((item) => item.id === message.toolCallId);
      if (activity) {
        activity.status = message.isError ? "error" : "done";
        activity.result = { content: message.content };
      }
    }
  }
  return {
    snapshot,
    messages: messages.filter((message) => message.role !== "toolResult"),
    activities,
    streaming: Boolean(state.isStreaming),
    status: state.isStreaming ? "正在继续上次任务…" : undefined,
  };
}

function messageKey(message: Message) {
  return message.localKey ?? `${message.role}-${message.timestamp}`;
}

function updateAssistantBlock(message: Message, update: AssistantStreamEvent): Message {
  const blocks: ContentBlock[] = typeof message.content === "string"
    ? [{ type: "text", text: message.content }]
    : [...message.content];
  if (!("contentIndex" in update)) return message;
  const index = update.contentIndex;
  if (update.type === "text_start") blocks[index] = { type: "text", text: "" };
  if (update.type === "thinking_start") blocks[index] = { type: "thinking", thinking: "" };
  if (update.type === "toolcall_start") {
    blocks[index] = { type: "toolCall", id: update.id, name: update.toolName, arguments: {} };
  }
  if (update.type === "text_delta") {
    const previous = blocks[index];
    blocks[index] = { type: "text", text: (previous?.type === "text" ? previous.text : "") + update.delta };
  }
  if (update.type === "thinking_delta") {
    const previous = blocks[index];
    blocks[index] = { type: "thinking", thinking: (previous?.type === "thinking" ? previous.thinking : "") + update.delta };
  }
  if (update.type === "text_end") blocks[index] = { type: "text", text: update.content };
  if (update.type === "thinking_end") blocks[index] = { type: "thinking", thinking: update.content };
  if (update.type === "toolcall_end") blocks[index] = update.toolCall;
  if (update.type === "toolcall_delta") {
    const previous = blocks[index];
    if (previous?.type === "toolCall") {
      const existing = "__delta" in previous && typeof previous.__delta === "string" ? previous.__delta : "";
      blocks[index] = { ...previous, __delta: `${existing}${update.delta}` } as ContentBlock;
    }
  }
  return { ...message, content: blocks };
}

export function applyEvent(conversation: ConversationState, event: RpcEvent): ConversationState {
  let messages = conversation.messages;
  let activities = conversation.activities;
  let activeAssistantKey = conversation.activeAssistantKey;
  let streaming = conversation.streaming;
  let status = conversation.status;
  let error = conversation.error;

  if (event.type === "agent_start") {
    streaming = true;
    status = "正在思考…";
    error = undefined;
  }
  if (event.type === "turn_start") status = "正在生成回答…";
  if (event.type === "agent_settled") {
    streaming = false;
    status = undefined;
    activeAssistantKey = undefined;
  }
  if (event.type === "message_start" && event.message && typeof event.message !== "string") {
    const incoming = event.message;
    messages = [...messages];
    if (incoming.role === "assistant") {
      activeAssistantKey = `assistant-${incoming.timestamp}`;
      const local = { ...incoming, localKey: activeAssistantKey };
      const index = messages.findIndex((message) => messageKey(message) === activeAssistantKey);
      if (index >= 0) messages[index] = local;
      else messages.push(local);
      status = "正在生成回答…";
    } else if (incoming.role !== "toolResult") {
      const key = messageKey(incoming);
      const optimisticIndex = incoming.role === "user"
        ? messages.findIndex((message) => message.localKey?.startsWith("local-") && plainMessageText(message) === plainMessageText(incoming))
        : -1;
      if (optimisticIndex >= 0) messages[optimisticIndex] = incoming;
      else if (!messages.some((message) => messageKey(message) === key)) messages.push(incoming);
    }
  }
  if (event.type === "message_update" && event.assistantMessageEvent && activeAssistantKey) {
    messages = messages.map((message) => messageKey(message) === activeAssistantKey
      ? updateAssistantBlock(message, event.assistantMessageEvent!)
      : message);
  }
  if (event.type === "message_end" && event.message && typeof event.message !== "string") {
    const incoming = event.message;
    messages = [...messages];
    if (incoming.role === "assistant") {
      const key = activeAssistantKey ?? `assistant-${incoming.timestamp}`;
      const local = { ...incoming, localKey: key };
      const index = messages.findIndex((message) => messageKey(message) === key);
      if (index >= 0) messages[index] = local;
      else messages.push(local);
    } else if (incoming.role !== "toolResult") {
      const key = messageKey(incoming);
      const index = messages.findIndex((message) => messageKey(message) === key);
      if (index >= 0) messages[index] = incoming;
      else messages.push(incoming);
    }
    if (incoming.errorMessage) error = incoming.errorMessage;
  }
  if (event.type.startsWith("tool_execution_") && event.toolCallId && event.toolName) {
    activities = [...activities];
    const index = activities.findIndex((activity) => activity.id === event.toolCallId);
    const current: ToolActivity = index >= 0 ? activities[index] : {
      id: event.toolCallId,
      name: event.toolName,
      args: event.args ?? {},
      status: "running",
    };
    if (event.args) current.args = event.args;
    if (event.type === "tool_execution_update") current.partialResult = event.partialResult;
    if (event.type === "tool_execution_end") {
      current.status = event.isError ? "error" : "done";
      current.result = event.result;
      current.durationMs = event.durationMs;
    }
    if (index >= 0) activities[index] = current;
    else activities.push(current);
    status = current.status === "running" ? `正在执行 ${current.name}…` : "正在整理结果…";
  }
  if (event.type === "auto_retry_start") {
    status = `请求失败，正在重试 (${event.attempt ?? 1}/${event.maxAttempts ?? "?"})`;
  }
  if (event.type === "auto_retry_end" && event.finalError) error = event.finalError;
  if (event.type === "extension_error" && event.errorMessage) error = event.errorMessage;
  if (event.type === "extension_ui_request" && event.method === "setStatus") status = event.statusText;
  return { ...conversation, messages, activities, activeAssistantKey, streaming, status, error };
}

function plainMessageText(message: Message) {
  if (typeof message.content === "string") return message.content;
  return message.content.filter((block) => block.type === "text").map((block) => block.text).join("\n");
}

function replaceThread(threads: Thread[], changed: Thread) {
  const exists = threads.some((thread) => thread.id === changed.id);
  const next = exists
    ? threads.map((thread) => thread.id === changed.id ? { ...thread, ...changed } : thread)
    : [changed, ...threads];
  return next.sort((a, b) => b.updatedAt - a.updatedAt);
}

export default function App() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [conversations, setConversations] = useState<ConversationMap>({});
  const [activeId, setActiveId] = useState<string>();
  const [cwd, setCwd] = useState("");
  const [settings, setSettings] = useState<Settings>({ theme: "dark" });
  const [booting, setBooting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [toast, setToast] = useState<string>();
  const [extensionRequest, setExtensionRequest] = useState<{ threadId: string; event: RpcEvent }>();
  const [editorUpdate, setEditorUpdate] = useState<{ text: string; nonce: number }>();
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => current === message ? undefined : current), 5000);
  }, []);

  const installSnapshot = useCallback((snapshot: ThreadSnapshot) => {
    setThreads((current) => replaceThread(current, snapshot.thread));
    setConversations((current) => ({
      ...current,
      [snapshot.thread.id]: snapshotConversation(snapshot),
    }));
    setActiveId(snapshot.thread.id);
    setCwd(snapshot.thread.cwd);
    return snapshot;
  }, []);

  const openThread = useCallback(async (id: string) => {
    setActiveId(id);
    setBusy(true);
    try {
      const snapshot = await Pi.openThread(id);
      installSnapshot(snapshot);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, [installSnapshot, notify]);

  const createThread = useCallback(async (directory?: string) => {
    setBusy(true);
    try {
      const snapshot = await Pi.createThread(directory || cwd);
      installSnapshot(snapshot);
      setSearch("");
      return snapshot;
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [cwd, installSnapshot, notify]);

  useEffect(() => {
    const offEvent = events.piEvent.on(({ threadId, event }) => {
      const rpcEvent = event as RpcEvent;
      if (rpcEvent.type === "extension_ui_request") {
        if (["select", "confirm", "input", "editor"].includes(rpcEvent.method ?? "")) {
          setExtensionRequest({ threadId, event: rpcEvent });
        }
        if (rpcEvent.method === "notify") {
          notify(typeof rpcEvent.message === "string" ? rpcEvent.message : rpcEvent.title ?? "Pi 通知");
        }
        if (rpcEvent.method === "setTitle" && rpcEvent.title) document.title = rpcEvent.title;
        if (rpcEvent.method === "set_editor_text") {
          setEditorUpdate({ text: rpcEvent.text ?? "", nonce: Date.now() });
        }
      }
      setConversations((current) => {
        const conversation = current[threadId];
        if (!conversation) return current;
        return { ...current, [threadId]: applyEvent(conversation, rpcEvent) };
      });
    });
    const offThread = events.threadsChanged.on((thread) => {
      setThreads((current) => replaceThread(current, thread));
      setConversations((current) => {
        const conversation = current[thread.id];
        if (!conversation) return current;
        return {
          ...current,
          [thread.id]: {
            ...conversation,
            snapshot: { ...conversation.snapshot, thread },
          },
        };
      });
    });
    return () => {
      offEvent();
      offThread();
    };
  }, [notify]);

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const initial: Bootstrap = await Pi.getBootstrap();
        if (cancelled) return;
        setThreads(initial.threads);
        setCwd(initial.cwd);
        setSettings(initial.settings);
        if (initial.threads.length > 0) {
          const snapshot = await Pi.openThread(initial.threads[0].id);
          if (!cancelled) installSnapshot(snapshot);
        } else {
          const snapshot = await Pi.createThread(initial.cwd);
          if (!cancelled) installSnapshot(snapshot);
        }
      } catch (error) {
        if (!cancelled) notify(error instanceof Error ? error.message : String(error));
      } finally {
        if (!cancelled) setBooting(false);
      }
    }
    void bootstrap();
    return () => { cancelled = true; };
  }, [installSnapshot, notify]);

  useEffect(() => {
    const theme = settings.theme ?? "dark";
    const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [settings.theme]);

  const active = activeId ? conversations[activeId] : undefined;
  const activeThread = active?.snapshot.thread ?? threads.find((thread) => thread.id === activeId);
  const models = useMemo(() => active?.snapshot.models ?? [], [active]);

  async function send(message: string, attachments: PendingAttachment[]) {
    if (!activeId || !active) return;
    const images = attachments.map(({ type, data, mimeType }) => ({ type, data, mimeType }));
    const now = Date.now();
    const optimistic: Message = {
      role: "user",
      content: [
        ...(message ? [{ type: "text" as const, text: message }] : []),
        ...images.map((image): ContentBlock => ({ type: "image", data: image.data, mimeType: image.mimeType })),
      ],
      timestamp: now,
      localKey: `local-${now}`,
    };
    setConversations((current) => ({
      ...current,
      [activeId]: {
        ...current[activeId],
        messages: [...current[activeId].messages, optimistic],
        streaming: true,
        status: "正在发送…",
        error: undefined,
      },
    }));
    try {
      await Pi.sendPrompt(activeId, message, images);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      setConversations((current) => ({
        ...current,
        [activeId]: { ...current[activeId], streaming: false, status: undefined, error: text },
      }));
      notify(text);
      throw error;
    }
  }

  async function abort() {
    if (!activeId) return;
    try {
      await Pi.abort(activeId);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }

  async function selectModel(provider: string, modelId: string) {
    if (!activeId) return;
    try {
      const model = await Pi.setModel(activeId, provider, modelId);
      setConversations((current) => ({
        ...current,
        [activeId]: {
          ...current[activeId],
          snapshot: {
            ...current[activeId].snapshot,
            thread: { ...current[activeId].snapshot.thread, provider: model.provider, modelId: model.id },
          },
        },
      }));
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }

  async function selectThinking(level: string) {
    if (!activeId) return;
    try {
      await Pi.setThinkingLevel(activeId, level);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }

  const chooseDirectory = useCallback(async () => {
    try {
      const selected = await Pi.chooseDirectory();
      if (selected) {
        setCwd(selected);
        await createThread(selected);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }, [createThread, notify]);

  async function changeTheme(theme: string) {
    try {
      const saved = await Pi.setTheme(theme);
      setSettings(saved);
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }

  useEffect(() => {
    function shortcuts(event: globalThis.KeyboardEvent) {
      if (event.key === "F5") { event.preventDefault(); window.location.reload(); return; }
      if (!event.ctrlKey || event.altKey || event.metaKey) return;
      const key = event.key.toLowerCase();
      if (key === "n") { event.preventDefault(); void createThread(); }
      if (key === "o") { event.preventDefault(); void chooseDirectory(); }
      if (key === "b") { event.preventDefault(); setSidebarOpen((value) => !value); }
      if (key === ",") { event.preventDefault(); setSettingsOpen(true); }
      if (key === "x" && event.shiftKey) { event.preventDefault(); setExtensionsOpen(true); }
      if (key === "d" && event.shiftKey) { event.preventDefault(); setDetailsOpen((value) => !value); }
    }
    window.addEventListener("keydown", shortcuts);
    return () => window.removeEventListener("keydown", shortcuts);
  }, [createThread, chooseDirectory]);

  return (
    <div className="app-shell">
      <TitleBar
        onNewChat={() => void createThread()}
        onOpenProject={() => void chooseDirectory()}
        onOpenExtensions={() => setExtensionsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onCheckUpdates={() => void Pi.checkForUpdates().catch((error) => notify(error instanceof Error ? error.message : String(error)))}
        onToggleSidebar={() => setSidebarOpen((value) => !value)}
        onToggleDetails={() => setDetailsOpen((value) => !value)}
        onSetTheme={(theme) => void changeTheme(theme)}
        sidebarOpen={sidebarOpen}
        detailsOpen={detailsOpen}
        theme={settings.theme}
        notify={notify}
      />
      <div className="app-body">
        <Sidebar
          open={sidebarOpen}
          threads={threads}
          activeId={activeId}
          search={search}
          onSearch={setSearch}
          onOpen={openThread}
          onCreate={(directory) => void createThread(directory)}
          onChooseDirectory={chooseDirectory}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenExtensions={() => setExtensionsOpen(true)}
        />
        <main className="workspace">
          <header className="workspace-header">
            <div className="workspace-title">
              <span className="header-thread-icon">▱</span>
              <span>{activeThread?.title ?? "pi-ui"}</span>
              {busy && <span className="tiny-spinner" />}
            </div>
            <div className="workspace-actions">
              <button className="icon-button" title="会话详情" onClick={() => setDetailsOpen((value) => !value)}>
                <ChevronDown size={17} className={detailsOpen ? "rotated" : ""} />
              </button>
            </div>
          </header>
          <div className="workspace-content">
            <section className="conversation-column">
              {booting ? (
                <div className="loading-screen"><span className="pi-mark large">π</span><span>正在启动 pi-ui…</span></div>
              ) : active ? (
                <MessageList conversation={active} />
              ) : (
                <div className="error-screen"><AlertCircle size={28} /><span>无法打开会话</span></div>
              )}
              {active?.error && (
                <div className="inline-error"><AlertCircle size={16} /><span>{active.error}</span></div>
              )}
              <Composer
                disabled={!active || booting}
                editorUpdate={editorUpdate}
                streaming={active?.streaming ?? false}
                modelId={activeThread?.modelId}
                provider={activeThread?.provider}
                thinkingLevel={activeThread?.thinkingLevel || "medium"}
                models={models}
                onSend={send}
                onAbort={abort}
                onModel={selectModel}
                onThinking={selectThinking}
              />
            </section>
            {detailsOpen && activeThread && (
              <DetailsPanel
                thread={activeThread}
                onClose={() => setDetailsOpen(false)}
                onOpenProject={() => void Pi.openProject(activeThread.cwd).catch((error) => notify(String(error)))}
              />
            )}
          </div>
        </main>
      </div>
      {settingsOpen && (
        <SettingsDialog
          initial={settings}
          onClose={() => setSettingsOpen(false)}
          onSaved={(saved) => {
            setSettings(saved);
            setSettingsOpen(false);
            notify("设置已保存，Pi 进程将在下次打开会话时使用新配置");
          }}
        />
      )}
      {extensionsOpen && <ExtensionCenter cwd={activeThread?.cwd ?? cwd} onClose={() => setExtensionsOpen(false)} notify={notify} />}
      {extensionRequest?.event.id && (
        <ExtensionDialog
          threadId={extensionRequest.threadId}
          request={extensionRequest.event}
          onClose={() => setExtensionRequest(undefined)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          <span>{toast}</span>
          <button onClick={() => setToast(undefined)}><X size={14} /></button>
        </div>
      )}
    </div>
  );
}

