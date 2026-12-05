# Visual Agent Beta

> Current version: **2026.11.30** · Website: https://anomixer.github.io/visual-agent/

> [!NOTE]
> **This program is currently recommended as a public preview release candidate.** It already handles the main local Agent workflow, but it can still fail because of the model, Browser runtime, Windows permissions, or network state. Please confirm the task details before making system changes.

> A visual, sketchable, collaborative AI assistant
> by [anomixer](https://github.com/anomixer)

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-brightgreen)](https://nodejs.org/)
[![Ollama](https://img.shields.io/badge/Ollama-0.17%2B-blue)](https://ollama.com/)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-0078D4)](https://www.microsoft.com/windows)

中文版本: [README.md](./README.md)

---

## What is this?

**Visual Agent** is a Windows system automation assistant that runs locally and combines safety awareness with self-improvement. We replaced the high-risk operations and plain interface of traditional command-line (CLI) Agents with a **pure GUI** visual control center instead.

It does not just automate setup, monitoring, and repair for your PC through intuitive conversation and Standard Operating Procedures (SOPs); it also offers the following advantages:

- **🌐 Double Agent Mode**: Connect two physical PCs through a dedicated communication protocol, with the local AI answering first and the remote AI adding follow-up context, making multi-machine collaboration and management easy. Or ask a remote friend and AI to help you solve computer problems together.
- **🎨 Interactive Chalkboard sharing**: Built-in chalk canvas with multimodal visual understanding. During remote connections, live chalkboard snapshots can be shared immediately, and drawings, images, and annotations can help the AI understand and provide precise suggestions.
- **📊 Circular Gauge hardware monitoring**: Real-time detection of CPU, GPU, RAM, and Disk, plus plugin-based precise monitoring of NVIDIA GPU temperature, VRAM, and live load.
- **🔍 Browser Use for live web research**: When local knowledge is insufficient, the AI can automatically call Browser Use to search, extract source page text, and organize the answer, supporting current information such as weather, news, and the latest stock prices.
- **⚡ Two-way automated software management**: Integrates winget, Microsoft Store, and GitHub Releases to build a fault-tolerant SOP pipeline for common tools such as Chrome, Steam, and Office.
- **⚗️ Integrated 19 Hermes Agent domain knowledge packs**: Combines 19 domain-specific Skills from the professional Hermes Agent by NousResearch. They are injected dynamically during AI conversations, covering deep background such as Data Science, DevOps, Red Teaming, and autonomous agents, so answers are more informed.
- **🛡️ Consent-before-action safety guard**: Before the AI performs any system changes such as installs or setting modifications, it first adds the action to the pending task list and waits for the user to confirm it manually, preventing unattended automatic changes and potential risk.
- **🧠 Experience learning and self-improvement**: Every task outcome is stored in the local experience base (Exp). The AI reads it automatically, masks sensitive information, and proactively avoids the same pitfalls in similar future tasks, enabling continuous software-level improvement.

```text
You say: “Remove Copilot for me”
It becomes: create a task -> show a suggested action button -> you confirm -> elevate and run the SOP -> modify system settings -> verify the result -> write to the experience base
```

---

## Feature overview

| Feature | Description |
|------|------|
| Recommendation list | Common system optimization and installation items; supports search, add task, and immediate execution |
| SOP list | Switch the left panel to view all SOPs; supports search by name, ID, category, and direct execution. Each card's verb matches what the SOP actually does: Install, Uninstall, or a neutral Run for backup / restore / removal / scan SOPs, so a removal item is never labelled as an install |
| Work list | Shows task status, progress, and results; supports JSON export/import. Export prefers the native save dialog, and the browser-download fallback keeps the full execution log too. Import validates required titles, IDs, actions, progress, dates, and every log entry first, rejecting a malformed file as a whole without touching the current list; task details also skip corrupt legacy entries so an old file cannot crash the window. When adding or deleting a task fails, the work log shows the reason returned by the server; a selected import file that cannot be read is reported the same way instead of doing nothing. Task categories are displayed in the UI language, while the stored value and exported content stay unchanged; an open task detail window refreshes immediately when the UI language changes, and late task or diagnostics data cannot replace a newer window or reopen one you closed. If the app is force-closed mid-run, the task is marked failed on the next start and keeps the log and progress from before the interruption. On success or crash, the terminal status and final log are checkpointed to a recovery sidecar first and cleared only after `tasks.json` is saved successfully; if the final save fails, the next start can restore the true terminal result, and a new task cannot start until the previous result has been saved. If the sidecar is temporarily unreadable, the on-disk task state and recovery data are preserved, the error is reported, and a new task is refused; recovery resumes only after a later restart or retry can read it, rather than downgrading the task to interrupted failure and deleting the details. Overlapping polls cannot overwrite newer task state or undo successful additions and deletions; completion notices and the Browser installation queue follow the snapshot that was actually accepted. On startup `tasks.json` is sanitized first: entries that are not objects, lack an ID or title, or reuse an ID are dropped and reported in the work log, and a non-array task list is reset to empty; healthy files and files without a `todoList` key are never rewritten, so a damaged file repairs itself without losing usable tasks |
| AI chat | Supports Ollama, local OpenAI-compatible API, and cloud providers |
| Provider settings | Configure Provider, Base URL, API Key, OAuth 2.0, and model name |
| Safe interaction | Uses consent-before-action; suggest first, execute only after user confirmation |
| Local CLI delegation | Use `!cli` to hand explicit work to an already signed-in claude or codex, then report the output summary and git diff |
| Work log | Shows SOP execution output in real time; progress messages update in place |
| Experience base | Automatically accumulates task experience summaries; supports search, SOP filtering, and veteran notes; an open experience detail window refreshes immediately when the UI language changes. Both read paths — the list and the chat-context injection — are isolated file by file: if an `exp-YYYYMMDD.md` is actually a directory, locked, or unreadable due to permissions, only that file is skipped with a warning, the rest still show, repeated polls never fail as a whole, and a chat turn never loses all experience advice; when every file is unreadable the list shows empty instead of an error |
| Chalkboard | The center board supports chalk drawing, local erasing, shapes, image placement, text boxes, and PNG export. AI drafts reject late responses: Stop, Clear, page changes, or direct edits prevent older drafts from overwriting newer canvas content, and an old draft cannot be applied to a switched or disconnected remote session's board. Remote image revisions, loading state, and deduplication are scoped per session; deleting a session releases its tracking data, unapplied image, and retry timer, while a disconnected session that remains in state still blocks replays |
| Hardware monitoring | Displays CPU, GPU, RAM, Disk, and NVIDIA GPU temperature; overlapping probes are shared and built-in probes can be cancelled |
| Plugin system | Extend system monitoring with `.js` files; plugins can accept an optional `{ signal }` and cancel their own internal work |
| Diagnostics | Shows version, ports, AI, Browser, data state, and the debug-log tail; an open window immediately redraws success, loading, or failure content when the UI language changes, without refetching, and its summary copy button remains usable |
| Auto initialization | First run can automatically install Ollama and the default model |
| Tauri packaging | Can be packaged into a standalone Windows EXE with the Node backend bundled as a sidecar |

---

## Security and data-operation behavior

- **The local API is locked to this machine**: the HTTP API binds only to `127.0.0.1` and checks Host, Origin, and a random per-process local API token. A cross-origin web page cannot directly call local SOP / PowerShell APIs.
- **AI-proposed system changes require exact confirmation**: the backend retains the original ACTION. Approval is bound to that action, its resolved SOP operation, and the chat session; it expires after five minutes and can be consumed only once. Safety is not merely a frontend-hidden button. The confirmation shows the full command and the install/uninstall target, and the approved action cannot be replaced by confirmation text or a later loop turn.
- **Every Agent Loop turn passes through consent**: system-changing actions discovered in later tool turns become pending approvals instead of executing automatically. Unknown or prefixed commands such as `BROWSER_USE_EXTRA` never reach a real execution branch.
- **External content is untrusted by default**: Markdown from the AI, remote peers, and the experience base passes through a shared sanitizer. If sanitization is unavailable or fails, the UI falls back to escaped text. Server-side text fetching also restricts public URLs, revalidates DNS / redirects, and enforces time and size limits. IPv6 is canonicalized first, and IPv4-mapped addresses are decoded back to IPv4 before the same denial ranges apply, so hexadecimal spellings cannot bypass private / loopback checks. Timeout / Stop applies before DNS resolution, and a late DNS result cannot start a later HTTP request.
- **Chat and Agent Loop share one budget and can be stopped**: each chat request shares 8 turns, 12 tool calls, and a 180-second deadline covering first-turn ACTIONs, automatic current-info search / extraction, loop tools, and LLM calls; duplicate actions do not rerun, and actions awaiting confirmation do not spend tool calls. Stopping chat aborts the LLM / streaming request, searches, extraction, and further tools; a Playwright navigation already in flight may still wait for its own timeout. Early-return specialized workflows (manual Browser Use, finance workbook, game research) also stop, but still use their own timeouts.
- **Local chats stay isolated**: when you switch local chat tabs, in-flight replies, errors, and confirmation results are written back only to the originating tab. Pending confirmation buttons are stored with their messages, reappear after switching back, and cannot be submitted twice before the request settles. Clearing or closing a local tab invalidates and aborts only that tab's in-flight chat or confirmation request; late replies, refusals, and errors cannot restore cleared content or mutate the removed tab, and cannot trigger Chalkboard drafts, sidebar refreshes, task-tab changes, or execution. Clearing or closing another tab does not cancel the originating request, and the same tab can start a replacement immediately. Closing the last tab is a no-op: the tab remains and its in-flight request stays alive. This frontend guard cannot recall work already accepted by the backend. Chalkboard drafts that have not completed or been applied are invalidated by Stop / Clear / Close, so late API responses, scheduled animation frames, and readiness retries cannot modify the board afterward.
- **Remote AI timeouts and disconnects cancel work**: replies within one remote session are serialized with at most four entries, including the active one; overflow is reported immediately. The 190-second deadline starts when a reply enters the queue, so waiting time consumes the same budget. A timeout aborts the in-flight LLM request and hardware probe, reports an error, prevents expired queued work from starting, and suppresses late replies. After an expired entry is settled, the outer drain exits immediately, so two successors cannot start together, cancellation cannot miss one, and the queue cannot falsely report idle. Disconnecting cancels both active and queued replies without leaving unhandled rejections or continuing to consume LLM resources.
- **Stop in remote chat cancels local AI work and later follow-up**: when the local AI is answering in remote chat, Stop aborts its server-side hardware probe and LLM request. Even if a provider ignores the signal and finishes late, no AI reply is sent. In Double Agent Mode, the remote follow-up starts only after the local answer and state refresh succeed, and shares the same Stop signal; stopping during either the refresh or the follow-up request prevents the message from being sent and returns the AI status to idle. API refusals and genuine follow-up network failures are reported explicitly, and a cancelled request does not show a late failure. Work already accepted by the peer cannot be recalled because the protocol has no cancellation message.
- **Remote message fields are type-checked**: chat, screen-share, system, and Chalkboard messages normalize string and numeric fields before entering session state or reaching the AI. The frontend also remains tolerant, so a malformed caption or text value cannot crash the chat view. Each session keeps at most 120 messages and 32 MiB of string content; once either limit is exceeded, the oldest messages are evicted so a history of shared images cannot grow memory without bound. Deleting a pending invitation also clears its timeout timer and socket.
- **Remote metadata and the local profile are normalized before use**: peer-supplied `hello` profiles, AI status, model-share fields, Chalkboard and screen dimensions, and disconnect reasons, plus `remote-profile.json` on disk, all pass through one normalization path before entering state: lengths are bounded, control characters are flattened, unknown keys are dropped, and objects or coercion traps cannot reach prompt assembly, hardware replies, or disk summaries. `POST /api/remote/profile` returns 400 without writing when a known field is not a string, and a malformed existing file falls back per field instead of discarding the whole identity. Pending invitations expose only a seven-field summary without chat history, and the popup reads only that summary, so an invalid countdown date cannot throw.
- **Chat request metadata and history are normalized and bounded**: `/api/chat` uses the session id, agent run id, and approval id before its main try-block, so each only accepts a string (the run id may also be a finite number); objects and coercion traps become empty values instead of throwing a 500. Client-supplied history is normalized before intent inference and storage, each stored history keeps only the latest six turns, and the per-session history map is capped at 64 sessions with least-recently-used eviction. The Anthropic transport normalizes history like the other providers.
- **Hardware probes are cancellable and deduplicated**: stopping chat aborts the local hardware probe, while a remote AI timeout or disconnect cancels its PowerShell / `nvidia-smi` work. Overlapping UI and remote callers share one probe, and cancelling one subscriber does not interrupt the others. Hardware-status replies reuse the collected context instead of probing twice. Custom plugins that ignore `{ signal }` cannot be forcibly stopped.
- **SOP runners settle once and reclaim temporary files**: both normal and elevated paths reject the task and remove the temporary runner directory if runner creation or synchronous `spawn()` fails. `error`, `close`, and the close following a timeout share one settlement path, so late events cannot clear timers or delete the same directory repeatedly. Normal timeouts still use the existing process-tree termination flow; elevated result-file read failures also reject explicitly instead of leaving an asynchronous callback unsettled. Exceptions from normal stdout/stderr log observers cannot escape their asynchronous stream callbacks or interrupt the runner; complete output is still accumulated and the 500 ms throttle still advances.
- **Late remote-state replies cannot overwrite newer state**: each poll is ordered by request sequence, so only the latest-started response may update the cursor, profile, sessions, or related UI. Older full or `unchanged` replies cannot rewind state or trigger disconnect, workspace, or Chalkboard side effects. A lower tick after a backend restart is still accepted as a legitimate new response. Chalkboard tracking is reclaimed only when the latest accepted full state confirms that a session was removed; failures, `unchanged` replies, and stale responses cannot clear another session's image deduplication or busy queue.
- **Late LLM-status replies cannot overwrite newer state**: only the latest-started `/api/llm/status` response may update the status light, model badge, or related side effects. An older ready response cannot revive a newer failure or delete Ollama/model bootstrap tasks still needed after that failure; an older error cannot suppress a newer ready state. Identical status payloads still avoid DOM writes, and sequential polling behavior is unchanged.
- **Late sidebar replies cannot overwrite newer lists**: recommendations, SOPs, and Skills each use their own request sequence, so only that list's latest-started response may update its data, signature, or UI. Older responses cannot remove newly loaded items, the newest failure suppresses earlier successes, and stale errors cannot disturb newer results. The three lists remain independent, and identical payloads still avoid rebuilding cards.
- **Backup and restore are repeatable**: they use non-destructive copying rather than `/MIR`, so extra destination files are not deleted. Verification checks each relative path and file size. These SOPs do not offer an “uninstall” action that deletes backup or restored data.
- **Task data has basic safeguards**: task IDs use UUIDs, the list is persisted with a temporary file plus rename, running tasks cannot be deleted, and the list cannot be replaced by a bulk import while work is running. While another task is running, pending, succeeded, or failed tasks can still be removed; clearing the whole list is refused whenever any task is running. If the first save after a task enters the running state fails, its previous status, progress, logs, and completion time are restored and the execution lock is released, so the same task can be retried as soon as storage recovers.

> This is still a preview: process-tree timeout after UAC elevation, two-PC Chalkboard ordering / reconnection, Vision Models, whether early-return specialized workflows join the shared budget, aborting a Playwright navigation already in flight, and the latest build on a clean Windows installation each require separate real-machine validation or further work. Unit tests alone do not prove those scenarios pass.

---

## Requirements

| Item | Requirement |
|------|------|
| OS | Windows 10 / 11 |
| Node.js | 18 or later |
| Ollama | Optional, if you want local LLM chat |
| Permissions | Some SOPs require administrator rights and will trigger UAC |

> If you only use the recommendation list and task manager, you do not necessarily need Ollama installed first.

---

## Quick start

If you only want to try it quickly, use the release build:

1. Download the latest Windows `setup.exe` from GitHub Releases.
2. Run the installer to complete setup.
3. Double-click the `Visual Agent` executable.
4. The first launch will automatically complete environment checks and initialization.

If you want to run from source:

### 1. Clone the project

```bash
git clone https://github.com/anomixer/visual-agent.git
cd visual-agent
```

### 2. Install dependencies

```powershell
npm install
```

If PowerShell blocks script execution:

```powershell
powershell -ExecutionPolicy Bypass -Command "npm install"
```

If `npm audit` or `npm install` returns `ENOTCACHED` / `only-if-cached`:

```powershell
setx npm_config_offline false
```

### 3. Start the dev server

```powershell
npm start
```

### 4. Open the UI

```text
http://localhost:3210
```

---

## Interface guide

After the first launch, start here:

- Use the bottom-right corner to switch languages.
- Use the top-right area to set the AI provider and model.
- Once that is done, you can chat with the AI in the panel on the right.
- The center Chalkboard lets you sketch and attach photos for AI recognition.
- If you need Browser research, go to `View -> Browser -> Install`.
- If you need to install or maintain a PC, check the recommendation list and SOP list on the left. Click `+` to add a task, or `Play` to execute it directly.
- If you want to connect with a friend, click Remote AI in the top-right corner, then enter the other side’s IP address.
- After connecting, you can tag your own AI or the remote AI and ask it to help or reply.
- There are many more interesting features, so feel free to explore.

---

## AI chat and providers

### Local Ollama

The system can automatically detect whether Ollama exists. If it is missing, it can be installed through the built-in SOP, and the default model `gemma4:e2b-it-qat` will be downloaded. When the UI shows `AI ready`, you can start typing requests directly in the chat area on the right.

### Other providers

- OpenAI, Groq, DeepSeek, Mistral, Together AI, and Gemini use the OpenAI-compatible flow.
- Gemini can use Google’s OpenAI-compatible entry point.
- Anthropic Claude uses native authentication and native `/v1/messages`.
- Customer Provider supports API Key and OAuth 2.0 Client Credentials.

### Browser runtime

- The Browser tab uses Playwright Chromium.
- Browser runtime readiness is verified by `/api/meta.browserExecutable`, which accepts `chrome-headless-shell.exe` or `chrome.exe` from the Playwright cache.
- If Browser is unavailable on first launch, run the `install-playwright-chromium` SOP to install it.
- This avoids bundling Chromium into the MSI / EXE and keeps the installer smaller.
- Snapshots are polled every 2 seconds but never overlap: a poll is skipped while the previous one is in flight, and polling is suspended during navigate / back / reload. Only user actions advance the sequence, so a late old snapshot cannot overwrite a newer navigation.
- When the page is unchanged, `/api/browser/session/snapshot?since=<snapshotHash>` returns only `unchanged: true` and the hash instead of re-sending a multi-MB base64 image. The server still captures on every poll, so the capture cost on very tall pages is not reduced.
- Pressing Stop during Browser startup invalidates the pending launch / context / page creation and closes resources created late. A new start during cleanup waits for Stop and creates a separate session, so the old browser is not leaked and the replacement is not closed by the older Stop.

### Delegating to a local coding CLI (`!cli`)

Visual Agent is not a coding agent and embeds no model. It can hand explicit work to a coding CLI you have already installed and signed in to, run it inside an authorized folder, then report the output summary and the `git status` diff back to you. This path never calls the LLM and never loads SOPs; it is a deterministic front door in `/api/chat`: the command is always parsed directly and cannot be rewritten by the model.

Only `claude` (Claude Code) and `codex` (Codex CLI) can be delegated to. `gemini`, `qwen`, and `copilot` are detected and listed only, with reasons: their prompts must be passed as argv through npm `.cmd` shims, which cannot be quoted safely; `opencode`'s edit behavior depends on its own `opencode.jsonc`, which is outside this project's authorized scope.

Type these directly in the chat panel:

| Command | Effect |
| --- | --- |
| `!cli` / `!cli status` | Show detection results, the configured workspace and agent |
| `!cli set workspace <absolute path>` | Set the authorized workspace (must be an existing absolute folder) |
| `!cli set agent claude\|codex` | Choose the CLI to delegate to; auto-selected when only one is detected |
| `!cli run <prompt>` | Delegate in read-only mode |
| `!cli edit <prompt>` | Allow that CLI to modify the workspace; only opened when you type it yourself |
| `!cli <prompt>` | Same as read-only delegation |

Safety boundaries:

- The workspace must be an existing absolute folder; UNC paths, drive roots, and anything under `SystemRoot`, `Program Files`, `Program Files (x86)`, `ProgramData`, `APPDATA`, or `LOCALAPPDATA` is rejected. The protected list is checked before the existence check, and the reason is reported back.
- The prompt is always passed via stdin (`claude -p --output-format json`, `codex exec - --json --sandbox read-only|workspace-write`). argv contains static arguments only; Windows `.cmd` / `.bat` shims are launched via `cmd.exe /d /s /c "<path>" <static args>`, so your text never enters cmd.exe.
- No permission-bypass flags are offered (`--dangerously-bypass-approvals-and-sandbox`, `--yolo`, `--auto`, `--allow-all`, etc.). Edit mode is only enabled on explicit request.
- Each call is capped at 15 minutes; a timeout, or Stop in chat, ends the whole process tree with `taskkill /PID <pid> /T /F`. stdout is capped at 256 KiB, stderr at 64 KiB, and the chat reply is truncated to 4000 characters.
- After the run it executes `git status --porcelain` and reports only the change lines that are new relative to the run start; when the folder is not a git repo it is marked as unchecked.
- Settings live in `%APPDATA%\visual-agent\coding-delegate.json`, default off, written atomically via temp + rename; `GET /api/coding/agents` returns the detection results for the 6 CLIs plus the current settings.
- The model can also propose `[ACTION:DELEGATE_CODE ...]`, but like every other system-changing action it must be confirmed by you before it runs; `!cli` remains the primary deterministic entry point.

Known limitations: workspace validation does not use `realpathSync`, so symlinks / junctions can still bypass the protected list; there is no workspace picker or in-app help yet, so it can only be set with `!cli set workspace`; delegation has not been validated end to end against a real CLI.

---

## Package as EXE

Developers can run [build.bat](./build.bat) directly:

```cmd
build.bat
```

This script installs the required environment and builds the Tauri desktop app. The output is located at:

```text
src-tauri\target\release\bundle\nsis\
```

- The Tauri bundle version uses the calendar year's last two digits (2026 → `26.11.30`, 2027 → `27.x`) so WiX / MSI accepts it (`major ≤ 255`); `package.json` keeps the full `2026.11.30`, the in-app version comes from `/api/meta` (sourced from `package.json`), and `src-tauri/Cargo.toml` stays `0.1.0`. Artifacts are `Visual Agent_26.11.30_x64_en-US.msi` and `Visual Agent_26.11.30_x64-setup.exe`. This goes with an incremental CSP that remains compatible with the existing inline resources.
- The Node sidecar's `pkg.assets` includes SOPs, Skills, Plugins, and public files; Chromium is still excluded from the installer.
- After changing release settings, rebuild and validate on clean Windows. `npm test` alone does not prove that the EXE works.

### Browser plugin install

- When the “Browser” tab shows “Browser unavailable,” click the button to run the `install-playwright-chromium` single-purpose SOP.
- Before Chromium is installed, the “Browser” tab stays hidden in the center area and appears only after installation completes.
- After installation, the application only accepts the self-managed Visual Agent browser runtime under `%APPDATA%\visual-agent\playwright-browsers`, and then automatically shows the “Browser” tab. This avoids confusing it with browsers from the system-wide Playwright cache, such as `%LOCALAPPDATA%\ms-playwright`.

---

## Built-in SOPs

| SOP | Description | Requires admin |
|-----|------|-----------|
| `install-ollama` | Silently download and install Ollama | Yes |
| `pull-llm-model` | Download the default LLM model | No |
| `install-chrome` | Silently install the latest Google Chrome | Yes |
| `remove-copilot` | Disable and remove Windows Copilot | Yes |
| `backup-system` | Create a Windows restore point | Yes |
| `backup-user-files` | Back up user files with repeatable, non-destructive copying | Yes |
| `restore-user-files` | Restore user files with per-file verification | Yes |
| `install-office` | Install LibreOffice through Winget | Yes |
| `install-steam` | Silently install Steam | Yes |
| `install-winhance` | Install the WinHance Windows optimization utility | Yes |
| `check-drivers` | Trigger Windows Update and driver scanning | Yes |
| `install-language-en-us` | Install the English language pack while keeping the existing language list | Yes |
| `install-language-zh-tw` | Install the Traditional Chinese language pack while keeping the existing language list | Yes |
| `install-language-zh-cn` | Install the Simplified Chinese language pack while keeping the existing language list | Yes |
| `install-language-ja` | Install the Japanese language pack while keeping the existing language list | Yes |

---

## File format specification

- `skills/<slug>/SKILL.md`
  The first line must be `---`, followed by `name: <slug>`, and the file should follow the [agentskills.io](https://agentskills.io) format.
  Nested `tags` and `category` under `metadata:` are parsed (`tags` accepts `["a", "b"]`, comma-separated, or space-separated keywords) and drive the sidebar tag badges, category sub-sections, and search scope. `source` (`visual-agent` / `hermes-agent`) is returned by `/api/skills` and determines the two source groups, "Visual Agent × 18" and "From Hermes Agent × 19". Skills without a `category` fall into the default `Skills` group. Category headings, source headings, and the Hermes badge tooltip all follow the UI locale, and the search box also accepts a category name (for example "IoT" or "Development"). For on-demand AI retrieval, a bounded set of Chinese intent aliases also bridges terms such as “printer”, “backup and restore”, and “Office Excel formulas” to the English documents while preserving the original query, English-search behavior, and retrieval limits; unlisted intents are not translated arbitrarily.
- `sops/<slug>/SOP.md`
  The first line must be `# Visual Agent SOP File v1`
- `exps/exp-yyyymmdd.md`
  The first line must be `# Visual Agent Experience Log - yyyymmdd`
- `plugins/*.js`
  The first line must be `// Visual Agent Plugin File v1`

---

## Custom SOPs

Put `SOP.md` into the development directory `sops/<slug>/`, or into the runtime directory `%APPDATA%\visual-agent\sops\<slug>\`. Example:

````markdown
# Visual Agent SOP File v1

1. Basic information (Metadata)
ID: my_sop_id
Name: My custom SOP
Category: Tools
Risk level: Low

2. Prerequisites
OS: Windows 10 / 11
Permissions: Standard user
Network: No

3. Execution steps

First phase: environment check (Check)
Instruction (PowerShell):
```powershell
$false
```

Second phase: install (Install)
Instruction (PowerShell):
```powershell
Write-Host "Running..."
```

Third phase: verify (Verify)
Instruction (PowerShell):
```powershell
$true
```
````

After refreshing the page, the system rescans and loads the new SOP.

---

## winget store recommendations

When the user asks for software recommendations and no existing SOP directly matches, the AI first queries winget store candidates and then lists the recommended names.

- If the user only wants recommendations, the AI replies with the recommendation list directly.
- If the user specifies a particular piece of software, the AI can generate the corresponding SOP directly.
- Newly generated SOPs are written to `%APPDATA%\visual-agent\sops\`
- After generation, the left-side `SOP list` refreshes automatically

### Microsoft Store / UWP

- If the user explicitly mentions `Microsoft Store`, `UWP`, or `store version`, the AI prioritizes the `msstore` source for search.
- A corresponding SOP can be created from the result, and installation / removal uses `winget --source msstore`.

### GitHub Releases

- If the user explicitly wants to find a Windows app on `GitHub`, the AI searches the repository and release assets.
- Only candidates with explicit Windows `.exe` / `.msi` / `.zip` release assets are selected.
- If an SOP is created, the default is a “download SOP”: download to `Downloads\Visual Agent Downloads`, with support for verification and cleanup of the downloaded file.

---

## Project structure

```text
visual-agent/
├── public/
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── ui-security.js
├── src/
│   ├── agent/
│   │   ├── actions.js
│   │   ├── consent.js
│   │   ├── loop-budget.js
│   │   ├── prompts.js
│   │   └── sop-templates.js
│   ├── llm/
│   │   └── protocol.js
│   ├── debug-log.js
│   ├── index.js
│   ├── llm.js
│   ├── local-api-security.js
│   ├── native-dialogs.js
│   ├── oauth-token-cache.js
│   ├── pure.js
│   ├── remote-agent.js
│   ├── safe-fetch.js
│   ├── server.js
│   ├── sop-executor.js
│   ├── sop-parser.js
│   └── system.js
├── plugins/
│   ├── hardware-info.js
│   └── temperature-monitor.js
├── skills/
│   ├── [Visual Agent Native × 18]
│   │   ├── app-install-and-repair/SKILL.md
│   │   ├── backup-restore/SKILL.md
│   │   ├── browser-research-and-edit/SKILL.md
│   │   ├── desktop-agent/SKILL.md
│   │   ├── developer-tools-assistant/SKILL.md
│   │   ├── game-research/SKILL.md
│   │   ├── github-releases/SKILL.md
│   │   ├── manager/SKILL.md
│   │   ├── media-editing-assistant/SKILL.md
│   │   ├── microsoft-store/SKILL.md
│   │   ├── office-excel-assistant/SKILL.md
│   │   ├── ollama/SKILL.md
│   │   ├── photoshop-workflow/SKILL.md
│   │   ├── virtualization-sandbox/SKILL.md
│   │   ├── windows-network-troubleshoot/SKILL.md
│   │   ├── windows-printer-troubleshoot/SKILL.md
│   │   ├── windows-storage-recovery/SKILL.md
│   │   └── winget-store/SKILL.md
│   └── [From Hermes Agent × 19]
│       ├── hermes-apple/SKILL.md
│       ├── hermes-autonomous-ai-agents/SKILL.md
│       ├── hermes-creative/SKILL.md
│       ├── hermes-data-science/SKILL.md
│       ├── hermes-devops/SKILL.md
│       ├── hermes-dogfood/SKILL.md
│       ├── hermes-email/SKILL.md
│       ├── hermes-github/SKILL.md
│       ├── hermes-index-cache/SKILL.md
│       ├── hermes-media/SKILL.md
│       ├── hermes-mlops/SKILL.md
│       ├── hermes-note-taking/SKILL.md
│       ├── hermes-productivity/SKILL.md
│       ├── hermes-red-teaming/SKILL.md
│       ├── hermes-research/SKILL.md
│       ├── hermes-smart-home/SKILL.md
│       ├── hermes-social-media/SKILL.md
│       ├── hermes-software-development/SKILL.md
│       └── hermes-yuanbao/SKILL.md
├── sops/
│   ├── backup-system/SOP.md
│   ├── backup-user-files/SOP.md
│   ├── check-drivers/SOP.md
│   ├── install-chrome/SOP.md
│   ├── install-language-en-us/SOP.md
│   ├── install-language-ja/SOP.md
│   ├── install-language-zh-cn/SOP.md
│   ├── install-language-zh-tw/SOP.md
│   ├── install-office/SOP.md
│   ├── install-ollama/SOP.md
│   ├── install-playwright-chromium/SOP.md
│   ├── install-steam/SOP.md
│   ├── pull-llm-model/SOP.md
│   ├── remove-copilot/SOP.md
│   └── restore-user-files/SOP.md
├── src-tauri/
├── agents.md
├── spec.md
├── build.bat
├── package.json
└── verify-remove-copilot.ps1
```

---

## Development log

The complete version history and development record are centralized in [agents.md](./agents.md). The README keeps installation, usage, and project structure notes so the main document is not diluted by a history log.

---

## FAQ

**Q: PowerShell says `scripts is disabled`?**

```powershell
powershell -ExecutionPolicy Bypass -Command "npm install"
powershell -ExecutionPolicy Bypass -Command "npm run start"
```

**Q: Why do some SOPs trigger a UAC window?**
Because those SOPs require administrator privileges. The install stage now uses a shared elevation flow automatically; if the user cancels UAC, the task fails immediately. Both normal and elevated runners reclaim temporary resources on startup failure, timeout, or completion and settle only once; elevated result-file read failures also end the task explicitly. An asynchronous normal stdout/stderr log-observer exception is isolated and does not interrupt output or settlement. Termination of the entire elevated process tree still requires real-machine validation.

**Q: Why didn’t the new SOP appear after I added it?**
Make sure the file is placed at `sops/<slug>/SOP.md` or `%APPDATA%\visual-agent\sops\<slug>\SOP.md`, then refresh the page.

**Q: Why is the AI indicator red or yellow?**
It usually means Ollama is not installed, not started, or the model download has not finished.

**Q: The AI can’t understand the attached Chalkboard image?**
The Chalkboard attachment is sent as a cropped PNG. If the current text model cannot recognize images, the system will explicitly say “image received.” Please choose a Vision Model that supports images in settings and send it again; if it still fails, add the key text or use clearer handwriting / screenshots.

**Q: `npm start` immediately returns to the prompt?**
Usually `3210` or `19168` is already occupied by another Visual Agent process. The startup flow now shows the occupied PID. Close the old process first, or just use the already running `http://localhost:3210`.

**Q: Adding or deleting a task fails with ENOSPC / EPERM in the work log?**
That means `%APPDATA%\visual-agent\tasks.json` could not be written: the disk is full (ENOSPC), or the file is marked read-only or locked by another program (EPERM). When the write fails the task is neither added nor deleted, so the UI and the file on disk stay consistent — you will not get a phantom task that disappears after a restart. Free up disk space or clear the read-only flag / lock, then retry. Every API error (including a mistyped endpoint) is reported as JSON with the real cause, never just "Unexpected token '<'".

**Q: Saving AI engine settings shows “Save failed: EISDIR / EPERM / ENOSPC”?**
That means `%APPDATA%\visual-agent\config.json` could not be written: the disk is full, the file is read-only or locked by another program, or a directory with that name occupies the path. When the settings cannot be persisted they are not applied in memory either — the settings dialog stays open and shows the real cause instead of pretending to save and then losing your provider and API key on restart. Clear the cause and press “Save & Refresh” again. If switching models from the model menu fails, the work log records “Model switch failed” with the reason; if you ask the AI to switch models in chat and the save fails, the AI explains the reason instead of aborting the whole reply.

The config file is written to a temporary file and then swapped into place. If a save is interrupted halfway (the process is killed, the disk fills up, the power goes out), the existing `config.json` is never truncated or corrupted — your previous settings and API key stay intact, and you can simply save again once the cause is cleared. If a force-killed process leaves `config.json.<pid>.tmp`, the next startup removes only files with an exact matching name whose PID no longer exists; `tasks.json` and `remote-profile.json` follow the same rule. Temp files belonging to a live PID, files whose status cannot be determined, and other `.tmp` names are preserved so another process's active work is never deleted, and none of them block the next save.

**Q: The SOP list, recommendation list, or AI chat fails wholesale / shows no SOPs at all?**
The SOP catalog is parsed file by file from `sops/<slug>/SOP.md`. If a `SOP.md` is actually a directory, locked, or unreadable due to permissions, startup logs a `[SOP] Skipped unreadable SOP file` warning and skips only that file, so the remaining healthy SOPs still list and run and recommendations, task creation and chat keep working. Check the file named in the log for a same-named directory or bad permissions and fix it; a completely missing SOP directory still fails loudly instead of degrading to an empty list.

**Q: How do I report an issue?**
Open “Help → Diagnostics” in the title bar, copy the diagnostic summary, and include it together with the steps you took and the tail of the debug log.

**Q: Can another LAN device or a malicious web page call the local API directly?**
Other LAN devices cannot reach an API bound only to `127.0.0.1`. Local malicious web pages are additionally blocked by Host / Origin checks and the per-process token. Double Agent Mode uses a separate peer-to-peer TCP protocol with connection approval, not this HTTP API.

**Q: Can AI or remote-peer content execute web markup in the UI?**
Content passes through a shared DOMPurify safety boundary that removes scripts, event handlers, and dangerous URIs. If the sanitizer is missing or fails, the UI renders escaped text instead of inserting the original HTML.

**Q: How do I run tests and dependency audits?**
Run `npm test` for syntax checks, `test/*.test.js` unit / Windows behavior tests, and the server smoke test (`/api/meta`, `/api/diagnostics`, token enforcement, and cross-origin rejection). The smoke server runs against a temporary isolated `APPDATA` / `LOCALAPPDATA` that is deleted afterwards, so it never touches your real config, task list, or `debug.log`. Run `npm audit --omit=dev` for production dependencies. These do not replace UAC, two-PC, Vision, or clean-EXE validation.

---

## Contribute

Everyone is welcome to contribute ideas, fixes, and new feature proposals.

This project is intentionally experimental, and many of its design choices explore new collaboration styles and interaction patterns, such as:

- Two-person collaboration / Double Agent Mode
- Chalkboard collaboration
- SOP / Skills automation flows
- Live queries, Agent Loop, Browser Use
- Any UI / workflow you think would feel smoother or more fun

If you have a better approach, feel free to open an issue, submit a PR, or share your idea for discussion first. We welcome help pushing this project toward something more interesting and more practical.

---

## Development notes

- Development log: [agents.md](./agents.md)
- Product spec: [spec.md](./spec.md)
- Current package version: `2026.11.30`
