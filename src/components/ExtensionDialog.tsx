import { useState } from "react";
import { LoaderCircle, X } from "lucide-react";
import { Pi } from "../mygo";
import type { ExtensionResponse } from "../mygo";
import type { RpcEvent } from "../types";

export function ExtensionDialog({ threadId, request, onClose }: {
  threadId: string;
  request: RpcEvent;
  onClose: () => void;
}) {
  const [value, setValue] = useState(request.prefill ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function respond(response: ExtensionResponse) {
    if (!request.id || saving) return;
    setSaving(true);
    setError("");
    try {
      await Pi.respondExtensionUI(threadId, request.id, response);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setSaving(false);
    }
  }

  const isInput = request.method === "input" || request.method === "editor";
  const requestMessage = typeof request.message === "string" ? request.message : undefined;
  return (
    <div className="modal-backdrop">
      <section className="extension-dialog" role="dialog" aria-modal="true" aria-label={request.title ?? "Pi 请求"}>
        <header className="settings-header">
          <div><h2>{request.title ?? "Pi 请求"}</h2>{requestMessage && <p>{requestMessage}</p>}</div>
          <button className="icon-button" onClick={() => void respond({ cancelled: true })} disabled={saving}><X size={18} /></button>
        </header>
        <div className="extension-body">
          {request.method === "select" && (
            <div className="extension-options">
              {(request.options ?? []).map((option) => (
                <button key={option} onClick={() => void respond({ value: option })} disabled={saving}>{option}</button>
              ))}
            </div>
          )}
          {isInput && (
            <form onSubmit={(event) => { event.preventDefault(); void respond({ value }); }}>
              {request.method === "editor" ? (
                <textarea className="extension-editor" autoFocus value={value} onChange={(event) => setValue(event.target.value)} placeholder={request.placeholder} />
              ) : (
                <input className="text-field" autoFocus value={value} onChange={(event) => setValue(event.target.value)} placeholder={request.placeholder} />
              )}
            </form>
          )}
          {error && <div className="settings-error">{error}</div>}
        </div>
        <footer className="settings-footer">
          <button className="secondary-button" onClick={() => void respond({ cancelled: true })} disabled={saving}>取消</button>
          {request.method === "confirm" && (
            <>
              <button className="secondary-button" onClick={() => void respond({ confirmed: false })} disabled={saving}>否</button>
              <button className="primary-button" onClick={() => void respond({ confirmed: true })} disabled={saving}>是</button>
            </>
          )}
          {isInput && <button className="primary-button" onClick={() => void respond({ value })} disabled={saving}>确定</button>}
          {saving && <LoaderCircle size={16} className="spin" />}
        </footer>
      </section>
    </div>
  );
}

