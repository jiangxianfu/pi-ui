import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, KeyboardEvent } from "react";
import {
  ArrowUp,
  Check,
  ChevronDown,
  ImagePlus,
  LoaderCircle,
  Plus,
  Search,
  Square,
  X,
} from "lucide-react";
import type { Model } from "../mygo";
import type { PendingAttachment } from "../types";

const thinkingLevels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];

interface ComposerProps {
  disabled: boolean;
  editorUpdate?: { text: string; nonce: number };
  streaming: boolean;
  modelId?: string;
  provider?: string;
  thinkingLevel: string;
  models: Model[];
  onSend: (message: string, attachments: PendingAttachment[]) => Promise<void>;
  onAbort: () => Promise<void>;
  onModel: (provider: string, modelId: string) => Promise<void>;
  onThinking: (level: string) => Promise<void>;
}

function readFile(file: File): Promise<PendingAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("读取图片失败"));
    reader.onload = () => {
      const result = String(reader.result);
      resolve({
        id: `${file.name}-${file.lastModified}-${file.size}`,
        name: file.name,
        url: URL.createObjectURL(file),
        type: "image",
        data: result.slice(result.indexOf(",") + 1),
        mimeType: file.type || "image/png",
      });
    };
    reader.readAsDataURL(file);
  });
}

export function Composer(props: ComposerProps) {
  const [text, setText] = useState("");
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [sending, setSending] = useState(false);
  const [menu, setMenu] = useState<"model" | "thinking">();
  const [modelSearch, setModelSearch] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const selectedModel = props.models.find((model) => model.id === props.modelId && model.provider === props.provider)
    ?? props.models.find((model) => model.id === props.modelId);
  const filteredModels = props.models.filter((model) =>
    `${model.provider}/${model.name || model.id}`.toLowerCase().includes(modelSearch.toLowerCase()));

  useEffect(() => {
    if (!props.disabled) textareaRef.current?.focus();
  }, [props.disabled]);

  useEffect(() => {
    if (!props.editorUpdate) return;
    setText(props.editorUpdate.text);
    textareaRef.current?.focus();
  }, [props.editorUpdate]);

  async function submit() {
    if (props.streaming) {
      await props.onAbort();
      return;
    }
    if (props.disabled || sending || (!text.trim() && attachments.length === 0)) return;
    setSending(true);
    try {
      await props.onSend(text, attachments);
      for (const attachment of attachments) URL.revokeObjectURL(attachment.url);
      setText("");
      setAttachments([]);
      if (textareaRef.current) textareaRef.current.style.height = "auto";
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  }

  async function addFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])].filter((file) => file.type.startsWith("image/")).slice(0, 6);
    event.target.value = "";
    const loaded = await Promise.all(files.map(readFile));
    setAttachments((current) => [...current, ...loaded].slice(0, 6));
    textareaRef.current?.focus();
  }

  function removeAttachment(id: string) {
    setAttachments((current) => {
      const removed = current.find((item) => item.id === id);
      if (removed) URL.revokeObjectURL(removed.url);
      return current.filter((item) => item.id !== id);
    });
  }

  return (
    <div className="composer-area">
      <div className="composer">
        {attachments.length > 0 && (
          <div className="attachment-list">
            {attachments.map((attachment) => (
              <div className="attachment" key={attachment.id}>
                <img src={attachment.url} alt={attachment.name} />
                <span>{attachment.name}</span>
                <button onClick={() => removeAttachment(attachment.id)}><X size={13} /></button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={textareaRef}
          value={text}
          disabled={props.disabled}
          onChange={(event) => {
            setText(event.target.value);
            event.target.style.height = "auto";
            event.target.style.height = `${Math.min(event.target.scrollHeight, 220)}px`;
          }}
          onKeyDown={onKeyDown}
          placeholder="给 Pi 分配任务"
          rows={1}
        />
        <div className="composer-toolbar">
          <div className="composer-tools-left">
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={addFiles} />
            <button className="composer-icon" onClick={() => fileRef.current?.click()} title="添加图片" disabled={props.disabled}>
              <Plus size={19} />
            </button>
            {attachments.length === 0 && <span className="attach-hint"><ImagePlus size={14} />可添加图片</span>}
          </div>
          <div className="composer-tools-right">
            <div className="model-picker">
              <button className="model-button" onClick={() => { setMenu(menu === "model" ? undefined : "model"); setModelSearch(""); }} disabled={props.disabled}>
                <span>{selectedModel?.name || props.modelId || "选择模型"}</span><ChevronDown size={13} />
              </button>
              {menu === "model" && (
                <>
                  <button className="popover-dismiss" onClick={() => setMenu(undefined)} aria-label="关闭" />
                  <div className="picker-popover model-popover">
                    <div className="picker-search"><Search size={14} /><input autoFocus value={modelSearch} onChange={(event) => setModelSearch(event.target.value)} placeholder="搜索模型" /></div>
                    <div className="model-list">
                      {filteredModels.map((model) => (
                        <button
                          key={`${model.provider}/${model.id}`}
                          className="model-option"
                          onClick={() => { setMenu(undefined); void props.onModel(model.provider, model.id); }}
                        >
                          <span><strong>{model.name || model.id}</strong><small>{model.provider}/{model.id}</small></span>
                          {model.id === props.modelId && model.provider === props.provider && <Check size={15} />}
                        </button>
                      ))}
                      {filteredModels.length === 0 && <div className="picker-empty">没有匹配的模型</div>}
                    </div>
                  </div>
                </>
              )}
            </div>
            <div className="thinking-picker">
              <button className="thinking-button" onClick={() => setMenu(menu === "thinking" ? undefined : "thinking")} disabled={props.disabled}>
                {props.thinkingLevel}<ChevronDown size={12} />
              </button>
              {menu === "thinking" && (
                <>
                  <button className="popover-dismiss" onClick={() => setMenu(undefined)} aria-label="关闭" />
                  <div className="picker-popover thinking-popover">
                    <div className="popover-label">思考等级</div>
                    {thinkingLevels.map((level) => (
                      <button key={level} onClick={() => { setMenu(undefined); void props.onThinking(level); }}>
                        <span>{level}</span>{level === props.thinkingLevel && <Check size={14} />}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <button
              className={`send-button ${props.streaming ? "stop" : ""}`}
              onClick={() => void submit()}
              disabled={props.disabled || sending || (!props.streaming && !text.trim() && attachments.length === 0)}
              title={props.streaming ? "停止生成" : "发送"}
            >
              {sending ? <LoaderCircle size={17} className="spin" /> : props.streaming ? <Square size={14} fill="currentColor" /> : <ArrowUp size={19} />}
            </button>
          </div>
        </div>
      </div>
      <div className="composer-footnote">Enter 发送 · Shift+Enter 换行 · Pi 执行的操作与 CLI 权限一致</div>
    </div>
  );
}

