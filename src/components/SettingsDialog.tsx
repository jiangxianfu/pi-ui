import { useEffect, useState } from "react";
import { Check, LoaderCircle, Monitor, Moon, Sun, X } from "lucide-react";
import { Pi } from "../mygo";
import type { RuntimeInfo, Settings, UpdateStatus } from "../mygo";
import { events } from "../mygo";

export function SettingsDialog({ initial, onClose, onSaved }: {
  initial: Settings;
  onClose: () => void;
  onSaved: (settings: Settings) => void;
}) {
  const [form, setForm] = useState<Settings>({ ...initial });
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(true);
  const [runtime, setRuntime] = useState<RuntimeInfo>();
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>();
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Pi.getRuntimeInfo().then((info) => {
      if (active) setRuntime(info);
    }).catch((reason) => {
      if (active) setError(String(reason));
    }).finally(() => {
      if (active) setChecking(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    void Pi.getUpdateStatus().then(setUpdateStatus).catch((reason) => setError(String(reason)));
    return events.updatesChanged.on(setUpdateStatus);
  }, []);

  async function changeUpdatePreference(kind: "checks" | "downloads", enabled: boolean) {
    try {
      const status = kind === "checks"
        ? await Pi.setUpdateAutomaticChecks(enabled)
        : await Pi.setUpdateAutomaticDownloads(enabled);
      setUpdateStatus(status);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const saved = await Pi.saveSettings(form);
      onSaved(saved);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="settings-dialog" role="dialog" aria-modal="true" aria-label="设置">
        <header className="settings-header"><div><h2>设置</h2><p>管理外观和 Pi 运行时</p></div><button className="icon-button" onClick={onClose}><X size={18} /></button></header>
        <div className="settings-body">
          <section className="settings-section">
            <h3>外观</h3>
            <div className="theme-options">
              {([
                ["dark", "深色", <Moon size={17} />],
                ["light", "浅色", <Sun size={17} />],
                ["system", "跟随系统", <Monitor size={17} />],
              ] as const).map(([value, label, icon]) => (
                <button key={value} className={form.theme === value ? "selected" : ""} onClick={() => setForm({ ...form, theme: value })}>
                  {icon}<span>{label}</span>{form.theme === value && <Check size={14} />}
                </button>
              ))}
            </div>
          </section>
          <section className="settings-section">
            <div className="settings-section-heading"><h3>自动更新</h3><span>v{updateStatus?.currentVersion ?? "…"}</span></div>
            <p className="settings-description">使用签名的完整安装包更新，不下载增量包。后台检查每天一次，也可手动检查。</p>
            <label className="update-setting">
              <span><strong>自动检查更新</strong><small>启动后和每天检查一次新版本</small></span>
              <button className={`switch ${updateStatus?.automaticChecks ? "on" : ""}`} role="switch" aria-checked={updateStatus?.automaticChecks ?? false} disabled={!updateStatus?.enabled} onClick={() => void changeUpdatePreference("checks", !updateStatus?.automaticChecks)}><span /></button>
            </label>
            <label className="update-setting">
              <span><strong>自动下载完整更新包</strong><small>后台下载并签名验证，下次启动时生效</small></span>
              <button className={`switch ${updateStatus?.automaticDownloads ? "on" : ""}`} role="switch" aria-checked={updateStatus?.automaticDownloads ?? false} disabled={!updateStatus?.enabled} onClick={() => void changeUpdatePreference("downloads", !updateStatus?.automaticDownloads)}><span /></button>
            </label>
            <div className="update-actions">
              <button className="secondary-button" onClick={() => void Pi.checkForUpdates().catch((reason) => setError(String(reason)))}>检查更新…</button>
              {updateStatus?.availableVersion && <span className="update-available">新版本 {updateStatus.availableVersion}</span>}
            </div>
            {!updateStatus?.enabled && <p className="settings-description update-note">当前构建无法自动更新。开发构建、未配置更新源的构建，以及由系统包管理器安装的版本会显示此状态。</p>}
            {updateStatus?.lastCheck && <div className="update-status-line">上次检查：{new Date(updateStatus.lastCheck).toLocaleString("zh-CN")}</div>}
          </section>
          <section className="settings-section">
            <h3>Pi 运行时</h3>
            <p className="settings-description">默认自动查找 <code>~/.pi/agent/bin</code> 和 PATH。只有需要指定源码构建或其他版本时才填写。</p>
            <label className="field-label">Pi 可执行文件或 cli.js</label>
            <input className="text-field" value={form.piPath ?? ""} onChange={(event) => setForm({ ...form, piPath: event.target.value })} placeholder="自动检测" />
            <label className="field-label">Node.js 路径</label>
            <input className="text-field" value={form.nodePath ?? ""} onChange={(event) => setForm({ ...form, nodePath: event.target.value })} placeholder="自动检测 Node.js 22.19+" />
            <div className="runtime-status">
              {checking ? <><LoaderCircle size={15} className="spin" />正在检测运行时…</> : runtime?.error ? <span className="runtime-error">{runtime.error}</span> : <><Check size={15} /><span>Pi {runtime?.version}</span><code>{runtime?.command}</code></>}
            </div>
          </section>
          {error && <div className="settings-error">{error}</div>}
        </div>
        <footer className="settings-footer"><button className="secondary-button" onClick={onClose}>取消</button><button className="primary-button" onClick={() => void save()} disabled={saving}>{saving ? <LoaderCircle size={15} className="spin" /> : null}保存设置</button></footer>
      </section>
    </div>
  );
}

