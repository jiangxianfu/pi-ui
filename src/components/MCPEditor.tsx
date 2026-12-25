import { useState } from "react";
import { LoaderCircle, X } from "lucide-react";
import { Pi } from "../mygo";
import type { MCPServerInfo } from "../mygo";

export function MCPEditor({ cwd, scope, server, onClose, onSaved }: {
  cwd: string;
  scope: string;
  server?: MCPServerInfo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(server?.name ?? "");
  const [currentScope, setCurrentScope] = useState(scope);
  const [kind, setKind] = useState(server?.kind ?? "stdio");
  const [command, setCommand] = useState(server?.command ?? "npx");
  const [args, setArgs] = useState((server?.args ?? []).join("\n"));
  const [url, setURL] = useState(server?.url ?? "https://");
  const [description, setDescription] = useState(server?.description ?? "");
  const [exposure, setExposure] = useState(server?.exposure ?? "codemode");
  const [enabled, setEnabled] = useState(server?.enabled ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setSaving(true);
    setError("");
    try {
      await Pi.saveMCPServer({
        cwd,
        scope: server?.scope ?? currentScope,
        name,
        kind,
        command: kind === "stdio" ? command : undefined,
        args: kind === "stdio" ? args.split(/\r?\n/).map((arg) => arg.trim()).filter(Boolean) : undefined,
        url: kind === "http" ? url : undefined,
        description,
        exposure,
        enabled,
      });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop editor-layer">
      <section className="mcp-editor" role="dialog" aria-modal="true">
        <header className="settings-header">
          <div><h2>{server ? "编辑" : "添加"} MCP 服务器</h2><p>支持 stdio 和 Streamable HTTP</p></div>
          <button className="icon-button" onClick={onClose} disabled={saving}><X size={18} /></button>
        </header>
        <div className="mcp-editor-body">
          <div className="form-grid">
            <div><label className="field-label">名称</label><input className="text-field" value={name} disabled={Boolean(server)} onChange={(event) => setName(event.target.value)} placeholder="filesystem" /></div>
            <div><label className="field-label">作用域</label><select className="text-field" value={server?.scope ?? currentScope} disabled={Boolean(server)} onChange={(event) => setCurrentScope(event.target.value)}><option value="user">用户级</option><option value="project">项目级</option></select></div>
          </div>
          <label className="field-label">连接方式</label>
          <select className="text-field" value={kind} onChange={(event) => setKind(event.target.value)}><option value="stdio">stdio · 本地命令</option><option value="http">Streamable HTTP · 远程服务</option></select>
          {kind === "stdio" ? (
            <>
              <label className="field-label">可执行命令（不要包含参数）</label>
              <input className="text-field" value={command} onChange={(event) => setCommand(event.target.value)} placeholder="npx" />
              <label className="field-label">参数（每行一个，保留含空格参数）</label>
              <textarea className="mcp-args" value={args} onChange={(event) => setArgs(event.target.value)} placeholder={"-y\n@modelcontextprotocol/server-filesystem\n."} spellCheck={false} />
            </>
          ) : (
            <><label className="field-label">服务器 URL</label><input className="text-field" value={url} onChange={(event) => setURL(event.target.value)} placeholder="https://example.com/mcp" /></>
          )}
          <label className="field-label">描述</label>
          <input className="text-field" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="服务器提供什么能力" />
          <div className="form-grid">
            <div><label className="field-label">工具暴露方式</label><select className="text-field" value={exposure} onChange={(event) => setExposure(event.target.value)}><option value="codemode">codemode</option><option value="deferred">deferred</option><option value="direct">direct</option><option value="hidden">hidden</option></select></div>
            <label className="enabled-checkbox"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />创建后立即启用</label>
          </div>
          {server && <p className="settings-description">已有的 headers、env、OAuth 和其他认证字段会保留，不会显示或覆盖。</p>}
          {error && <div className="settings-error">{error}</div>}
        </div>
        <footer className="settings-footer"><button className="secondary-button" onClick={onClose} disabled={saving}>取消</button><button className="primary-button" onClick={() => void save()} disabled={saving || !name.trim()}>{saving && <LoaderCircle size={15} className="spin" />}保存</button></footer>
      </section>
    </div>
  );
}

