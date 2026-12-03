/**
 * Client half of dsh-workbuddy-signin.
 *
 * Two surfaces, one shared state hook:
 *   - a pill in `conversation.composer.dock` for the one-click claim,
 *   - a sidebar row (`sidebar.panellist`) that opens a page in `main` showing
 *     the account, the remaining credits and whether today is already claimed.
 *
 * Both call the routes `dsh-connect-workbuddy` already serves: `/usage` to read
 * the state, `/checkin` to claim. No credential ever reaches the browser.
 */
window.__ModuleLoader__.load({
  id: 'dsh-workbuddy-signin',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const WORKBUDDY_PLUGIN = '/plugins/dsh-connect-workbuddy';
    const SELF_PLUGIN = '/plugins/dsh-workbuddy-signin';
    const REGION = 'cn';
    const NS = 'workbuddy-signin';
    const PANEL_ID = 'workbuddy-signin';
    const RESULT_VISIBLE_MS = 8000;

    const DICT = {
      zh: {
        claim: '签到',
        claiming: '签到中…',
        checkedIn: '已签到',
        streak: '连签 {days} 天',
        reward: '签到领 {credit}',
        claimed: '已领 +{credit}',
        already: '今天已签到',
        notSignedIn: '登录态读不到',
        missing: '未安装 WorkBuddy 插件',
        unavailable: '签到不可用',
        inactive: '签到活动未开启',
        network: '网络异常',
        noKey: '读不到 WorkBuddy 登录态',
        empty: '没有可签到的账号',
        done: '已完成',
        hint: 'WorkBuddy 每日签到：点一下领取今天的积分',
        hintSignedOut: '读不到 WorkBuddy 登录态：确认桌面端已登录，并让 dsh-connect-workbuddy 找到它的可执行文件',
        hintMissing: '需要先安装并启用 dsh-connect-workbuddy 插件',
        nav: 'WorkBuddy 签到',
        pageTitle: 'WorkBuddy 签到',
        refresh: '刷新',
        refreshing: '刷新中…',
        account: '账号',
        credits: '剩余积分',
        todayStatus: '今日签到',
        statusUnclaimed: '未签到 · 可领 {credit} 积分',
        statusUnclaimedPlain: '未签到',
        statusClaimed: '已签到 · 连签 {days} 天',
        statusClaimedNoStreak: '已签到',
        statusUnavailable: '签到信息不可用',
        claimNow: '立即领取',
        claimHint: '领取今天的签到积分',
        loading: '读取中…',
        updatedAt: '更新于 {time}',
        notYet: '—',
        signedOutBlock: '读不到 WorkBuddy 登录态。确认桌面端已登录；若它装在非默认目录，让 dsh-connect-workbuddy 找到它的可执行文件后再刷新。',
        missingBlock: '需要先安装并启用 dsh-connect-workbuddy 插件，这个页面才有数据可读。',
        unknownBlock: '暂时读不到签到状态，稍后刷新试试。',
      },
      en: {
        claim: 'Check in',
        claiming: 'Checking in…',
        checkedIn: 'Checked in',
        streak: 'streak {days}d',
        reward: 'Claim {credit}',
        claimed: '+{credit} claimed',
        already: 'Already checked in',
        notSignedIn: 'Sign-in unreadable',
        missing: 'WorkBuddy plugin missing',
        unavailable: 'Check-in unavailable',
        inactive: 'Check-in activity is inactive',
        network: 'Network error',
        noKey: 'WorkBuddy sign-in unreadable',
        empty: 'No account to check in',
        done: 'Done',
        hint: 'WorkBuddy daily check-in: click to claim today’s credits',
        hintSignedOut: 'The WorkBuddy sign-in is unreadable: confirm the desktop app is signed in and that dsh-connect-workbuddy can run its executable',
        hintMissing: 'Install and enable dsh-connect-workbuddy first',
        nav: 'WorkBuddy check-in',
        pageTitle: 'WorkBuddy check-in',
        refresh: 'Refresh',
        refreshing: 'Refreshing…',
        account: 'Account',
        credits: 'Credits left',
        todayStatus: 'Today',
        statusUnclaimed: 'Not claimed · {credit} available',
        statusUnclaimedPlain: 'Not claimed',
        statusClaimed: 'Claimed · {days}-day streak',
        statusClaimedNoStreak: 'Claimed',
        statusUnavailable: 'Check-in state unavailable',
        claimNow: 'Claim now',
        claimHint: 'Claim today’s check-in credits',
        loading: 'Loading…',
        updatedAt: 'Updated {time}',
        notYet: '—',
        signedOutBlock: 'The WorkBuddy sign-in is unreadable. Confirm the desktop app is signed in; if it lives outside the default folders, let dsh-connect-workbuddy find its executable, then refresh.',
        missingBlock: 'Install and enable dsh-connect-workbuddy first; this page has nothing to read without it.',
        unknownBlock: 'The check-in state is not readable right now. Try refreshing in a moment.',
      },
    };

    /** Response body as JSON when it claims to be JSON, else as a message. */
    async function readBody(response) {
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('json')) {
        try {
          return await response.json();
        } catch {
          return undefined;
        }
      }
      try {
        const text = await response.text();
        return text === '' ? undefined : { message: text };
      } catch {
        return undefined;
      }
    }

    function messageOf(body) {
      if (typeof body === 'string') return body;
      if (!body || typeof body !== 'object') return '';
      if (typeof body.error === 'string') return body.error;
      if (typeof body.message === 'string') return body.message;
      return '';
    }

    /** The per-account rows of a check-in answer, whatever envelope carries them. */
    function rowsOf(body) {
      if (Array.isArray(body)) return body;
      if (!body || typeof body !== 'object') return [];
      for (const key of ['rows', 'results', 'accounts', 'data', 'items']) {
        if (Array.isArray(body[key])) return body[key];
      }
      return [];
    }

    function clip(text, limit) {
      const value = String(text ?? '').replace(/\s+/g, ' ').trim();
      return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
    }

    /** A failure the user can act on, never a stack trace or a URL. */
    function reasonOf(tr, message) {
      const text = String(message ?? '');
      if (/encrypted|credential|sign ?in|token|登录/i.test(text)) return tr('noKey');
      return clip(text, 48) || tr('network');
    }

    function streakOf(rows) {
      let days = 0;
      for (const row of rows) {
        const value = Number(row?.streakDays) || 0;
        if (value > days) days = value;
      }
      return days;
    }

    /**
     * Ask the Host half to hand the WorkBuddy plugin its desktop executable and
     * drop a cached "no key" answer. Best-effort: an older Host without the route,
     * or a failure here, must not block reading the state or claiming.
     */
    async function prepare() {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      try {
        await fetch(`${SELF_PLUGIN}/prepare`, { headers: { accept: 'application/json' }, signal: controller.signal });
      } catch {
        // Ignored on purpose: see above.
      } finally {
        clearTimeout(timer);
      }
    }

    async function readUsage(tr) {
      let response;
      try {
        response = await fetch(`${WORKBUDDY_PLUGIN}/usage?region=${REGION}`, {
          headers: { accept: 'application/json' },
        });
      } catch {
        return { kind: 'error', reason: tr('network') };
      }
      if (response.status === 404) return { kind: 'missing' };
      const body = await readBody(response);
      if (!response.ok) return { kind: 'error', reason: reasonOf(tr, messageOf(body)) };
      if (!body || typeof body !== 'object') return { kind: 'unknown' };
      if (body.status === 'signed-out') return { kind: 'signed-out', doc: body };
      if (body.checkin && typeof body.checkin === 'object') return { kind: 'ok', doc: body };
      if (typeof body.checkinError === 'string' && body.checkinError !== '') {
        return { kind: 'error', reason: reasonOf(tr, body.checkinError), doc: body };
      }
      return { kind: 'unknown', doc: body };
    }

    async function claimDaily(tr) {
      let response;
      try {
        response = await fetch(`${WORKBUDDY_PLUGIN}/checkin?region=${REGION}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: '{}',
        });
      } catch {
        return { tone: 'error', text: tr('network'), refresh: false };
      }
      const body = await readBody(response);
      if (response.status === 404) return { tone: 'error', text: tr('missing'), refresh: false };
      if (response.status === 503) return { tone: 'error', text: tr('unavailable'), refresh: false };
      if (response.status === 409) return { tone: 'error', text: tr('inactive'), refresh: true };
      if (!response.ok) return { tone: 'error', text: reasonOf(tr, messageOf(body)), refresh: false };

      // The documented answer of that route: `{ alreadyCheckedIn, claim?, checkin }`.
      const answer = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
      const state = answer.checkin && typeof answer.checkin === 'object' ? answer.checkin : undefined;
      const claimedNow = answer.claim && typeof answer.claim === 'object' ? answer.claim : undefined;
      const days = Number(claimedNow?.streakDays) || Number(state?.streakDays) || 0;
      if (answer.alreadyCheckedIn === true) {
        return {
          tone: 'ok',
          text: days > 0 ? `${tr('already')} · ${tr('streak', { days })}` : tr('already'),
          refresh: true,
        };
      }
      if (claimedNow !== undefined) {
        const credit = Number(claimedNow.credit) || Number(state?.todayCredit) || 0;
        const parts = [credit > 0 ? tr('claimed', { credit }) : tr('checkedIn')];
        if (days > 0) parts.push(tr('streak', { days }));
        return { tone: 'ok', text: parts.join(' · '), refresh: true };
      }

      // A newer Host may answer with one row per account instead.
      const rows = rowsOf(body);
      if (rows.length === 0) return { tone: 'info', text: tr('done'), refresh: true };

      const claimed = rows.filter((row) => row && row.status === 'claimed');
      const already = rows.filter((row) => row && row.status === 'already');
      const failed = rows.filter((row) => row && row.status === 'failed');

      if (claimed.length > 0) {
        let credit = 0;
        for (const row of claimed) credit += Number(row.credit) || 0;
        const parts = [credit > 0 ? tr('claimed', { credit }) : tr('checkedIn')];
        const days = streakOf(claimed);
        if (days > 0) parts.push(tr('streak', { days }));
        return { tone: 'ok', text: parts.join(' · '), refresh: true };
      }
      if (failed.length > 0 && already.length === 0) {
        return { tone: 'error', text: reasonOf(tr, failed[0].message), refresh: false };
      }
      if (already.length > 0) {
        const days = streakOf(already);
        const text = days > 0 ? `${tr('already')} · ${tr('streak', { days })}` : tr('already');
        return { tone: 'ok', text, refresh: true };
      }
      return { tone: 'info', text: tr('done'), refresh: true };
    }

    /** One reading of the WorkBuddy state, shared by the pill and the page. */
    function useWorkBuddy(tr) {
      const [usage, setUsage] = React.useState({ kind: 'idle' });
      const [busy, setBusy] = React.useState(false);
      const [result, setResult] = React.useState(undefined);
      const [updatedAt, setUpdatedAt] = React.useState(0);
      const mounted = React.useRef(true);

      const refresh = React.useCallback(async () => {
        const next = await readUsage(tr);
        if (!mounted.current) return;
        setUsage(next);
        setUpdatedAt(Date.now());
      }, []);

      React.useEffect(() => {
        mounted.current = true;
        void (async () => {
          await prepare();
          await refresh();
        })();
        return () => {
          mounted.current = false;
        };
      }, [refresh]);

      React.useEffect(() => {
        if (result === undefined) return undefined;
        const timer = setTimeout(() => {
          if (mounted.current) setResult(undefined);
        }, RESULT_VISIBLE_MS);
        return () => clearTimeout(timer);
      }, [result]);

      const claim = async () => {
        if (busy) return;
        setBusy(true);
        setResult(undefined);
        if (usage.kind !== 'ok') await prepare();
        const outcome = await claimDaily(tr);
        if (!mounted.current) return;
        setResult(outcome);
        setBusy(false);
        if (outcome.refresh) void refresh();
      };

      return { usage, busy, result, updatedAt, claim, refresh };
    }

    /** The pill in the composer dock: state, one click, one line of outcome. */
    function createPill(tr) {
      return function WorkBuddySigninPill() {
        const { usage, busy, result, claim } = useWorkBuddy(tr);
        const [hover, setHover] = React.useState(false);

        const checkin = usage.kind === 'ok' ? usage.doc.checkin : undefined;
        const checkedIn = Boolean(checkin && checkin.todayCheckedIn);
        const streakDays = Number(checkin?.streakDays) || 0;
        const missing = usage.kind === 'missing';

        let label;
        if (busy) label = tr('claiming');
        else if (result !== undefined) label = result.text;
        else if (missing) label = tr('missing');
        else if (usage.kind === 'signed-out' || usage.kind === 'error') label = tr('notSignedIn');
        else if (checkedIn) label = streakDays > 0 ? `${tr('checkedIn')} · ${tr('streak', { days: streakDays })}` : tr('checkedIn');
        else {
          const daily = Number(checkin?.dailyCredit) || 0;
          label = daily > 0 ? tr('reward', { credit: daily }) : tr('claim');
        }

        let color = 'var(--dsw-alias-label-secondary, #6b7280)';
        if (busy) color = 'var(--dsw-alias-label-tertiary, #9ca3af)';
        else if (result !== undefined && result.tone === 'ok') color = 'var(--dsw-alias-label-success, #2f9e6b)';
        else if (result !== undefined && result.tone === 'error') color = 'var(--dsw-alias-label-error, #d14343)';
        else if (checkedIn) color = 'var(--dsw-alias-label-success, #2f9e6b)';
        else if (usage.kind === 'signed-out' || usage.kind === 'error') color = 'var(--dsw-alias-label-quaternary, #9ca3af)';

        let title = tr('hint');
        if (missing) title = tr('hintMissing');
        else if (usage.kind === 'signed-out' || usage.kind === 'error') title = tr('hintSignedOut');
        else if (result !== undefined && result.tone === 'error') title = result.text;

        const disabled = busy || missing;
        const style = {
          display: 'inline-flex',
          alignItems: 'center',
          height: '24px',
          padding: '0 9px',
          borderRadius: '999px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))',
          background: hover && !disabled ? 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,0.12))' : 'transparent',
          color,
          fontFamily: 'inherit',
          fontSize: '12px',
          lineHeight: '1',
          fontVariantNumeric: 'tabular-nums',
          whiteSpace: 'nowrap',
          cursor: disabled ? 'default' : 'pointer',
          opacity: disabled && !busy ? 0.6 : 1,
          maxWidth: '260px',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          userSelect: 'none',
        };

        return h(
          'button',
          {
            type: 'button',
            title,
            disabled,
            onClick: claim,
            onMouseEnter: () => setHover(true),
            onMouseLeave: () => setHover(false),
            style,
          },
          label,
        );
      };
    }

    function statusText(tr, checkin) {
      if (!checkin) return tr('statusUnavailable');
      const days = Number(checkin.streakDays) || 0;
      if (checkin.todayCheckedIn) return days > 0 ? tr('statusClaimed', { days }) : tr('statusClaimedNoStreak');
      const credit = Number(checkin.dailyCredit) || 0;
      return credit > 0 ? tr('statusUnclaimed', { credit }) : tr('statusUnclaimedPlain');
    }

    /** The sidebar page: account, credits, today's state, and the claim button. */
    function createPanel(tr) {
      const text = (size, color, extra) => ({
        fontSize: size,
        lineHeight: 1.5,
        color,
        ...extra,
      });

      const row = (label, value, valueColor, first = false) =>
        h(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: '16px',
              padding: '10px 0',
              borderTop: first ? 'none' : '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.18))',
            },
          },
          h('span', { style: text('12px', 'var(--dsw-alias-label-tertiary, #9ca3af)') }, label),
          h('span', { style: text('13px', valueColor ?? 'var(--dsw-alias-label-primary, #111827)', { fontVariantNumeric: 'tabular-nums', textAlign: 'right' }) }, value),
        );

      return function WorkBuddySigninPanel() {
        const { usage, busy, result, updatedAt, claim, refresh } = useWorkBuddy(tr);
        const [hover, setHover] = React.useState(false);

        const doc = usage.doc;
        const checkin = usage.kind === 'ok' ? doc.checkin : undefined;
        const checkedIn = Boolean(checkin && checkin.todayCheckedIn);
        const streakDays = Number(checkin?.streakDays) || 0;
        const total = Number(doc?.credits?.total);
        const accountName = typeof doc?.accountName === 'string' && doc.accountName !== '' ? doc.accountName : undefined;
        const domain = typeof doc?.domain === 'string' ? doc.domain : undefined;

        const statusLine = usage.kind === 'ok' ? statusText(tr, checkin) : usage.kind === 'signed-out' ? tr('notSignedIn') : usage.kind === 'missing' ? tr('missing') : usage.kind === 'error' ? usage.reason ?? tr('notSignedIn') : tr('loading');
        const statusColor = checkedIn
          ? 'var(--dsw-alias-label-success, #2f9e6b)'
          : usage.kind === 'ok'
            ? 'var(--dsw-alias-label-warning, #b7791f)'
            : 'var(--dsw-alias-label-tertiary, #9ca3af)';

        const block =
          usage.kind === 'signed-out'
            ? tr('signedOutBlock')
            : usage.kind === 'missing'
              ? tr('missingBlock')
              : usage.kind === 'unknown' || usage.kind === 'error'
                ? tr('unknownBlock')
                : undefined;

        const claimDisabled = busy || checkedIn || usage.kind !== 'ok';
        const claimLabel = busy ? tr('claiming') : checkedIn ? tr('already') : tr('claimNow');

        const claimStyle = {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '32px',
          padding: '0 14px',
          borderRadius: '8px',
          border: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.28))',
          background: claimDisabled
            ? 'transparent'
            : hover
              ? 'var(--dsw-alias-state-business-primary, #2563eb)'
              : 'var(--dsw-alias-brand-primary, #2563eb)',
          color: claimDisabled ? 'var(--dsw-alias-label-quaternary, #9ca3af)' : '#ffffff',
          fontFamily: 'inherit',
          fontSize: '13px',
          cursor: claimDisabled ? 'default' : 'pointer',
          opacity: claimDisabled && !busy ? 0.7 : 1,
        };

        const refreshStyle = {
          border: 'none',
          background: 'transparent',
          padding: '2px 4px',
          color: 'var(--dsw-alias-label-tertiary, #9ca3af)',
          fontFamily: 'inherit',
          fontSize: '12px',
          cursor: busy ? 'default' : 'pointer',
        };

        return h(
          'div',
          { style: { height: '100%', overflowY: 'auto', boxSizing: 'border-box', padding: '28px 24px' } },
          h(
            'div',
            { style: { maxWidth: '560px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '14px' } },
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' } },
              h('div', { style: text('16px', 'var(--dsw-alias-label-primary, #111827)', { fontWeight: 600 }) }, tr('pageTitle')),
              h('button', { type: 'button', onClick: refresh, disabled: busy, style: refreshStyle }, busy ? tr('refreshing') : tr('refresh')),
            ),
            h(
              'div',
              {
                style: {
                  border: '1px solid var(--dsw-alias-border-l1, rgba(127,127,127,0.18))',
                  background: 'var(--dsw-alias-bg-layer-1, transparent)',
                  borderRadius: '10px',
                  padding: '6px 16px 10px',
                },
              },
              row(tr('account'), accountName === undefined ? tr('notYet') : domain ? `${accountName} · ${domain}` : accountName, undefined, true),
              row(tr('credits'), Number.isFinite(total) ? String(total) : tr('notYet')),
              row(tr('todayStatus'), statusLine, statusColor),
            ),
            h(
              'div',
              { style: { display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } },
              h(
                'button',
                {
                  type: 'button',
                  onClick: claim,
                  disabled: claimDisabled,
                  style: claimStyle,
                  title: tr('claimHint'),
                  onMouseEnter: () => setHover(true),
                  onMouseLeave: () => setHover(false),
                },
                claimLabel,
              ),
              result !== undefined
                ? h(
                    'span',
                    {
                      style: text('12px', result.tone === 'error' ? 'var(--dsw-alias-label-error, #d14343)' : 'var(--dsw-alias-label-success, #2f9e6b)'),
                    },
                    result.text,
                  )
                : checkedIn && streakDays > 0
                  ? h('span', { style: text('12px', 'var(--dsw-alias-label-tertiary, #9ca3af)') }, tr('streak', { days: streakDays }))
                  : null,
            ),
            block === undefined ? null : h('div', { style: text('12px', 'var(--dsw-alias-label-tertiary, #9ca3af)') }, block),
            h(
              'div',
              { style: text('11px', 'var(--dsw-alias-label-quaternary, #9ca3af)') },
              updatedAt === 0 ? '' : tr('updatedAt', { time: new Date(updatedAt).toLocaleTimeString() }),
            ),
          ),
        );
      };
    }

    /** Sidebar glyph: recognised at 16px, inherits the host row's colour. */
    function PanelIcon(props) {
      const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 16;
      return h(
        'svg',
        { viewBox: '0 0 36 36', width: size, height: size, 'aria-hidden': true, focusable: 'false', style: { display: 'block' } },
        h('rect', { x: 6.5, y: 8.5, width: 23, height: 20.5, rx: 4, fill: 'none', stroke: 'currentColor', strokeWidth: 2.6 }),
        h('path', { d: 'M6.5 15H29.5', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round' }),
        h('path', { d: 'M12.5 5.5V10.5M23.5 5.5V10.5', fill: 'none', stroke: 'currentColor', strokeWidth: 2.6, strokeLinecap: 'round' }),
        h('path', { d: 'M12.2 21.6L16.2 25.6L24.2 17.9', fill: 'none', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      );
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), `${NS}: dictionary`);
        const t = ctx.locale.bind(NS);

        const tr = (key, vars) => {
          let text = key;
          try {
            const value = t(key);
            if (typeof value === 'string' && value !== '' && value !== key) text = value;
          } catch {
            // Fall back to the built-in Chinese dictionary below.
          }
          if (text === key && typeof DICT.zh[key] === 'string') text = DICT.zh[key];
          if (vars) {
            text = text.replace(/\{(\w+)\}/g, (match, name) => (vars[name] === undefined ? match : String(vars[name])));
          }
          return text;
        };

        const Pill = createPill(tr);
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            { name: 'conversation.composer.dock', id: 'workbuddy-signin', order: 12 },
            Pill,
          ),
        );

        const Panel = createPanel(tr);
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: () => ({}) }, Panel),
        );
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 3, label: () => tr('nav'), locale: NS },
            PanelIcon,
          ),
        );
      },
    };
  },
});
