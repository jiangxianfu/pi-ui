import { describe, expect, it } from "vitest";
import { applyEvent, snapshotConversation } from "./App";
import type { ThreadSnapshot } from "./mygo";
import type { ConversationState, Message } from "./types";

const snapshot: ThreadSnapshot = {
  thread: { id: "thread-1", title: "新聊天", cwd: "/project", createdAt: 1, updatedAt: 1 },
  messages: [],
  state: { isStreaming: false },
  models: [],
};

function conversation(): ConversationState {
  return snapshotConversation(snapshot);
}

describe("Pi streaming conversation", () => {
  it("reconstructs assistant text deltas and settles with authoritative content", () => {
    let state = applyEvent(conversation(), { type: "agent_start" });
    state = applyEvent(state, {
      type: "message_start",
      message: { role: "assistant", content: [], timestamp: 10 },
    });
    state = applyEvent(state, {
      type: "message_update",
      assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "你好，" },
    });
    state = applyEvent(state, {
      type: "message_update",
      assistantMessageEvent: { type: "text_delta", contentIndex: 0, delta: "Pi" },
    });
    expect(state.messages[0].content).toEqual([{ type: "text", text: "你好，Pi" }]);
    expect(state.streaming).toBe(true);

    state = applyEvent(state, {
      type: "message_end",
      message: { role: "assistant", content: [{ type: "text", text: "你好，Pi！" }], timestamp: 10 },
    });
    state = applyEvent(state, { type: "agent_settled", aborted: false });
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].content).toEqual([{ type: "text", text: "你好，Pi！" }]);
    expect(state.streaming).toBe(false);
  });

  it("tracks a tool call through running and completion", () => {
    let state = conversation();
    state = applyEvent(state, {
      type: "tool_execution_start",
      toolCallId: "call-1",
      toolName: "read",
      args: { path: "README.md" },
    });
    expect(state.activities[0]).toMatchObject({ id: "call-1", status: "running" });
    state = applyEvent(state, {
      type: "tool_execution_end",
      toolCallId: "call-1",
      toolName: "read",
      result: { content: [{ type: "text", text: "ok" }] },
      isError: false,
      durationMs: 12,
    });
    expect(state.activities[0]).toMatchObject({ status: "done", durationMs: 12 });
  });

  it("replaces an optimistic user message instead of duplicating it", () => {
    const local: Message = {
      role: "user",
      content: "test",
      timestamp: 1,
      localKey: "local-1",
    };
    let state = { ...conversation(), messages: [local] };
    state = applyEvent(state, {
      type: "message_start",
      message: { role: "user", content: "test", timestamp: 2 },
    });
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0].timestamp).toBe(2);
  });

  it("restores historical tool results as activities without duplicate messages", () => {
    const historical = snapshotConversation({
      ...snapshot,
      messages: [
        { role: "assistant", content: [{ type: "toolCall", id: "call-1", name: "read", arguments: {} }], timestamp: 1 },
        { role: "toolResult", toolCallId: "call-1", toolName: "read", content: [{ type: "text", text: "contents" }], isError: false, timestamp: 2 },
      ],
    });
    expect(historical.messages).toHaveLength(1);
    expect(historical.activities).toHaveLength(1);
    expect(historical.activities[0].status).toBe("done");
  });
});

