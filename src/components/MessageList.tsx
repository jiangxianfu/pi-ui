import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronRight,
  Clipboard,
  FilePenLine,
  LoaderCircle,
  Search,
  Sparkles,
  Terminal,
  Wrench,
} from "lucide-react";
import type { ContentBlock, ConversationState, Message, ToolActivity } from "../types";
import { Markdown } from "../markdown";

function blocksOf(message: Message): ContentBlock[] {
  if (typeof message.content === "string") return [{ type: "text", text: message.content }];
  return message.content;
}

function plainText(message: Message) {
  return blocksOf(message).filter((block) => block.type === "text").map((block) => block.text).join("\n");
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }
  return (
    <button className="copy-button" onClick={copy} title="复制">
      {copied ? <Check size={14} /> : <Clipboard size={14} />}{copied ? "已复制" : "复制"}
    </button>
  );
}

function toolIcon(name: string) {
  if (name === "bash" || name === "powershell") return <Terminal size={15} />;
  if (name === "edit" || name === "write") return <FilePenLine size={15} />;
  if (name === "grep" || name === "find" || name === "ls") return <Search size={15} />;
  return <Wrench size={15} />;
}

function toolSummary(args: Record<string, unknown>) {
  const command = args.command ?? args.path ?? args.file_path ?? args.pattern ?? args.query;
  if (typeof command === "string") return command;
  const entries = Object.entries(args);
  if (entries.length === 0) return "查看调用详情";
  return entries.map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`).join(" · ");
}

function resultText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && "content" in value) {
    const content = (value as { content?: unknown }).content;
    if (Array.isArray(content)) {
      return content.map((item) => {
        if (typeof item === "object" && item !== null && "text" in item) {
          return String((item as { text?: unknown }).text ?? "");
        }
        return "";
      }).filter(Boolean).join("\n");
    }
  }
  return JSON.stringify(value, null, 2);
}

export function ToolActivityCard({ activity }: { activity: ToolActivity }) {
  const output = resultText(activity.result ?? activity.partialResult);
  return (
    <details className={`tool-card ${activity.status}`}>
      <summary>
        {activity.status === "running" ? <LoaderCircle size={15} className="spin" /> : toolIcon(activity.name)}
        <span className="tool-verb">{activity.status === "running" ? "正在执行" : "执行了"} {activity.name}</span>
        <code>{toolSummary(activity.args)}</code>
        {activity.durationMs != null && <span className="tool-time">{(activity.durationMs / 1000).toFixed(1)}s</span>}
        <ChevronRight size={14} className="details-chevron" />
      </summary>
      <div className="tool-detail">
        <div className="tool-detail-label">参数</div>
        <pre>{JSON.stringify(activity.args, null, 2)}</pre>
        {output && <><div className="tool-detail-label">输出</div><pre>{output.slice(0, 20000)}</pre></>}
      </div>
    </details>
  );
}

function ToolCallCard({ block }: { block: Extract<ContentBlock, { type: "toolCall" }> }) {
  return <ToolActivityCard activity={{ id: block.id, name: block.name, args: block.arguments, status: "done" }} />;
}

function AssistantMessage({ message, hiddenToolCalls }: { message: Message; hiddenToolCalls?: Set<string> }) {
  const blocks = blocksOf(message);
  const text = plainText(message);
  return (
    <article className="assistant-message">
      {blocks.map((block, index) => {
        if (block.type === "thinking") {
          if (!block.thinking) return null;
          return (
            <details className="thinking-block" key={index}>
              <summary><Sparkles size={14} />思考过程<ChevronRight size={13} className="details-chevron" /></summary>
              <Markdown>{block.thinking}</Markdown>
            </details>
          );
        }
        if (block.type === "text") return <Markdown key={index}>{block.text}</Markdown>;
        if (block.type === "toolCall") {
          if (hiddenToolCalls?.has(block.id)) return null;
          return <ToolCallCard key={block.id || index} block={block} />;
        }
        return null;
      })}
      {message.errorMessage && <div className="message-error"><AlertCircle size={15} />{message.errorMessage}</div>}
      {text && <div className="message-actions"><CopyButton text={text} /></div>}
    </article>
  );
}

function UserMessage({ message }: { message: Message }) {
  const blocks = blocksOf(message);
  return (
    <article className="user-message-wrap">
      <div className="user-message">
        {blocks.map((block, index) => {
          if (block.type === "text") return <div className="user-text" key={index}>{block.text}</div>;
          if (block.type === "image") return <img className="user-image" key={index} src={`data:${block.mimeType};base64,${block.data}`} alt="附件" />;
          return null;
        })}
      </div>
    </article>
  );
}

function GenericMessage({ message }: { message: Message }) {
  if (message.role === "compactionSummary" || message.role === "branchSummary") {
    return <div className="summary-divider"><span>上下文已压缩</span>{message.summary && <Markdown>{message.summary}</Markdown>}</div>;
  }
  if (message.role === "bashExecution") {
    return <ToolActivityCard activity={{ id: String(message.timestamp), name: "bash", args: { command: message.command ?? "" }, status: "done", result: message.output }} />;
  }
  if (message.role === "custom" && message.display === false) return null;
  const text = typeof message.content === "string" ? message.content : plainText(message);
  if (!text) return null;
  return <div className="system-message"><Markdown>{text}</Markdown></div>;
}

export function MessageList({ conversation }: { conversation: ConversationState }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const activityIds = new Set(conversation.activities.map((activity) => activity.id));
  useEffect(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [conversation.messages, conversation.activities, conversation.status]);

  return (
    <div className="message-scroll" ref={scrollRef}>
      <div className="message-container">
        {conversation.messages.length === 0 ? (
          <div className="welcome">
            <div className="welcome-logo">π</div>
            <h1>今天想构建什么？</h1>
            <p>Pi 可以读取代码、执行命令、修改文件并解释每一步。</p>
            <div className="welcome-hints">
              <span>检查当前项目</span><span>修复一个错误</span><span>实现新功能</span>
            </div>
          </div>
        ) : (
          conversation.messages.map((message) => {
            const key = message.localKey ?? `${message.role}-${message.timestamp}`;
            if (message.role === "user") return <UserMessage key={key} message={message} />;
            if (message.role === "assistant") return <AssistantMessage key={key} message={message} hiddenToolCalls={activityIds} />;
            return <GenericMessage key={key} message={message} />;
          })
        )}
        {conversation.activities.map((activity) => <ToolActivityCard key={activity.id} activity={activity} />)}
        {conversation.streaming && (
          <div className="working-row"><LoaderCircle size={15} className="spin" /><span>{conversation.status ?? "Pi 正在工作…"}</span></div>
        )}
        <div className="scroll-spacer" />
      </div>
    </div>
  );
}

