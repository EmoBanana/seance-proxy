import { useAppApi, useNavBadge, useNotify } from "@kirocrew/app-sdk";
import { Badge, Btn, Card, CardTitle, EmptyState, Input, PageHeader } from "@kirocrew/app-sdk/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
// src/api.ts
/** The gateway reverse-proxies this prefix to the app's backend (forwarded as /api/<route>). */
var BACKEND = "/apps/seance-familiar/api";
function backend(api) {
	return {
		status: () => api.get(`${BACKEND}/status`),
		calls: () => api.get(`${BACKEND}/calls`),
		approve: (id, value) => api.post(`${BACKEND}/calls/${encodeURIComponent(id)}/approve`, { value }),
		deny: (id) => api.post(`${BACKEND}/calls/${encodeURIComponent(id)}/deny`, {}),
		pullPlugs: () => api.post(`${BACKEND}/pull-plugs`, {}),
		resume: () => api.post(`${BACKEND}/resume`, {}),
		config: () => api.get(`${BACKEND}/config`),
		saveConfig: (update) => api.put(`${BACKEND}/config`, update),
		testModel: () => api.post(`${BACKEND}/test-model`, {})
	};
}
/** A short, plain sentence for a failed request. */
function describeError(err) {
	const e = err;
	if (e?.name === "AppApiPermissionError" || /not permitted to access/.test(e?.message ?? "")) return `Crew blocked this page from reaching its backend. Add "${BACKEND}" to permissions.api in app.json.`;
	if (typeof e?.body === "string") try {
		const parsed = JSON.parse(e.body);
		if (parsed.message) return parsed.message;
	} catch {}
	if (e?.status === 502 || e?.status === 503) return "The familiar backend is not running.";
	return e?.message || "Something went wrong.";
}
// src/style.ts
var CSS = `
.sf-root {
  --sf-bg: #0c0a09;
  --sf-card: #1b110b;
  --sf-raised: #2a1a11;
  --sf-line: #3a2619;
  --sf-line-strong: #4a3121;
  --sf-text: #ede3cc;
  --sf-body: #d8ccb2;
  --sf-muted: #b5a88e;
  --sf-ecto: #8bffcb;
  --sf-brass: #d8b36a;
  --sf-gilt: #f4d58d;
  --sf-amber: #ffb547;
  --sf-red: #ff5a6a;
  --sf-red-text: #ff8a95;
  --bg: var(--sf-bg);
  --card: var(--sf-card);
  --border: var(--sf-line);
  --text: var(--sf-text);
  --muted: var(--sf-muted);
  --accent: var(--sf-ecto);
  --accent-fg: var(--sf-bg);
  --accent-subtle: rgba(139, 255, 203, 0.12);
  --danger: var(--sf-red);
  --danger-subtle: rgba(255, 90, 106, 0.14);
  --ok: var(--sf-ecto);
  color-scheme: dark;
  background: radial-gradient(1200px 500px at 10% -10%, rgba(139, 255, 203, 0.06), transparent 60%), var(--sf-bg);
  color: var(--sf-body);
  min-height: 100%;
  display: flex;
  flex-direction: column;
  font-size: 14px;
}
.sf-body { padding: 0 24px 32px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; flex: 1; min-height: 0; }
.sf-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.sf-pill {
  display: inline-flex; align-items: center; gap: 8px; min-height: 30px; padding: 4px 12px;
  border: 1px solid var(--sf-line-strong); border-radius: 999px; background: var(--sf-card); color: var(--sf-body); font-size: 13px;
}
.sf-pill b { color: var(--sf-text); font-weight: 600; }
.sf-pill small { color: var(--sf-muted); font-size: 12px; }
.sf-lamp { width: 8px; height: 8px; border-radius: 50%; background: #5a4635; flex: none; }
.sf-lamp.on { background: var(--sf-ecto); box-shadow: 0 0 8px rgba(139, 255, 203, 0.8); }
.sf-lamp.off { background: var(--sf-red); box-shadow: 0 0 6px rgba(255, 90, 106, 0.6); }
.sf-lamp.wait { background: var(--sf-amber); animation: sf-pulse 1.6s ease-in-out infinite; }
.sf-section-title { font-size: 12px; letter-spacing: 0.16em; color: var(--sf-brass); margin: 4px 0 0; font-weight: 600; }
.sf-cards { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); }
.sf-card { border: 1px solid var(--sf-line-strong); border-radius: 14px; background: linear-gradient(180deg, var(--sf-raised), var(--sf-card)); padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.sf-card.ask { border-color: rgba(216, 179, 106, 0.55); box-shadow: 0 0 0 1px rgba(216, 179, 106, 0.15), 0 0 24px rgba(139, 255, 203, 0.06); }
.sf-card-head { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.sf-from { color: var(--sf-text); font-weight: 600; font-size: 15px; }
.sf-topic { color: var(--sf-brass); font-size: 12px; letter-spacing: 0.06em; }
.sf-meta { color: var(--sf-muted); font-size: 12px; }
.sf-question { margin: 0; color: var(--sf-text); font-family: "Special Elite", "Courier Prime", "Courier New", monospace; font-size: 15px; line-height: 1.45; border-left: 2px solid var(--sf-brass); padding: 2px 0 2px 10px; }
.sf-label { font-size: 11px; letter-spacing: 0.14em; color: var(--sf-muted); }
.sf-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.sf-chip {
  min-height: 28px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--sf-line-strong); background: transparent;
  color: var(--sf-body); font: 600 12px/1 ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0.04em; cursor: pointer;
}
.sf-chip:hover { border-color: var(--sf-brass); color: var(--sf-gilt); }
.sf-chip[aria-pressed="true"] { background: var(--sf-ecto); border-color: var(--sf-ecto); color: var(--sf-bg); box-shadow: 0 0 12px rgba(139, 255, 203, 0.35); }
.sf-chip:focus-visible, .sf-root button:focus-visible, .sf-root input:focus-visible { outline: 2px solid var(--sf-ecto); outline-offset: 2px; }
.sf-chip .sf-draft-tag { font-weight: 500; font-size: 10px; opacity: 0.75; margin-left: 6px; letter-spacing: 0.08em; }
.sf-chip.static { cursor: default; }
.sf-actions { display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
.sf-note { color: var(--sf-muted); font-size: 12px; }
.sf-warn { color: var(--sf-amber); font-size: 13px; }
.sf-error { border: 1px solid var(--sf-red); color: var(--sf-red-text); background: rgba(255, 90, 106, 0.08); border-radius: 10px; padding: 8px 12px; font-size: 13px; }
.sf-plugs { display: flex; align-items: center; justify-content: space-between; gap: 12px; border: 1px solid rgba(255, 90, 106, 0.55); border-radius: 14px; padding: 10px 14px; background: rgba(255, 90, 106, 0.05); }
.sf-plugs.pulled { background: rgba(255, 90, 106, 0.12); border-color: var(--sf-red); }
.sf-plugs-title { color: var(--sf-red-text); font-weight: 700; font-size: 14px; }
.sf-switch { position: relative; width: 46px; height: 26px; border-radius: 999px; border: 1px solid var(--sf-red); background: #2a1215; cursor: pointer; flex: none; padding: 0; }
.sf-switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px; border-radius: 50%; background: var(--sf-red-text); transition: left 0.15s ease; }
.sf-switch[aria-checked="true"] { background: var(--sf-red); }
.sf-switch[aria-checked="true"]::after { left: 23px; background: #fff; }
.sf-grid { display: grid; gap: 14px; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); align-items: start; }
.sf-recent { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.sf-recent li { display: grid; grid-template-columns: 64px 1fr auto auto; gap: 10px; align-items: center; padding: 8px 2px; border-top: 1px solid var(--sf-line); font-size: 13px; }
.sf-recent li:first-child { border-top: 0; }
.sf-recent .sf-who { color: var(--sf-text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sf-value { font: 600 12px ui-monospace, "SF Mono", Menlo, monospace; color: var(--sf-ecto); }
.sf-stamp { font: 700 11px ui-monospace, "SF Mono", Menlo, monospace; letter-spacing: 0.06em; padding: 2px 8px; border-radius: 6px; border: 1px solid currentColor; }
.sf-stamp.ok { color: var(--sf-ecto); }
.sf-stamp.muted { color: var(--sf-muted); }
.sf-stamp.warn { color: var(--sf-amber); }
.sf-form { display: grid; gap: 10px; grid-template-columns: 1fr 1fr; }
.sf-field { display: flex; flex-direction: column; gap: 4px; }
.sf-field.wide { grid-column: 1 / -1; }
.sf-field label { font-size: 12px; color: var(--sf-muted); }
.sf-field input { min-height: 34px; border-radius: 8px; border: 1px solid var(--sf-line-strong); background: var(--sf-bg); color: var(--sf-text); padding: 0 10px; font-size: 13px; }
.sf-field .sf-hint { font-size: 11px; color: var(--sf-muted); }
.sf-candle { display: inline-flex; align-items: flex-end; gap: 8px; color: var(--sf-gilt); font-size: 13px; font-weight: 600; }
.sf-flame { transform-origin: 50% 100%; animation: sf-flicker 1.3s ease-in-out infinite alternate; }
.sf-glow { animation: sf-glow 2.1s ease-in-out infinite alternate; }
@keyframes sf-flicker {
  0% { transform: scale(1, 1) rotate(-2deg); opacity: 0.95; }
  35% { transform: scale(0.92, 1.08) rotate(2deg); opacity: 1; }
  60% { transform: scale(1.05, 0.94) rotate(-1deg); opacity: 0.85; }
  100% { transform: scale(0.97, 1.04) rotate(1deg); opacity: 1; }
}
@keyframes sf-glow { from { opacity: 0.35; } to { opacity: 0.7; } }
@keyframes sf-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
@media (max-width: 720px) { .sf-form { grid-template-columns: 1fr; } .sf-body { padding: 0 14px 24px; } }
@media (prefers-reduced-motion: reduce) {
  .sf-root *, .sf-root *::before, .sf-root *::after { animation: none !important; transition: none !important; }
}
`;
// src/App.tsx
var POLL_MS = 2e3;
var REASONS = {
	ollama_unreachable: "The local model is not reachable. Pick the answer yourself.",
	model_failed: "The local model did not answer. Pick the answer yourself.",
	invalid_reply: "The local model gave no allowed answer. Pick the answer yourself.",
	paused: "Held because your plugs are pulled.",
	send_failed: "Sending failed. Try again."
};
function ago(ms, now) {
	if (!ms) return "never";
	const s = Math.max(0, Math.round((now - ms) / 1e3));
	if (s < 60) return `${s}s ago`;
	const m = Math.round(s / 60);
	return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}
function clock(ms) {
	if (!ms) return "";
	return new Date(ms).toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit"
	});
}
function Candle({ count }) {
	return /* @__PURE__ */ jsxs("span", {
		className: "sf-candle",
		"data-testid": "candle",
		role: "status",
		"aria-label": `${count} waiting for you`,
		children: [
			/* @__PURE__ */ jsxs("svg", {
				width: "22",
				height: "34",
				viewBox: "0 0 22 34",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ jsx("ellipse", {
						className: "sf-glow",
						cx: "11",
						cy: "9",
						rx: "10",
						ry: "9",
						fill: "#f4d58d",
						opacity: "0.5"
					}),
					/* @__PURE__ */ jsx("path", {
						className: "sf-flame",
						d: "M11 1 C14 6 16 9 14.5 12.5 C13.6 14.6 12.4 15.5 11 15.5 C9.6 15.5 8.4 14.6 7.5 12.5 C6 9 8 6 11 1 Z",
						fill: "#ffb547"
					}),
					/* @__PURE__ */ jsx("path", {
						className: "sf-flame",
						d: "M11 6 C12.5 9 13 10.5 12.2 12.4 C11.8 13.3 11.4 13.6 11 13.6 C10.6 13.6 10.2 13.3 9.8 12.4 C9 10.5 9.5 9 11 6 Z",
						fill: "#8bffcb"
					}),
					/* @__PURE__ */ jsx("rect", {
						x: "10.4",
						y: "14.5",
						width: "1.2",
						height: "3",
						fill: "#3a2619"
					}),
					/* @__PURE__ */ jsx("rect", {
						x: "6",
						y: "17",
						width: "10",
						height: "16",
						rx: "2",
						fill: "#ede3cc"
					}),
					/* @__PURE__ */ jsx("path", {
						d: "M6 19 Q8 21 9 19",
						stroke: "#d8ccb2",
						fill: "none"
					})
				]
			}),
			count,
			" waiting"
		]
	});
}
function StatusRow({ status, now }) {
	if (!status) return /* @__PURE__ */ jsx("div", {
		className: "sf-row sf-note",
		children: "Waking the familiar..."
	});
	return /* @__PURE__ */ jsxs("div", {
		className: "sf-row",
		"data-testid": "status-row",
		children: [
			/* @__PURE__ */ jsxs("span", {
				className: "sf-pill",
				title: status.lastError ?? status.exchangeUrl,
				children: [
					/* @__PURE__ */ jsx("span", {
						className: `sf-lamp ${status.paused ? "wait" : status.connected ? "on" : "off"}`,
						"aria-hidden": "true"
					}),
					"Séance Proxy ",
					/* @__PURE__ */ jsx("b", { children: status.paused ? "plugs pulled" : status.connected ? "connected" : "not connected" })
				]
			}),
			/* @__PURE__ */ jsxs("span", {
				className: "sf-pill",
				title: status.ollamaHost,
				children: [
					/* @__PURE__ */ jsx("span", {
						className: `sf-lamp ${status.ollamaReachable ? "on" : "off"}`,
						"aria-hidden": "true"
					}),
					"Local model ",
					/* @__PURE__ */ jsx("b", { children: status.model }),
					" ",
					/* @__PURE__ */ jsx("small", { children: status.ollamaReachable ? "reachable" : "not reachable" })
				]
			}),
			/* @__PURE__ */ jsxs("span", {
				className: "sf-pill",
				children: ["Last poll ", /* @__PURE__ */ jsx("b", { children: ago(status.lastPoll, now) })]
			}),
			status.lastError && !status.paused && /* @__PURE__ */ jsx("span", {
				className: "sf-warn",
				children: status.lastError
			})
		]
	});
}
function CallCard({ call, busy, onApprove, onDeny }) {
	const [choice, setChoice] = useState(call.draft);
	useEffect(() => setChoice((c) => c ?? call.draft), [call.draft]);
	const thinking = call.status === "THINKING";
	const sending = call.status === "SENDING" || busy;
	const reason = call.reason ? REASONS[call.reason] : null;
	return /* @__PURE__ */ jsxs(Card, {
		className: `sf-card ${call.askFirst ? "ask" : ""}`,
		"data-testid": "pending-call",
		children: [
			/* @__PURE__ */ jsxs("div", {
				className: "sf-card-head",
				children: [/* @__PURE__ */ jsxs("span", { children: [
					/* @__PURE__ */ jsx("span", {
						className: "sf-from",
						children: call.caller || "Someone"
					}),
					" ",
					/* @__PURE__ */ jsxs("span", {
						className: "sf-topic",
						children: ["· ", call.topic]
					})
				] }), /* @__PURE__ */ jsxs("span", {
					className: "sf-meta",
					children: [
						call.askFirst ? "asks first" : "answers itself",
						" · ",
						clock(call.queuedAt ?? call.seenAt)
					]
				})]
			}),
			/* @__PURE__ */ jsx("p", {
				className: "sf-question",
				children: call.question
			}),
			thinking ? /* @__PURE__ */ jsx("p", {
				className: "sf-note",
				children: "Reading your notes..."
			}) : /* @__PURE__ */ jsxs(Fragment, { children: [
				/* @__PURE__ */ jsx("div", {
					className: "sf-label",
					children: call.draft ? "DRAFT ANSWER" : "PICK THE ANSWER"
				}),
				/* @__PURE__ */ jsx("div", {
					className: "sf-chips",
					role: "group",
					"aria-label": "Allowed answers",
					children: call.allowedAnswers.map((a) => /* @__PURE__ */ jsxs("button", {
						type: "button",
						className: "sf-chip",
						"aria-pressed": choice === a,
						disabled: sending,
						onClick: () => setChoice(a),
						"data-testid": a === call.draft ? "draft-chip" : void 0,
						children: [a, a === call.draft && /* @__PURE__ */ jsxs("span", {
							className: "sf-draft-tag",
							children: ["draft", call.confidence ? ` · ${call.confidence}` : ""]
						})]
					}, a))
				}),
				reason && /* @__PURE__ */ jsx("p", {
					className: call.reason === "paused" ? "sf-note" : "sf-warn",
					children: reason
				})
			] }),
			/* @__PURE__ */ jsxs("div", {
				className: "sf-actions",
				children: [
					/* @__PURE__ */ jsxs("span", {
						className: "sf-meta",
						style: { marginRight: "auto" },
						children: ["Bits left ", /* @__PURE__ */ jsx("b", {
							style: { color: "var(--sf-text)" },
							children: call.bitsLeft || "?"
						})]
					}),
					/* @__PURE__ */ jsx(Btn, {
						onClick: onDeny,
						disabled: sending,
						children: "Deny"
					}),
					/* @__PURE__ */ jsx(Btn, {
						primary: true,
						busy: sending,
						disabled: thinking || sending || !choice,
						onClick: () => choice && onApprove(choice),
						children: "Approve"
					})
				]
			})
		]
	});
}
function decisionBadge(call) {
	if (call.status === "SENT") return /* @__PURE__ */ jsx(Badge, {
		variant: "ok",
		children: call.decision ?? "SENT"
	});
	if (call.status === "DENIED") return /* @__PURE__ */ jsx(Badge, {
		variant: "muted",
		children: "DENIED"
	});
	return /* @__PURE__ */ jsx(Badge, {
		variant: "warn",
		children: call.decision === "NOT_QUEUED" ? "GONE" : "EXPIRED"
	});
}
function Recent({ calls }) {
	return /* @__PURE__ */ jsxs(Card, { children: [/* @__PURE__ */ jsx(CardTitle, { children: "Recent calls" }), calls.length === 0 ? /* @__PURE__ */ jsx("p", {
		className: "sf-note",
		children: "Nothing answered yet."
	}) : /* @__PURE__ */ jsx("ul", {
		className: "sf-recent",
		"data-testid": "recent",
		children: calls.map((c) => /* @__PURE__ */ jsxs("li", { children: [
			/* @__PURE__ */ jsx("span", {
				className: "sf-meta",
				children: clock(c.handledAt)
			}),
			/* @__PURE__ */ jsxs("span", {
				className: "sf-who",
				title: c.question,
				children: [
					c.caller,
					" · ",
					/* @__PURE__ */ jsx("span", {
						className: "sf-topic",
						children: c.topic
					})
				]
			}),
			/* @__PURE__ */ jsx("span", {
				className: "sf-value",
				children: c.value ?? "—"
			}),
			decisionBadge(c)
		] }, c.callId))
	})] });
}
function Plugs({ status, api, onChange }) {
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);
	const paused = !!status?.paused;
	const jack = status?.jack ?? "@wenn";
	const pull = async () => {
		setBusy(true);
		try {
			const res = await api.pullPlugs();
			onChange(`Plugs pulled. ${res.closed.length} line${res.closed.length === 1 ? "" : "s"} closed.`);
		} catch (err) {
			onChange(describeError(err), true);
		} finally {
			setBusy(false);
			setConfirming(false);
		}
	};
	const resume = async () => {
		setBusy(true);
		try {
			await api.resume();
			onChange("Listening again.");
		} catch (err) {
			onChange(describeError(err), true);
		} finally {
			setBusy(false);
		}
	};
	return /* @__PURE__ */ jsxs("div", {
		className: `sf-plugs ${paused ? "pulled" : ""}`,
		"data-testid": "plugs",
		children: [/* @__PURE__ */ jsxs("div", { children: [/* @__PURE__ */ jsx("div", {
			className: "sf-plugs-title",
			id: "sf-plugs-label",
			children: "Pull my plugs"
		}), /* @__PURE__ */ jsx("div", {
			className: "sf-note",
			children: paused ? "Every line into your jack is closed. Nothing is answered until you resume." : confirming ? `Close every line into ${jack} and stop answering?` : `Closes every line into ${jack} at once.`
		})] }), /* @__PURE__ */ jsxs("div", {
			className: "sf-actions",
			children: [confirming && !paused ? /* @__PURE__ */ jsxs(Fragment, { children: [/* @__PURE__ */ jsx(Btn, {
				onClick: () => setConfirming(false),
				disabled: busy,
				children: "Cancel"
			}), /* @__PURE__ */ jsx(Btn, {
				danger: true,
				busy,
				onClick: pull,
				children: "Pull my plugs"
			})] }) : paused ? /* @__PURE__ */ jsx(Btn, {
				primary: true,
				busy,
				onClick: resume,
				children: "Resume"
			}) : null, /* @__PURE__ */ jsx("button", {
				type: "button",
				role: "switch",
				className: "sf-switch",
				"aria-checked": paused,
				"aria-labelledby": "sf-plugs-label",
				disabled: busy || !status,
				onClick: () => paused ? resume() : setConfirming(true)
			})]
		})]
	});
}
var FIELDS = [
	{
		key: "exchangeUrl",
		label: "Séance Proxy URL",
		wide: true
	},
	{
		key: "jack",
		label: "Jack"
	},
	{
		key: "pollSeconds",
		label: "Poll every (seconds)",
		type: "number"
	},
	{
		key: "notesDir",
		label: "Notes folder",
		hint: "Read only by the local model on this Mac.",
		wide: true
	},
	{
		key: "ollamaHost",
		label: "Ollama host"
	},
	{
		key: "ollamaModel",
		label: "Model"
	}
];
function SettingsCard({ api, onSaved }) {
	const [saved, setSaved] = useState(null);
	const [form, setForm] = useState({});
	const [token, setToken] = useState("");
	const [message, setMessage] = useState(null);
	const [busy, setBusy] = useState(false);
	const [test, setTest] = useState(null);
	const [testing, setTesting] = useState(false);
	const load = useCallback(async () => {
		try {
			const cfg = await api.config();
			setSaved(cfg);
			setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(cfg[f.key] ?? "")])));
		} catch (err) {
			setMessage({
				text: describeError(err),
				error: true
			});
		}
	}, [api]);
	useEffect(() => {
		load();
	}, [load]);
	const changes = useMemo(() => {
		const out = {};
		if (!saved) return out;
		for (const f of FIELDS) {
			const value = form[f.key] ?? "";
			if (value !== String(saved[f.key] ?? "")) out[f.key] = f.type === "number" ? Number(value) : value;
		}
		if (token.trim()) out.familiarToken = token.trim();
		return out;
	}, [
		form,
		saved,
		token
	]);
	const dirty = Object.keys(changes).length > 0;
	const save = async () => {
		setBusy(true);
		setMessage(null);
		try {
			const cfg = await api.saveConfig(changes);
			setSaved(cfg);
			setForm(Object.fromEntries(FIELDS.map((f) => [f.key, String(cfg[f.key] ?? "")])));
			setToken("");
			setMessage({ text: "Saved." });
			onSaved();
		} catch (err) {
			setMessage({
				text: describeError(err),
				error: true
			});
		} finally {
			setBusy(false);
		}
	};
	const runTest = async () => {
		setTesting(true);
		setTest(null);
		try {
			setTest(await api.testModel());
		} catch (err) {
			setTest({
				ok: false,
				model: null,
				reason: describeError(err),
				ms: 0
			});
		} finally {
			setTesting(false);
		}
	};
	return /* @__PURE__ */ jsxs(Card, { children: [
		/* @__PURE__ */ jsx(CardTitle, { children: "Settings" }),
		/* @__PURE__ */ jsxs("div", {
			className: "sf-form",
			children: [FIELDS.map((f) => /* @__PURE__ */ jsxs("div", {
				className: `sf-field ${f.wide ? "wide" : ""}`,
				children: [
					/* @__PURE__ */ jsx("label", {
						htmlFor: `sf-${f.key}`,
						children: f.label
					}),
					/* @__PURE__ */ jsx(Input, {
						id: `sf-${f.key}`,
						type: f.type ?? "text",
						value: form[f.key] ?? "",
						onChange: (e) => setForm((prev) => ({
							...prev,
							[f.key]: e.target.value
						})),
						autoComplete: "off",
						spellCheck: false
					}),
					f.hint && /* @__PURE__ */ jsx("span", {
						className: "sf-hint",
						children: f.hint
					})
				]
			}, f.key)), /* @__PURE__ */ jsxs("div", {
				className: "sf-field wide",
				children: [
					/* @__PURE__ */ jsx("label", {
						htmlFor: "sf-token",
						children: "Familiar token"
					}),
					/* @__PURE__ */ jsx(Input, {
						id: "sf-token",
						type: "password",
						value: token,
						placeholder: saved?.tokenSet ? "Saved · type to replace" : "Not set",
						onChange: (e) => setToken(e.target.value),
						autoComplete: "new-password"
					}),
					/* @__PURE__ */ jsx("span", {
						className: "sf-hint",
						children: "Must equal FAMILIAR_TOKEN_WENN in Séance Proxy's .env. Never shown again."
					})
				]
			})]
		}),
		/* @__PURE__ */ jsxs("div", {
			className: "sf-actions",
			style: { marginTop: 12 },
			children: [
				message && /* @__PURE__ */ jsx("span", {
					className: message.error ? "sf-warn" : "sf-note",
					style: { marginRight: "auto" },
					children: message.text
				}),
				test && /* @__PURE__ */ jsx("span", {
					className: test.ok ? "sf-note" : "sf-warn",
					"data-testid": "test-result",
					style: { marginRight: message ? 0 : "auto" },
					children: test.ok ? `${test.model} answered ${test.answer} in ${(test.ms / 1e3).toFixed(1)} s` : `Test failed: ${REASONS[test.reason ?? ""] ?? test.reason}`
				}),
				/* @__PURE__ */ jsx(Btn, {
					busy: testing,
					onClick: runTest,
					children: "Test model"
				}),
				/* @__PURE__ */ jsx(Btn, {
					primary: true,
					busy,
					disabled: !dirty || busy,
					onClick: save,
					children: "Save"
				})
			]
		})
	] });
}
function SeanceFamiliar() {
	const sdkApi = useAppApi();
	const api = useMemo(() => backend(sdkApi), [sdkApi]);
	const notify = useNotify();
	const setBadge = useNavBadge();
	const [status, setStatus] = useState(null);
	const [pending, setPending] = useState([]);
	const [recent, setRecent] = useState([]);
	const [error, setError] = useState(null);
	const [busyIds, setBusyIds] = useState(/* @__PURE__ */ new Set());
	const [now, setNow] = useState(() => Date.now());
	const known = useRef(null);
	const inFlight = useRef(false);
	const refresh = useCallback(async () => {
		if (inFlight.current) return;
		inFlight.current = true;
		try {
			const [s, c] = await Promise.all([api.status(), api.calls()]);
			setStatus(s);
			setPending(c.pending);
			setRecent(c.recent);
			setError(null);
			const ids = new Set(c.pending.map((p) => p.callId));
			if (known.current) {
				for (const p of c.pending) if (!known.current.has(p.callId)) notify(`${p.caller || "Someone"} is calling ${s.jack} about ${p.topic}`, { type: "info" });
				for (const id of ids) known.current.add(id);
			} else known.current = ids;
		} catch (err) {
			setError(describeError(err));
		} finally {
			inFlight.current = false;
			setNow(Date.now());
		}
	}, [api, notify]);
	useEffect(() => {
		refresh();
		const timer = setInterval(() => void refresh(), POLL_MS);
		return () => clearInterval(timer);
	}, [refresh]);
	const waiting = pending.length;
	useEffect(() => setBadge(waiting), [waiting, setBadge]);
	const act = async (id, run, done) => {
		setBusyIds((prev) => new Set(prev).add(id));
		try {
			await run();
			notify(done, { type: "success" });
		} catch (err) {
			notify(describeError(err), { type: "error" });
		} finally {
			setBusyIds((prev) => {
				const next = new Set(prev);
				next.delete(id);
				return next;
			});
			refresh();
		}
	};
	const jack = status?.jack ?? "@wenn";
	return /* @__PURE__ */ jsxs("div", {
		className: "sf-root",
		children: [
			/* @__PURE__ */ jsx("style", { children: CSS }),
			/* @__PURE__ */ jsx(PageHeader, {
				title: `Séance Familiar · ${jack}`,
				subtitle: "Your notes stay on this Mac. One allowed answer per call leaves.",
				actions: waiting > 0 ? /* @__PURE__ */ jsx(Candle, { count: waiting }) : void 0
			}),
			/* @__PURE__ */ jsxs("div", {
				className: "sf-body",
				children: [
					/* @__PURE__ */ jsx(StatusRow, {
						status,
						now
					}),
					error && /* @__PURE__ */ jsx("div", {
						className: "sf-error",
						role: "alert",
						children: error
					}),
					/* @__PURE__ */ jsx(Plugs, {
						status,
						api,
						onChange: (message, isError) => {
							notify(message, { type: isError ? "error" : "success" });
							refresh();
						}
					}),
					/* @__PURE__ */ jsx("h2", {
						className: "sf-section-title",
						children: "WAITING FOR YOU"
					}),
					waiting === 0 ? /* @__PURE__ */ jsx(EmptyState, {
						icon: "🕯️",
						title: "No one is calling",
						subtitle: `Calls to ${jack} appear here.`
					}) : /* @__PURE__ */ jsx("div", {
						className: "sf-cards",
						children: pending.map((call) => /* @__PURE__ */ jsx(CallCard, {
							call,
							busy: busyIds.has(call.callId),
							onApprove: (value) => act(call.callId, () => api.approve(call.callId, value), `Sent ${value} to ${call.caller || "the caller"}.`),
							onDeny: () => act(call.callId, () => api.deny(call.callId), "Denied. Nothing was sent.")
						}, call.callId))
					}),
					/* @__PURE__ */ jsxs("div", {
						className: "sf-grid",
						children: [/* @__PURE__ */ jsx(Recent, { calls: recent }), /* @__PURE__ */ jsx(SettingsCard, {
							api,
							onSaved: () => void refresh()
						})]
					})
				]
			})
		]
	});
}
export { SeanceFamiliar as default };
