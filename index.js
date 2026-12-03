/**
 * Host half of dsh-workbuddy-signin.
 *
 * The button itself lives in `client.js` and talks to the check-in route that
 * `dsh-connect-workbuddy` already serves (`/plugins/dsh-connect-workbuddy/checkin`).
 * That plugin reads the WorkBuddy desktop app's sign-in material, and on Windows
 * those credential fields are encrypted: it can only read them when it can run
 * the desktop executable named by `WORKBUDDY_APP_EXECUTABLE`.
 *
 * A desktop installed outside `%LOCALAPPDATA%` / `%ProgramFiles%` is invisible to
 * that plugin's probe, so the check-in answers "sign-in is encrypted" even
 * though the app is running right next to DSH. `prepare` points the documented
 * override at the running executable and drops that plugin's cached "no key"
 * answer, so the check-in that follows reads the sign-in instead of waiting out
 * a one-minute retry.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const APP_EXECUTABLE_ENV = 'WORKBUDDY_APP_EXECUTABLE';
const WORKBUDDY_PACKAGE = 'dsh-connect-workbuddy';
const PREPARE_PATH = '/plugins/dsh-workbuddy-signin/prepare';

/** Path of the running WorkBuddy desktop executable, when Windows can name it. */
function runningDesktopPath() {
  if (process.platform !== 'win32') return undefined;
  try {
    const output = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        'Get-Process -Name WorkBuddy -ErrorAction SilentlyContinue | Where-Object { $_.Path } | Select-Object -First 1 -ExpandProperty Path',
      ],
      { encoding: 'utf8', timeout: 5000, windowsHide: true },
    );
    const lines = String(output ?? '').split(/\r?\n/);
    for (const line of lines) {
      const candidate = line.trim();
      if (candidate !== '') return candidate;
    }
  } catch {
    // No desktop app, no PowerShell, or a timeout: the check-in still works when
    // the plugin owning the credential resolves the key by another route.
  }
  return undefined;
}

/** Set the documented override when nobody has set it, and report what happened. */
function adoptDesktopExecutable() {
  const current = process.env[APP_EXECUTABLE_ENV];
  if (typeof current === 'string' && current.trim() !== '') return { source: 'env', executable: current.trim() };
  const candidate = runningDesktopPath();
  if (candidate === undefined) return { source: 'unavailable' };
  if (!/workbuddy/i.test(candidate) || !existsSync(candidate)) return { source: 'implausible', executable: candidate };
  process.env[APP_EXECUTABLE_ENV] = candidate;
  return { source: 'detected', executable: candidate };
}

/**
 * Ask the WorkBuddy plugin to forget the at-rest key it failed to obtain.
 *
 * Its key lookup remembers a failure for a minute, which would otherwise hide a
 * just-discovered executable from the check-in that follows. The cache lives in
 * that plugin's module instance, so the only way to reach it from another plugin
 * is through the same module: resolved from the profile's `node_modules`, which
 * is where the loader imported it from.
 */
async function forgetCachedKey() {
  const profileDir = process.env.DSH_PROFILE_DIR;
  if (typeof profileDir !== 'string' || profileDir === '') return 'no-profile-dir';
  const entry = join(profileDir, 'node_modules', WORKBUDDY_PACKAGE, 'lib', 'index.js');
  if (!existsSync(entry)) return 'not-installed';
  try {
    const module = await import(pathToFileURL(entry).href);
    if (typeof module.clearAtRestKeyCache !== 'function') return 'no-clear-export';
    module.clearAtRestKeyCache();
    return 'cleared';
  } catch (error) {
    return `failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

function isLoopback(request) {
  const address = request.socket?.remoteAddress ?? '';
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

export function apply(ctx) {
  // Startup adoption is best-effort and off the critical path: the route below
  // does the same work on demand, before every check-in that needs it.
  setImmediate(() => {
    try {
      adoptDesktopExecutable();
    } catch {
      // A probe failure must never take the plugin down with it.
    }
  });

  // `webServer` is a declared service, not a free property: reading it on a
  // fiber that does not inject it throws "cannot get property ... without
  // inject" and takes the whole plugin down. Optional access goes through
  // `ctx.inject`, which runs this callback once the service is available and
  // disposes it with the fiber. No web server simply means no route: the
  // client half still reads WorkBuddy's own routes.
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() =>
      webCtx.webServer.register({
        path: PREPARE_PATH,
        method: 'GET',
        handler: async (request, response) => {
          const send = (status, payload) => {
            response.writeHead(status, { 'content-type': 'application/json' });
            response.end(JSON.stringify(payload));
          };
          if (!isLoopback(request)) {
            send(403, { error: 'loopback only' });
            return;
          }
          const adoption = adoptDesktopExecutable();
          const cache = adoption.source === 'detected' ? await forgetCachedKey() : 'skipped';
          send(200, { adoption, cache });
        },
      }),
    );
  });
}
