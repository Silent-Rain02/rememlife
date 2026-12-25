/**
 * dsh-diary-lens — browser face for DeepSeek Harness 0.3.x.
 *
 * Hand-written ModuleLoader module (single file, no JSX, no bundler).
 * Contributes:
 *   - a sidebar footer entry "日记透镜"
 *   - a full-area overlay dashboard mounted in `shell.overlay`
 *
 * Tabs: 人物卡片 / 关系图谱 / 时间线 / 画像 / 待确认.
 * Data comes from the host typert remote `diaryLens` (see lib/index.js, lib/ui-data.js).
 */
window.__ModuleLoader__.load({
  id: 'dsh-diary-lens',
  factory: function (require) {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    var React = require('react')
    var h = React.createElement
    var Fragment = React.Fragment
    var useState = React.useState
    var useEffect = React.useEffect
    var useMemo = React.useMemo
    var useRef = React.useRef
    var useCallback = React.useCallback
    var useSyncExternalStore = React.useSyncExternalStore

    /* ------------------------------------------------------------------ */
    /* remote (typert)                                                     */
    /* ------------------------------------------------------------------ */
    var REMOTE_PACKAGE = 'dsh-diary-lens'
    var REMOTE_NAMESPACE = 'diaryLens'
    var REMOTE_SERVICE = 'remote.' + REMOTE_NAMESPACE

    var strictCodec = function (label, parse) {
      return { mode: 'strict', typeSymbol: REMOTE_PACKAGE + '#' + label, create: function () { return { parse: parse } } }
    }
    var RESULT_CODEC = strictCodec('JsonResult', function (v) { return v })
    var REQUEST_CODEC = strictCodec('DiaryLensRequest', function (v) { return v === undefined || v === null ? {} : v })
    var descriptor = function (method) {
      return {
        id: REMOTE_PACKAGE + '#' + REMOTE_NAMESPACE + '/' + method,
        service: REMOTE_NAMESPACE,
        namespace: REMOTE_NAMESPACE,
        method: method,
        invocation: { kind: 'direct' },
        result: RESULT_CODEC,
        parameters: [{ name: 'req', wire: 'req', source: 'json', codec: REQUEST_CODEC }],
      }
    }
    var REMOTE_CONTRIBUTION = Object.freeze({
      package: REMOTE_PACKAGE,
      descriptors: Object.freeze([
        descriptor('get'),
        descriptor('run'),
        descriptor('configure'),
        descriptor('review'),
      ]),
    })

    // typert direct invocations resolve to an envelope `{ ok, value, error }`.
    // Unwrap it, but stay tolerant if a future host hands back the raw value.
    function unwrap(res, fallback) {
      if (res && typeof res === 'object' && !Object.prototype.hasOwnProperty.call(res, 'stats') && !Object.prototype.hasOwnProperty.call(res, 'reviews')) {
        if (res.ok === false) {
          var msg = res.error && (res.error.message || res.error.code)
          throw new Error(typeof msg === 'string' && msg ? msg : (fallback || '调用失败'))
        }
        if (Object.prototype.hasOwnProperty.call(res, 'value')) return res.value
      }
      return res
    }

    /* ------------------------------------------------------------------ */
    /* icons                                                               */
    /* ------------------------------------------------------------------ */
    var ICONS = {
      book: function () { return [h('path', { key: 1, d: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20' }), h('path', { key: 2, d: 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z' }), h('path', { key: 3, d: 'M8 7h8M8 11h5' })] },
      users: function () { return [h('path', { key: 1, d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }), h('circle', { key: 2, cx: 9, cy: 7, r: 4 }), h('path', { key: 3, d: 'M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75' })] },
      graph: function () { return [h('circle', { key: 1, cx: 18, cy: 5, r: 3 }), h('circle', { key: 2, cx: 6, cy: 12, r: 3 }), h('circle', { key: 3, cx: 18, cy: 19, r: 3 }), h('path', { key: 4, d: 'm8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98' })] },
      clock: function () { return [h('circle', { key: 1, cx: 12, cy: 12, r: 9 }), h('path', { key: 2, d: 'M12 7v5l3.5 2' })] },
      layers: function () { return [h('path', { key: 1, d: 'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z' }), h('path', { key: 2, d: 'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65' }), h('path', { key: 3, d: 'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65' })] },
      help: function () { return [h('circle', { key: 1, cx: 12, cy: 12, r: 10 }), h('path', { key: 2, d: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' }), h('path', { key: 3, d: 'M12 17h.01' })] },
      refresh: function () { return [h('path', { key: 1, d: 'M21 12a9 9 0 1 1-2.64-6.36' }), h('path', { key: 2, d: 'M21 3v6h-6' })] },
      close: function () { return [h('path', { key: 1, d: 'M18 6 6 18M6 6l12 12' })] },
      search: function () { return [h('circle', { key: 1, cx: 11, cy: 11, r: 7.5 }), h('path', { key: 2, d: 'm21 21-4.3-4.3' })] },
      arrow: function () { return [h('path', { key: 1, d: 'M5 12h14M13 6l6 6-6 6' })] },
      check: function () { return [h('path', { key: 1, d: 'm20 6-11 11-5-5' })] },
      minus: function () { return [h('path', { key: 1, d: 'M5 12h14' })] },
      plus: function () { return [h('path', { key: 1, d: 'M12 5v14M5 12h14' })] },
      zoomIn: function () { return [h('circle', { key: 1, cx: 11, cy: 11, r: 7.5 }), h('path', { key: 2, d: 'm21 21-4.3-4.3M11 8v6M8 11h6' })] },
      zoomOut: function () { return [h('circle', { key: 1, cx: 11, cy: 11, r: 7.5 }), h('path', { key: 2, d: 'm21 21-4.3-4.3M8 11h6' })] },
      reset: function () { return [h('path', { key: 1, d: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3' })] },
      quote: function () { return [h('path', { key: 1, d: 'M9.5 6C6.5 7 5 9.4 5 13v5h5v-6H7.6c.1-1.9.8-3.1 2.5-3.8L9.5 6zM19 6c-3 1-4.5 3.4-4.5 7v5h5v-6h-2.4c.1-1.9.8-3.1 2.5-3.8L19 6z' })] },
      folder: function () { return [h('path', { key: 1, d: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z' })] },
      sparkle: function () { return [h('path', { key: 1, d: 'M12 3l1.9 5.4L19.5 10l-5.6 1.6L12 17l-1.9-5.4L4.5 10l5.6-1.6z' }), h('path', { key: 2, d: 'M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z' })] },
      copy: function () { return [h('rect', { key: 1, x: 9, y: 9, width: 12, height: 12, rx: 2 }), h('path', { key: 2, d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })] },
      info: function () { return [h('circle', { key: 1, cx: 12, cy: 12, r: 10 }), h('path', { key: 2, d: 'M12 16v-4M12 8h.01' })] },
      chevron: function () { return [h('path', { key: 1, d: 'm6 9 6 6 6-6' })] },
    }
    function Icon(props) {
      var fn = ICONS[props.name] || ICONS.info
      return h('svg', {
        width: props.size || 16, height: props.size || 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: props.strokeWidth || 1.8, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': 'true', style: props.style,
      }, fn())
    }

    /* ------------------------------------------------------------------ */
    /* styles                                                              */
    /* ------------------------------------------------------------------ */
    var CSS_ID = 'dsh-diary-lens/client'
    var css = `
.dl-ov,.dl-ov *{box-sizing:border-box}
.dl-ov{
  --dl-bg:#f5f2ec;--dl-surf:#fffdf9;--dl-surf2:#f2eee6;--dl-surf3:#e9e4d9;
  --dl-ink:#1c1917;--dl-mut:#6b655d;--dl-faint:#9c958b;
  --dl-bd:rgba(28,25,23,.09);--dl-bd2:rgba(28,25,23,.2);
  --dl-accent:#5352d6;--dl-accent-soft:rgba(83,82,214,.1);
  --dl-ok:#0f8a5f;--dl-ok-bg:rgba(15,138,95,.09);--dl-ok-bd:rgba(15,138,95,.22);
  --dl-warn:#b45309;--dl-warn-bg:rgba(180,83,9,.09);--dl-err:#dc2626;
  --dl-ring:rgba(83,82,214,.18);--dl-hover:rgba(28,25,23,.045);
  --dl-shadow:0 16px 44px rgba(40,30,10,.11),0 2px 6px rgba(40,30,10,.05);
  --dl-serif:"Iowan Old Style","Palatino Linotype","Songti SC","Noto Serif SC",Georgia,serif;
  position:absolute;top:0;right:0;bottom:0;left:var(--dl-sb,0px);z-index:1200;
  display:flex;flex-direction:column;overflow:hidden;color:var(--dl-ink);
  background:radial-gradient(900px 420px at 88% -12%,rgba(83,82,214,.11),transparent 62%),radial-gradient(720px 400px at 2% 108%,rgba(219,39,119,.06),transparent 60%),var(--dl-bg);
  font-family:"Inter","SF Pro Text","PingFang SC","Microsoft YaHei",system-ui,sans-serif;font-size:13px;line-height:1.5;-webkit-font-smoothing:antialiased;
  animation:dl-in .22s ease;
}
.dl-ov[data-dl-theme=dark]{
  --dl-bg:#101113;--dl-surf:#181a1e;--dl-surf2:#202329;--dl-surf3:#2a2e36;
  --dl-ink:#ecebe8;--dl-mut:#a3a4ab;--dl-faint:#72747d;
  --dl-bd:rgba(255,255,255,.085);--dl-bd2:rgba(255,255,255,.2);
  --dl-accent:#9395f7;--dl-accent-soft:rgba(147,149,247,.15);
  --dl-ok:#4ade9f;--dl-ok-bg:rgba(74,222,159,.1);--dl-ok-bd:rgba(74,222,159,.22);
  --dl-warn:#fbbf24;--dl-warn-bg:rgba(251,191,36,.1);--dl-err:#f87171;
  --dl-ring:rgba(147,149,247,.22);--dl-hover:rgba(255,255,255,.055);
  --dl-shadow:0 18px 50px rgba(0,0,0,.55);
  background:radial-gradient(900px 420px at 88% -12%,rgba(147,149,247,.14),transparent 62%),radial-gradient(720px 400px at 2% 108%,rgba(219,39,119,.08),transparent 60%),var(--dl-bg);
}
@keyframes dl-in{from{opacity:0;transform:translateY(5px)}to{opacity:1;transform:none}}
@keyframes dl-slide{from{transform:translateX(26px);opacity:.35}to{transform:none;opacity:1}}
@keyframes dl-pulse{0%,100%{opacity:.35}50%{opacity:.95}}
@keyframes dl-spin{to{transform:rotate(360deg)}}
.dl-ov ::-webkit-scrollbar{width:10px;height:10px}
.dl-ov ::-webkit-scrollbar-thumb{background:var(--dl-bd2);border-radius:8px;border:3px solid transparent;background-clip:content-box}
.dl-ov ::-webkit-scrollbar-track{background:transparent}
.dl-top{display:flex;align-items:center;gap:14px;padding:15px 26px 12px;flex:none}
.dl-brand{display:flex;align-items:center;gap:12px;min-width:0}
.dl-logo{width:38px;height:38px;border-radius:12px;flex:none;display:grid;place-items:center;color:#fff;background:conic-gradient(from 210deg at 50% 50%,#4f46e5,#7c3aed,#db2777,#f59e0b,#4f46e5);box-shadow:0 8px 20px rgba(83,82,214,.32)}
.dl-title{display:flex;align-items:baseline;gap:9px;font-family:var(--dl-serif);font-size:20px;font-weight:700;letter-spacing:-.01em;line-height:1.15}
.dl-title small{font-family:"Inter","PingFang SC",sans-serif;font-size:11px;font-weight:600;letter-spacing:.1em;color:var(--dl-faint);text-transform:uppercase}
.dl-sub{font-size:12px;color:var(--dl-mut);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:58vw}
.dl-top-r{margin-left:auto;display:flex;align-items:center;gap:8px;flex:none}
.dl-verify{display:inline-flex;align-items:center;gap:6px;padding:5px 11px;border-radius:999px;font-size:11.5px;font-weight:600;color:var(--dl-ok);background:var(--dl-ok-bg);border:1px solid var(--dl-ok-bd);white-space:nowrap}
.dl-verify[data-bad=true]{color:var(--dl-err);background:rgba(220,38,38,.08);border-color:rgba(220,38,38,.25)}
.dl-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 12px;border-radius:9px;border:1px solid var(--dl-bd);background:var(--dl-surf);color:var(--dl-ink);font-size:12.5px;font-weight:600;cursor:pointer;transition:all .14s;white-space:nowrap;font-family:inherit}
.dl-btn:hover{border-color:var(--dl-bd2);background:var(--dl-surf2)}
.dl-btn.primary{background:var(--dl-ink);color:var(--dl-bg);border-color:var(--dl-ink)}
.dl-btn.primary:hover{opacity:.88;background:var(--dl-ink)}
.dl-btn:disabled{opacity:.55;cursor:default}
.dl-ibtn{width:32px;height:32px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--dl-mut);display:grid;place-items:center;cursor:pointer;transition:all .13s}
.dl-ibtn:hover{background:var(--dl-hover);color:var(--dl-ink)}
.dl-ibtn[data-on=true]{background:var(--dl-surf);border-color:var(--dl-bd);color:var(--dl-ink)}
.dl-spin{animation:dl-spin .9s linear infinite}
.dl-tabs{display:flex;align-items:flex-end;gap:2px;padding:0 26px;border-bottom:1px solid var(--dl-bd);flex:none}
.dl-tab{position:relative;display:inline-flex;align-items:center;gap:7px;height:38px;padding:0 13px;border:0;background:transparent;color:var(--dl-mut);font-size:13px;font-weight:600;cursor:pointer;border-radius:9px 9px 0 0;font-family:inherit;transition:color .13s,background .13s}
.dl-tab:hover{color:var(--dl-ink);background:var(--dl-hover)}
.dl-tab[data-on=true]{color:var(--dl-accent)}
.dl-tab[data-on=true]:after{content:"";position:absolute;left:12px;right:12px;bottom:-1px;height:2px;border-radius:2px;background:var(--dl-accent)}
.dl-tabc{font-size:10.5px;font-weight:700;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:var(--dl-surf2);color:var(--dl-mut);display:inline-flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums}
.dl-tab[data-on=true] .dl-tabc{background:var(--dl-accent-soft);color:var(--dl-accent)}
.dl-tabs-r{margin-left:auto;padding-bottom:11px;font-size:11.5px;color:var(--dl-faint);white-space:nowrap}
.dl-main{position:relative;flex:1;min-height:0;display:flex;flex-direction:column}
.dl-body{flex:1;min-height:0;overflow:auto;padding:18px 26px 44px}
.dl-body.fill{overflow:hidden;display:flex;flex-direction:column;padding-bottom:18px}
.dl-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px;flex:none}
.dl-chips{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.dl-chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--dl-bd);background:var(--dl-surf);color:var(--dl-mut);font-size:12px;font-weight:600;cursor:pointer;transition:all .13s;font-family:inherit}
.dl-chip:hover{color:var(--dl-ink);border-color:var(--dl-bd2)}
.dl-chip[data-on=true]{background:var(--dl-ink);color:var(--dl-bg);border-color:var(--dl-ink)}
.dl-chip i{font-style:normal;font-size:10.5px;opacity:.62;font-variant-numeric:tabular-nums}
.dl-dot{width:7px;height:7px;border-radius:50%;flex:none}
.dl-search{position:relative;margin-left:auto}
.dl-search input{width:210px;height:32px;padding:0 10px 0 31px;border-radius:9px;border:1px solid var(--dl-bd);background:var(--dl-surf);color:var(--dl-ink);font-size:12.5px;outline:none;transition:all .14s;font-family:inherit}
.dl-search input::placeholder{color:var(--dl-faint)}
.dl-search input:focus{border-color:var(--dl-accent);box-shadow:0 0 0 3px var(--dl-ring)}
.dl-search svg{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--dl-faint);pointer-events:none}
.dl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(288px,1fr));gap:14px;align-items:start}
.dl-card{--pc:#64748b;position:relative;background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:16px;padding:16px 16px 12px;cursor:pointer;transition:transform .16s ease,box-shadow .16s ease,border-color .16s;overflow:hidden;text-align:left;font-family:inherit;color:var(--dl-ink)}
.dl-card:before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:linear-gradient(90deg,var(--pc),color-mix(in srgb,var(--pc) 20%,transparent) 70%,transparent);opacity:.9}
.dl-card:hover{transform:translateY(-2px);box-shadow:var(--dl-shadow);border-color:var(--dl-bd2)}
.dl-card[data-sel=true]{border-color:var(--pc);box-shadow:0 0 0 3px color-mix(in srgb,var(--pc) 16%,transparent)}
.dl-card-head{display:flex;gap:12px;align-items:center;min-width:0}
.dl-av{width:46px;height:46px;border-radius:14px;display:grid;place-items:center;font-weight:700;font-size:17px;color:#fff;background:linear-gradient(135deg,var(--pc),color-mix(in srgb,var(--pc) 58%,#111));box-shadow:0 4px 12px color-mix(in srgb,var(--pc) 32%,transparent);flex:none;letter-spacing:0}
.dl-av.lg{width:58px;height:58px;border-radius:17px;font-size:22px}
.dl-av.sm{width:34px;height:34px;border-radius:11px;font-size:13px}
.dl-card-id{min-width:0;flex:1}
.dl-name{font-size:15.5px;font-weight:650;letter-spacing:-.005em;display:flex;align-items:center;gap:7px;line-height:1.3}
.dl-pill{display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:650;color:var(--pc);background:color-mix(in srgb,var(--pc) 12%,transparent);white-space:nowrap;line-height:1.5}
.dl-ov[data-dl-theme=dark] .dl-pill{background:color-mix(in srgb,var(--pc) 20%,transparent);color:color-mix(in srgb,var(--pc) 72%,#fff)}
.dl-alias{font-size:11px;color:var(--dl-faint);margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dl-note{font-size:11.5px;color:var(--dl-mut);margin-top:9px;line-height:1.55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dl-metrics{display:grid;grid-template-columns:56px 56px minmax(0,1fr);gap:6px;margin:11px 0 2px;padding:8px 10px;border-radius:10px;background:var(--dl-surf2)}
.dl-metric{min-width:0}
.dl-metric b{display:block;font-size:14px;font-weight:650;font-variant-numeric:tabular-nums;color:var(--dl-ink);line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dl-metric span{font-size:10px;color:var(--dl-faint);letter-spacing:.02em}
.dl-quote{border-left:2px solid var(--pc,var(--dl-accent));padding:1px 0 1px 10px;margin:9px 0 0;font-size:12px;color:var(--dl-mut);line-height:1.55}
.dl-quote p{margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dl-quote cite{display:block;margin-top:3px;font-style:normal;font-size:10.5px;color:var(--dl-faint)}
.dl-card-foot{display:flex;align-items:center;justify-content:space-between;margin-top:10px;font-size:11px;color:var(--dl-faint)}
.dl-card-foot b{font-weight:600;color:var(--dl-mut);display:inline-flex;align-items:center;gap:4px}
.dl-empty{padding:44px 20px;text-align:center;color:var(--dl-mut);border:1px dashed var(--dl-bd2);border-radius:16px}
.dl-empty b{display:block;color:var(--dl-ink);font-size:14px;margin-bottom:4px}
.dl-drawer-mask{position:absolute;inset:0;background:rgba(12,10,8,.3);z-index:5;animation:dl-in .18s ease}
.dl-ov[data-dl-theme=dark] .dl-drawer-mask{background:rgba(0,0,0,.5)}
.dl-drawer{position:absolute;top:0;right:0;bottom:0;width:min(440px,94%);background:var(--dl-surf);border-left:1px solid var(--dl-bd);box-shadow:-24px 0 60px rgba(0,0,0,.22);z-index:6;display:flex;flex-direction:column;animation:dl-slide .22s cubic-bezier(.2,.7,.2,1)}
.dl-drawer-h{display:flex;align-items:flex-start;gap:12px;padding:20px 20px 14px;border-bottom:1px solid var(--dl-bd);flex:none}
.dl-drawer-b{flex:1;min-height:0;overflow:auto;padding:16px 20px 28px}
.dl-drawer-t{font-family:var(--dl-serif);font-size:19px;font-weight:700;line-height:1.3}
.dl-drawer-sub{font-size:12px;color:var(--dl-mut);margin-top:4px}
.dl-sec{margin-top:18px}
.dl-sec-t{font-size:10.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--dl-faint);margin-bottom:8px;display:flex;align-items:center;gap:8px}
.dl-sec-t:after{content:"";flex:1;height:1px;background:var(--dl-bd)}
.dl-kv{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.dl-kv>div{background:var(--dl-surf2);border-radius:10px;padding:8px 10px}
.dl-kv b{display:block;font-size:14px;font-weight:650;font-variant-numeric:tabular-nums}
.dl-kv span{font-size:10.5px;color:var(--dl-faint)}
.dl-ev-qi{padding:9px 11px;border-radius:10px;background:var(--dl-surf2);margin-bottom:8px}
.dl-ev-qi p{margin:0;font-size:12.5px;line-height:1.6;color:var(--dl-ink)}
.dl-ev-qi cite{display:flex;align-items:center;gap:6px;margin-top:6px;font-style:normal;font-size:10.5px;color:var(--dl-faint)}
.dl-link{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:10px;border:1px solid var(--dl-bd);background:transparent;cursor:pointer;width:100%;text-align:left;color:var(--dl-ink);font-family:inherit;font-size:12.5px;margin-bottom:6px}
.dl-link:hover{background:var(--dl-surf2)}
.dl-link .dl-ev-qi{display:none}
.dl-mini{font-size:11.5px;color:var(--dl-mut);line-height:1.55}
.dl-tag{display:inline-flex;align-items:center;padding:1px 7px;border-radius:6px;font-size:10.5px;font-weight:650;white-space:nowrap}
.dl-tag.fact{color:#0f766e;background:rgba(15,118,110,.1)}
.dl-ov[data-dl-theme=dark] .dl-tag.fact{color:#5eead4;background:rgba(94,234,212,.12)}
.dl-tag.infer{color:#5352d6;background:rgba(83,82,214,.1)}
.dl-ov[data-dl-theme=dark] .dl-tag.infer{color:#b4b5ff;background:rgba(147,149,247,.16)}
.dl-tag.todo{color:#b45309;background:rgba(180,83,9,.1)}
.dl-ov[data-dl-theme=dark] .dl-tag.todo{color:#fcd34d;background:rgba(251,191,36,.14)}
.dl-banner{display:flex;align-items:flex-start;gap:10px;padding:10px 13px;border-radius:12px;background:var(--dl-accent-soft);color:var(--dl-ink);font-size:12px;line-height:1.55;margin-bottom:16px}
.dl-banner.warn{background:var(--dl-warn-bg)}
.dl-banner.err{background:rgba(220,38,38,.08);color:var(--dl-err)}
.dl-banner svg{flex:none;margin-top:1px}
/* graph */
.dl-graph-wrap{display:grid;grid-template-columns:minmax(0,1fr) 296px;gap:14px;flex:1;min-height:0}
.dl-graph-card{position:relative;border:1px solid var(--dl-bd);border-radius:16px;background:var(--dl-surf);overflow:hidden;min-height:0}
.dl-graph-svg{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
.dl-graph-svg.dragging{cursor:grabbing}
.dl-gtools{position:absolute;right:12px;top:12px;display:flex;flex-direction:column;gap:6px;background:color-mix(in srgb,var(--dl-surf) 88%,transparent);padding:5px;border-radius:11px;border:1px solid var(--dl-bd);backdrop-filter:blur(6px)}
.dl-glegend{position:absolute;left:12px;bottom:12px;display:flex;gap:12px;flex-wrap:wrap;padding:6px 11px;border-radius:10px;background:color-mix(in srgb,var(--dl-surf) 86%,transparent);border:1px solid var(--dl-bd);font-size:11px;color:var(--dl-mut);backdrop-filter:blur(6px)}
.dl-glegend span{display:inline-flex;align-items:center;gap:5px}
.dl-gside{border:1px solid var(--dl-bd);border-radius:16px;background:var(--dl-surf);display:flex;flex-direction:column;overflow:hidden;min-height:0}
.dl-gside-b{overflow:auto;padding:14px 15px 18px;min-height:0}
.dl-gnode{cursor:pointer}
.dl-gnode text{pointer-events:none;user-select:none}
.dl-glabel{font-size:12px;font-weight:600}
.dl-gsub{font-size:9.5px;fill:var(--dl-faint)}
.dl-ge{paint-order:stroke;stroke:var(--dl-surf);stroke-width:3px}
/* timeline */
.dl-month{display:flex;align-items:center;gap:10px;margin:20px 0 10px;font-size:12px;font-weight:700;color:var(--dl-mut);letter-spacing:.03em}
.dl-month:first-child{margin-top:2px}
.dl-month i{font-style:normal;font-weight:500;color:var(--dl-faint);font-size:11px}
.dl-month:after{content:"";flex:1;height:1px;background:var(--dl-bd)}
.dl-ev{display:flex;gap:14px;padding:12px 14px;border-radius:14px;border:1px solid var(--dl-bd);background:var(--dl-surf);margin-bottom:8px;transition:border-color .15s,box-shadow .15s}
.dl-ev:hover{border-color:var(--dl-bd2);box-shadow:0 6px 18px rgba(30,25,15,.06)}
.dl-ev-date{flex:none;width:42px;text-align:center;padding-top:1px}
.dl-ev-date b{display:block;font-size:19px;font-weight:700;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.dl-ev-date span{font-size:10px;color:var(--dl-faint)}
.dl-ev-main{min-width:0;flex:1}
.dl-ev-top{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:4px}
.dl-type{display:inline-flex;align-items:center;gap:5px;padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:650;color:var(--tc);background:color-mix(in srgb,var(--tc) 12%,transparent);white-space:nowrap}
.dl-ov[data-dl-theme=dark] .dl-type{background:color-mix(in srgb,var(--tc) 20%,transparent);color:color-mix(in srgb,var(--tc) 68%,#fff)}
.dl-ev-conf{font-size:10px;color:var(--dl-faint);border:1px solid var(--dl-bd);padding:0 6px;border-radius:5px}
.dl-ev-text{font-size:13px;line-height:1.6;color:var(--dl-ink)}
.dl-ev-quote{margin-top:7px;padding-left:9px;border-left:2px solid var(--tc,var(--dl-accent));font-size:12px;color:var(--dl-mut);line-height:1.55}
.dl-ev-quote cite{font-style:normal;font-size:10.5px;color:var(--dl-faint);margin-left:8px;white-space:nowrap}
.dl-pchip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:600;background:var(--dl-surf2);color:var(--dl-mut);cursor:pointer;border:0;font-family:inherit}
.dl-pchip:hover{color:var(--dl-ink)}
/* profile */
.dl-profile-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(360px,1fr));gap:14px;align-items:start}
.dl-psec{background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:16px;padding:16px 17px 10px}
.dl-psec-h{display:flex;align-items:center;gap:10px;margin-bottom:10px}
.dl-psec-n{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;font-size:11.5px;font-weight:700;color:var(--dl-accent);background:var(--dl-accent-soft);flex:none}
.dl-psec-t{font-size:14px;font-weight:650;line-height:1.35}
.dl-pitem{padding:9px 0;border-top:1px solid var(--dl-bd)}
.dl-pitem:first-of-type{border-top:0}
.dl-pitem-t{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;line-height:1.65;color:var(--dl-ink)}
.dl-pitem-t .dl-tag{flex:none;margin-top:2px}
.dl-pq{margin-top:6px;padding:6px 10px;border-radius:9px;background:var(--dl-surf2);font-size:11.5px;line-height:1.55;color:var(--dl-mut)}
.dl-pq cite{display:flex;align-items:center;gap:5px;margin-top:3px;font-style:normal;font-size:10px;color:var(--dl-faint)}
/* review */
.dl-qs{display:grid;gap:10px;max-width:920px}
.dl-q{background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:14px;padding:14px 16px;transition:opacity .2s}
.dl-q[data-st=ignored]{opacity:.55}
.dl-q[data-st=confirmed]{border-color:var(--dl-ok-bd)}
.dl-q-h{display:flex;gap:10px;align-items:flex-start}
.dl-q-n{width:24px;height:24px;border-radius:8px;background:var(--dl-surf2);color:var(--dl-mut);font-size:11px;font-weight:700;display:grid;place-items:center;flex:none;margin-top:1px}
.dl-q-t{font-size:13.5px;font-weight:650;line-height:1.55;flex:1}
.dl-q-b{font-size:12px;color:var(--dl-mut);line-height:1.6;margin-top:6px}
.dl-q-b b{font-weight:600;color:var(--dl-ink)}
.dl-q-f{display:flex;align-items:center;gap:8px;margin-top:10px;flex-wrap:wrap}
.dl-q-act{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:8px;border:1px solid var(--dl-bd);background:transparent;color:var(--dl-mut);font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit}
.dl-q-act:hover{color:var(--dl-ink);border-color:var(--dl-bd2);background:var(--dl-surf2)}
.dl-q-act[data-on=confirmed]{color:var(--dl-ok);border-color:var(--dl-ok-bd);background:var(--dl-ok-bg)}
.dl-q-act[data-on=ignored]{color:var(--dl-mut);background:var(--dl-surf2)}
/* onboarding / states */
.dl-center{flex:1;display:flex;align-items:center;justify-content:center;padding:30px;overflow:auto}
.dl-onb{width:min(560px,100%);background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:20px;padding:26px 26px 22px;box-shadow:var(--dl-shadow)}
.dl-onb h2{font-family:var(--dl-serif);font-size:21px;margin:0 0 6px;font-weight:700}
.dl-onb p{margin:0 0 16px;color:var(--dl-mut);font-size:12.5px;line-height:1.6}
.dl-field{margin-bottom:11px}
.dl-field label{display:block;font-size:11px;font-weight:650;color:var(--dl-mut);margin-bottom:4px;letter-spacing:.02em}
.dl-field input{width:100%;height:36px;padding:0 11px;border-radius:9px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-ink);font-size:12.5px;outline:none;font-family:"ui-monospace","Consolas",monospace}
.dl-field input:focus{border-color:var(--dl-accent);box-shadow:0 0 0 3px var(--dl-ring)}
.dl-onb-a{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
.dl-loading{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--dl-mut);font-size:12.5px}
.dl-loading .dl-ring{width:26px;height:26px;border-radius:50%;border:2.5px solid var(--dl-bd);border-top-color:var(--dl-accent);animation:dl-spin .9s linear infinite}
.dl-toast{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);background:var(--dl-ink);color:var(--dl-bg);padding:8px 16px;border-radius:999px;font-size:12px;font-weight:600;box-shadow:0 10px 30px rgba(0,0,0,.25);z-index:20;animation:dl-in .2s ease;white-space:nowrap;max-width:90%;overflow:hidden;text-overflow:ellipsis}
.dl-path{font-family:"ui-monospace","Consolas",monospace;font-size:11px;color:var(--dl-faint);word-break:break-all}
.dl-entry{display:flex;align-items:center;gap:8px;width:100%;height:34px;padding:0 10px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-secondary,#6b7280);font-size:13px;font-weight:500;cursor:pointer;font-family:inherit;text-align:left}
.dl-entry:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1c1917)}
.dl-entry.on{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));color:var(--dsw-alias-label-primary,#1c1917)}
.dl-entry-t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
@media (max-width:980px){.dl-graph-wrap{grid-template-columns:1fr}.dl-gside{display:none}.dl-sub{max-width:40vw}}
@media (max-width:720px){.dl-top{padding:12px 16px 10px}.dl-tabs{padding:0 12px;overflow-x:auto}.dl-body{padding:14px 16px 36px}.dl-verify{display:none}.dl-search input{width:150px}}
`
    if (typeof document !== 'undefined' && document.querySelector('style[data-plugin-css="' + CSS_ID + '"]') === null) {
      var styleEl = document.createElement('style')
      styleEl.dataset.plugin = 'dsh-diary-lens'
      styleEl.dataset.pluginCss = CSS_ID
      styleEl.textContent = css
      document.head.appendChild(styleEl)
    }

    /* ------------------------------------------------------------------ */
    /* helpers                                                             */
    /* ------------------------------------------------------------------ */
    var REL = {
      partner: { label: '伴侣', color: '#e11d48' },
      family: { label: '家人', color: '#d97706' },
      friend: { label: '朋友', color: '#4f46e5' },
      colleague: { label: '同事/同行', color: '#0d9488' },
      other: { label: '其他', color: '#64748b' },
      user: { label: '我', color: '#1c1917' },
    }
    var RTYPE = {
      decision: { label: '决定', color: '#4f46e5' },
      conflict: { label: '冲突', color: '#e11d48' },
      emotion: { label: '情绪', color: '#d97706' },
      reflection: { label: '反思', color: '#7c3aed' },
      routine: { label: '日常', color: '#0d9488' },
      event: { label: '事件', color: '#0284c7' },
      goal: { label: '目标', color: '#0891b2' },
    }
    var ICON_COLORS = { partner: '#e11d48', family: '#d97706', friend: '#4f46e5', colleague: '#0d9488', other: '#64748b' }

    function fmtNum(n) { return Number(n || 0).toLocaleString('en-US') }
    function relOf(p) { return REL[p.relation] || { label: p.relationLabel || '其他', color: p.color || '#64748b' } }
    function typeOf(t) { return RTYPE[t.type] || { label: t.typeLabel || t.type || '其他', color: '#64748b' } }
    function initialOf(name) {
      var s = String(name || '?').trim()
      if (!s) return '?'
      if (/^[A-Za-z]/.test(s)) return s.slice(0, 1).toUpperCase()
      return s.slice(0, 1)
    }
    function shortDate(d) {
      if (!d) return '—'
      var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (!m) return String(d)
      return m[1] + '.' + m[2] + '.' + m[3]
    }
    function mdDate(d) {
      if (!d) return ''
      var m = String(d).match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (!m) return String(d)
      return m[2] + '-' + m[3]
    }
    function monthLabel(ym) {
      var m = String(ym).match(/^(\d{4})-(\d{2})/)
      if (!m) return ym
      return m[1] + ' 年 ' + Number(m[2]) + ' 月'
    }
    function dayParts(d) {
      var m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/)
      if (!m) return { day: '--', mon: '' }
      return { day: m[3], mon: Number(m[2]) + '月' }
    }
    function useTheme() {
      var get = function () { try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light' } catch (e) { return 'light' } }
      var pair = useState(get)
      var theme = pair[0]
      var setTheme = pair[1]
      useEffect(function () {
        var mq
        try {
          mq = window.matchMedia('(prefers-color-scheme: dark)')
          var fn = function (e) { setTheme(e.matches ? 'dark' : 'light') }
          if (mq.addEventListener) mq.addEventListener('change', fn)
          return function () { if (mq.removeEventListener) mq.removeEventListener('change', fn) }
        } catch (e) { /* ignore */ }
      }, [])
      return theme
    }
    function sidebarElement() {
      try {
        var cand = document.querySelector('[data-shell-overlay]')
        var el = cand && cand.parentElement ? cand.parentElement.firstElementChild : null
        return el instanceof HTMLElement ? el : null
      } catch (e) { return null }
    }
    function useSidebarInset(active) {
      var pair = useState(0)
      var w = pair[0]
      var setW = pair[1]
      useEffect(function () {
        if (!active) return
        var el = sidebarElement()
        if (!el) { setW(0); return }
        var update = function () { setW(el.getBoundingClientRect().width) }
        update()
        var ro = new ResizeObserver(update)
        ro.observe(el)
        return function () { ro.disconnect() }
      }, [active])
      return w
    }
    function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text)
      } catch (e) { /* ignore */ }
      try {
        var ta = document.createElement('textarea')
        ta.value = text
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        ta.remove()
      } catch (e2) { /* ignore */ }
      return Promise.resolve()
    }
    function makeUiStore() {
      var open = false
      try { if (typeof location !== 'undefined' && /diary-lens/.test(String(location.hash || ''))) open = true } catch (e) { /* ignore */ }
      var subs = new Set()
      var emit = function () { subs.forEach(function (fn) { try { fn() } catch (e) { /* ignore */ } }) }
      return {
        subscribe: function (fn) { subs.add(fn); return function () { subs.delete(fn) } },
        getSnapshot: function () { return open },
        toggle: function () { open = !open; emit() },
        open: function () { if (!open) { open = true; emit() } },
        close: function () { if (open) { open = false; emit() } },
      }
    }

    /* ------------------------------------------------------------------ */
    /* small components                                                    */
    /* ------------------------------------------------------------------ */
    function Spinner(props) {
      return h('span', { className: 'dl-spin', style: { display: 'inline-flex' } }, h(Icon, { name: 'refresh', size: props && props.size ? props.size : 14 }))
    }
    function Tag(props) {
      var cls = props.tag === '事实' ? 'fact' : (props.tag === '待确认' ? 'todo' : 'infer')
      return h('span', { className: 'dl-tag ' + cls }, props.tag || '推断')
    }
    function QuoteItem(props) {
      var q = props.q || {}
      var cite = [q.noteTitle || (q.file ? String(q.file).replace(/^raw[\\/]/, '').replace(/\.md$/i, '') : ''), q.noteDate ? shortDate(q.noteDate) : ''].filter(Boolean).join(' · ')
      return h('div', { className: 'dl-ev-qi' },
        h('p', null, '「' + q.quote + '」'),
        cite ? h('cite', null, h(Icon, { name: 'book', size: 12 }), cite) : null
      )
    }
    function QuoteInline(props) {
      var q = props.q || {}
      var cite = [q.noteTitle || '', q.noteDate ? shortDate(q.noteDate) : ''].filter(Boolean).join(' · ')
      return h('div', { className: 'dl-pq' },
        '「' + q.quote + '」',
        cite ? h('cite', null, h(Icon, { name: 'book', size: 11 }), cite) : null
      )
    }

    /* ------------------------------------------------------------------ */
    /* sidebar entry                                                       */
    /* ------------------------------------------------------------------ */
    function FooterEntry(props) {
      var ui = props.ui
      var open = useSyncExternalStore(ui.subscribe, ui.getSnapshot, ui.getSnapshot)
      return h('button', {
        type: 'button', className: 'dl-entry' + (open ? ' on' : ''), title: '日记透镜 · Diary Lens',
        'aria-pressed': open, 'data-diary-lens-entry': '1', onClick: function () { ui.toggle() },
      },
        h(Icon, { name: 'book', size: 18 }),
        props.wide ? h('span', { className: 'dl-entry-t' }, '日记透镜') : null
      )
    }

    /* ------------------------------------------------------------------ */
    /* person card + drawer                                                */
    /* ------------------------------------------------------------------ */
    function PersonCard(props) {
      var p = props.p
      var rel = relOf(p)
      var color = rel.color
      var ev = p.evidence && p.evidence[0]
      var aliasText = (p.aliases || []).filter(function (a) { return a && a !== p.name }).join(' / ')
      var span = ''
      if (p.firstSeen && p.lastSeen) {
        if (p.firstSeen === p.lastSeen) {
          span = shortDate(p.firstSeen)
        } else {
          var sa = p.firstSeen.slice(0, 7)
          var sb = p.lastSeen.slice(0, 7)
          if (sa === sb) span = sa.replace('-', '.')
          else if (sa.slice(0, 4) === sb.slice(0, 4)) span = sa.replace('-', '.') + '–' + sb.slice(5)
          else span = sa.replace('-', '.') + '–' + sb.replace('-', '.')
        }
      }
      return h('button', {
        type: 'button', className: 'dl-card', style: { '--pc': color }, 'data-sel': props.selected ? 'true' : undefined,
        onClick: function () { props.onClick(p) },
      },
        h('div', { className: 'dl-card-head' },
          h('div', { className: 'dl-av' }, initialOf(p.name)),
          h('div', { className: 'dl-card-id' },
            h('div', { className: 'dl-name' },
              h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, p.name),
              h('span', { className: 'dl-pill' }, rel.label)
            ),
            aliasText ? h('div', { className: 'dl-alias', title: '别名 / 原文写法' }, '又称 ' + aliasText) : null
          )
        ),
        p.note ? h('div', { className: 'dl-note' }, p.note) : null,
        h('div', { className: 'dl-metrics' },
          h('div', { className: 'dl-metric' }, h('b', null, String(p.mentions || 0)), h('span', null, '提及')),
          h('div', { className: 'dl-metric' }, h('b', null, String(p.noteCount || 0)), h('span', null, '覆盖篇数')),
          h('div', { className: 'dl-metric' }, h('b', null, span || '—'), h('span', null, '活跃期'))
        ),
        ev ? h('div', { className: 'dl-quote' },
          h('p', null, '「' + ev.quote + '」'),
          h('cite', null, ev.noteTitle + (ev.noteDate ? ' · ' + shortDate(ev.noteDate) : ''))
        ) : null,
        h('div', { className: 'dl-card-foot' },
          h('span', null, (p.timelineIds && p.timelineIds.length) ? (p.timelineIds.length + ' 条相关事件') : '暂无标注事件'),
          h('b', null, '详情 ', h(Icon, { name: 'arrow', size: 12 }))
        )
      )
    }

    function PersonDrawer(props) {
      var p = props.p
      var snap = props.snap
      var rel = relOf(p)
      var color = rel.color
      var edges = (snap.edges || []).filter(function (e) { return e.target === p.id || e.source === p.id })
      var aliases = (p.aliases || []).filter(function (a) { return a && a !== p.name })
      // timeline related: explicitly tagged, or name/alias appears in summary/quote
      var names = [p.name].concat(p.aliases || [])
      var tl = (snap.timeline || []).filter(function (t) {
        if (t.people && t.people.indexOf(p.id) >= 0) return true
        var txt = t.summary + ' ' + (t.evidence || []).map(function (e) { return e.quote }).join(' ')
        return names.some(function (n) { return n && n.length >= 2 && txt.indexOf(n) >= 0 })
      })
      return h(Fragment, null,
        h('div', { className: 'dl-drawer-mask', onClick: props.onClose }),
        h('aside', { className: 'dl-drawer', 'data-dl-drawer': '1' },
          h('div', { className: 'dl-drawer-h' },
            h('div', { className: 'dl-av lg', style: { '--pc': color } }, initialOf(p.name)),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { className: 'dl-drawer-t' }, p.name),
              h('div', { className: 'dl-drawer-sub' },
                h('span', { className: 'dl-pill', style: { '--pc': color, marginRight: 6 } }, rel.label),
                (p.firstSeen || '') ? ('活跃于 ' + shortDate(p.firstSeen) + ' → ' + shortDate(p.lastSeen)) : ''
              ),
              aliases.length ? h('div', { style: { fontSize: 11, color: 'var(--dl-faint)', marginTop: 4 } }, '又称：' + aliases.join('、')) : null
            ),
            h('button', { type: 'button', className: 'dl-ibtn', title: '关闭', onClick: props.onClose }, h(Icon, { name: 'close', size: 16 }))
          ),
          h('div', { className: 'dl-drawer-b' },
            p.note ? h('div', { className: 'dl-banner', style: { marginBottom: 4 } }, h(Icon, { name: 'info', size: 14 }), h('div', null, p.note)) : null,
            h('div', { className: 'dl-sec' },
              h('div', { className: 'dl-sec-t' }, '速览'),
              h('div', { className: 'dl-kv' },
                h('div', null, h('b', null, String(p.mentions || 0)), h('span', null, '提及次数')),
                h('div', null, h('b', null, String(p.noteCount || 0)), h('span', null, '覆盖篇数')),
                h('div', null, h('b', null, p.firstSeen ? shortDate(p.firstSeen) : '—'), h('span', null, '首次出现')),
                h('div', null, h('b', null, p.lastSeen ? shortDate(p.lastSeen) : '—'), h('span', null, '最近出现'))
              )
            ),
            h('div', { className: 'dl-sec' },
              h('div', { className: 'dl-sec-t' }, '关系连接 (' + edges.length + ')'),
              edges.length === 0 ? h('div', { className: 'dl-mini' }, '暂无关系边') : edges.map(function (e) {
                var other = e.source === 'user' ? '我 → ' + p.name : (e.source === p.id ? p.name + ' → ' + e.targetName : e.sourceName + ' → ' + p.name)
                return h('div', { key: e.id || (e.source + e.target), className: 'dl-link', style: { cursor: 'default' } },
                  h('span', { className: 'dl-dot', style: { background: e.type === 'user' ? color : '#94a3b8' } }),
                  h('div', { style: { minWidth: 0, flex: 1 } },
                    h('div', { style: { fontWeight: 600, fontSize: 12.5 } }, other, ' ', h('span', { className: 'dl-pill', style: { '--pc': (REL[e.type] || REL.other).color, marginLeft: 4 } }, (REL[e.type] || { label: e.typeLabel || e.type }).label)),
                    e.dynamic ? h('div', { className: 'dl-mini', style: { marginTop: 2 } }, e.dynamic) : null
                  )
                )
              })
            ),
            h('div', { className: 'dl-sec' },
              h('div', { className: 'dl-sec-t' }, '原文证据'),
              (p.evidence && p.evidence.length) ? p.evidence.map(function (ev, i) { return h(QuoteItem, { key: i, q: ev }) }) : h('div', { className: 'dl-mini' }, '暂无原文证据')
            ),
            h('div', { className: 'dl-sec' },
              h('div', { className: 'dl-sec-t' }, '相关事件 (' + tl.length + ')'),
              tl.length === 0 ? h('div', { className: 'dl-mini' }, '时间线中暂未标注此人的事件') : tl.slice(0, 12).map(function (t) {
                var tc = typeOf(t)
                return h('div', { key: t.id, className: 'dl-ev-qi', style: { borderLeft: '2px solid ' + tc.color }, onClick: props.onTimeline ? function () { props.onTimeline(t) } : undefined },
                  h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 3 } },
                    h('span', { style: { fontSize: 10.5, color: 'var(--dl-faint)', fontVariantNumeric: 'tabular-nums' } }, shortDate(t.date)),
                    h('span', { className: 'dl-type', style: { '--tc': tc.color } }, tc.label)
                  ),
                  h('p', null, t.summary)
                )
              })
            )
          )
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* people tab                                                          */
    /* ------------------------------------------------------------------ */
    function PeopleTab(props) {
      var snap = props.snap
      var people = snap.people || []
      var relPair = useState('all')
      var rel = relPair[0]
      var setRel = relPair[1]
      var qPair = useState('')
      var q = qPair[0]
      var setQ = qPair[1]
      var order = ['partner', 'family', 'friend', 'colleague', 'other']
      var counts = {}
      people.forEach(function (p) { counts[p.relation] = (counts[p.relation] || 0) + 1 })
      var query = q.trim().toLowerCase()
      var list = people.filter(function (p) {
        if (rel !== 'all' && p.relation !== rel) return false
        if (!query) return true
        var hay = [p.name, p.note, (p.aliases || []).join(' '), (p.evidence || []).map(function (e) { return e.quote }).join(' ')].join(' ').toLowerCase()
        return hay.indexOf(query) >= 0
      }).slice().sort(function (a, b) {
        if (query) {
          var an = (a.name + ' ' + (a.aliases || []).join(' ')).toLowerCase().indexOf(query) >= 0 ? 1 : 0
          var bn = (b.name + ' ' + (b.aliases || []).join(' ')).toLowerCase().indexOf(query) >= 0 ? 1 : 0
          if (an !== bn) return bn - an
        }
        return (b.mentions || 0) - (a.mentions || 0)
      })
      return h('div', null,
        h('div', { className: 'dl-bar' },
          h('div', { className: 'dl-chips' },
            h('button', { type: 'button', className: 'dl-chip', 'data-on': rel === 'all' ? 'true' : 'false', onClick: function () { setRel('all') } }, '全部 ', h('i', null, String(people.length))),
            order.filter(function (r) { return counts[r] }).map(function (r) {
              return h('button', { key: r, type: 'button', className: 'dl-chip', 'data-on': rel === r ? 'true' : 'false', onClick: function () { setRel(r) } },
                h('span', { className: 'dl-dot', style: { background: REL[r].color } }), REL[r].label, ' ', h('i', null, String(counts[r]))
              )
            })
          ),
          h('div', { className: 'dl-search' },
            h(Icon, { name: 'search', size: 15 }),
            h('input', { type: 'search', placeholder: '搜索姓名、备注或原文…', value: q, onChange: function (e) { setQ(e.target.value) } })
          )
        ),
        list.length === 0
          ? h('div', { className: 'dl-empty' }, h('b', null, '没有匹配的人物'), '换个关键词或筛选条件试试')
          : h('div', { className: 'dl-grid' }, list.map(function (p) {
            return h(PersonCard, { key: p.id, p: p, selected: props.selId === p.id, onClick: function (x) { props.onSelect(x) } })
          }))
      )
    }

    /* ------------------------------------------------------------------ */
    /* graph tab                                                           */
    /* ------------------------------------------------------------------ */
    var GW = 1000
    var GH = 640
    function computeLayout(people, edges) {
      var nodes = [{ id: 'user', name: '我', r: 32, color: '#1c1917', isUser: true, relation: 'user', mentions: 0 }]
      people.forEach(function (p) {
        var r = 11 + Math.sqrt(p.mentions || 1) * 2.15
        if (r < 13) r = 13
        if (r > 27) r = 27
        nodes.push({ id: p.id, name: p.name, r: r, color: relOf(p).color, relation: p.relation, mentions: p.mentions || 0, isUser: false })
      })
      var byId = {}
      nodes.forEach(function (n) { byId[n.id] = n })
      var personCount = nodes.length - 1
      for (var i = 1; i < nodes.length; i++) {
        var ang = ((i - 1) / Math.max(1, personCount)) * Math.PI * 2 - Math.PI / 2
        var ring = 215 + (i % 2) * 52
        nodes[i].x = GW / 2 + Math.cos(ang) * ring * 1.24
        nodes[i].y = GH / 2 + Math.sin(ang) * ring * 0.86
      }
      nodes[0].x = GW / 2
      nodes[0].y = GH / 2
      var links = []
      ;(edges || []).forEach(function (e) {
        var s = byId[e.source]
        var t = byId[e.target]
        if (s && t && s !== t) links.push({ s: s, t: t, e: e })
      })
      var alpha = 1
      for (var it = 0; it < 300; it++) {
        alpha *= 0.984
        for (var a = 0; a < nodes.length; a++) {
          for (var b = a + 1; b < nodes.length; b++) {
            var na = nodes[a]
            var nb = nodes[b]
            var dx = nb.x - na.x
            var dy = nb.y - na.y
            var d2 = dx * dx + dy * dy
            if (d2 < 0.01) { dx = 0.5; dy = 0.3; d2 = 0.34 }
            var dist = Math.sqrt(d2)
            var minD = na.r + nb.r + 22
            var rep = (na.isUser || nb.isUser) ? 6800 : 3800
            var f = rep / d2 * alpha
            if (dist < minD) f += (minD - dist) * 0.16
            var ux = dx / dist
            var uy = dy / dist
            if (!na.isUser) { na.x -= ux * f; na.y -= uy * f }
            if (!nb.isUser) { nb.x += ux * f; nb.y += uy * f }
          }
        }
        for (var li = 0; li < links.length; li++) {
          var lk = links[li]
          var sx = lk.t.x - lk.s.x
          var sy = lk.t.y - lk.s.y
          var sd = Math.sqrt(sx * sx + sy * sy) || 0.01
          var target = (lk.s.isUser || lk.t.isUser) ? 205 : 128
          var spring = (sd - target) * 0.011 * alpha * (lk.s.isUser || lk.t.isUser ? 1 : 0.7)
          var vx = sx / sd * spring
          var vy = sy / sd * spring
          if (!lk.s.isUser) { lk.s.x += vx; lk.s.y += vy }
          if (!lk.t.isUser) { lk.t.x -= vx; lk.t.y -= vy }
        }
        for (var k = 1; k < nodes.length; k++) {
          var n = nodes[k]
          n.x += (GW / 2 - n.x) * 0.0065 * alpha
          n.y += (GH / 2 - n.y) * 0.0075 * alpha
          if (n.x < 46) n.x = 46
          if (n.x > GW - 46) n.x = GW - 46
          if (n.y < 34) n.y = 34
          if (n.y > GH - 40) n.y = GH - 40
        }
      }
      var pos = {}
      nodes.forEach(function (n) { pos[n.id] = { x: Math.round(n.x * 10) / 10, y: Math.round(n.y * 10) / 10 } })
      var meta = {}
      nodes.forEach(function (n) { meta[n.id] = { r: n.r, color: n.color, name: n.name, relation: n.relation, isUser: n.isUser } })
      return { pos: pos, meta: meta, links: links.map(function (l) { return { s: l.s.id, t: l.t.id, type: l.e.type, dynamic: l.e.dynamic } }) }
    }

    function GraphTab(props) {
      var snap = props.snap
      var people = snap.people || []
      var edges = snap.edges || []
      var selected = props.selectedId || null
      var pairSel = useState(null)
      var sel = selected !== undefined && selected !== null ? selected : pairSel[0]
      var setSelLocal = pairSel[1]
      var setSel = props.onSelect ? function (id) { props.onSelect(id); setSelLocal(id) } : setSelLocal
      var layout = useMemo(function () { return computeLayout(people, edges) }, [people, edges])
      var posPair = useState(function () { return layout.pos })
      var pos = posPair[0]
      var setPos = posPair[1]
      var hoverPair = useState(null)
      var hover = hoverPair[0]
      var setHover = hoverPair[1]
      var hiddenPair = useState({})
      var hidden = hiddenPair[0]
      var setHidden = hiddenPair[1]
      var zoomPair = useState(1)
      var zoom = zoomPair[0]
      var setZoom = zoomPair[1]
      var dragRef = useRef(null)
      var svgRef = useRef(null)
      useEffect(function () { setPos(layout.pos) }, [layout])
      var meta = layout.meta
      var links = layout.links
      var visible = function (id) { return id === 'user' ? true : !hidden[meta[id] && meta[id].relation] }
      var activeId = hover || sel
      var neighbors = {}
      if (activeId) {
        neighbors[activeId] = true
        links.forEach(function (l) { if (l.s === activeId) neighbors[l.t] = true; if (l.t === activeId) neighbors[l.s] = true })
      }
      var pointerToSvg = function (e) {
        var el = svgRef.current
        var rect = el.getBoundingClientRect()
        var scale = Math.min(rect.width / GW, rect.height / GH) * zoom
        return { x: (e.clientX - rect.left - (rect.width - GW * Math.min(rect.width / GW, rect.height / GH) * zoom) / 2) / scale, y: (e.clientY - rect.top - (rect.height - GH * Math.min(rect.width / GW, rect.height / GH) * zoom) / 2) / scale }
      }
      var onDown = function (id, e) {
        e.stopPropagation()
        if (e.button !== undefined && e.button !== 0) return
        dragRef.current = { id: id, moved: false, startX: e.clientX, startY: e.clientY }
        if (svgRef.current && svgRef.current.setPointerCapture) { try { svgRef.current.setPointerCapture(e.pointerId) } catch (err) { /* ignore */ } }
      }
      var onMove = function (e) {
        var d = dragRef.current
        if (!d) return
        var dx = e.clientX - d.startX
        var dy = e.clientY - d.startY
        if (!d.moved && Math.abs(dx) + Math.abs(dy) < 4) return
        if (!d.moved) { d.moved = true; d.lastX = e.clientX; d.lastY = e.clientY }
        var delta = pointerToSvg({ clientX: e.clientX - (d.lastX - d.startX), clientY: e.clientY - (d.lastY - d.startY) })
        var prev = pointerToSvg({ clientX: d.lastX, clientY: d.lastY })
        var cur = pointerToSvg(e)
        var mx = cur.x - prev.x
        var my = cur.y - prev.y
        d.lastX = e.clientX
        d.lastY = e.clientY
        if (d.id === 'user') return
        setPos(function (old) {
          var p0 = old[d.id] || { x: GW / 2, y: GH / 2 }
          var nx = Math.max(34, Math.min(GW - 34, p0.x + mx))
          var ny = Math.max(30, Math.min(GH - 32, p0.y + my))
          var next = {}
          Object.keys(old).forEach(function (k) { next[k] = old[k] })
          next[d.id] = { x: nx, y: ny }
          return next
        })
      }
      var onUp = function (e) {
        var d = dragRef.current
        if (!d) return
        dragRef.current = null
        if (!d.moved) {
          setSel(d.id)
        } else if (e && e.pointerId !== undefined && svgRef.current && svgRef.current.releasePointerCapture) {
          try { svgRef.current.releasePointerCapture(e.pointerId) } catch (err) { /* ignore */ }
        }
      }
      var selPerson = sel && sel !== 'user' ? people.find(function (p) { return p.id === sel }) : null
      var relationChips = Object.keys(REL).filter(function (r) { return r !== 'user' }).map(function (r) {
        return { key: r, label: REL[r].label, color: REL[r].color, count: people.filter(function (p) { return p.relation === r }).length }
      }).filter(function (x) { return x.count > 0 })
      return h(Fragment, null,
        h('div', { className: 'dl-bar' },
          h('div', { className: 'dl-chips' },
            relationChips.map(function (c) {
              var off = !!hidden[c.key]
              return h('button', { key: c.key, type: 'button', className: 'dl-chip', 'data-on': off ? 'false' : 'true', title: off ? '已隐藏，点击显示' : '点击隐藏该类人物', onClick: function () { var n = {}; Object.keys(hidden).forEach(function (k) { n[k] = hidden[k] }); n[c.key] = !off; setHidden(n) } },
                h('span', { className: 'dl-dot', style: { background: c.color, opacity: off ? 0.35 : 1 } }), c.label, ' ', h('i', null, String(c.count))
              )
            })
          ),
          h('div', { style: { marginLeft: 'auto', fontSize: 11.5, color: 'var(--dl-faint)' } }, '点击节点看详情 · 拖拽调整布局 · 滚轮缩放')
        ),
        h('div', { className: 'dl-graph-wrap' },
          h('div', { className: 'dl-graph-card' },
            h('svg', {
              ref: svgRef, className: 'dl-graph-svg' + (dragRef.current ? ' dragging' : ''), viewBox: '0 0 ' + GW + ' ' + GH,
              onPointerMove: onMove, onPointerUp: onUp, onPointerLeave: onUp,
              onWheel: function (e) { e.preventDefault(); var next = zoom * (e.deltaY < 0 ? 1.08 : 0.93); setZoom(Math.max(0.72, Math.min(1.9, next))) },
              onClick: function (e) { if (e.target === e.currentTarget) { setSel(null); if (props.onSelect) props.onSelect(null) } },
            },
              h('defs', null,
                h('pattern', { id: 'dlGrid', width: 28, height: 28, patternUnits: 'userSpaceOnUse' },
                  h('circle', { cx: 1, cy: 1, r: 1, fill: 'var(--dl-bd2)', opacity: 0.55 })
                ),
                h('radialGradient', { id: 'dlGlow', cx: '50%', cy: '50%', r: '50%' },
                  h('stop', { offset: '0%', stopColor: 'var(--dl-accent)', stopOpacity: 0.1 }),
                  h('stop', { offset: '100%', stopColor: 'var(--dl-accent)', stopOpacity: 0 })
                )
              ),
              h('rect', { x: 0, y: 0, width: GW, height: GH, fill: 'url(#dlGrid)' }),
              h('circle', { cx: GW / 2, cy: GH / 2, r: 300, fill: 'url(#dlGlow)', pointerEvents: 'none' }),
              h('g', { transform: 'translate(' + (GW / 2 - GW / 2 * zoom) + ' ' + (GH / 2 - GH / 2 * zoom) + ') scale(' + zoom + ')' },
                links.map(function (l, i) {
                  var a = pos[l.s]
                  var b = pos[l.t]
                  if (!a || !b) return null
                  if (!visible(l.s) || !visible(l.t)) return null
                  var isUserEdge = l.s === 'user' || l.t === 'user'
                  var col = (REL[l.type] || REL.other).color
                  var dim = activeId && !(neighbors[l.s] && neighbors[l.t] && (l.s === activeId || l.t === activeId))
                  var hl = activeId && (l.s === activeId || l.t === activeId)
                  return h('g', { key: 'e' + i, opacity: dim ? 0.12 : (hl ? 1 : (isUserEdge ? 0.5 : 0.55)) },
                    h('line', {
                      x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: isUserEdge ? col : '#94a3b8',
                      strokeWidth: hl ? 2.4 : (isUserEdge ? 1.5 : 1.3), strokeDasharray: isUserEdge ? undefined : '5 5', strokeLinecap: 'round',
                    }),
                    hl && hl ? h('text', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 5, textAnchor: 'middle', fontSize: 10.5, fontWeight: 600, fill: col, className: 'dl-ge' }, (REL[l.type] || { label: l.type }).label) : null
                  )
                }),
                Object.keys(meta).filter(visible).map(function (id) {
                  var m = meta[id]
                  var p0 = pos[id]
                  if (!p0) return null
                  var isSel = sel === id
                  var isHover = hover === id
                  var dim = activeId && !neighbors[id]
                  var nm = m.name || '我'
                  var label = nm.length > 6 ? nm.slice(0, 6) + '…' : nm
                  return h('g', {
                    key: id, className: 'dl-gnode', opacity: dim ? 0.2 : 1,
                    onPointerDown: function (e) { onDown(id, e) }, onPointerEnter: function () { setHover(id) }, onPointerLeave: function () { setHover(null) },
                    style: { cursor: 'pointer' },
                  },
                    (isSel || isHover) ? h('circle', { cx: p0.x, cy: p0.y, r: m.r + 7, fill: m.color, opacity: 0.14 }) : null,
                    isSel ? h('circle', { cx: p0.x, cy: p0.y, r: m.r + 4, fill: 'none', stroke: m.color, strokeWidth: 1.6, strokeDasharray: '3 4' }) : null,
                    m.isUser
                      ? h('circle', { cx: p0.x, cy: p0.y, r: m.r, fill: 'var(--dl-accent)' })
                      : h('circle', { cx: p0.x, cy: p0.y, r: m.r, fill: m.color }),
                    h('circle', { cx: p0.x, cy: p0.y, r: m.r, fill: 'none', stroke: 'var(--dl-surf)', strokeWidth: 2 }),
                    m.isUser
                      ? h('text', { x: p0.x, y: p0.y + 5, textAnchor: 'middle', fontSize: 14, fontWeight: 700, fill: '#fff' }, '我')
                      : h('text', { x: p0.x, y: p0.y + 4, textAnchor: 'middle', fontSize: Math.max(10, Math.min(13, m.r * 0.62)), fontWeight: 700, fill: '#fff', opacity: 0.95 }, initialOf(m.name)),
                    h('text', { x: p0.x, y: p0.y + m.r + 15, textAnchor: 'middle', fontSize: 12, fontWeight: 600, className: 'dl-ge dl-glabel', style: { fill: 'var(--dl-ink)' } }, label),
                    !m.isUser ? h('text', { x: p0.x, y: p0.y + m.r + 27, textAnchor: 'middle', fontSize: 9.5, className: 'dl-gsub' }, (REL[m.relation] || { label: '' }).label) : null
                  )
                })
              )
            ),
            h('div', { className: 'dl-gtools' },
              h('button', { type: 'button', className: 'dl-ibtn', title: '放大', onClick: function () { setZoom(Math.min(1.9, zoom * 1.15)) } }, h(Icon, { name: 'zoomIn', size: 16 })),
              h('button', { type: 'button', className: 'dl-ibtn', title: '缩小', onClick: function () { setZoom(Math.max(0.72, zoom / 1.15)) } }, h(Icon, { name: 'zoomOut', size: 16 })),
              h('button', { type: 'button', className: 'dl-ibtn', title: '重置视图', onClick: function () { setZoom(1); setPos(layout.pos); setSel(null); if (props.onSelect) props.onSelect(null) } }, h(Icon, { name: 'reset', size: 15 }))
            ),
            h('div', { className: 'dl-glegend' },
              relationChips.map(function (c) {
                return h('span', { key: c.key }, h('span', { className: 'dl-dot', style: { background: c.color } }), c.label + ' ' + c.count)
              })
            )
          ),
          h('aside', { className: 'dl-gside' },
            selPerson ? h('div', { className: 'dl-gside-b' },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 11, marginBottom: 12 } },
                h('div', { className: 'dl-av', style: { '--pc': relOf(selPerson).color } }, initialOf(selPerson.name)),
                h('div', { style: { minWidth: 0 } },
                  h('div', { style: { fontSize: 15.5, fontWeight: 650, fontFamily: 'var(--dl-serif)' } }, selPerson.name),
                  h('div', { style: { marginTop: 3 } }, h('span', { className: 'dl-pill', style: { '--pc': relOf(selPerson).color } }, relOf(selPerson).label))
                )
              ),
              selPerson.note ? h('div', { className: 'dl-mini', style: { marginBottom: 10 } }, selPerson.note) : null,
              h('div', { className: 'dl-kv', style: { marginBottom: 12 } },
                h('div', null, h('b', null, String(selPerson.mentions || 0)), h('span', null, '提及次数')),
                h('div', null, h('b', null, String(selPerson.noteCount || 0)), h('span', null, '覆盖篇数'))
              ),
              (selPerson.evidence || []).slice(0, 2).map(function (ev, i) { return h(QuoteItem, { key: i, q: ev }) }),
              h('button', { type: 'button', className: 'dl-btn', style: { width: '100%', marginTop: 12 }, onClick: function () { props.onOpenDrawer && props.onOpenDrawer(selPerson) } }, '在人物详情中查看 ', h(Icon, { name: 'arrow', size: 13 })),
              h('button', { type: 'button', className: 'dl-btn', style: { width: '100%', marginTop: 6 }, onClick: function () { setSel(null); if (props.onSelect) props.onSelect(null) } }, '取消选中')
            ) : h('div', { className: 'dl-gside-b' },
              h('div', { style: { fontSize: 14, fontWeight: 650, fontFamily: 'var(--dl-serif)', marginBottom: 6 } }, '关系图谱'),
              h('div', { className: 'dl-mini', style: { marginBottom: 14 } }, '中心是你，外圈是 15 位人物；连线颜色表示关系类型，虚线是人物之间的关系。点击节点查看此人的原文证据与事件，拖拽可以整理布局。'),
              h('div', { className: 'dl-sec-t' }, '图例'),
              relationChips.map(function (c) {
                return h('div', { key: c.key, style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7, fontSize: 12 } },
                  h('span', { className: 'dl-dot', style: { background: c.color } }),
                  h('span', { style: { flex: 1 } }, c.label),
                  h('span', { style: { color: 'var(--dl-faint)', fontVariantNumeric: 'tabular-nums' } }, c.count + ' 人')
                )
              }),
              h('div', { className: 'dl-sec-t', style: { marginTop: 16 } }, '边'),
              h('div', { className: 'dl-mini' }, (snap.stats.userEdges || 0) + ' 条「我 → 人物」关系，' + (snap.stats.personEdges || 0) + ' 条人物之间的关系。')
            )
          )
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* timeline tab                                                        */
    /* ------------------------------------------------------------------ */
    function TimelineTab(props) {
      var snap = props.snap
      var timeline = snap.timeline || []
      var typePair = useState('all')
      var type = typePair[0]
      var setType = typePair[1]
      var qPair = useState('')
      var q = qPair[0]
      var setQ = qPair[1]
      var orderPair = useState('desc')
      var order = orderPair[0]
      var setOrder = orderPair[1]
      var counts = {}
      timeline.forEach(function (t) { counts[t.type] = (counts[t.type] || 0) + 1 })
      var types = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a] })
      var query = q.trim().toLowerCase()
      var list = timeline.filter(function (t) {
        if (type !== 'all' && t.type !== type) return false
        if (!query) return true
        var hay = [t.summary, (t.peopleNames || []).join(' '), (t.evidence || []).map(function (e) { return e.quote + ' ' + e.noteTitle }).join(' ')].join(' ').toLowerCase()
        return hay.indexOf(query) >= 0
      }).slice().sort(function (a, b) {
        var c = a.date < b.date ? -1 : (a.date > b.date ? 1 : 0)
        return order === 'desc' ? -c : c
      })
      var groups = []
      var gmap = {}
      list.forEach(function (t) {
        var ym = String(t.date).slice(0, 7)
        if (!gmap[ym]) { gmap[ym] = { ym: ym, items: [] }; groups.push(gmap[ym]) }
        gmap[ym].items.push(t)
      })
      return h(Fragment, null,
        h('div', { className: 'dl-bar' },
          h('div', { className: 'dl-chips' },
            h('button', { type: 'button', className: 'dl-chip', 'data-on': type === 'all' ? 'true' : 'false', onClick: function () { setType('all') } }, '全部 ', h('i', null, String(timeline.length))),
            types.map(function (ty) {
              var tc = RTYPE[ty] || { label: ty, color: '#64748b' }
              return h('button', { key: ty, type: 'button', className: 'dl-chip', 'data-on': type === ty ? 'true' : 'false', onClick: function () { setType(ty) } },
                h('span', { className: 'dl-dot', style: { background: tc.color } }), tc.label, ' ', h('i', null, String(counts[ty]))
              )
            })
          ),
          h('div', { className: 'dl-search' },
            h(Icon, { name: 'search', size: 15 }),
            h('input', { type: 'search', placeholder: '搜索事件、人物或原文…', value: q, onChange: function (e) { setQ(e.target.value) } })
          ),
          h('button', { type: 'button', className: 'dl-btn', onClick: function () { setOrder(order === 'desc' ? 'asc' : 'desc') }, title: '切换时间顺序' },
            order === 'desc' ? '最新在前' : '最早在前'
          )
        ),
        list.length === 0 ? h('div', { className: 'dl-empty' }, h('b', null, '没有匹配的事件'), '换个筛选条件或清空搜索') : groups.map(function (g) {
          return h('div', { key: g.ym },
            h('div', { className: 'dl-month' }, monthLabel(g.ym), h('i', null, g.items.length + ' 条')),
            g.items.map(function (t) {
              var tc = typeOf(t)
              var dp = dayParts(t.date)
              return h('div', { key: t.id, className: 'dl-ev', style: { '--tc': tc.color } },
                h('div', { className: 'dl-ev-date' }, h('b', null, dp.day), h('span', null, dp.mon)),
                h('div', { className: 'dl-ev-main' },
                  h('div', { className: 'dl-ev-top' },
                    h('span', { className: 'dl-type', style: { '--tc': tc.color } }, tc.label),
                    t.dateConfidence && t.dateConfidence !== 'exact' ? h('span', { className: 'dl-ev-conf', title: '日期为近似值' }, '近似日期') : null,
                    (t.peopleNames || []).map(function (nm, i) {
                      var pid = t.people[i]
                      return h('button', { key: pid || i, type: 'button', className: 'dl-pchip', onClick: function () { if (props.onOpenPerson && pid) props.onOpenPerson(pid) } }, nm)
                    })
                  ),
                  h('div', { className: 'dl-ev-text' }, t.summary),
                  (t.evidence && t.evidence[0]) ? h('div', { className: 'dl-ev-quote' }, '「' + t.evidence[0].quote + '」', h('cite', null, t.evidence[0].noteTitle + (t.evidence[0].noteDate ? ' · ' + shortDate(t.evidence[0].noteDate) : ''))) : null
                )
              )
            })
          )
        })
      )
    }

    /* ------------------------------------------------------------------ */
    /* profile tab                                                         */
    /* ------------------------------------------------------------------ */
    function ProfileTab(props) {
      var snap = props.snap
      var profile = snap.profile || { sections: [] }
      return h(Fragment, null,
        h('div', { className: 'dl-banner' },
          h(Icon, { name: 'sparkle', size: 15 }),
          h('div', null,
            h('b', null, '怎么读这份画像：'),
            ' 每条结论来自日记里逐字可查的原句，标【事实】的是字面统计或原文陈述，标【推断】的需你本人判断。离线规则不调用模型，也不做任何心理诊断或打分。'
          )
        ),
        h('div', { className: 'dl-profile-grid' },
          (profile.sections || []).map(function (sec) {
            return h('section', { key: sec.no, className: 'dl-psec' },
              h('div', { className: 'dl-psec-h' },
                h('div', { className: 'dl-psec-n' }, String(sec.no).padStart(2, '0')),
                h('div', { className: 'dl-psec-t' }, sec.title)
              ),
              (sec.items || []).map(function (item, i) {
                return h('div', { key: i, className: 'dl-pitem' },
                  h('div', { className: 'dl-pitem-t' },
                    h(Tag, { tag: item.tag }),
                    h('span', null, item.text)
                  ),
                  (item.quotes || []).map(function (q, j) { return h(QuoteInline, { key: j, q: q }) })
                )
              })
            )
          })
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* review tab                                                          */
    /* ------------------------------------------------------------------ */
    function ReviewTab(props) {
      var snap = props.snap
      var questions = snap.openQuestions || []
      var reviews = snap.reviews || {}
      var filterPair = useState('all')
      var filter = filterPair[0]
      var setFilter = filterPair[1]
      var [copied, setCopied] = useState(false)
      var statusOf = function (key) { return reviews[key] && reviews[key].status ? reviews[key].status : 'open' }
      var counts = { all: questions.length, open: 0, confirmed: 0, ignored: 0 }
      questions.forEach(function (q) { counts[statusOf(q.key)]++ })
      var list = questions.filter(function (q) { return filter === 'all' || statusOf(q.key) === filter })
      var copyAll = function () {
        var text = questions.filter(function (q) { return statusOf(q.key) === 'open' }).map(function (q) {
          return (q.no + '. ' + q.question + (q.basis ? '\n   依据：' + q.basis : '') + (q.todo ? '\n   待确认：' + q.todo : ''))
        }).join('\n')
        copyText(text || '（没有待确认条目）').then(function () { setCopied(true); setTimeout(function () { setCopied(false) }, 1600) })
      }
      return h(Fragment, null,
        h('div', { className: 'dl-banner' },
          h(Icon, { name: 'help', size: 15 }),
          h('div', null,
            h('b', null, '这些是规则引擎拿不准的地方（' + counts.open + ' 条待处理）。'),
            ' 点「确认」或「忽略」只会记在你本机的 reviews.json 里，不会改动日记或配置；把问题复制出来，也可以直接发给我作为金标准回答。'
          )
        ),
        h('div', { className: 'dl-bar' },
          h('div', { className: 'dl-chips' },
            [['all', '全部'], ['open', '待处理'], ['confirmed', '已确认'], ['ignored', '已忽略']].map(function (x) {
              return h('button', { key: x[0], type: 'button', className: 'dl-chip', 'data-on': filter === x[0] ? 'true' : 'false', onClick: function () { setFilter(x[0]) } }, x[1], ' ', h('i', null, String(counts[x[0]])))
            })
          ),
          h('button', { type: 'button', className: 'dl-btn', onClick: copyAll, style: { marginLeft: 'auto' } },
            h(Icon, { name: copied ? 'check' : 'copy', size: 13 }), copied ? '已复制到剪贴板' : '复制待处理清单'
          )
        ),
        list.length === 0 ? h('div', { className: 'dl-empty' }, h('b', null, '这里空了'), filter === 'open' ? '所有问题都处理完了，可以切到「全部」回看' : '换个筛选条件看看') : h('div', { className: 'dl-qs' },
          list.map(function (q) {
            var st = statusOf(q.key)
            return h('div', { key: q.key, className: 'dl-q', 'data-st': st },
              h('div', { className: 'dl-q-h' },
                h('div', { className: 'dl-q-n' }, String(q.no).padStart(2, '0')),
                h('div', { className: 'dl-q-t' }, q.question)
              ),
              (q.basis || q.todo) ? h('div', { className: 'dl-q-b' },
                q.basis ? h('div', null, h('b', null, '依据：'), q.basis) : null,
                q.todo ? h('div', null, h('b', null, '待确认：'), q.todo) : null
              ) : null,
              (q.quotes || []).length ? h('div', { style: { marginTop: 8 } }, q.quotes.slice(0, 2).map(function (x, i) { return h(QuoteItem, { key: i, q: x }) })) : null,
              h('div', { className: 'dl-q-f' },
                h('button', { type: 'button', className: 'dl-q-act', 'data-on': st === 'confirmed' ? 'confirmed' : undefined, onClick: function () { props.onReview(q.key, st === 'confirmed' ? 'open' : 'confirmed') } }, h(Icon, { name: 'check', size: 13 }), '已确认'),
                h('button', { type: 'button', className: 'dl-q-act', 'data-on': st === 'ignored' ? 'ignored' : undefined, onClick: function () { props.onReview(q.key, st === 'ignored' ? 'open' : 'ignored') } }, h(Icon, { name: 'minus', size: 13 }), '忽略'),
                st !== 'open' ? h('span', { style: { fontSize: 11, color: 'var(--dl-faint)' } }, st === 'confirmed' ? '已记录：这条作为金标准' : '已忽略：不再提示') : null
              )
            )
          })
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* onboarding / error states                                           */
    /* ------------------------------------------------------------------ */
    function Onboarding(props) {
      var st = props.snap && props.snap.state ? props.snap.state : {}
      var dPair = useState(st.diaryDir || '')
      var diary = dPair[0]
      var setDiary = dPair[1]
      var cPair = useState(st.configPath || '')
      var cfg = cPair[0]
      var setCfg = cPair[1]
      var oPair = useState(st.outDir || '')
      var out = oPair[0]
      var setOut = oPair[1]
      var submit = function () {
        if (!diary.trim()) return
        props.onSetup({ diaryDir: diary.trim(), configPath: cfg.trim(), outDir: out.trim() })
      }
      return h('div', { className: 'dl-center' },
        h('div', { className: 'dl-onb' },
          h('h2', null, '把日记交给透镜'),
          h('p', null,
            '选择一个放日记 Markdown 的文件夹（形如 raw/*.md，可带 manifest.json 和 diary-lens.config.json）。',
            '所有数据只在本机读取；不联网、不调用模型，也不会修改你的日记原文。'
          ),
          (props.snap && props.snap.error) ? h('div', { className: 'dl-banner warn', style: { marginBottom: 12 } }, h(Icon, { name: 'info', size: 14 }), h('div', null, props.snap.error)) : null,
          h('div', { className: 'dl-field' },
            h('label', null, '日记目录'),
            h('input', { type: 'text', placeholder: '例如 C:\\\\Users\\\\you\\\\Diaries\\\\40_日记', value: diary, onChange: function (e) { setDiary(e.target.value) }, onKeyDown: function (e) { if (e.key === 'Enter') submit() } })
          ),
          h('div', { className: 'dl-field' },
            h('label', null, '人物/关系确认配置（可选）'),
            h('input', { type: 'text', placeholder: '默认：<日记目录>/diary-lens.config.json', value: cfg, onChange: function (e) { setCfg(e.target.value) } })
          ),
          h('div', { className: 'dl-field' },
            h('label', null, '输出目录（可选）'),
            h('input', { type: 'text', placeholder: '默认：<日记目录>/output-rules', value: out, onChange: function (e) { setOut(e.target.value) } })
          ),
          h('div', { className: 'dl-onb-a' },
            h('button', { type: 'button', className: 'dl-btn', disabled: props.busy, onClick: props.onCancel }, '取消'),
            h('button', { type: 'button', className: 'dl-btn primary', disabled: props.busy || !diary.trim(), onClick: submit },
              props.busy ? h(Spinner, null) : h(Icon, { name: 'sparkle', size: 14 }),
              props.busy ? '正在分析…' : '读取并分析'
            )
          )
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* overlay root                                                        */
    /* ------------------------------------------------------------------ */
    var TAB_KEYS = ['people', 'graph', 'timeline', 'profile', 'review']
    function tabFromHash() {
      try {
        var m = /diary-lens(?:\/([a-z]+))?/.exec(String((typeof location !== 'undefined' && location.hash) || ''))
        if (m && m[1] && TAB_KEYS.indexOf(m[1]) >= 0) return m[1]
      } catch (e) { /* ignore */ }
      return 'people'
    }

    function Overlay(props) {
      var ui = props.ui
      var api = props.api
      var open = useSyncExternalStore(ui.subscribe, ui.getSnapshot, ui.getSnapshot)
      var theme = useTheme()
      var sbW = useSidebarInset(open)
      var snapPair = useState(null)
      var snap = snapPair[0]
      var setSnap = snapPair[1]
      var loadingPair = useState(false)
      var loading = loadingPair[0]
      var setLoading = loadingPair[1]
      var busyPair = useState(false)
      var busy = busyPair[0]
      var setBusy = busyPair[1]
      var errPair = useState('')
      var error = errPair[0]
      var setError = errPair[1]
      var tabPair = useState(tabFromHash)
      var tab = tabPair[0]
      var setTab = tabPair[1]
      var selPair = useState(null)
      var sel = selPair[0]
      var setSel = selPair[1]
      var drawerPair = useState(null)
      var drawer = drawerPair[0]
      var setDrawer = drawerPair[1]
      var toastPair = useState('')
      var toast = toastPair[0]
      var setToast = toastPair[1]
      var setupPair = useState(false)
      var showSetup = setupPair[0]
      var setShowSetup = setupPair[1]
      var mounted = useRef(true)
      var toastTimer = useRef(null)
      useEffect(function () { mounted.current = true; return function () { mounted.current = false; if (toastTimer.current) clearTimeout(toastTimer.current) } }, [])

      var flash = function (msg) {
        setToast(msg)
        if (toastTimer.current) clearTimeout(toastTimer.current)
        toastTimer.current = setTimeout(function () { if (mounted.current) setToast('') }, 4200)
      }
      var load = useCallback(function () {
        setLoading(true)
        setError('')
        return api.get({}).then(function (r) { return unwrap(r, '读取失败') }).then(function (s) {
          if (!mounted.current) return s
          setSnap(s)
          if (s && s.error && !s.needsSetup) setError(s.error)
          return s
        }).catch(function (e) {
          if (mounted.current) setError('读取失败：' + (e && e.message ? e.message : String(e)))
        }).then(function () { if (mounted.current) setLoading(false) })
      }, [api])
      useEffect(function () {
        if (open) { setDrawer(null); setSel(null); setShowSetup(false); setTab(tabFromHash()); load() }
      }, [open, load])
      useEffect(function () {
        if (!open) return
        var onHash = function () { setTab(tabFromHash()) }
        window.addEventListener('hashchange', onHash)
        return function () { window.removeEventListener('hashchange', onHash) }
      }, [open])
      useEffect(function () {
        if (!open) return
        var onKey = function (e) {
          if (e.key !== 'Escape') return
          if (drawer) setDrawer(null)
          else if (sel) setSel(null)
          else if (showSetup) setShowSetup(false)
          else ui.close()
        }
        document.addEventListener('keydown', onKey)
        return function () { document.removeEventListener('keydown', onKey) }
      }, [open, drawer, sel, showSetup, ui])
      if (!open) return null

      var run = function (overrides) {
        if (busy) return
        setBusy(true)
        setError('')
        api.run(overrides || {}).then(function (r) { return unwrap(r, '生成失败') }).then(function (s) {
          if (!mounted.current) return
          if (s) setSnap(s)
          if (s && s.error) { setError(s.error); return }
          setShowSetup(false)
          var lr = s && s.lastRun
          flash('已重新生成' + (lr ? ' · ' + (lr.people || 0) + ' 人 / ' + (lr.timeline || 0) + ' 条事件 · ' + (lr.ms || 0) + ' ms' : ''))
        }).catch(function (e) {
          if (mounted.current) setError('生成失败：' + (e && e.message ? e.message : String(e)))
        }).then(function () { if (mounted.current) setBusy(false) })
      }
      var doSetup = function (paths) {
        if (busy) return
        setBusy(true)
        setError('')
        api.configure(paths).then(function (r) { return unwrap(r, '保存目录失败') }).then(function () { return api.run({}) }).then(function (r) { return unwrap(r, '生成失败') }).then(function (s) {
          if (!mounted.current) return
          if (s) setSnap(s)
          if (s && s.error) { setError(s.error); return }
          setShowSetup(false)
          flash('目录已保存并生成完成')
        }).catch(function (e) {
          if (mounted.current) setError('初始化失败：' + (e && e.message ? e.message : String(e)))
        }).then(function () { if (mounted.current) setBusy(false) })
      }
      var review = function (key, status) {
        api.review({ key: key, status: status }).then(function (r) { return unwrap(r, '保存标记失败') }).then(function (res) {
          if (!mounted.current || !res) return
          if (res.ok) setSnap(function (old) { return old ? Object.assign({}, old, { reviews: res.reviews }) : old })
        }).catch(function (e) { flash('保存标记失败：' + (e && e.message ? e.message : String(e))) })
      }

      var s = snap || {}
      var st = s.stats || {}
      var hasOutput = !!s.outputExists && !!s.ok
      var tabs = [
        { key: 'people', label: '人物', icon: 'users', count: st.people },
        { key: 'graph', label: '关系图谱', icon: 'graph', count: st.edges },
        { key: 'timeline', label: '时间线', icon: 'clock', count: st.timeline },
        { key: 'profile', label: '画像', icon: 'layers', count: st.profileSections },
        { key: 'review', label: '待确认', icon: 'help', count: st.openQuestions },
      ]
      var range = ''
      if (s.notesRange && s.notesRange.first) range = shortDate(s.notesRange.first) + ' → ' + shortDate(s.notesRange.last)
      var sub = hasOutput
        ? (st.notes + ' 篇日记 · ' + fmtNum(st.chars) + ' 字 · ' + range + ' · ' + (s.state ? s.state.diaryDir : ''))
        : (s.state && s.state.diaryDir ? ('日记目录：' + s.state.diaryDir) : '日记透镜 · 私人画像与关系图谱')
      var genText = s.generatedAt ? ('上次生成 ' + String(s.generatedAt).replace('T', ' ').slice(0, 16).replace(/-/g, '/')) : ''
      var verify = s.verify
      var body = null
      if (!snap && loading) {
        body = h('div', { className: 'dl-loading' }, h('div', { className: 'dl-ring' }), '正在读取日记透镜…')
      } else if (!snap) {
        body = h('div', { className: 'dl-loading' },
          error ? h('div', { className: 'dl-banner err' }, h(Icon, { name: 'info', size: 14 }), h('div', null, error)) : null,
          h('button', { type: 'button', className: 'dl-btn primary', onClick: load }, h(Icon, { name: 'refresh', size: 14 }), '重试')
        )
      } else if (showSetup || s.needsSetup || (s.error && !s.outputExists) || (!hasOutput && !loading)) {
        body = h(Onboarding, { snap: s, busy: busy, onSetup: doSetup, onCancel: function () { if (snap && snap.outputExists) setShowSetup(false); else ui.close() } })
      } else if (error) {
        body = h('div', { className: 'dl-center' },
          h('div', { className: 'dl-onb' },
            h('h2', null, '出了一点问题'),
            h('p', null, error),
            h('div', { className: 'dl-onb-a' },
              h('button', { type: 'button', className: 'dl-btn', onClick: function () { setError('') } }, '关闭提示'),
              h('button', { type: 'button', className: 'dl-btn primary', onClick: function () { setError(''); load() } }, h(Icon, { name: 'refresh', size: 14 }), '重试')
            )
          )
        )
      } else if (tab === 'people') {
        body = h(PeopleTab, { snap: s, selId: sel, onSelect: function (p) { setDrawer(p) } })
      } else if (tab === 'graph') {
        body = h(GraphTab, { snap: s, selectedId: sel, onSelect: function (id) { setSel(id) }, onOpenDrawer: function (p) { setDrawer(p) } })
      } else if (tab === 'timeline') {
        body = h(TimelineTab, { snap: s, onOpenPerson: function (pid) { var p = (s.people || []).find(function (x) { return x.id === pid }); if (p) setDrawer(p) } })
      } else if (tab === 'profile') {
        body = h(ProfileTab, { snap: s })
      } else {
        body = h(ReviewTab, { snap: s, onReview: review })
      }

      return h('div', { className: 'dl-ov', 'data-dl-theme': theme, 'data-diary-lens': '1', style: { '--dl-sb': sbW + 'px' } },
        h('header', { className: 'dl-top' },
          h('div', { className: 'dl-brand' },
            h('div', { className: 'dl-logo' }, h(Icon, { name: 'book', size: 20, strokeWidth: 1.9 })),
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'dl-title' }, 'Diary Lens', h('small', null, '日记透镜')),
              h('div', { className: 'dl-sub', title: sub }, sub)
            )
          ),
          h('div', { className: 'dl-top-r' },
            hasOutput && verify
              ? h('span', { className: 'dl-verify', 'data-bad': verify.ok ? 'false' : 'true', title: verify.ok ? '每条引文都能在原文逐字找到' : '存在需要检查的引文或结构问题' },
                h(Icon, { name: verify.ok ? 'check' : 'info', size: 13 }),
                verify.ok ? (fmtNum(verify.stats && verify.stats.quotesChecked || 0) + ' 条引文核对通过') : ('核对异常 ' + (verify.errors || []).length + ' 项')
              ) : null,
            h('button', { type: 'button', className: 'dl-btn', title: '重新运行离线抽取', onClick: function () { run({}) }, disabled: busy || !hasOutput },
              busy ? h(Spinner, null) : h(Icon, { name: 'refresh', size: 14 }), busy ? '生成中…' : '重新生成'
            ),
            h('button', { type: 'button', className: 'dl-ibtn', title: '设置目录', onClick: function () { setShowSetup(true) } }, h(Icon, { name: 'folder', size: 17 })),
            h('button', { type: 'button', className: 'dl-ibtn', title: '关闭 (Esc)', onClick: function () { ui.close() } }, h(Icon, { name: 'close', size: 18 }))
          )
        ),
        hasOutput ? h('nav', { className: 'dl-tabs' },
          tabs.map(function (tb) {
            return h('button', { key: tb.key, type: 'button', className: 'dl-tab', 'data-on': tab === tb.key ? 'true' : 'false', onClick: function () { setTab(tb.key); setSel(null); setDrawer(null) } },
              h(Icon, { name: tb.icon, size: 15 }), tb.label,
              tb.count !== undefined && tb.count !== null ? h('span', { className: 'dl-tabc' }, String(tb.count)) : null
            )
          }),
          h('div', { className: 'dl-tabs-r' }, genText + (s.duration ? ' · 耗时 ' + s.duration : ''))
        ) : null,
        h('div', { className: 'dl-main' },
          h('div', { className: 'dl-body' + (tab === 'graph' && hasOutput ? ' fill' : ''), 'data-tab': tab }, body),
          drawer ? h(PersonDrawer, { p: drawer, snap: s, onClose: function () { setDrawer(null) }, onTimeline: function () { setDrawer(null); setTab('timeline') } }) : null
        ),
        toast ? h('div', { className: 'dl-toast' }, toast) : null
      )
    }

    /* ------------------------------------------------------------------ */
    /* plugin wiring                                                       */
    /* ------------------------------------------------------------------ */
    function disposeMaybe(v) {
      try {
        if (!v) return Promise.resolve()
        if (typeof v === 'function') { var r = v(); return r && r.then ? r.catch(function () {}) : Promise.resolve() }
        if (typeof v.dispose === 'function') { var r2 = v.dispose(); return r2 && r2.then ? r2.catch(function () {}) : Promise.resolve() }
      } catch (e) { /* ignore */ }
      return Promise.resolve()
    }

    async function apply(ctx) {
      var unmountRemote = await ctx.remote.$mount(REMOTE_CONTRIBUTION)
      var store = makeUiStore()
      var ui = ctx.inject([REMOTE_SERVICE, 'slots'], function (child) {
        var api = child.remote[REMOTE_NAMESPACE]
        var off1 = child.slots.inject('sidebar.footer.action', function () {
          return child.slots.register({ name: 'sidebar.footer.action', id: 'diary-lens-entry', inject: function () { return { ui: store } } }, FooterEntry)
        })
        var off2 = child.slots.inject('shell.overlay', function () {
          return child.slots.register({ name: 'shell.overlay', id: 'diary-lens-overlay', inject: function () { return { ui: store, api: api } } }, Overlay)
        })
        return function () {
          return Promise.all([disposeMaybe(off1), disposeMaybe(off2)]).then(function () {})
        }
      })
      try {
        await ui
      } catch (e) {
        await disposeMaybe(ui)
        await disposeMaybe(unmountRemote)
        throw e
      }
      return async function () {
        await disposeMaybe(ui)
        await disposeMaybe(unmountRemote)
      }
    }

    exports.name = 'diary-lens-ui'
    exports.apply = apply
    exports.inject = ['slots', 'remote']
    return module.exports
  },
})
