---
inclusion: always
---

# Kiro Crew app reference (checked against kiro.dev docs, Nov–Dec 2026)

Use these facts instead of guessing. If something here conflicts with the live docs, the docs win; links are at the bottom.

## Manifest (`app.json` at repo root)
- Required: `name` (kebab-case, unique), `version` (semver), `displayName`, `description`.
- `agents`: paths to agent JSON files. Agent JSON: `name`, `model` (for example `"auto"`), `description`, `prompt`, `tools` (for example `"@kirocrew-core"`).
- `skills`: paths to skill folders, each with `SKILL.md` (YAML front matter: `name`, `description`, `triggers`, `always`).
- `ui.entry`: ES module bundle (`dist/index.mjs`, inside `ui/`); `ui.pages[]`: `route`, `label`, `icon` (a Lucide icon name).
- `backend`: `entryPoint`, `port` (`"auto"`), `healthCheck` (default `/health`), `routes`, `type` (`"python"`, `"asgi"`, `"node"`, `"exec"`). The gateway starts the backend as a subprocess and reverse-proxies the UI's requests to it.
- `crons[]`: `name`, `cron_expr` or `every` (seconds), `message`, `agent`, `enabled`. **Every cron run is an agent run and costs Kiro credits.**
- `permissions`: `api` (the only field enforced today), `events`, `storage`, `cron`, `network`, `memory`, `jobs`.
- `agentReadOnlyDirs` (Crew 0.13.0+): folders in the app data directory that agents can read but not write.
- `platform.os` defaults to macOS and Linux. If you run Crew on Windows, check the manifest reference for the Windows value and add it.

## UI SDK (`@kirocrew/app-sdk`, provided by the dashboard at runtime)
- Hooks: `useAppApi()` (permission-scoped HTTP client), `useAppEvents(event, cb)`, `useTheme()`, `useAppInfo()`, `useNavigate()`, `useNotify()`, `useNavBadge()`, `useChatLauncher()`.
- Components from `@kirocrew/app-sdk/ui`: `Card`, `CardTitle`, `Btn`, `SendBtn`, `Input`, `SearchInput`, `Badge`, `StatCard`, `Skeleton`, `EmptyState`, `PageHeader`, `Toggle`, `InfoTip`, `SegmentedControl`, `MarkdownRenderer`.
- Mark React, ReactDOM, `react/jsx-runtime`, `lucide-react` and the SDK as externals. Output must be ES module `index.mjs`.

## Backend (Python client `kirocrew_client`)
- Verify every proxied request: `verify_proxy_request(request, "seance-familiar")`; return 401 if false. Signature covers timestamp, method, path with query and a SHA-256 of the body; timestamps must be within 60 seconds.
- Dispatch the agent: `async with CrewClient(app_name="seance-familiar") as mc: task_id = await mc.dispatch_agent_async("familiar", card); result = await mc.get_task_result(task_id)`.
- App data directory: `get_app_data_dir()`. App config: `get_app_config()` / `set_app_config(cfg)`.
- Approvals (if you use Crew's own approval gate): `approve_action`, `reject_action`, `resolve_approval`, `get_approval_mode`, `set_approval_mode("auto" | "interactive")`.

## Install and develop
- Start Crew: `kirocrew gateway` (dashboard at http://localhost:5476). Requires `kiro-cli` installed and signed in (`kiro-cli login`). `kiro-cli crew --yes gateway` also works.
- Install from a local folder through the dashboard's App Store (local path) or the REST API, then enable it.
- Dev loop: `kirocrew app dev seance-familiar`, rebuild the UI (`npm --prefix ui run build`), the dashboard hot-reloads. Agent and skill changes apply on the next run.
- Install from GitHub (Crew 0.13.0+): `kirocrew app install https://github.com/<you>/seance-familiar --ref main`.

## Publishing gotchas
- Crew serves the UI from the committed `ui/dist/`. Symlinks are not followed. `node_modules`, `.git`, `__pycache__` and `.venv` are dropped when installing.
- Keep permissions minimal; README must explain what the app does and how to use it.

## Links
- https://kiro.dev/docs/crew/apps/build-first-app/
- https://kiro.dev/docs/crew/apps/manifest/
- https://kiro.dev/docs/crew/apps/sdk/
- https://kiro.dev/docs/crew/apps/publishing/
- https://github.com/kirodotdev/KiroCrew
