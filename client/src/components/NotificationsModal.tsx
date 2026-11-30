import { emailEnabled } from "@/lib/capabilities";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Mail, Plus, RefreshCw, Save, Webhook } from "lucide-react";
import type {
  NotificationHistoryEntry,
  NotificationSettings,
  WebhookMethod,
  WebhookTarget,
} from "@shared/types/notifications";
import { WEBHOOK_METHODS } from "@shared/types/notifications";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import { Modal } from "./Modal";

interface Props {
  alertWindowEditor: ReactNode;
  open: boolean;
  onClose: () => void;
}
interface WebhookForm {
  id?: number;
  name: string;
  enabled: boolean;
  url: string;
  method: WebhookMethod;
  headers: string;
  bodyTemplate: string;
}
const emptyForm: WebhookForm = {
  name: "",
  enabled: true,
  url: "",
  method: "POST",
  headers: "{}",
  bodyTemplate: "",
};
const buttonClass = "btn btn-secondary btn-sm";
const inputClass = "field mt-1.5";
const labelClass = "block text-[13px] font-medium text-zinc-700";
const statusTone: Record<string, string> = {
  SENT: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  FAILED: "bg-rose-50 text-rose-700 ring-rose-600/20",
  PENDING: "bg-amber-50 text-amber-800 ring-amber-600/25",
  SKIPPED: "bg-zinc-50 text-zinc-600 ring-zinc-500/20",
};

function Switch({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 flex-none items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 disabled:opacity-50 ${
        checked ? "bg-zinc-900" : "bg-zinc-200"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Request failed";
}

export function NotificationsModal({ open, onClose, alertWindowEditor }: Props) {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [entries, setEntries] = useState<NotificationHistoryEntry[]>([]);
  const [tab, setTab] = useState<"targets" | "history">("targets");
  const [form, setForm] = useState<WebhookForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const [nextSettings, history] = await Promise.all([
      api.get<NotificationSettings>("/notifications/settings"),
      api.get<{ entries: NotificationHistoryEntry[] }>("/notifications/history?limit=50"),
    ]);
    return { settings: nextSettings, entries: history.entries };
  }, []);

  const refresh = async () => {
    const data = await load();
    setSettings(data.settings);
    setEntries(data.entries);
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    void load()
      .then((data) => {
        if (active) {
          setSettings(data.settings);
          setEntries(data.entries);
        }
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [open, load]);

  const act = async (action: () => Promise<string>) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setMessage(await action());
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      try {
        await refresh();
      } catch (error) {
        setError(errorMessage(error));
      }
      setBusy(false);
    }
  };

  const test = (id?: number) =>
    act(async () => {
      const result = await api.post<{ deliveries: { status: string }[] }>(
        id ? `/notifications/webhooks/${id}/test` : "/notifications/test",
      );
      const sent = result.deliveries.filter((delivery) => delivery.status === "SENT").length;
      const failed = result.deliveries.length - sent;
      return `Test delivered to ${sent} target${sent === 1 ? "" : "s"}.${failed ? ` ${failed} failed; see delivery history.` : ""}`;
    });

  const edit = (webhook: WebhookTarget) => {
    setError("");
    setMessage("");
    setForm({
      ...webhook,
      headers: JSON.stringify(webhook.headers, null, 2),
      bodyTemplate: webhook.bodyTemplate ?? "",
    });
  };

  const saveWebhook = (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    void act(async () => {
      let headers: unknown;
      try {
        headers = JSON.parse(form.headers);
      } catch {
        throw new Error("Headers must be a valid JSON object");
      }
      const payload = { ...form, headers, bodyTemplate: form.bodyTemplate || null };
      if (form.id) await api.put(`/notifications/webhooks/${form.id}`, payload);
      else await api.post("/notifications/webhooks", payload);
      setForm(null);
      return "Webhook saved.";
    });
  };

  const close = () => {
    setForm(null);
    setError("");
    setMessage("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Notifications"
      description="Configure delivery targets and view delivery history."
      size="lg"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex h-8 items-center rounded-md bg-zinc-100 p-0.5 text-[13px]"
            role="tablist"
            aria-label="Notifications"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === "targets"}
              className={`h-7 rounded px-3 font-medium transition ${tab === "targets" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}
              onClick={() => setTab("targets")}
            >
              Targets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "history"}
              className={`h-7 rounded px-3 font-medium transition ${tab === "history" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}
              onClick={() => setTab("history")}
            >
              Delivery history
            </button>
          </div>
          <button
            type="button"
            disabled={busy || !settings}
            className={buttonClass}
            onClick={() => void test()}
          >
            {busy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}{" "}
            Send test
          </button>
        </div>
        {error || message ? (
          <p
            role="status"
            className={`rounded-md border px-3 py-2.5 text-sm ${error ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}
          >
            {error || message}
          </p>
        ) : null}
        {tab === "targets" && alertWindowEditor}
        {tab === "targets" ? (
          <div className="space-y-4">
            {!settings ? (
              <p className="text-sm text-zinc-500">Loading targets…</p>
            ) : (
              <>
                {emailEnabled && (
                  <div className="flex items-start justify-between gap-3 rounded-lg border border-zinc-200 p-3.5">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-sm font-medium text-zinc-900">
                        <Mail className="h-4 w-4 text-zinc-500" />
                        Email
                      </p>
                      <p className="mt-1 break-all text-sm text-zinc-500">
                        {settings.email.address}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500">
                        Verification and password reset messages always use email.
                      </p>
                    </div>
                    <Switch
                      label="Email notifications"
                      checked={settings.email.enabled}
                      disabled={busy}
                      onChange={(enabled) => {
                        void act(async () => {
                          await api.put("/notifications/email", { enabled });
                          return `Email notifications ${enabled ? "enabled" : "disabled"}.`;
                        });
                      }}
                    />
                  </div>
                )}
                {settings.webhooks.map((webhook) => (
                  <div key={webhook.id} className="rounded-lg border border-zinc-200 p-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="flex items-center gap-2 text-sm font-medium text-zinc-900">
                          <Webhook className="h-4 w-4 flex-none text-zinc-500" />
                          {webhook.name}
                        </p>
                        <p className="mt-1 break-all text-sm text-zinc-500">
                          {webhook.method} · {webhook.url}
                        </p>
                      </div>
                      <Switch
                        label={`Enable ${webhook.name}`}
                        checked={webhook.enabled}
                        disabled={busy}
                        onChange={(enabled) => {
                          void act(async () => {
                            await api.put(`/notifications/webhooks/${webhook.id}`, {
                              ...webhook,
                              enabled,
                            });
                            return "Webhook updated.";
                          });
                        }}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy}
                        onClick={() => edit(webhook)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={busy}
                        onClick={() => void test(webhook.id)}
                      >
                        Send test
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busy}
                        onClick={() =>
                          void act(async () => {
                            await api.delete(`/notifications/webhooks/${webhook.id}`);
                            if (form?.id === webhook.id) setForm(null);
                            return "Webhook removed.";
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
                {!settings.email.enabled &&
                !settings.webhooks.some((webhook) => webhook.enabled) ? (
                  <p className="text-sm text-amber-700">
                    No targets are enabled for monitoring notifications.
                  </p>
                ) : null}
                {!form ? (
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => setForm({ ...emptyForm })}
                  >
                    <Plus className="h-4 w-4" />
                    Add webhook
                  </button>
                ) : null}
              </>
            )}
            {form ? (
              <form
                onSubmit={saveWebhook}
                className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-4"
              >
                <h3 className="text-sm font-semibold text-zinc-900">
                  {form.id ? "Edit webhook" : "Add webhook"}
                </h3>
                <label className={labelClass}>
                  Name
                  <input
                    required
                    maxLength={191}
                    value={form.name}
                    className={inputClass}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                  />
                </label>
                <label className={labelClass}>
                  URL
                  <input
                    required
                    type="url"
                    maxLength={2048}
                    value={form.url}
                    placeholder="https://example.com/webhook"
                    className={inputClass}
                    onChange={(event) => setForm({ ...form, url: event.target.value })}
                  />
                </label>
                <label className={labelClass}>
                  HTTP method
                  <select
                    value={form.method}
                    className={inputClass}
                    onChange={(event) =>
                      setForm({ ...form, method: event.target.value as WebhookMethod })
                    }
                  >
                    {WEBHOOK_METHODS.map((method) => (
                      <option key={method}>{method}</option>
                    ))}
                  </select>
                </label>
                <label className={labelClass}>
                  Headers (JSON object)
                  <textarea
                    rows={3}
                    value={form.headers}
                    maxLength={16384}
                    spellCheck={false}
                    className={`${inputClass} font-mono`}
                    onChange={(event) => setForm({ ...form, headers: event.target.value })}
                  />
                </label>
                {form.method !== "GET" && form.method !== "HEAD" ? (
                  <label className={labelClass}>
                    Body template (optional)
                    <textarea
                      rows={4}
                      value={form.bodyTemplate}
                      maxLength={65535}
                      placeholder={'{"text":"$SHORT_TEXT"}'}
                      spellCheck={false}
                      className={`${inputClass} font-mono`}
                      onChange={(event) => setForm({ ...form, bodyTemplate: event.target.value })}
                    />
                  </label>
                ) : null}
                <p className="text-xs leading-relaxed text-zinc-500">
                  Leave the body blank to send JSON with subject, HTML, full text, shortText,
                  purpose, details, and timestamp. Templates support $SUBJECT, $TEXT, $SHORT_TEXT,
                  $HTML, $PURPOSE, $DETAILS, and $TIMESTAMP in the URL, headers, and body. JSON
                  string values are escaped automatically. URL substitutions are encoded as URL
                  components. GET and HEAD send no body.
                </p>
                <div className="flex items-center gap-2.5 text-[13px] text-zinc-700">
                  <Switch
                    label="Enabled"
                    checked={form.enabled}
                    onChange={(enabled) => setForm({ ...form, enabled })}
                  />
                  Enabled
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={busy}
                    onClick={() => setForm(null)}
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={busy} className="btn btn-primary btn-sm">
                    <Save className="h-4 w-4" />
                    Save webhook
                  </button>
                </div>
              </form>
            ) : null}
          </div>
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto">
            {entries.length === 0 ? (
              <p className="text-sm text-zinc-500">No delivery history.</p>
            ) : (
              entries.map((entry) => (
                <div key={entry.id} className="rounded-lg border border-zinc-200 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 break-words text-sm font-medium text-zinc-900">
                      {entry.subject}
                    </p>
                    <span
                      className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${statusTone[entry.status] ?? statusTone.SKIPPED}`}
                    >
                      {entry.status.charAt(0) + entry.status.slice(1).toLowerCase()}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-xs text-zinc-500">
                    {formatDate(entry.requestedAt)} ·{" "}
                    {entry.channel === "EMAIL" ? "Email" : "Webhook"} · {entry.target}
                  </p>
                  {entry.preview ? (
                    <p className="mt-2 whitespace-pre-wrap break-words text-xs text-zinc-600">
                      {entry.preview}
                    </p>
                  ) : null}
                  {entry.error ? (
                    <p className="mt-1 break-words text-xs text-rose-600">{entry.error}</p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
