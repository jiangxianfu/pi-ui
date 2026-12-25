import { useEffect, useState } from "react";
import { LoaderCircle, X } from "lucide-react";
import { Pi } from "../mygo";
import type { ResourceItem } from "../mygo";

const kindLabels: Record<string, string> = {
  extensions: "Extension",
  skills: "Skill",
  prompts: "Prompt Template",
  themes: "Theme",
};

export function ResourceEditor({ cwd, kind, scope, item, onClose, onSaved }: {
  cwd: string;
  kind: string;
  scope: string;
  item?: ResourceItem;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [content, setContent] = useState("");
  const [currentScope, setCurrentScope] = useState(scope);
  const [loading, setLoading] = useState(Boolean(item));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!item) return;
    let active = true;
    void Pi.readResource(cwd, item.kind, item.scope, item.path).then((text) => {
      if (active) setContent(text);
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : String(reason));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [cwd, item]);

  async function save() {
    setSaving(true);
    setError("");
    try {
      await Pi.saveResource({
        cwd,
        kind: item?.kind ?? kind,
        scope: item?.scope ?? currentScope,
        name,
        description,
        path: item?.path,
        content,
      });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSaving(false);
    }
  }

  const currentKind = item?.kind ?? kind;
  return (
    <div className="modal-backdrop editor-layer">
      <section className="resource-editor" role="dialog" aria-modal="true">
        <header className="settings-header">
          <div><h2>{item ? "编辑" : "新建"}{kindLabels[currentKind]}</h2><p>{item ? item.path : "保存后将重启 Pi 会话，并在下一条消息生效"}</p></div>
          <button className="icon-button" onClick={onClose} disabled={saving}><X size={18} /></button>
        </header>
        <div className="resource-editor-meta">
          <label className="field-label">作用域</label>
          <select className="text-field" value={item?.scope ?? currentScope} disabled={Boolean(item)} onChange={(event) => setCurrentScope(event.target.value)}>
            <option value="user">用户级 · 所有项目</option>
            <option value="project">项目级 · 当前项目</option>
          </select>
          <label className="field-label">名称</label>
          <input className="text-field" value={name} disabled={Boolean(item)} onChange={(event) => setName(event.target.value)} placeholder="my-resource" />
          <label className="field-label">描述{currentKind === "skills" ? "（必填，用于模型路由）" : ""}</label>
          <input className="text-field" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="这个资源做什么，什么时候使用" />
        </div>
        <div className="resource-editor-content">
          {loading ? <div className="editor-loading"><LoaderCircle size={18} className="spin" />正在读取资源…</div> : (
            <textarea
              className="resource-source"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={item ? "" : "留空使用对应类型的模板"}
              spellCheck={false}
            />
          )}
        </div>
        {error && <div className="settings-error editor-error">{error}</div>}
        <footer className="settings-footer">
          <button className="secondary-button" onClick={onClose} disabled={saving}>取消</button>
          <button className="primary-button" onClick={() => void save()} disabled={saving || loading || !name.trim() || (currentKind === "skills" && !description.trim())}>
            {saving && <LoaderCircle size={15} className="spin" />}保存
          </button>
        </footer>
      </section>
    </div>
  );
}

