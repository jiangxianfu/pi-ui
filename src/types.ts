import type { Model, PromptImage, Thread, ThreadSnapshot } from "./mygo";

export type Role = "user" | "assistant" | "toolResult" | "system" | "bashExecution" | "custom" | "compactionSummary" | "branchSummary";

export interface TextContent {
  type: "text";
  text: string;
}

export interface ThinkingContent {
  type: "thinking";
  thinking: string;
  redacted?: boolean;
}

export interface ImageContent {
  type: "image";
  data: string;
  mimeType: string;
}

export interface ToolCallContent {
  type: "toolCall";
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type ContentBlock = TextContent | ThinkingContent | ImageContent | ToolCallContent;

export interface Message {
  role: Role;
  content: string | ContentBlock[];
  timestamp: number;
  toolCallId?: string;
  toolName?: string;
  isError?: boolean;
  stopReason?: string;
  errorMessage?: string;
  model?: string;
  provider?: string;
  command?: string;
  output?: string;
  summary?: string;
  display?: boolean;
  localKey?: string;
}

export interface ToolActivity {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: "running" | "done" | "error";
  result?: unknown;
  partialResult?: unknown;
  durationMs?: number;
}

export interface ConversationState {
  snapshot: ThreadSnapshot;
  messages: Message[];
  activities: ToolActivity[];
  streaming: boolean;
  status?: string;
  error?: string;
  activeAssistantKey?: string;
}

export interface RpcEvent {
  type: string;
  id?: string;
  method?: "select" | "confirm" | "input" | "editor" | "notify" | "setStatus" | "setWidget" | "setTitle" | "set_editor_text";
  title?: string;
  options?: string[];
  placeholder?: string;
  prefill?: string;
  notifyType?: "info" | "warning" | "error";
  statusKey?: string;
  statusText?: string;
  widgetLines?: string[];
  text?: string;
  message?: Message | string;
  assistantMessageEvent?: AssistantStreamEvent;
  toolCallId?: string;
  toolName?: string;
  args?: Record<string, unknown>;
  partialResult?: unknown;
  result?: unknown;
  isError?: boolean;
  durationMs?: number;
  aborted?: boolean;
  errorMessage?: string;
  finalError?: string;
  attempt?: number;
  maxAttempts?: number;
  name?: string;
}

export type AssistantStreamEvent =
  | { type: "text_start" | "thinking_start"; contentIndex: number }
  | { type: "text_delta" | "thinking_delta"; contentIndex: number; delta: string }
  | { type: "text_end"; contentIndex: number; content: string }
  | { type: "thinking_end"; contentIndex: number; content: string }
  | { type: "toolcall_start"; contentIndex: number; id: string; toolName: string }
  | { type: "toolcall_delta"; contentIndex: number; delta: string }
  | { type: "toolcall_end"; contentIndex: number; toolCall: ToolCallContent }
  | { type: "start" | "done" | "error"; reason?: string; error?: string };

export interface PendingAttachment extends PromptImage {
  id: string;
  name: string;
  url: string;
}

export type ConversationMap = Record<string, ConversationState>;
export type ThreadList = Thread[];
export type ModelList = Model[];

