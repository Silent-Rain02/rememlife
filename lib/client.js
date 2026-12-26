/**
 * dsh-rememlife — browser face for DeepSeek Harness 0.3.x.
 *
 * Hand-written ModuleLoader module (single file, no JSX, no bundler).
 * Contributes:
 *   - a sidebar footer entry "RememLife"
 *   - a full-area overlay dashboard mounted in `shell.overlay`
 *
 * Tabs: 人物卡片 / 关系图谱 / 时间线 / 画像 / 待确认.
 * Data comes from the host typert remote `rememlife` (see lib/index.js, lib/ui-data.js).
 */
window.__ModuleLoader__.load({
  id: 'dsh-rememlife',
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
    var REMOTE_PACKAGE = 'dsh-rememlife'
    var REMOTE_NAMESPACE = 'rememlife'
    var REMOTE_SERVICE = 'remote.' + REMOTE_NAMESPACE

    var strictCodec = function (label, parse) {
      return { mode: 'strict', typeSymbol: REMOTE_PACKAGE + '#' + label, create: function () { return { parse: parse } } }
    }
    var RESULT_CODEC = strictCodec('JsonResult', function (v) { return v })
    var REQUEST_CODEC = strictCodec('RememLifeRequest', function (v) { return v === undefined || v === null ? {} : v })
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
        descriptor('demoPreview'),
        descriptor('run'),
        descriptor('configure'),
        descriptor('review'),
        descriptor('edit'),
        descriptor('timelineEdit'),
        descriptor('personaGenerate'),
        descriptor('personaSave'),
        descriptor('recallNext'),
        descriptor('recallSave'),
        descriptor('chatImport'),
        descriptor('sourceArchive'),
      ]),
    })

    // typert direct invocations resolve to an envelope `{ ok, value, error }`.
    // Unwrap it, but stay tolerant if a future host hands back the raw value.
    function unwrap(res, fallback) {
      if (res && typeof res === 'object' && !Object.prototype.hasOwnProperty.call(res, 'stats') && !Object.prototype.hasOwnProperty.call(res, 'reviews')) {
        if (res.ok === false) {
          var msg = (res.error && (res.error.message || res.error.code)) || res.message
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
      chat: function () { return [h('path', { key: 1, d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }), h('path', { key: 2, d: 'M8 9h8M8 13h5' })] },
      copy: function () { return [h('rect', { key: 1, x: 9, y: 9, width: 12, height: 12, rx: 2 }), h('path', { key: 2, d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })] },
      info: function () { return [h('circle', { key: 1, cx: 12, cy: 12, r: 10 }), h('path', { key: 2, d: 'M12 16v-4M12 8h.01' })] },
      chevron: function () { return [h('path', { key: 1, d: 'm6 9 6 6 6-6' })] },
      pen: function () { return [h('path', { key: 1, d: 'M12 20h9' }), h('path', { key: 2, d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' })] },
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
    var CSS_ID = 'dsh-rememlife/client'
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
.dl-gside-b{overflow:auto;padding:14px 15px 18px;min-height:0;flex:1}
.dl-gdet-h{display:flex;align-items:flex-start;gap:11px;margin-bottom:10px}
.dl-gsec{margin-top:13px;padding-top:12px;border-top:1px solid var(--dl-bd)}
.dl-gsec-t{font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--dl-faint);margin-bottom:7px}
.dl-gev{display:flex;gap:8px;font-size:12.5px;line-height:1.55;color:var(--dl-ink);padding:4px 0}
.dl-gev-y{flex:none;color:var(--dl-faint);font-size:11.5px;padding-top:1px;white-space:nowrap}
.dl-gnode{cursor:grab}
.dl-gnode.dragging{cursor:grabbing}
.dl-gnode text{pointer-events:none;user-select:none}
.dl-glabel{font-size:12px;font-weight:600}
.dl-gsub{font-size:9.5px;fill:var(--dl-faint)}
.dl-ge{paint-order:stroke;stroke:var(--dl-surf);stroke-width:3px}
/* timeline v2 (major events) */
.dl-tl-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:16px}
.dl-tl-bar .dl-search{flex:1;min-width:180px;max-width:320px}
.dl-month{display:flex;align-items:center;gap:10px;margin:22px 0 10px;font-size:12px;font-weight:700;color:var(--dl-mut);letter-spacing:.03em}
.dl-month:first-child{margin-top:2px}
.dl-month i{font-style:normal;font-weight:500;color:var(--dl-faint);font-size:11px}
.dl-month:after{content:"";flex:1;height:1px;background:var(--dl-bd)}
.dl-ev{display:flex;gap:13px;padding:13px 15px 13px 16px;border-radius:16px;border:1px solid var(--dl-bd);background:var(--dl-surf);margin-bottom:9px;transition:border-color .15s,box-shadow .15s;position:relative;overflow:hidden}
.dl-ev:before{content:"";position:absolute;left:0;top:13px;bottom:13px;width:3px;border-radius:0 3px 3px 0;background:var(--tc,var(--dl-accent));opacity:.9}
.dl-ev:hover{border-color:var(--dl-bd2);box-shadow:0 7px 20px rgba(30,25,15,.06)}
.dl-ev-date{flex:none;width:46px;text-align:center;padding-top:2px}
.dl-ev-date b{display:block;font-size:18px;font-weight:700;line-height:1.14;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.dl-ev-date.range b{font-size:13px;letter-spacing:0;padding-top:4px}
.dl-ev-date.undated b{font-size:11.5px;color:var(--dl-faint);font-weight:650;padding-top:6px}
.dl-ev-date span{display:block;font-size:10px;color:var(--dl-faint);margin-top:2px}
.dl-ev-main{min-width:0;flex:1}
.dl-ev-top{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-bottom:3px}
.dl-ev-title{font-family:var(--dl-serif);font-size:15.5px;font-weight:700;color:var(--dl-ink);line-height:1.4;letter-spacing:.005em}
.dl-ev-why{font-size:12.5px;line-height:1.6;color:var(--dl-mut);margin-top:2px}
.dl-ev-people{display:flex;gap:5px;flex-wrap:wrap;margin-top:8px}
.dl-ev-mark{font-size:10px;font-weight:600;color:var(--dl-faint);border:1px solid var(--dl-bd);padding:0 5px;border-radius:5px;line-height:1.6}
.dl-ev-tools{display:flex;gap:4px;flex:none;align-self:flex-start;margin-left:4px}
.dl-ev-tool{width:28px;height:28px;border-radius:8px;border:0;background:transparent;color:var(--dl-faint);display:grid;place-items:center;cursor:pointer;transition:all .13s}
.dl-ev-tool:hover{background:var(--dl-surf2);color:var(--dl-ink)}
.dl-type{display:inline-flex;align-items:center;gap:5px;padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:650;color:var(--tc);background:color-mix(in srgb,var(--tc) 12%,transparent);white-space:nowrap}
.dl-ov[data-dl-theme=dark] .dl-type{background:color-mix(in srgb,var(--tc) 20%,transparent);color:color-mix(in srgb,var(--tc) 68%,#fff)}
.dl-pchip{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;font-size:10.5px;font-weight:600;background:var(--dl-surf2);color:var(--dl-mut);cursor:pointer;border:0;font-family:inherit}
.dl-pchip:hover{color:var(--dl-ink)}
.dl-tl-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:54px 20px;color:var(--dl-mut);text-align:center}
.dl-tl-empty b{font-family:var(--dl-serif);font-size:15px;color:var(--dl-ink)}
/* timeline editor modal */
.dl-modal-mask{position:fixed;top:0;right:0;bottom:0;left:var(--dl-sb,0px);z-index:60;background:rgba(15,14,12,.42);backdrop-filter:blur(3px);display:grid;place-items:center;padding:22px;animation:dl-in .16s ease}
.dl-modal{width:min(540px,100%);max-height:86vh;overflow:auto;background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:18px;box-shadow:var(--dl-shadow);padding:20px 20px 16px}
.dl-modal-h{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.dl-modal-t{font-family:var(--dl-serif);font-size:17px;font-weight:700;color:var(--dl-ink);flex:1}
.dl-modal .dl-f textarea{min-height:58px}
.dl-pick{display:flex;flex-wrap:wrap;gap:6px}
.dl-pick .dl-pchip{padding:4px 10px;font-size:11.5px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-mut);transition:all .12s}
.dl-pick .dl-pchip:hover{color:var(--dl-ink);border-color:var(--dl-bd2)}
.dl-pick .dl-pchip[data-on=true]{color:#fff;background:var(--pc,var(--dl-accent));border-color:transparent}
.dl-check{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dl-mut);cursor:pointer}
.dl-check input{accent-color:var(--dl-accent)}
.dl-btn.danger{color:var(--dl-err);border-color:color-mix(in srgb,var(--dl-err) 30%,transparent)}
.dl-btn.danger:hover{background:color-mix(in srgb,var(--dl-err) 8%,transparent);border-color:var(--dl-err)}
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
/* person card v2 + editor */
.dl-card-edit{margin-left:auto;width:28px;height:28px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--dl-faint);display:grid;place-items:center;cursor:pointer;flex:none;transition:all .13s}
.dl-card-edit:hover{background:var(--dl-surf2);color:var(--dl-ink);border-color:var(--dl-bd)}
.dl-name-t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dl-tagline{font-size:12px;color:var(--dl-mut);margin-top:3px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dl-tagline.ph,.dl-imp.ph,.dl-dsec-b.ph{color:var(--dl-faint);font-weight:400}
.dl-imp{font-size:12.5px;color:var(--dl-ink);line-height:1.62;margin-top:10px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap}
.dl-tags{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
.dl-mtag{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;color:var(--dl-ink);background:var(--dl-surf2);border:1px solid var(--dl-bd)}
.dl-facts{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:10px}
.dl-fact{display:inline-flex;align-items:baseline;gap:5px;font-size:11.5px;color:var(--dl-mut);max-width:100%}
.dl-fact i{font-style:normal;font-size:10px;color:var(--dl-faint);flex:none}
.dl-fact.ev{color:var(--dl-ink)}
.dl-drawer-h-r{display:flex;align-items:center;gap:6px;margin-left:auto;flex:none}
.dl-dsec{margin-top:20px}
.dl-dsec-t{font-size:11px;font-weight:700;letter-spacing:.06em;color:var(--dl-faint);margin-bottom:8px}
.dl-dsec-b{font-size:13px;line-height:1.68;color:var(--dl-ink);white-space:pre-wrap}
.dl-dsec-b.ph{font-size:12.5px}
.dl-basics{display:flex;flex-wrap:wrap;gap:7px}
.dl-basic{display:inline-flex;align-items:baseline;gap:6px;padding:5px 10px;border-radius:9px;background:var(--dl-surf2);font-size:12.5px;color:var(--dl-ink)}
.dl-basic i{font-style:normal;font-size:10.5px;color:var(--dl-faint)}
.dl-events{display:flex;flex-direction:column;gap:8px}
.dl-event{padding:10px 12px;border-radius:10px;background:var(--dl-surf2);border-left:2px solid var(--dl-accent)}
.dl-event-h{display:flex;align-items:baseline;gap:8px;font-size:13px;font-weight:600;color:var(--dl-ink)}
.dl-event-p{font-size:10.5px;font-weight:600;color:var(--dl-faint);font-variant-numeric:tabular-nums;flex:none}
.dl-event-d{font-size:12px;color:var(--dl-mut);line-height:1.6;margin-top:3px;white-space:pre-wrap}
.dl-add{display:inline-flex;align-items:center;gap:5px;margin-top:8px;padding:0;border:0;background:transparent;color:var(--dl-accent);font-size:12px;font-weight:600;cursor:pointer;font-family:inherit}
.dl-add:hover{text-decoration:underline}
.dl-alt{margin-top:16px}
.dl-alt summary{cursor:pointer;font-size:11.5px;color:var(--dl-faint);list-style:none;display:inline-flex;align-items:center;gap:5px}
.dl-alt summary::-webkit-details-marker{display:none}
.dl-alt summary:hover{color:var(--dl-mut)}
.dl-alt[open] summary{margin-bottom:8px}
.dl-form{display:flex;flex-direction:column;gap:12px}
.dl-f{display:flex;flex-direction:column;gap:4px}
.dl-f>label{font-size:11px;font-weight:650;color:var(--dl-mut)}
.dl-f input,.dl-f textarea,.dl-f select{width:100%;border-radius:9px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-ink);font-size:12.5px;padding:7px 10px;outline:none;font-family:inherit;line-height:1.5}
.dl-f input{height:34px;padding:0 10px}
.dl-f textarea{resize:vertical;min-height:66px}
.dl-f input:focus,.dl-f textarea:focus,.dl-f select:focus{border-color:var(--dl-accent);box-shadow:0 0 0 3px var(--dl-ring)}
.dl-frow{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.dl-evedit{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:10px;border:1px solid var(--dl-bd);background:var(--dl-surf2)}
.dl-evedit-h{display:flex;gap:8px;align-items:center}
.dl-evedit-h input.p{width:112px;flex:none}
.dl-evedit-h input.t{flex:1;min-width:0}
.dl-evedit textarea{width:100%;min-height:44px;resize:vertical;border-radius:8px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-ink);font-size:12px;padding:6px 9px;font-family:inherit;outline:none}
.dl-x{width:28px;height:28px;border-radius:8px;border:0;background:transparent;color:var(--dl-faint);display:grid;place-items:center;cursor:pointer;flex:none}
.dl-x:hover{background:var(--dl-hover);color:var(--dl-err)}
.dl-formerr{font-size:12px;color:var(--dl-err)}
.dl-form-a{display:flex;gap:8px;justify-content:flex-end;margin-top:4px}
.dl-edit-link{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px;border-radius:8px;border:1px solid var(--dl-bd);background:var(--dl-surf);color:var(--dl-mut);font-size:11.5px;font-weight:600;cursor:pointer;font-family:inherit}
.dl-edit-link:hover{color:var(--dl-ink);border-color:var(--dl-bd2)}
@media (max-width:980px){.dl-graph-wrap{grid-template-columns:1fr;position:relative}.dl-gside{display:none;position:absolute;top:10px;right:10px;bottom:10px;width:min(300px,calc(100% - 20px));z-index:4;box-shadow:0 20px 50px rgba(0,0,0,.45)}.dl-gside[data-has-sel=true]{display:flex}}
@media (max-width:720px){.dl-top{padding:12px 16px 10px}.dl-tabs{padding:0 12px;overflow-x:auto}.dl-body{padding:14px 16px 36px}.dl-verify{display:none}.dl-search input{width:150px}}
/* personas */
.dl-per-hero{background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:18px;padding:18px 20px 16px;margin-bottom:6px;max-width:960px}
.dl-per-h{display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap}
.dl-per-t{font-family:var(--dl-serif);font-size:20px;font-weight:700;color:var(--dl-ink);flex:1;min-width:120px}
.dl-per-empty{font-size:12.5px;line-height:1.75;color:var(--dl-mut);margin:4px 0 0}
.dl-per-sec{padding:11px 0;border-top:1px solid var(--dl-bd)}
.dl-per-sec:first-of-type{border-top:0;padding-top:2px}
.dl-per-sec-t{font-size:13px;font-weight:700;color:var(--dl-ink);margin-bottom:4px}
.dl-per-sec-b{font-size:13px;line-height:1.85;color:var(--dl-ink);white-space:pre-wrap}
.dl-per-list{margin:0;padding:0;list-style:none;display:grid;gap:8px}
.dl-per-list li{font-size:12.5px;line-height:1.72;color:var(--dl-ink);padding-left:14px;position:relative}
.dl-per-list li:before{content:'';position:absolute;left:2px;top:9px;width:5px;height:5px;border-radius:50%;background:var(--dl-accent)}
.dl-per-dec{padding:8px 12px;border-radius:10px;background:var(--dl-surf2);margin-top:6px}
.dl-per-dec b{display:block;font-size:12.5px;font-weight:650;margin-bottom:2px;color:var(--dl-ink)}
.dl-per-dec span{font-size:12px;line-height:1.68;color:var(--dl-mut)}
.dl-src{display:inline-flex;align-items:center;gap:4px;height:20px;padding:0 8px;border-radius:999px;background:var(--dl-surf2);color:var(--dl-mut);font-size:10.5px;font-weight:600;vertical-align:middle;white-space:nowrap}
.dl-src.model{background:var(--dl-accent-soft);color:var(--dl-accent)}
.dl-peredit-sec{padding:10px;border-radius:10px;border:1px solid var(--dl-bd);background:var(--dl-surf2);margin-bottom:8px;display:flex;flex-direction:column;gap:6px}
.dl-peredit-sec input,.dl-peredit-sec textarea,.dl-peredit-f{width:100%;border-radius:8px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-ink);font-size:12.5px;padding:7px 9px;font-family:inherit;outline:none}
.dl-peredit-sec textarea,.dl-peredit-f{min-height:64px;line-height:1.65;resize:vertical;box-sizing:border-box}
.dl-peredit-sec input:focus,.dl-peredit-sec textarea:focus,.dl-peredit-f:focus{border-color:var(--dl-accent);box-shadow:0 0 0 3px var(--dl-ring)}
.dl-peredit-sec-h{display:flex;gap:6px;align-items:center}
.dl-peredit-sec-h input{flex:1;min-width:0}
.dl-peredit-l{font-size:11.5px;font-weight:650;color:var(--dl-mut);margin:10px 0 4px}
.dl-details-d{margin-top:18px}
.dl-details-d>summary{cursor:pointer;font-size:12.5px;font-weight:650;color:var(--dl-mut);padding:6px 0;list-style:none;display:flex;align-items:center;gap:6px}
.dl-details-d>summary::-webkit-details-marker{display:none}
.dl-details-d>summary:hover{color:var(--dl-ink)}
.dl-details-d[open]>summary{margin-bottom:12px}
.dl-dsec-per .dl-dsec-b{font-size:12.5px}
.dl-dsec-per-act{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center}
.dl-per-editarea{width:100%;min-height:104px;margin-top:6px;resize:vertical;border-radius:9px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-ink);font-size:12.5px;line-height:1.7;padding:8px 10px;font-family:inherit;outline:none;box-sizing:border-box}
.dl-per-editarea.small{min-height:58px}
.dl-pprev{margin-top:9px;padding:8px 10px;border-radius:10px;background:var(--dl-accent-soft)}
.dl-pprev-t{display:flex;align-items:center;gap:5px;font-size:10.5px;font-weight:700;color:var(--dl-accent);margin-bottom:3px;letter-spacing:.02em}
.dl-pprev-b{font-size:12px;line-height:1.62;color:var(--dl-ink);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.dl-wiz{width:min(520px,100%)}
.dl-wiz-step{font-size:11px;font-weight:650;color:var(--dl-faint);letter-spacing:.04em;margin-bottom:6px}
.dl-wiz-q{font-family:var(--dl-serif);font-size:18px;font-weight:700;line-height:1.45;color:var(--dl-ink);margin-bottom:14px}
.dl-wiz-opts{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
.dl-wiz-opt{height:32px;padding:0 13px;border-radius:999px;border:1px solid var(--dl-bd);background:var(--dl-surf);color:var(--dl-ink);font-size:12.5px;cursor:pointer;font-family:inherit;transition:all .12s}
.dl-wiz-opt:hover{border-color:var(--dl-bd2)}
.dl-wiz-opt[data-on=true]{background:var(--dl-ink);color:var(--dl-bg);border-color:var(--dl-ink)}
.dl-wiz textarea{width:100%;min-height:58px;border-radius:10px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-ink);font-size:12.5px;line-height:1.6;padding:8px 10px;font-family:inherit;outline:none;resize:vertical;box-sizing:border-box}
.dl-wiz textarea:focus{border-color:var(--dl-accent);box-shadow:0 0 0 3px var(--dl-ring)}
.dl-wiz-f{display:flex;align-items:center;gap:8px;margin-top:14px}
.dl-wiz-f .sp{flex:1}
.dl-linkbtn{background:none;border:0;padding:0;color:var(--dl-mut);font-size:12px;cursor:pointer;font-family:inherit;text-decoration:underline;text-underline-offset:3px}
.dl-linkbtn:hover{color:var(--dl-ink)}
.dl-linkbtn:disabled{opacity:.5;cursor:default}
.dl-wiz-conf{font-size:13px;line-height:1.75;color:var(--dl-ink);padding:6px 0 4px}
.dl-wiz-err{font-size:12px;color:var(--dl-err);margin-top:10px;line-height:1.5}
.dl-wiz.wide{width:min(640px,100%)}
.dl-topics{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:14px;margin-bottom:6px}
.dl-topic{display:flex;flex-direction:column;gap:4px;text-align:left;padding:12px 14px;border-radius:12px;border:1px solid var(--dl-bd);background:var(--dl-surf);cursor:pointer;font-family:inherit;transition:border-color .12s,transform .12s}
.dl-topic:hover{border-color:var(--dl-accent);transform:translateY(-1px)}
.dl-topic-t{font-family:var(--dl-serif);font-size:15px;font-weight:700;color:var(--dl-ink)}
.dl-topic-h{font-size:12px;line-height:1.6;color:var(--dl-mut)}
.dl-wizdots{display:flex;gap:5px;margin-bottom:10px}
.dl-wizdot{width:20px;height:3px;border-radius:2px;background:var(--dl-bd)}
.dl-wizdot[data-on=true]{background:var(--dl-accent)}
.dl-finish{font-size:13px;line-height:1.75;color:var(--dl-ink)}
.dl-finish input{width:100%;margin-top:10px;border-radius:9px;border:1px solid var(--dl-bd);background:var(--dl-bg);color:var(--dl-ink);padding:8px 10px;font-family:inherit;font-size:13px;box-sizing:border-box;outline:none}
.dl-finish input:focus{border-color:var(--dl-accent);box-shadow:0 0 0 3px var(--dl-ring)}
.dl-file{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--dl-mut);min-height:28px}
.dl-file input[type=file]{font-size:12px;color:var(--dl-mut);max-width:100%}
.dl-mem-bar{display:flex;align-items:center;gap:8px;margin-bottom:12px;flex-wrap:wrap}
.dl-mem-card{background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:14px;padding:14px 16px;margin-bottom:10px;max-width:960px}
.dl-mem-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}
.dl-mem-k{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;background:var(--dl-accent-soft);color:var(--dl-accent);font-size:10.5px;font-weight:700;letter-spacing:.03em;flex:none}
.dl-mem-k.chat{background:var(--dl-surf2);color:var(--dl-mut)}
.dl-mem-d{font-size:11.5px;color:var(--dl-faint);font-variant-numeric:tabular-nums;flex:none}
.dl-mem-t{font-family:var(--dl-serif);font-size:15.5px;font-weight:700;color:var(--dl-ink);flex:1;min-width:100px}
.dl-mem-act{display:flex;gap:10px;align-items:center;flex:none}
.dl-mem-person{display:inline-flex;align-items:center;height:20px;padding:0 8px;border-radius:999px;border:1px solid var(--dl-bd);background:none;color:var(--dl-mut);font-size:11px;cursor:pointer;font-family:inherit}
.dl-mem-person:hover{color:var(--dl-ink);border-color:var(--dl-bd2)}
.dl-mem-turns{display:grid;gap:8px}
.dl-mem-turn{border-left:2px solid var(--dl-accent);padding:1px 0 1px 10px}
.dl-mem-q{font-size:12px;color:var(--dl-mut);line-height:1.6}
.dl-mem-a{font-size:13px;color:var(--dl-ink);line-height:1.7;white-space:pre-wrap}
.dl-mem-line{font-size:12.5px;line-height:1.75;color:var(--dl-ink);display:flex;gap:8px}
.dl-mem-line .tm{flex:none;color:var(--dl-faint);font-size:11px;padding-top:2px;min-width:78px;font-variant-numeric:tabular-nums}
.dl-mem-line .sp{flex:none;color:var(--dl-mut);font-weight:650;max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dl-mem-more{margin-top:8px;background:none;border:0;padding:0;color:var(--dl-accent);font-size:12px;cursor:pointer;font-family:inherit}
.dl-mem-empty{border:1px dashed var(--dl-bd2);border-radius:16px;padding:30px 22px;text-align:center;max-width:760px;margin:22px auto}
.dl-mem-empty h3{font-family:var(--dl-serif);font-size:19px;margin:8px 0 6px;color:var(--dl-ink)}
.dl-mem-empty p{font-size:13px;line-height:1.8;color:var(--dl-mut);margin:0 auto 16px;max-width:520px}
.dl-mem-prev{font-size:12px;color:var(--dl-mut);line-height:1.6;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.dl-drawer-mem{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.dl-drawer-mem li{font-size:12.5px;line-height:1.6;color:var(--dl-ink)}
.dl-drawer-mem .d{color:var(--dl-faint);font-size:11px;margin-right:6px;font-variant-numeric:tabular-nums}
@media (max-width:720px){.dl-topics{grid-template-columns:1fr}}
/* Archive typography follows the host theme; the actual panel width matters more than the screen. */
.dl-ov{container-type:inline-size}.dl-tabs{overflow-x:auto;scrollbar-width:thin}.dl-tab{flex:none;white-space:nowrap}.dl-front{max-width:1040px;margin:0 auto;padding:8px 0}.dl-front-title{font:700 clamp(27px,4vw,45px)/1.18 var(--dl-serif);letter-spacing:-.045em;margin:9px 0 8px}.dl-kicker{color:var(--dl-accent);font-size:11px;font-weight:700;letter-spacing:.12em}.dl-sub{margin:0;color:var(--dl-mut);font-size:14px;line-height:1.65}.dl-front-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(250px,1fr);gap:16px;align-items:start;margin-top:22px}.dl-leaf,.dl-ways{background:var(--dl-surf);border:1px solid var(--dl-bd2);border-radius:15px;padding:22px;min-width:0}.dl-leaf{position:relative;box-shadow:inset 4px 0 0 var(--dl-accent),0 7px 16px color-mix(in srgb,var(--dl-ink) 4%,transparent)}.dl-leaf-meta,.dl-front-foot{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.dl-leaf-meta{font-size:12px;color:var(--dl-mut)}.dl-leaf-meta strong{color:var(--dl-ink)}.dl-leaf h2{font:700 clamp(22px,2.6vw,32px)/1.35 var(--dl-serif);margin:19px 0 10px;overflow-wrap:anywhere}.dl-leaf p{line-height:1.8;color:var(--dl-mut);overflow-wrap:anywhere}.dl-front-foot{margin-top:17px}.dl-ways h2{font-size:14px;margin:0 0 8px}.dl-way{display:flex;width:100%;align-items:center;gap:11px;text-align:left;background:transparent;color:var(--dl-ink);border:0;border-top:1px solid var(--dl-bd);padding:12px 0;cursor:pointer;font:inherit}.dl-way:hover b{color:var(--dl-accent)}.dl-way svg:first-child{color:var(--dl-accent)}.dl-way span{flex:1;min-width:0}.dl-way small{display:block;color:var(--dl-mut);margin-top:2px}.dl-way svg{flex:none}.dl-revisit{margin:16px 0 0;padding:14px 18px;border:1px dashed var(--dl-bd2);border-radius:12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}.dl-revisit span{flex:1;min-width:180px}.dl-revisit strong{display:block}.dl-revisit small{color:var(--dl-mut)}.dl-proof{margin:14px 0 4px}.dl-proof summary,.dl-more-paths summary{cursor:pointer;color:var(--dl-accent);font-size:12px;font-weight:600}.dl-proof[open] summary{margin-bottom:8px}.dl-more-paths{margin:12px 0}.dl-more-paths[open] summary{margin-bottom:10px}.dl-introtext{max-width:48em;margin-bottom:15px}.dl-onb h2{font-family:var(--dl-serif)}.dl-onb .dl-kicker{margin-bottom:5px}.dl-consent{display:block;border:1px solid var(--dl-bd);padding:9px 12px;border-radius:9px;font-size:12px;color:var(--dl-mut);margin:12px 0}.dl-consent input{margin-right:7px;accent-color:var(--dl-accent)}.dl-consent small{display:block;margin-top:4px}.dl-mem-card[data-new=true]{box-shadow:inset 3px 0 0 var(--dl-accent)}.dl-ov :focus-visible{outline:2px solid var(--dl-accent);outline-offset:3px}.dl-sample{margin:12px 0 18px;padding:14px 16px;border:1px solid var(--dl-bd);border-left:3px solid var(--dl-accent);border-radius:10px;background:var(--dl-surf2)}.dl-sample h3{margin:7px 0 3px;font:700 21px/1.3 var(--dl-serif)}.dl-sample small{color:var(--dl-mut)}.dl-sample p{margin:6px 0}
@container (max-width:720px){.dl-front-grid{grid-template-columns:1fr}.dl-front-grid,.dl-revisit{margin-top:12px}.dl-top{padding:10px 13px}.dl-title small{display:none}.dl-tabs{padding:0 10px}.dl-tab{padding:0 10px}.dl-top-r{gap:4px}.dl-leaf,.dl-ways{padding:16px}.dl-body{padding:12px 14px 24px}.dl-center{padding:8px}.dl-grid{grid-template-columns:repeat(auto-fill,minmax(min(255px,100%),1fr))}}
@container(max-width:440px){.dl-brand .dl-logo{display:none}.dl-top{gap:6px;flex-wrap:wrap}.dl-top-r .dl-btn{padding:0 7px}.dl-onb{padding:18px}.dl-front-title{font-size:28px}.dl-verify{display:none}}
@media(prefers-reduced-motion:reduce){.dl-ov,.dl-ov *,.dl-ov *:before,.dl-ov *:after{animation-duration:.01ms!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}

`
    if (typeof document !== 'undefined' && document.querySelector('style[data-plugin-css="' + CSS_ID + '"]') === null) {
      var styleEl = document.createElement('style')
      styleEl.dataset.plugin = 'dsh-rememlife'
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
      move: { label: '迁徙', color: '#0284c7' },
      milestone: { label: '里程碑', color: '#c2410c' },
      conflict: { label: '冲突', color: '#e11d48' },
      decision: { label: '决定', color: '#4f46e5' },
      relationship: { label: '关系变化', color: '#c026d3' },
      other: { label: '其他', color: '#64748b' },
      event: { label: '事件', color: '#64748b' },
      emotion: { label: '情绪', color: '#d97706' },
      reflection: { label: '反思', color: '#7c3aed' },
      routine: { label: '日常', color: '#0d9488' },
      goal: { label: '目标', color: '#0891b2' },
    }
    var TYPE_ORDER = ['move', 'milestone', 'conflict', 'decision', 'relationship', 'other']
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
      try { if (typeof location !== 'undefined' && /rememlife/.test(String(location.hash || ''))) open = true } catch (e) { /* ignore */ }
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
        cite ? h('cite', null, h(Icon, { name: 'book', size: 12 }), cite, q.file && q.noteTitle ? ' · '+q.file : '') : null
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
        type: 'button', className: 'dl-entry' + (open ? ' on' : ''), title: 'RememLife · Reconstruct Your Life',
        'aria-pressed': open, 'data-rememlife-entry': '1', onClick: function () { ui.toggle() },
      },
        h(Icon, { name: 'book', size: 18 }),
        props.wide ? h('span', { className: 'dl-entry-t' }, 'RememLife') : null
      )
    }

    /* ------------------------------------------------------------------ */
    /* person card + drawer                                                */
    /* ------------------------------------------------------------------ */
    var REL_ORDER = ['partner', 'family', 'friend', 'colleague', 'other']

    function splitList(s) {
      return String(s || '').split(/[,，、\n]/).map(function (x) { return x.trim() }).filter(Boolean)
    }

    function formOf(p) {
      var basics = {}
      ;(p.basics || []).forEach(function (b) { basics[b.key] = b.value || '' })
      return {
        name: p.name || '',
        relation: p.relation || 'other',
        aliases: (p.aliases || []).filter(function (a) { return a && a !== p.name }).join('、'),
        tagline: p.tagline || '',
        tags: (p.tags || []).join('、'),
        impression: p.impression || '',
        relationNote: p.relationNote || '',
        basics: basics,
        events: (p.events || []).map(function (e) { return { id: e.id, period: e.period || '', title: e.title || '', detail: e.detail || '' } }),
      }
    }

    /* ---- person card: only what a person would want to remember ------- */
    function PersonCard(props) {
      var p = props.p
      var rel = relOf(p)
      var color = rel.color
      var tags = (p.tags || []).slice(0, 4)
      var basics = (p.basics || []).filter(function (b) { return b.value })
      var events = (p.events || []).slice(0, 2)
      var per = props.persona
      return h('div', {
        className: 'dl-card', role: 'button', tabIndex: 0, style: { '--pc': color }, 'data-sel': props.selected ? 'true' : undefined,
        onClick: function () { props.onClick(p) },
        onKeyDown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); props.onClick(p) } },
      },
        h('div', { className: 'dl-card-head' },
          h('div', { className: 'dl-av' }, initialOf(p.name)),
          h('div', { className: 'dl-card-id' },
            h('div', { className: 'dl-name' },
              h('span', { className: 'dl-name-t' }, p.name),
              h('span', { className: 'dl-pill' }, rel.label)
            ),
            h('div', { className: 'dl-tagline' + (p.tagline ? '' : ' ph') }, p.tagline || '写一句：TA 是谁？')
          ),
          h('button', { type: 'button', className: 'dl-card-edit', title: '编辑这张卡片', onClick: function (e) { e.stopPropagation(); props.onEdit(p) } }, h(Icon, { name: 'pen', size: 14 }))
        ),
        p.impression ? h('div', { className: 'dl-imp' }, p.impression) : null,
        per && per.body ? h('div', { className: 'dl-pprev' },
          h('div', { className: 'dl-pprev-t' }, h(Icon, { name: 'sparkle', size: 11 }), 'TA 的画像'),
          h('div', { className: 'dl-pprev-b' }, per.body)
        ) : null,
        tags.length ? h('div', { className: 'dl-tags' }, tags.map(function (t, i) { return h('span', { key: i, className: 'dl-mtag' }, t) })) : null,
        (basics.length || events.length) ? h('div', { className: 'dl-facts' },
          basics.slice(0, 3).map(function (b) { return h('span', { key: b.key, className: 'dl-fact' }, h('i', null, b.label), b.value) }),
          events.map(function (ev) { return h('span', { key: 'ev-' + ev.id, className: 'dl-fact ev' }, ev.period ? h('i', null, ev.period) : null, ev.title || ev.detail) })
        ) : null,
        h('div', { className: 'dl-card-foot' },
          h('span', null, p.createdByUser ? '你新建的人物' : (p.edited ? '你改写过' : '')),
          h('b', null, '打开 ', h(Icon, { name: 'arrow', size: 12 }))
        )
      )
    }

    function PersonBasics(props) {
      var list = (props.basics || []).filter(function (b) { return b.value })
      if (!list.length) return null
      return h('div', { className: 'dl-basics' }, list.map(function (b) {
        return h('span', { key: b.key, className: 'dl-basic' }, h('i', null, b.label), b.value)
      }))
    }

    function PersonEventsList(props) {
      var list = props.events || []
      if (!list.length) return null
      return h('div', { className: 'dl-events' }, list.map(function (ev) {
        return h('div', { key: ev.id, className: 'dl-event' },
          h('div', { className: 'dl-event-h' },
            ev.period ? h('span', { className: 'dl-event-p' }, ev.period) : null,
            h('span', null, ev.title || ev.detail)
          ),
          ev.detail && ev.detail !== ev.title ? h('div', { className: 'dl-event-d' }, ev.detail) : null
        )
      }))
    }

    function PersonDrawer(props) {
      var p = props.p
      var color = relOf(p).color
      var editingPair = useState(!!props.startEdit)
      var editing = editingPair[0]
      var setEditing = editingPair[1]
      var formPair = useState(function () { return formOf(p) })
      var form = formPair[0]
      var setForm = formPair[1]
      var busyPair = useState(false)
      var busy = busyPair[0]
      var setBusy = busyPair[1]
      var errPair = useState('')
      var err = errPair[0]
      var setErr = errPair[1]
      var alive = useRef(true)
      useEffect(function () { alive.current = true; return function () { alive.current = false } }, [])
      var patch = function (k, v) { setForm(function (old) { var n = Object.assign({}, old); n[k] = v; return n }) }
      var patchBasic = function (k, v) { setForm(function (old) { var n = Object.assign({}, old); n.basics = Object.assign({}, old.basics || {}); n.basics[k] = v; return n }) }
      var setEvent = function (i, k, v) { setForm(function (old) { return Object.assign({}, old, { events: old.events.map(function (e, j) { if (j !== i) return e; var n = Object.assign({}, e); n[k] = v; return n }) }) }) }
      var addEvent = function () { setForm(function (old) { return Object.assign({}, old, { events: old.events.concat([{ id: 'u' + Date.now().toString(36), period: '', title: '', detail: '' }]) }) }) }
      var delEvent = function (i) { setForm(function (old) { return Object.assign({}, old, { events: old.events.filter(function (_, j) { return j !== i }) }) }) }
      var startEdit = function () { setForm(formOf(p)); setErr(''); setEditing(true) }
      var cancelEdit = function () { setEditing(false); setErr(''); setForm(formOf(p)) }
      var submit = function () {
        if (busy) return
        setBusy(true)
        setErr('')
        var data = {
          name: form.name,
          relation: form.relation,
          aliases: splitList(form.aliases),
          tagline: form.tagline,
          tags: splitList(form.tags),
          impression: form.impression,
          relationNote: form.relationNote,
          basics: form.basics,
          events: form.events.filter(function (e) { return (e.title || '').trim() || (e.detail || '').trim() || (e.period || '').trim() }),
        }
        Promise.resolve(props.onSave(p.id, data)).then(function () {
          if (!alive.current) return
          setBusy(false)
          setEditing(false)
        }).catch(function (e) {
          if (!alive.current) return
          setBusy(false)
          setErr(e && e.message ? e.message : '保存失败')
        })
      }
      var persona = props.persona || null
      var perEditPair = useState(false)
      var perEdit = perEditPair[0]
      var setPerEdit = perEditPair[1]
      var pformPair = useState({ body: '', howToGetAlong: '' })
      var pform = pformPair[0]
      var setPform = pformPair[1]
      var psavingPair = useState(false)
      var psaving = psavingPair[0]
      var setPsaving = psavingPair[1]
      var perrPair = useState('')
      var perr = perrPair[0]
      var setPerr = perrPair[1]
      var startPerEdit = function () {
        var cur = props.persona || { body: '', howToGetAlong: '' }
        setPform({ body: cur.body || '', howToGetAlong: cur.howToGetAlong || '' })
        setPerr('')
        setPerEdit(true)
      }
      var savePerEdit = function () {
        if (psaving) return
        setPsaving(true)
        setPerr('')
        Promise.resolve(props.onSavePersona({ target: 'person', id: p.id, patch: { body: pform.body, howToGetAlong: pform.howToGetAlong } })).then(function () {
          setPsaving(false)
          setPerEdit(false)
        }).catch(function (e) {
          setPsaving(false)
          setPerr(e && e.message ? e.message : '保存失败')
        })
      }
      var basicsList = (p.basics || []).filter(function (b) { return b.value })
      var tags = p.tags || []
      var events = p.events || []
      var memories = props.sources || []
      var evidence = p.evidence || []
      var aliases = (p.aliases || []).filter(function (a) { return a && a !== p.name })
      var field = function (label, key, placeholder) {
        return h('div', { className: 'dl-f' },
          h('label', null, label),
          h('input', { value: form.basics[key] || '', placeholder: placeholder || '', onChange: function (e) { patchBasic(key, e.target.value) } })
        )
      }
      var view = h(Fragment, null,
        h('div', { className: 'dl-tagline' + (p.tagline ? '' : ' ph'), style: { fontSize: 13.5, marginTop: 0, marginBottom: 2 } }, p.tagline || '写一句：TA 是谁？'),
        tags.length ? h('div', { className: 'dl-tags' }, tags.map(function (t, i) { return h('span', { key: i, className: 'dl-mtag' }, t) })) : null,
        h('div', { className: 'dl-dsec' },
          h('div', { className: 'dl-dsec-t' }, '我对 TA 的印象'),
          p.impression ? h('div', { className: 'dl-dsec-b' }, p.impression) : h('div', { className: 'dl-dsec-b ph' }, '还没有写。说说 TA 是什么样的人、你怎么看 TA。')
        ),
        h('div', { className: 'dl-dsec' },
          h('div', { className: 'dl-dsec-t' }, '基本信息'),
          basicsList.length ? h(PersonBasics, { basics: basicsList }) : h('div', { className: 'dl-dsec-b ph' }, '年龄、学校、城市、怎么认识的——点右上角「编辑」补上。')
        ),
        h('div', { className: 'dl-dsec' },
          h('div', { className: 'dl-dsec-t' }, '我们之间'),
          p.relationNote ? h('div', { className: 'dl-dsec-b' }, p.relationNote) : h('div', { className: 'dl-dsec-b ph' }, '写写你们怎么相处、你希望记住的边界或习惯。')
        ),
        h('div', { className: 'dl-dsec dl-dsec-per' },
          h('div', { className: 'dl-dsec-t', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }, 'TA 的画像',
            persona && !perEdit ? h(PersonaSource, { p: persona }) : null,
            persona && persona.edited && !perEdit ? h('span', { className: 'dl-src' }, '你改过') : null),
          perEdit ? h('div', null,
              h('textarea', { className: 'dl-per-editarea', value: pform.body, placeholder: 'TA 是什么样的人、你们之间通常是什么状态…', onChange: function (e) { setPform(Object.assign({}, pform, { body: e.target.value })) } }),
              h('textarea', { className: 'dl-per-editarea small', value: pform.howToGetAlong, placeholder: '和 TA 相处时可以留意的地方（可空）', onChange: function (e) { setPform(Object.assign({}, pform, { howToGetAlong: e.target.value })) } }),
              perr ? h('div', { className: 'dl-formerr', style: { marginTop: 6 } }, perr) : null,
              h('div', { className: 'dl-dsec-per-act' },
                h('button', { type: 'button', className: 'dl-btn', disabled: psaving, onClick: function () { setPerEdit(false); setPerr('') } }, '取消'),
                h('button', { type: 'button', className: 'dl-btn primary', disabled: psaving, onClick: savePerEdit }, psaving ? '保存中…' : '保存')
              )
            )
            : (persona
              ? h(Fragment, null,
                  persona.body ? h('div', { className: 'dl-dsec-b' }, persona.body) : null,
                  persona.howToGetAlong ? h('div', { className: 'dl-dsec-b', style: { marginTop: 6 } }, h('i', { style: { fontStyle: 'normal', color: 'var(--dl-faint)', marginRight: 6 } }, '相处'), persona.howToGetAlong) : null,
                  h('div', { className: 'dl-dsec-per-act' },
                    h('button', { type: 'button', className: 'dl-edit-link', onClick: function () { props.onGeneratePersona(p) } }, h(Icon, { name: 'sparkle', size: 12 }), '重新生成'),
                    h('button', { type: 'button', className: 'dl-edit-link', onClick: startPerEdit }, h(Icon, { name: 'pen', size: 11 }), '改一改')
                  )
                )
              : h(Fragment, null,
                  h('div', { className: 'dl-dsec-b ph' }, '想更立体地记住 TA？可以让它写一段：TA 是什么样的人、和 TA 相处时什么方式更顺。会先问两三个小问题，都可以跳过。'),
                  h('div', { className: 'dl-dsec-per-act' },
                    h('button', { type: 'button', className: 'dl-edit-link', onClick: function () { props.onGeneratePersona(p) } }, h(Icon, { name: 'sparkle', size: 12 }), '生成 TA 的画像')
                  )
                ))
        ),
        h('div', { className: 'dl-dsec' },
          h('div', { className: 'dl-dsec-t' }, '一起经历的事'),
          events.length ? h(PersonEventsList, { events: events }) : h('div', { className: 'dl-dsec-b ph' }, '还没有记下你们之间具体发生过什么。')
        ),
        h('div', { className: 'dl-dsec' },
          h('div', { className: 'dl-dsec-t', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }, '关于 TA 的回忆',
            h('button', { type: 'button', className: 'dl-edit-link', onClick: function () { if (props.onRecallPerson) props.onRecallPerson(p) } }, h(Icon, { name: 'chat', size: 12 }), '补一段回忆')
          ),
          memories.length ? h('ul', { className: 'dl-drawer-mem' }, memories.map(function (m, i) {
            return h('li', { key: i },
              h('span', { className: 'd' }, shortDate(m.date)),
              String(m.title || '').replace(/^回忆 · /, ''),
              m.turns && m.turns[0] && m.turns[0].a ? h('div', { className: 'dl-mem-prev' }, m.turns[0].a) : null
            )
          })) : h('div', { className: 'dl-dsec-b ph' }, '从一件小事记起：TA 说过的一句话、一个习惯、一次见面。')
        ),
        evidence.length ? h('details', { className: 'dl-alt' },
          h('summary', null, h(Icon, { name: 'book', size: 12 }), '日记里提到 TA 的原句（' + evidence.length + '）'),
          evidence.map(function (ev, i) { return h(QuoteItem, { key: i, q: ev }) })
        ) : null
      )
      var editor = h('div', { className: 'dl-form' },
        h('div', { className: 'dl-frow' },
          h('div', { className: 'dl-f' }, h('label', null, '姓名'), h('input', { value: form.name, onChange: function (e) { patch('name', e.target.value) } })),
          h('div', { className: 'dl-f' }, h('label', null, '关系'), h('select', { value: form.relation, onChange: function (e) { patch('relation', e.target.value) } },
            REL_ORDER.map(function (r) { return h('option', { key: r, value: r }, REL[r].label) })
          ))
        ),
        h('div', { className: 'dl-f' }, h('label', null, '一句话：TA 是谁'), h('input', { value: form.tagline, placeholder: '例：大学室友，说话直，但每次都替人兜底', onChange: function (e) { patch('tagline', e.target.value) } })),
        h('div', { className: 'dl-f' }, h('label', null, '我对 TA 的印象'), h('textarea', { value: form.impression, placeholder: 'TA 是什么样的人？你怎么看 TA？', onChange: function (e) { patch('impression', e.target.value) } })),
        h('div', { className: 'dl-frow' },
          h('div', { className: 'dl-f' }, h('label', null, '印象标签（顿号分隔）'), h('input', { value: form.tags, placeholder: '嘴硬心软、靠谱', onChange: function (e) { patch('tags', e.target.value) } })),
          h('div', { className: 'dl-f' }, h('label', null, '又称 / 别名（顿号分隔）'), h('input', { value: form.aliases, placeholder: '日记里的写法', onChange: function (e) { patch('aliases', e.target.value) } }))
        ),
        h('div', { className: 'dl-f' }, h('label', null, '我们之间'), h('textarea', { value: form.relationNote, placeholder: '怎么相处的、你希望记住的边界或习惯…', onChange: function (e) { patch('relationNote', e.target.value) } })),
        h('div', { className: 'dl-dsec-t', style: { marginTop: 4 } }, '基本信息'),
        h('div', { className: 'dl-frow' }, field('性别', 'gender', '女 / 男'), field('年龄', 'age', '如 24，或 00 后')),
        h('div', { className: 'dl-frow' }, field('生日', 'birthday', '如 05.20'), field('城市', 'city', 'TA 在哪 / 你们在哪认识')),
        h('div', { className: 'dl-frow' }, field('学校', 'school', ''), field('单位', 'org', '公司 / 实验室')),
        h('div', { className: 'dl-frow' }, field('认识于', 'metWhen', '如 2023.07 / 大一'), field('怎么认识', 'metHow', '如 朋友介绍 / 同班')),
        h('div', { className: 'dl-dsec-t', style: { marginTop: 4 } }, '一起经历的事'),
        form.events.map(function (ev, i) {
          return h('div', { key: ev.id || i, className: 'dl-evedit' },
            h('div', { className: 'dl-evedit-h' },
              h('input', { className: 'p', value: ev.period || '', placeholder: '时间 / 时段', onChange: function (e) { setEvent(i, 'period', e.target.value) } }),
              h('input', { className: 't', value: ev.title || '', placeholder: '一句话：发生了什么', onChange: function (e) { setEvent(i, 'title', e.target.value) } }),
              h('button', { type: 'button', className: 'dl-x', title: '删除这件事', onClick: function () { delEvent(i) } }, h(Icon, { name: 'minus', size: 14 }))
            ),
            h('textarea', { value: ev.detail || '', placeholder: '多一点细节（可选）', onChange: function (e) { setEvent(i, 'detail', e.target.value) } })
          )
        }),
        h('button', { type: 'button', className: 'dl-add', onClick: addEvent }, h(Icon, { name: 'plus', size: 12 }), '加一件事'),
        err ? h('div', { className: 'dl-formerr' }, err) : null,
        h('div', { className: 'dl-form-a' },
          h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: cancelEdit }, '取消'),
          h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: submit }, busy ? '保存中…' : '保存')
        )
      )
      return h(Fragment, null,
        h('div', { className: 'dl-drawer-mask', onClick: props.onClose }),
        h('aside', { className: 'dl-drawer', 'data-dl-drawer': '1', 'data-editing': editing ? '1' : '0' },
          h('div', { className: 'dl-drawer-h' },
            h('div', { className: 'dl-av lg', style: { '--pc': color } }, initialOf(p.name)),
            h('div', { style: { flex: 1, minWidth: 0 } },
              h('div', { className: 'dl-drawer-t' }, p.name),
              h('div', { className: 'dl-drawer-sub' }, h('span', { className: 'dl-pill', style: { '--pc': color } }, relOf(p).label)),
              aliases.length ? h('div', { className: 'dl-drawer-sub', style: { fontSize: 11, color: 'var(--dl-faint)' } }, '又称 ' + aliases.join('、')) : null
            ),
            h('div', { className: 'dl-drawer-h-r' },
              editing ? null : h('button', { type: 'button', className: 'dl-edit-link', onClick: startEdit }, h(Icon, { name: 'pen', size: 13 }), '编辑'),
              h('button', { type: 'button', className: 'dl-ibtn', title: '关闭', onClick: props.onClose }, h(Icon, { name: 'close', size: 16 }))
            )
          ),
          h('div', { className: 'dl-drawer-b' }, editing ? editor : view)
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
        var hay = [p.name, (p.aliases || []).join(' ')].join(' ').toLowerCase()
        return hay.indexOf(query) >= 0
      }).slice().sort(function (a, b) {
        return REL_ORDER.indexOf(a.relation) - REL_ORDER.indexOf(b.relation)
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
            h('input', { type: 'search', placeholder: '搜索姓名或别名…', value: q, onChange: function (e) { setQ(e.target.value) } })
          ),
          h('button', { type: 'button', className: 'dl-btn', onClick: function () { if (props.onNewPerson) props.onNewPerson() } }, h(Icon, { name: 'plus', size: 13 }), '新建人物')
        ),
        list.length === 0
          ? h('div', { className: 'dl-empty' }, h('b', null, '没有匹配的人物'), '换个关键词或筛选条件试试')
          : h('div', { className: 'dl-grid' }, list.map(function (p) {
            return h(PersonCard, {
              key: p.id, p: p, selected: props.selId === p.id,
              persona: snap.personas && snap.personas.people ? snap.personas.people[p.id] : null,
              onClick: function (x) { props.onSelect(x) },
              onEdit: function (x) { if (props.onEdit) props.onEdit(x) },
            })
          }))
      )
    }

    /* ------------------------------------------------------------------ */
    /* graph tab                                                           */
    /* ------------------------------------------------------------------ */
    var GW = 1000
    var GH = 640
    /* force layout parameters — shared by the resting layout and the live drag simulation */
    /* forces are scaled together (exact equilibrium stays the same) so damping can be strong
       while the motion still feels springy: ~30% overshoot and ~2 s settle after a release */
    var FORCE = {
      friction: 0.88,
      repUser: 40800,
      repOther: 22800,
      linkKUser: 0.066,
      linkKOther: 0.0462,
      lenUser: 205,
      lenOther: 128,
      centerK: 0.039,
      fMax: 48,
      pad: 26,
      settleSpeed: 0.05,
      stopSpeed: 0.35,
    }
    function simMaxSpeed(sim) {
      var ids = Object.keys(sim.nodes)
      var m = 0
      for (var i = 0; i < ids.length; i++) {
        var n = sim.nodes[ids[i]]
        var v = Math.abs(n.vx) + Math.abs(n.vy)
        if (v > m) m = v
      }
      return m
    }
    function simCollide(sim) {
      var ids = Object.keys(sim.nodes)
      for (var pass = 0; pass < 3; pass++) {
        for (var i = 0; i < ids.length; i++) {
          for (var j = i + 1; j < ids.length; j++) {
            var ia = ids[i]
            var ib = ids[j]
            var a = sim.nodes[ia]
            var b = sim.nodes[ib]
            var dx = b.x - a.x
            var dy = b.y - a.y
            var d = Math.sqrt(dx * dx + dy * dy)
            if (d < 0.01) { dx = 0.5; dy = 0.3; d = Math.sqrt(dx * dx + dy * dy) }
            var minD = sim.meta[ia].r + sim.meta[ib].r + FORCE.pad
            if (d >= minD) continue
            var ov = minD - d
            var ux = dx / d
            var uy = dy / d
            if (ia === 'user') { b.x += ux * ov * 0.88; b.y += uy * ov * 0.88 }
            else if (ib === 'user') { a.x -= ux * ov * 0.88; a.y -= uy * ov * 0.88 }
            else if (a.pinned && b.pinned) { a.x -= ux * ov * 0.25; a.y -= uy * ov * 0.25; b.x += ux * ov * 0.25; b.y += uy * ov * 0.25 }
            else { a.x -= ux * ov * 0.3; a.y -= uy * ov * 0.3; b.x += ux * ov * 0.3; b.y += uy * ov * 0.3 }
          }
        }
      }
    }
    function simTick(sim) {
      var ids = Object.keys(sim.nodes)
      var fx = {}
      var fy = {}
      var i
      var j
      for (i = 0; i < ids.length; i++) { fx[ids[i]] = 0; fy[ids[i]] = 0 }
      for (i = 0; i < ids.length; i++) {
        for (j = i + 1; j < ids.length; j++) {
          var ia = ids[i]
          var ib = ids[j]
          var na = sim.nodes[ia]
          var nb = sim.nodes[ib]
          var dx = nb.x - na.x
          var dy = nb.y - na.y
          var d2 = dx * dx + dy * dy
          if (d2 < 0.01) { dx = 0.5; dy = 0.3; d2 = 0.34 }
          var dist = Math.sqrt(d2)
          var ux = dx / dist
          var uy = dy / dist
          var f = ((ia === 'user' || ib === 'user') ? FORCE.repUser : FORCE.repOther) / Math.max(d2, 900)
          if (f > FORCE.fMax) f = FORCE.fMax
          fx[ia] -= ux * f; fy[ia] -= uy * f
          fx[ib] += ux * f; fy[ib] += uy * f
        }
      }
      for (i = 0; i < sim.links.length; i++) {
        var l = sim.links[i]
        var sa = sim.nodes[l.s]
        var sb = sim.nodes[l.t]
        if (!sa || !sb) continue
        var sx = sb.x - sa.x
        var sy = sb.y - sa.y
        var sd = Math.max(Math.sqrt(sx * sx + sy * sy), 0.01)
        var lx = sx / sd
        var ly = sy / sd
        var isU = l.s === 'user' || l.t === 'user'
        var sp = (sd - (isU ? FORCE.lenUser : FORCE.lenOther)) * (isU ? FORCE.linkKUser : FORCE.linkKOther)
        fx[l.s] += lx * sp; fy[l.s] += ly * sp
        fx[l.t] -= lx * sp; fy[l.t] -= ly * sp
      }
      for (i = 0; i < ids.length; i++) {
        var id = ids[i]
        var n = sim.nodes[id]
        fx[id] += (GW / 2 - n.x) * FORCE.centerK
        fy[id] += (GH / 2 - n.y) * FORCE.centerK
        if (n.pinned) { n.vx = 0; n.vy = 0; continue }
        n.vx = (n.vx + fx[id]) * FORCE.friction
        n.vy = (n.vy + fy[id]) * FORCE.friction
        n.x += n.vx
        n.y += n.vy
        var pad = sim.meta[id].r + 14
        if (n.x < pad) { n.x = pad; n.vx *= -0.2 }
        if (n.x > GW - pad) { n.x = GW - pad; n.vx *= -0.2 }
        if (n.y < pad) { n.y = pad; n.vy *= -0.2 }
        if (n.y > GH - pad) { n.y = GH - pad; n.vy *= -0.2 }
      }
      simCollide(sim)
    }
    function simSettle(sim, maxFrames) {
      var frames = maxFrames || 4000
      for (var f = 0; f < frames; f++) {
        simTick(sim)
        if (simMaxSpeed(sim) < FORCE.settleSpeed) break
      }
    }
    function simFromLayout(layout) {
      var nodes = {}
      Object.keys(layout.meta).forEach(function (id) {
        var p = layout.pos[id] || { x: GW / 2, y: GH / 2 }
        nodes[id] = { id: id, x: p.x, y: p.y, vx: 0, vy: 0, pinned: id === 'user' }
      })
      return {
        nodes: nodes,
        links: (layout.links || []).map(function (l) { return { s: l.s, t: l.t, type: l.type, dynamic: l.dynamic } }),
        meta: layout.meta,
        dragging: null,
      }
    }
    function computeLayout(people, edges) {
      var nodes = [{ id: 'user', name: '我', r: 32, color: '#1c1917', isUser: true, relation: 'user', mentions: 0 }]
      people.forEach(function (p) {
        var r = 16
        nodes.push({ id: p.id, name: p.name, r: r, color: relOf(p).color, relation: p.relation, isUser: false })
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
      var meta = {}
      var simNodes = {}
      nodes.forEach(function (n) {
        meta[n.id] = { r: n.r, color: n.color, name: n.name, relation: n.relation, isUser: n.isUser }
        simNodes[n.id] = { id: n.id, x: n.x, y: n.y, vx: 0, vy: 0, pinned: n.isUser }
      })
      var simLinks = links.map(function (l) { return { s: l.s.id, t: l.t.id, type: l.e.type, dynamic: l.e.dynamic } })
      var sim = { nodes: simNodes, links: simLinks, meta: meta, dragging: null }
      simSettle(sim)
      var pos = {}
      Object.keys(simNodes).forEach(function (id) {
        pos[id] = { x: Math.round(simNodes[id].x * 10) / 10, y: Math.round(simNodes[id].y * 10) / 10 }
      })
      return { pos: pos, meta: meta, links: simLinks }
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
      var dragPair = useState(null)
      var dragId = dragPair[0]
      var setDragId = dragPair[1]
      var dragRef = useRef(null)
      var svgRef = useRef(null)
      var moveRef = useRef(null)
      var upRef = useRef(null)
      var simRef = useRef(null)
      var rafRef = useRef(0)
      var runningRef = useRef(false)
      var loopRef = useRef(null)
      var loopFramesRef = useRef(0)
      var meta = layout.meta
      var links = layout.links
      var publishPos = function (sim) {
        var next = {}
        var keys = Object.keys(sim.nodes)
        for (var i = 0; i < keys.length; i++) {
          var n = sim.nodes[keys[i]]
          next[keys[i]] = { x: Math.round(n.x * 10) / 10, y: Math.round(n.y * 10) / 10 }
        }
        setPos(next)
      }
      var stillMoving = function (sim) { return simMaxSpeed(sim) > FORCE.stopSpeed }
      loopRef.current = function () {
        var sim = simRef.current
        if (!sim) { runningRef.current = false; return }
        if (sim.dragging) loopFramesRef.current = 0
        if (sim.dragging || stillMoving(sim)) {
          simTick(sim)
          publishPos(sim)
          if (sim.dragging || stillMoving(sim)) {
            if (!sim.dragging && ++loopFramesRef.current > 900) {
              runningRef.current = false
              loopFramesRef.current = 0
              return
            }
            rafRef.current = requestAnimationFrame(function () { loopRef.current() })
          } else {
            runningRef.current = false
          }
        } else {
          runningRef.current = false
        }
      }
      var ensureLoop = function () {
        if (runningRef.current) return
        runningRef.current = true
        rafRef.current = requestAnimationFrame(function () { loopRef.current() })
      }
      var resetSim = function () {
        var sim = simFromLayout(layout)
        simRef.current = sim
        return sim
      }
      useEffect(function () {
        resetSim()
        setPos(layout.pos)
      }, [layout])
      useEffect(function () {
        return function () {
          runningRef.current = false
          if (rafRef.current) cancelAnimationFrame(rafRef.current)
          rafRef.current = 0
        }
      }, [])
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
        var base = Math.min(rect.width / GW, rect.height / GH)
        var scale = base * zoom
        return { x: (e.clientX - rect.left - (rect.width - GW * scale) / 2) / scale, y: (e.clientY - rect.top - (rect.height - GH * scale) / 2) / scale }
      }
      var clearSel = function () { setSel(null); if (props.onSelect) props.onSelect(null) }
      var onDown = function (id, e) {
        if (e.button !== undefined && e.button !== 0) return
        e.stopPropagation()
        e.preventDefault()
        dragRef.current = { id: id, moved: false, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastY: e.clientY }
        setDragId(id)
      }
      moveRef.current = function (e) {
        var d = dragRef.current
        if (!d) return
        if (!d.moved) {
          if (Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) < 4) return
          d.moved = true
        }
        var sim = simRef.current
        if (!sim) return
        var n = sim.nodes[d.id]
        if (!n) return
        var cur = pointerToSvg(e)
        var pad = (meta[d.id] ? meta[d.id].r : 16) + 14
        n.x = Math.max(pad, Math.min(GW - pad, cur.x))
        n.y = Math.max(pad, Math.min(GH - pad, cur.y))
        n.vx = 0
        n.vy = 0
        n.pinned = true
        sim.dragging = d.id
        publishPos(sim)
        ensureLoop()
      }
      upRef.current = function () {
        var d = dragRef.current
        if (!d) return
        dragRef.current = null
        setDragId(null)
        if (!d.moved) { setSel(d.id); return }
        var sim = simRef.current
        if (sim && sim.dragging === d.id) {
          sim.dragging = null
          loopFramesRef.current = 0
          ensureLoop()
        }
      }
      useEffect(function () {
        var onMoveWin = function (e) { if (moveRef.current) moveRef.current(e) }
        var onUpWin = function () { if (upRef.current) upRef.current() }
        window.addEventListener('pointermove', onMoveWin)
        window.addEventListener('pointerup', onUpWin)
        window.addEventListener('pointercancel', onUpWin)
        return function () {
          window.removeEventListener('pointermove', onMoveWin)
          window.removeEventListener('pointerup', onUpWin)
          window.removeEventListener('pointercancel', onUpWin)
        }
      }, [])
      var selPerson = sel && sel !== 'user' ? people.find(function (p) { return p.id === sel }) : null
      var relationChips = Object.keys(REL).filter(function (r) { return r !== 'user' }).map(function (r) {
        return { key: r, label: REL[r].label, color: REL[r].color, count: people.filter(function (p) { return p.relation === r }).length }
      }).filter(function (x) { return x.count > 0 })
      var basicsList = selPerson ? (selPerson.basics || []).filter(function (b) { return b.value }) : []
      var eventsList = selPerson ? (selPerson.events || []).slice(0, 4) : []
      var selfPer = snap.personas && snap.personas.self ? snap.personas.self : null
      var selUser = sel === 'user'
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
          h('div', { style: { marginLeft: 'auto', fontSize: 11.5, color: 'var(--dl-faint)' } }, '点节点看详情 · 拖动重排，连线弹性跟随 · 滚轮缩放')
        ),
        h('div', { className: 'dl-graph-wrap' },
          h('div', { className: 'dl-graph-card' },
            h('svg', {
              ref: svgRef, className: 'dl-graph-svg' + (dragId ? ' dragging' : ''), viewBox: '0 0 ' + GW + ' ' + GH,
              onWheel: function (e) { e.preventDefault(); var next = zoom * (e.deltaY < 0 ? 1.08 : 0.93); setZoom(Math.max(0.72, Math.min(1.9, next))) },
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
              h('rect', { x: 0, y: 0, width: GW, height: GH, fill: 'url(#dlGrid)', onPointerDown: function () { clearSel() } }),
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
                  var isDrag = dragId === id
                  var dim = activeId && !neighbors[id]
                  var nm = m.name || '我'
                  var label = nm.length > 6 ? nm.slice(0, 6) + '…' : nm
                  return h('g', {
                    key: id, className: 'dl-gnode' + (isDrag ? ' dragging' : ''), opacity: dim ? 0.2 : 1,
                    onPointerDown: function (e) { onDown(id, e) }, onPointerEnter: function () { setHover(id) }, onPointerLeave: function () { setHover(null) },
                  },
                    (isSel || isHover) ? h('circle', { cx: p0.x, cy: p0.y, r: m.r + 7, fill: m.color, opacity: 0.14, pointerEvents: 'none' }) : null,
                    isSel ? h('circle', { cx: p0.x, cy: p0.y, r: m.r + 4, fill: 'none', stroke: m.color, strokeWidth: 1.6, strokeDasharray: '3 4', pointerEvents: 'none' }) : null,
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
              h('button', { type: 'button', className: 'dl-ibtn', title: '重置视图', onClick: function () { setZoom(1); resetSim(); setPos(layout.pos); clearSel() } }, h(Icon, { name: 'reset', size: 15 }))
            ),
            h('div', { className: 'dl-glegend' },
              relationChips.map(function (c) {
                return h('span', { key: c.key }, h('span', { className: 'dl-dot', style: { background: c.color } }), c.label + ' ' + c.count)
              })
            )
          ),
          h('aside', { className: 'dl-gside', 'data-has-sel': (selPerson || selUser) ? 'true' : 'false' },
            selPerson ? h('div', { className: 'dl-gside-b' },
              h('div', { className: 'dl-gdet-h' },
                h('div', { className: 'dl-av', style: { '--pc': relOf(selPerson).color } }, initialOf(selPerson.name)),
                h('div', { style: { minWidth: 0, flex: 1 } },
                  h('div', { style: { fontSize: 15.5, fontWeight: 650, fontFamily: 'var(--dl-serif)' } }, selPerson.name),
                  h('div', { style: { marginTop: 3 } }, h('span', { className: 'dl-pill', style: { '--pc': relOf(selPerson).color } }, relOf(selPerson).label))
                ),
                h('button', { type: 'button', className: 'dl-ibtn', title: '收起', onClick: clearSel }, h(Icon, { name: 'close', size: 15 }))
              ),
              (selPerson.aliases || []).length ? h('div', { style: { fontSize: 11.5, color: 'var(--dl-faint)', marginBottom: 8 } }, '又称 ' + selPerson.aliases.join('、')) : null,
              h('div', { className: 'dl-tagline' + (selPerson.tagline ? '' : ' ph') }, selPerson.tagline || '写一句：TA 是谁？'),
              selPerson.impression ? h('div', { className: 'dl-imp', style: { WebkitLineClamp: 6 } }, selPerson.impression) : null,
              (selPerson.tags || []).length ? h('div', { className: 'dl-tags' }, selPerson.tags.map(function (t, i) { return h('span', { key: i, className: 'dl-mtag' }, t) })) : null,
              basicsList.length ? h('div', { className: 'dl-gsec' },
                h('div', { className: 'dl-gsec-t' }, '基本信息'),
                h('div', { className: 'dl-facts', style: { marginTop: 0 } }, basicsList.map(function (b) { return h('span', { key: b.key, className: 'dl-fact' }, h('i', null, b.label), b.value) }))
              ) : null,
              eventsList.length ? h('div', { className: 'dl-gsec' },
                h('div', { className: 'dl-gsec-t' }, '一起经历的事'),
                eventsList.map(function (ev, i) {
                  return h('div', { key: ev.id || i, className: 'dl-gev' },
                    ev.period ? h('span', { className: 'dl-gev-y' }, ev.period) : null,
                    h('span', { style: { minWidth: 0 } }, ev.title || ev.detail || '')
                  )
                })
              ) : null,
              h('div', { style: { display: 'flex', gap: 8, marginTop: 14 } },
                h('button', { type: 'button', className: 'dl-btn primary', style: { flex: 1 }, onClick: function () { props.onOpenDrawer && props.onOpenDrawer(selPerson) } }, '查看详情'),
                h('button', { type: 'button', className: 'dl-btn', onClick: function () { props.onEdit && props.onEdit(selPerson) } }, h(Icon, { name: 'pen', size: 13 }), '编辑')
              )
            ) : selUser ? h('div', { className: 'dl-gside-b' },
              h('div', { className: 'dl-gdet-h' },
                h('div', { className: 'dl-av', style: { '--pc': 'var(--dl-accent)' } }, '我'),
                h('div', { style: { minWidth: 0, flex: 1 } },
                  h('div', { style: { fontSize: 15.5, fontWeight: 650, fontFamily: 'var(--dl-serif)' } }, '这是你'),
                  h('div', { style: { fontSize: 11.5, color: 'var(--dl-mut)', marginTop: 3 } }, '图谱的中心，其他人都围着你展开')
                ),
                h('button', { type: 'button', className: 'dl-ibtn', title: '收起', onClick: clearSel }, h(Icon, { name: 'close', size: 15 }))
              ),
              selfPer && selfPer.body ? h('div', { className: 'dl-imp', style: { WebkitLineClamp: 7, marginTop: 10 } }, selfPer.body) : null,
              h('div', { style: { display: 'flex', gap: 8, marginTop: 14 } },
                h('button', { type: 'button', className: 'dl-btn primary', style: { flex: 1 }, onClick: function () { if (props.onOpenProfile) props.onOpenProfile() } }, '打开我的画像')
              )
            ) : h('div', { className: 'dl-gside-b' },
              h('div', { style: { fontSize: 14, fontWeight: 650, fontFamily: 'var(--dl-serif)', marginBottom: 10 } }, '关系图谱'),
              relationChips.map(function (c) {
                return h('div', { key: c.key, style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 7, fontSize: 12 } },
                  h('span', { className: 'dl-dot', style: { background: c.color } }),
                  h('span', { style: { flex: 1 } }, c.label),
                  h('span', { style: { color: 'var(--dl-faint)' } }, String(c.count))
                )
              }),
              h('div', { style: { fontSize: 11.5, color: 'var(--dl-faint)', marginTop: 12, lineHeight: 1.65 } }, '点一个节点，这里会展开 TA 的印象、基本信息和一起经历的事；按住节点拖到别处，周围节点会弹性跟随，松手后回弹稳定。')
            )
          )
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* timeline tab (R3: major events only)                                */
    /* ------------------------------------------------------------------ */
    function tlDateInfo(t) {
      if (t.undated || (!t.period && !t.date)) return { big: '时间未定', small: '', cls: ' undated' }
      var period = String(t.period || '')
      if (t.dateConfidence === 'exact' && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) && !t.custom) {
        return { big: t.date.slice(8, 10), small: Number(t.date.slice(5, 7)) + '月', cls: '' }
      }
      var range = period.match(/^\d{4}-(\d{2})\.\.\d{4}-(\d{2})$/)
      if (range) return { big: Number(range[1]) + '–' + Number(range[2]) + '月', small: period.slice(0, 4), cls: ' range' }
      var mon = period.match(/^\d{4}-(\d{2})/)
      if (mon) return { big: Number(mon[1]) + '月', small: period.slice(0, 4), cls: ' range' }
      var dm = String(t.date || '').match(/^\d{4}-(\d{2})-(\d{2})/)
      if (dm) return { big: dm[2], small: Number(dm[1]) + '月', cls: '' }
      return { big: '—', small: '', cls: ' undated' }
    }

    function tlSortKey(t) {
      var p = String(t.period || '')
      if (/^\d{4}-\d{2}/.test(p)) return p.slice(0, 7)
      if (/^\d{4}-\d{2}/.test(String(t.date || ''))) return String(t.date).slice(0, 7)
      return ''
    }

    function TimelineEditor(props) {
      var item = props.item
      var init = item || props.initial || { title: '', summary: '', why: '', period: '', type: 'milestone', people: [], custom: true }
      var initDetail = item ? (item.why || (item.summary && item.summary !== item.title ? item.summary : '')) : (props.initial && props.initial.summary ? props.initial.summary : '')
      var formPair = useState(function () {
        return {
          title: init.title || '',
          detail: initDetail,
          period: init.period || '',
          type: init.type || 'milestone',
          people: (init.people || []).slice(),
          hidden: false,
        }
      })
      var form = formPair[0]
      var setForm = formPair[1]
      var busyPair = useState(false)
      var busy = busyPair[0]
      var setBusy = busyPair[1]
      var errPair = useState('')
      var err = errPair[0]
      var setErr = errPair[1]
      var alive = useRef(true)
      useEffect(function () { alive.current = true; return function () { alive.current = false } }, [])
      var patch = function (k, v) { setForm(function (old) { var n = Object.assign({}, old); n[k] = v; return n }) }
      var togglePerson = function (pid) {
        setForm(function (old) {
          var has = old.people.indexOf(pid) >= 0
          return Object.assign({}, old, { people: has ? old.people.filter(function (x) { return x !== pid }) : old.people.concat([pid]) })
        })
      }
      var submit = function (extra) {
        if (busy) return
        var title = String(form.title || '').trim()
        if (!title) { setErr('写一句发生了什么'); return }
        setBusy(true)
        setErr('')
        var detail = String(form.detail || '').trim().replace(/^因为/, '')
        var payload = {
          title: title,
          period: String(form.period || '').trim(),
          type: form.type,
          people: form.people,
        }
        if (form.type === 'conflict') {
          var healed = /和好了/.test(String(init.summary || '')) || (item && item.healed)
          payload.why = detail
          payload.summary = (detail ? ('因为' + detail) : title) + (healed ? '，后来和好了' : '')
        } else {
          payload.summary = detail || title
          payload.why = ''
        }
        if (extra && extra.hidden) payload.hidden = true
        else if (form.hidden) payload.hidden = true
        var p = item ? props.onSubmit({ id: item.id, patch: payload }) : props.onSubmit({ create: payload })
        Promise.resolve(p).then(function () {
          if (!alive.current) return
          setBusy(false)
          props.onDone()
        }).catch(function (e) {
          if (!alive.current) return
          setBusy(false)
          setErr(e && e.message ? e.message : '保存失败')
        })
      }
      var people = props.people || []
      return h('div', { className: 'dl-modal-mask', onMouseDown: function (e) { if (e.target === e.currentTarget && !busy) props.onClose() } },
        h('div', { className: 'dl-modal', role: 'dialog', 'aria-modal': 'true' },
          h('div', { className: 'dl-modal-h' },
            h('div', { className: 'dl-modal-t' }, item ? '编辑这件大事' : '记一件大事'),
            h('button', { type: 'button', className: 'dl-ibtn', title: '关闭', onClick: function () { if (!busy) props.onClose() } }, h(Icon, { name: 'close', size: 16 }))
          ),
          h('div', { className: 'dl-form' },
            h('div', { className: 'dl-f' },
              h('label', null, '发生了什么'),
              h('input', { autoFocus: true, value: form.title, placeholder: '例：从深圳搬到北京 / 和女朋友大吵了一架', onChange: function (e) { patch('title', e.target.value) }, onKeyDown: function (e) { if (e.key === 'Enter') submit() } })
            ),
            h('div', { className: 'dl-frow' },
              h('div', { className: 'dl-f' },
                h('label', null, '类型'),
                h('select', { value: form.type, onChange: function (e) { patch('type', e.target.value) } },
                  TYPE_ORDER.map(function (k) { return h('option', { key: k, value: k }, RTYPE[k].label) })
                )
              ),
              h('div', { className: 'dl-f' },
                h('label', null, '时间 / 时段'),
                h('input', { value: form.period, placeholder: '2026-11 或 2026-06..2026-08', onChange: function (e) { patch('period', e.target.value) } })
              )
            ),
            h('div', { className: 'dl-f' },
              h('label', null, form.type === 'conflict' ? '为了什么（可选）' : '一句补充（可选）'),
              h('input', { value: form.detail, placeholder: form.type === 'conflict' ? '例：做饭的事 / 周末安排没说清楚' : '简短补充，可留空', onChange: function (e) { patch('detail', e.target.value) } })
            ),
            people.length ? h('div', { className: 'dl-f' },
              h('label', null, '和谁有关（可选）'),
              h('div', { className: 'dl-pick' },
                people.map(function (p) {
                  var on = form.people.indexOf(p.id) >= 0
                  return h('button', { key: p.id, type: 'button', className: 'dl-pchip', 'data-on': on ? 'true' : 'false', style: { '--pc': relOf(p).color }, onClick: function () { togglePerson(p.id) } }, p.name)
                })
              )
            ) : null,
            err ? h('div', { className: 'dl-formerr' }, err) : null,
            h('div', { className: 'dl-form-a', style: { justifyContent: 'space-between', alignItems: 'center' } },
              h('div', null,
                item && item.custom
                  ? h('button', { type: 'button', className: 'dl-btn danger', disabled: busy, onClick: function () { submit({ hidden: true }) } }, '删除这条')
                  : (item ? h('label', { className: 'dl-check' }, h('input', { type: 'checkbox', checked: form.hidden, onChange: function (e) { patch('hidden', e.target.checked) } }), '不在时间线显示') : h('span', null))
              ),
              h('div', { style: { display: 'flex', gap: 8 } },
                h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: props.onClose }, '取消'),
                h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: function () { submit() } }, busy ? '保存中…' : '保存')
              )
            )
          )
        )
      )
    }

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
      var editPair = useState(null)
      var editing = editPair[0]
      var setEditing = editPair[1]
      var startEdit = function (item) { setEditing({ item: item || null }) }
      var counts = {}
      timeline.forEach(function (t) { counts[t.type] = (counts[t.type] || 0) + 1 })
      var types = TYPE_ORDER.filter(function (k) { return counts[k] })
      var query = q.trim().toLowerCase()
      var list = timeline.filter(function (t) {
        if (type !== 'all' && t.type !== type) return false
        if (!query) return true
        var hay = [t.title, t.summary, t.why, (t.peopleNames || []).join(' '), t.typeLabel].join(' ').toLowerCase()
        return hay.indexOf(query) >= 0
      }).slice().sort(function (a, b) {
        var ka = tlSortKey(a)
        var kb = tlSortKey(b)
        if (!ka && !kb) return 0
        if (!ka) return 1
        if (!kb) return -1
        var da = ka + (a.date || '')
        var db = kb + (b.date || '')
        if (da === db) return 0
        var c = da < db ? -1 : 1
        return order === 'desc' ? -c : c
      })
      var groups = []
      var gmap = {}
      list.forEach(function (t) {
        var key = tlSortKey(t) || 'unknown'
        if (!gmap[key]) { gmap[key] = { key: key, items: [] }; groups.push(gmap[key]) }
        gmap[key].items.push(t)
      })
      var groupLabel = function (key) { return key === 'unknown' ? '时间未定（来自没写日期的回顾，可点开补上）' : monthLabel(key) }
      return h(Fragment, null,
        h('div', { className: 'dl-tl-bar' },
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
            h('input', { type: 'search', placeholder: '搜索事件或人物…', value: q, onChange: function (e) { setQ(e.target.value) } })
          ),
          h('button', { type: 'button', className: 'dl-btn', onClick: function () { setOrder(order === 'desc' ? 'asc' : 'desc') }, title: '切换时间顺序' }, order === 'desc' ? '最新在前' : '最早在前'),
          h('button', { type: 'button', className: 'dl-btn primary', onClick: function () { startEdit(null) } }, h(Icon, { name: 'plus', size: 13 }), '记一件大事')
        ),
        list.length === 0
          ? h('div', { className: 'dl-tl-empty' },
              h('b', null, timeline.length ? '没有匹配的事件' : '时间线还是空的'),
              h('span', null, timeline.length ? '换个筛选条件或清空搜索' : '从日记生成后，这里只留下迁徙、里程碑、吵架与和好、重要决定；也可以直接记一件。')
            )
          : groups.map(function (g) {
              return h('div', { key: g.key },
                h('div', { className: 'dl-month' }, groupLabel(g.key), h('i', null, g.items.length + ' 件')),
                g.items.map(function (t) {
                  var tc = typeOf(t)
                  var dp = tlDateInfo(t)
                  var body = t.summary && t.summary !== t.title ? t.summary : (t.why && t.summary === t.title ? ('因为' + t.why) : '')
                  return h('div', { key: t.id, className: 'dl-ev', style: { '--tc': tc.color } },
                    h('div', { className: 'dl-ev-date' + dp.cls }, h('b', null, dp.big), h('span', null, dp.small)),
                    h('div', { className: 'dl-ev-main' },
                      h('div', { className: 'dl-ev-top' },
                        h('span', { className: 'dl-type', style: { '--tc': tc.color } }, tc.label),
                        h('span', { className: 'dl-ev-title' }, t.title || '(未命名)'),
                        t.edited ? h('span', { className: 'dl-ev-mark' }, t.custom ? '自记' : '改过') : null
                      ),
                      body ? h('div', { className: 'dl-ev-why' }, body) : null,
                      (t.evidence || []).length ? h(EvidenceFold, { rows:t.evidence }) : null,
                      (t.peopleNames && t.peopleNames.length) ? h('div', { className: 'dl-ev-people' },
                        t.peopleNames.map(function (nm, i) {
                          var pid = t.people[i]
                          return h('button', { key: pid || i, type: 'button', className: 'dl-pchip', onClick: function () { if (props.onOpenPerson && pid) props.onOpenPerson(pid) } }, nm)
                        })
                      ) : null
                    ),
                    h('div', { className: 'dl-ev-tools' },
                      h('button', { type: 'button', className: 'dl-ev-tool', title: '编辑这件大事', onClick: function () { startEdit(t) } }, h(Icon, { name: 'pen', size: 14 }))
                    )
                  )
                })
              )
            }),
        editing ? h(TimelineEditor, {
          key: editing.item ? editing.item.id : 'new',
          item: editing.item,
          people: snap.people || [],
          onSubmit: props.onSaveTimeline,
          onClose: function () { setEditing(null) },
          onDone: function () { setEditing(null) },
        }) : null
      )
    }

    /* ------------------------------------------------------------------ */
    /* personas                                                            */
    /* ------------------------------------------------------------------ */
    function PersonaSource(props) {
      var p = props.p || {}
      var isModel = p.source === 'model'
      var label = isModel ? ('模型生成' + (p.provider ? ' · ' + p.provider : '')) : '规则草稿'
      return h('span', { className: 'dl-src' + (isModel ? ' model' : '') }, h(Icon, { name: isModel ? 'sparkle' : 'book', size: 11 }), label)
    }

    /* One question at a time, every question optional. Submits answers (or none). */
    function PersonaWizard(props) {
      var qs = props.questions || []
      var init = function () {
        var prev = props.prevExtras || []
        return qs.map(function (x) {
          var hit = null
          for (var i = 0; i < prev.length; i++) if (prev[i] && prev[i].q === x.q && prev[i].a) { hit = prev[i]; break }
          return { q: x.q, val: hit ? hit.a : '' }
        })
      }
      var aPair = useState(init)
      var answers = aPair[0]
      var setAnswers = aPair[1]
      var iPair = useState(0)
      var step = iPair[0]
      var setStep = iPair[1]
      var bPair = useState(false)
      var busy = bPair[0]
      var setBusy = bPair[1]
      var ePair = useState('')
      var err = ePair[0]
      var setErr = ePair[1]
      var [allowModel, setAllowModel] = useState(false)
      var cPair = useState('')
      var confirmMsg = cPair[0]
      var setConfirmMsg = cPair[1]
      var setVal = function (i, v) {
        setAnswers(function (old) { return old.map(function (a, j) { return j === i ? { q: a.q, val: v } : a }) })
      }
      var submit = function (force, skipIndex) {
        if (busy) return
        setBusy(true)
        setErr('')
        var list = answers.map(function (a,i) { return { q: a.q, a: i===skipIndex?'':String(a.val || '').trim() } }).filter(function (a) { return a.a })
        Promise.resolve(props.onSubmit(list, !!force, allowModel)).then(function (res) {
          if (!res) { setBusy(false); return }
          if (res.needConfirm) { setBusy(false); setConfirmMsg(res.message || '重新生成会覆盖你改过的内容。'); return }
          if (res.ok) { if (props.onDone) props.onDone(); return }
          setBusy(false)
          setErr(res.message || '生成失败')
        }).catch(function (e) {
          setBusy(false)
          setErr(e && e.message ? e.message : '生成失败')
        })
      }
      var head = h('div', { className: 'dl-modal-h' },
        h('div', { className: 'dl-modal-t' }, props.title || '我的画像'),
        h('button', { type: 'button', className: 'dl-ibtn', title: '关闭', onClick: props.onCancel }, h(Icon, { name: 'close', size: 16 }))
      )
      if (confirmMsg) {
        return h('div', { className: 'dl-modal-mask', onClick: props.onCancel },
          h('div', { className: 'dl-modal dl-wiz', onClick: function (e) { e.stopPropagation() } },
            head,
            h('div', { className: 'dl-wiz-conf' }, confirmMsg),
            h('div', { className: 'dl-wiz-f' },
              h('span', { className: 'sp' }),
              h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: props.onCancel }, '先不生成'),
              h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: function () { submit(true) } }, busy ? '生成中…' : '覆盖，重新生成')
            ),
            err ? h('div', { className: 'dl-wiz-err' }, err) : null
          )
        )
      }
      var modelChoice = props.modelAvailable ? h('label',{className:'dl-consent'},
        h('input',{type:'checkbox',checked:allowModel,disabled:busy,onChange:function(e){setAllowModel(e.target.checked)}}),
        '使用已配置的模型',h('small',null,'默认在本地生成。勾选后，点击生成会将人物、事件、引文等整理素材和补充回答发给该模型，可能产生费用。')) :
        h('p',{className:'dl-consent'},'本次使用本地规则生成草稿，不发送资料。')
      if (!qs.length) {
        return h('div', { className: 'dl-modal-mask', onClick: props.onCancel },
          h('div', { className: 'dl-modal dl-wiz', onClick: function (e) { e.stopPropagation() } },
            head,
            props.subtitle ? h('div', { className: 'dl-per-empty', style: { marginBottom: 10 } }, props.subtitle) : null, modelChoice,
            h('div', { className: 'dl-wiz-f' },
              h('span', { className: 'sp' }),
              h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: props.onCancel }, '取消'),
              h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: function () { submit(false) } }, busy ? h(Fragment, null, h(Spinner, null), '正在生成…') : '开始生成')
            ),
            err ? h('div', { className: 'dl-wiz-err' }, err) : null
          )
        )
      }
      var cur = answers[step] || { q: qs[step].q, val: '' }
      var last = step >= qs.length - 1
      var next = function () {
        if (last) submit(false)
        else setStep(step + 1)
      }
      var skip = function () {
        setVal(step, '')
        if (last) submit(false,step)
        else setStep(step + 1)
      }
      return h('div', { className: 'dl-modal-mask', onClick: props.onCancel },
        h('div', { className: 'dl-modal dl-wiz', onClick: function (e) { e.stopPropagation() } },
          head,
          props.subtitle ? h('div', { className: 'dl-per-empty', style: { marginBottom: 10 } }, props.subtitle) : null, modelChoice,
          h('div', { className: 'dl-wiz-step' }, '第 ' + (step + 1) + ' / ' + qs.length + ' 问 · 都可以跳过'),
          h('div', { className: 'dl-wiz-q' }, cur.q),
          h('div', { className: 'dl-wiz-opts' },
            (qs[step].options || []).map(function (opt) {
              var on = cur.val === opt
              return h('button', { key: opt, type: 'button', className: 'dl-wiz-opt', 'data-on': on ? 'true' : 'false', disabled: busy, onClick: function () { setVal(step, on ? '' : opt) } }, opt)
            })
          ),
          h('textarea', { value: cur.val, placeholder: '也可以自己写两句（可空）', disabled: busy, onChange: function (e) { setVal(step, e.target.value) } }),
          h('div', { className: 'dl-wiz-f' },
            h('button', { type: 'button', className: 'dl-linkbtn', disabled: busy, onClick: function () { submit(false) } }, '跳过提问，直接生成'),
            h('span', { className: 'sp' }),
            h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: skip }, '跳过'),
            h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: next }, busy ? h(Fragment, null, h(Spinner, null), '生成中…') : (last ? '开始生成' : '下一步'))
          ),
          err ? h('div', { className: 'dl-wiz-err' }, err) : null
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* profile tab                                                         */
    /* ------------------------------------------------------------------ */
    function ProfileTab(props) {
      var snap = props.snap
      var profile = snap.profile || { sections: [] }
      var persona = snap.personas && snap.personas.self ? snap.personas.self : null
      var ePair = useState(false)
      var editing = ePair[0]
      var setEditing = ePair[1]
      var fPair = useState(null)
      var form = fPair[0]
      var setForm = fPair[1]
      var bPair = useState(false)
      var saving = bPair[0]
      var setSaving = bPair[1]
      var errPair = useState('')
      var err = errPair[0]
      var setErr = errPair[1]

      var startEdit = function () {
        var src = persona || { sections: [], questions: [], decisions: [] }
        setForm({
          sections: (src.sections || []).map(function (s) { return { title: s.title || '', body: s.body || '' } }),
          questions: (src.questions || []).join('\n'),
          decisions: (src.decisions || []).map(function (d) { return (d.title || '') + '｜' + (d.body || '') }).join('\n'),
        })
        setErr('')
        setEditing(true)
      }
      var cancelEdit = function () { setEditing(false); setErr(''); setForm(null) }
      var patchSec = function (i, k, v) {
        setForm(function (old) {
          return Object.assign({}, old, { sections: old.sections.map(function (s, j) { if (j !== i) return s; var n = Object.assign({}, s); n[k] = v; return n }) })
        })
      }
      var addSec = function () {
        setForm(function (old) { return Object.assign({}, old, { sections: (old.sections || []).concat([{ title: '', body: '' }]) }) })
      }
      var delSec = function (i) {
        setForm(function (old) { return Object.assign({}, old, { sections: (old.sections || []).filter(function (_, j) { return j !== i }) }) })
      }
      var save = function () {
        if (!form || saving) return
        var sections = (form.sections || [])
          .map(function (s) { return { title: String(s.title || '').trim(), body: String(s.body || '').trim() } })
          .filter(function (s) { return s.title && s.body })
        if (!sections.length) { setErr('至少写一节：一个小标题 + 一段话'); return }
        var questions = String(form.questions || '').split('\n').map(function (x) { return x.trim() }).filter(Boolean)
        var decisions = String(form.decisions || '').split('\n').map(function (line) {
          var at = line.search(/[｜|]/)
          if (at < 0) return { title: line.trim(), body: '' }
          return { title: line.slice(0, at).trim(), body: line.slice(at + 1).trim() }
        }).filter(function (d) { return d.title && d.body })
        setSaving(true)
        setErr('')
        Promise.resolve(props.onSavePersona({ target: 'self', patch: { sections: sections, questions: questions, decisions: decisions } })).then(function () {
          setSaving(false)
          setEditing(false)
        }).catch(function (e) {
          setSaving(false)
          setErr(e && e.message ? e.message : '保存失败')
        })
      }

      var view = persona ? h('div', null,
        (persona.sections || []).map(function (s, i) {
          return h('div', { key: i, className: 'dl-per-sec' },
            h('div', { className: 'dl-per-sec-t' }, s.title),
            h('div', { className: 'dl-per-sec-b' }, s.body)
          )
        }),
        persona.questions && persona.questions.length ? h('div', { className: 'dl-per-sec' },
          h('div', { className: 'dl-per-sec-t' }, '值得想一想的问题'),
          h('ul', { className: 'dl-per-list' }, persona.questions.map(function (q, i) { return h('li', { key: i }, q) }))
        ) : null,
        persona.decisions && persona.decisions.length ? h('div', { className: 'dl-per-sec' },
          h('div', { className: 'dl-per-sec-t' }, '做决定时可以对照的几条'),
          persona.decisions.map(function (d, i) {
            return h('div', { key: i, className: 'dl-per-dec' }, h('b', null, d.title), h('span', null, d.body))
          })
        ) : null
      ) : h('div', { className: 'dl-per-empty' }, '还没有你的画像。点「生成我的画像」，先回答两三个小问题（都可以跳过），它会写成一段可以读、可以改的文字；也可以自己手写一份。')

      var editView = form ? h('div', null,
        h('div', { className: 'dl-peredit-l', style: { marginTop: 0 } }, '分节（小标题 + 一段话）'),
        (form.sections || []).map(function (s, i) {
          return h('div', { key: i, className: 'dl-peredit-sec' },
            h('div', { className: 'dl-peredit-sec-h' },
              h('input', { value: s.title, placeholder: '小标题，如：我在关系里的样子', onChange: function (e) { patchSec(i, 'title', e.target.value) } }),
              h('button', { type: 'button', className: 'dl-x', title: '删掉这一节', onClick: function () { delSec(i) } }, h(Icon, { name: 'minus', size: 14 }))
            ),
            h('textarea', { value: s.body, placeholder: '写给自己看的一段话', onChange: function (e) { patchSec(i, 'body', e.target.value) } })
          )
        }),
        h('button', { type: 'button', className: 'dl-add', onClick: addSec }, h(Icon, { name: 'plus', size: 12 }), '加一节'),
        h('div', { className: 'dl-peredit-l' }, '值得想一想的问题（每行一条）'),
        h('textarea', { className: 'dl-peredit-f', value: form.questions, placeholder: '一行一个问题', onChange: function (e) { setForm(Object.assign({}, form, { questions: e.target.value })) } }),
        h('div', { className: 'dl-peredit-l' }, '做决定时可以对照的几条（每行一条，「标题｜内容」）'),
        h('textarea', { className: 'dl-peredit-f', value: form.decisions, placeholder: '要不要把话说开｜问自己：我想要的是对方认错，还是想让对方知道我的感受？', onChange: function (e) { setForm(Object.assign({}, form, { decisions: e.target.value })) } }),
        err ? h('div', { className: 'dl-formerr', style: { marginTop: 8 } }, err) : null,
        h('div', { className: 'dl-form-a', style: { marginTop: 10 } },
          h('button', { type: 'button', className: 'dl-btn', disabled: saving, onClick: cancelEdit }, '取消'),
          h('button', { type: 'button', className: 'dl-btn primary', disabled: saving, onClick: save }, saving ? '保存中…' : '保存')
        )
      ) : null

      var hero = h('section', { className: 'dl-per-hero' },
        h('div', { className: 'dl-per-h' },
          h('div', { className: 'dl-per-t' }, '我的画像'),
          persona && !editing ? h(PersonaSource, { p: persona }) : null,
          persona && persona.edited && !editing ? h('span', { className: 'dl-src' }, '你改过') : null,
          editing ? null : (persona
            ? h(Fragment, null,
                h('button', { type: 'button', className: 'dl-btn', onClick: function () { props.onOpenWizard('self') } }, h(Icon, { name: 'sparkle', size: 13 }), '重新生成'),
                h('button', { type: 'button', className: 'dl-btn', onClick: startEdit }, h(Icon, { name: 'pen', size: 13 }), '改一改'))
            : h(Fragment, null,
                h('button', { type: 'button', className: 'dl-btn primary', onClick: function () { props.onOpenWizard('self') } }, h(Icon, { name: 'sparkle', size: 13 }), '生成我的画像'),
                h('button', { type: 'button', className: 'dl-btn', onClick: startEdit }, h(Icon, { name: 'pen', size: 13 }), '手写一份')))
        ),
        editing ? editView : view
      )

      var ruleSections = (profile.sections || []).filter(function (s) { return !/速览/.test(s.title || '') })
      var details = h('details', { className: 'dl-details-d' },
        h('summary', null, h(Icon, { name: 'book', size: 13 }), '从日记里提取的细节底稿 · ' + ruleSections.length + ' 节（带原文出处）'),
        h('div', { className: 'dl-profile-grid' },
          ruleSections.map(function (sec) {
            return h('section', { key: sec.no, className: 'dl-psec' },
              h('div', { className: 'dl-psec-h' },
                h('div', { className: 'dl-psec-n' }, String(sec.no).padStart(2, '0')),
                h('div', { className: 'dl-psec-t' }, sec.title)
              ),
              (sec.items || []).map(function (item, i) {
                return h('div', { key: i, className: 'dl-pitem' },
                  h('div', { className: 'dl-pitem-t' }, h(Tag, { tag: item.tag }), h('span', null, item.text)),
                  (item.quotes || []).map(function (q, j) { return h(QuoteInline, { key: j, q: q }) })
                )
              })
            )
          })
        )
      )
      return h(Fragment, null, hero, details)
    }

    /* ------------------------------------------------------------------ */
    /* recall + chat import (P4)                                          */
    /* ------------------------------------------------------------------ */
    function RecallHome(props) {
      var mode = props.mode || 'home'
      var person = props.person || null
      var topics = props.topics || []
      var tabPair = useState(props.startImport ? 'import' : 'topics')
      var tab = tabPair[0]
      var setTab = tabPair[1]
      var errPair = useState('')
      var err = errPair[0]
      var setErr = errPair[1]
      var busyPair = useState(false)
      var busy = busyPair[0]
      var setBusy = busyPair[1]
      var filePair = useState(null)
      var file = filePair[0]
      var setFile = filePair[1]
      var textPair = useState('')
      var text = textPair[0]
      var setText = textPair[1]

      var doImport = function () {
        if (busy) return
        if (!file && !String(text || '').trim()) { setErr('先选一个聊天记录文件，或把内容粘贴在下面'); return }
        setBusy(true)
        setErr('')
        var run = function (body) {
          Promise.resolve(props.onImport(body)).then(function (res) {
            setBusy(false)
            if (res && res.ok) props.onDone(res)
            else setErr((res && res.message) || '没有识别到聊天消息')
          }).catch(function (e) {
            setBusy(false)
            setErr(e && e.message ? e.message : '导入失败')
          })
        }
        if (file) {
          var fr = new FileReader()
          fr.onload = function () { run({ text: String(fr.result || ''), fileName: file.name }) }
          fr.onerror = function () { setBusy(false); setErr('读取文件失败') }
          fr.readAsText(file)
        } else run({ text: text, fileName: '' })
      }

      var head = h('div', { className: 'dl-modal-h' },
        h('div', { className: 'dl-modal-t' }, tab === 'import' ? '导入聊天记录' : (mode === 'person' ? '补充 TA 的回忆 · ' + (person ? person.name : '') : '回忆一下')),
        h('button', { type: 'button', className: 'dl-ibtn', title: '关闭', onClick: props.onClose }, h(Icon, { name: 'close', size: 16 }))
      )

      if (tab === 'import') {
        return h('div', { className: 'dl-modal-mask', onClick: function () { if (!busy) props.onClose() } },
          h('div', { className: 'dl-modal dl-wiz wide', onClick: function (e) { e.stopPropagation() } },
            head,
            h('div', { className: 'dl-per-empty', style: { marginBottom: 12 } }, '支持微信 / QQ 风格的 txt、csv 和 json 对话导出。只在本机读取，写成 chat 文件夹里的一篇记录，进入你的记忆；不会上传。'),
            h('div', { className: 'dl-f' },
              h('label', null, '选择文件（.txt / .csv / .json）'),
              h('div', { className: 'dl-file' },
                h('input', { type: 'file', accept: '.txt,.csv,.json,.md,text/plain,application/json,text/csv', disabled: busy, onChange: function (e) { var f = e.target.files && e.target.files[0]; setFile(f || null); setErr('') } }),
                file ? h('span', null, file.name + ' · ' + Math.max(1, Math.round(file.size / 1024)) + ' KB') : h('span', null, '或者把内容粘贴到下面')
              )
            ),
            h('div', { className: 'dl-f' },
              h('label', null, '粘贴聊天内容（没有文件时用）'),
              h('textarea', { className: 'dl-peredit-f', style: { minHeight: 110 }, value: text, disabled: busy, placeholder: '例：\n2026-10-01 20:00 张三\n周末出来吃饭吗？\n2026-10-01 20:02 我：好啊', onChange: function (e) { setText(e.target.value) } })
            ),
            err ? h('div', { className: 'dl-wiz-err' }, err) : null,
            h('div', { className: 'dl-wiz-f' },
              h('button', { type: 'button', className: 'dl-linkbtn', disabled: busy, onClick: function () { setErr(''); setTab('topics') } }, '← 回到话题'),
              h('span', { className: 'sp' }),
              h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: props.onClose }, '取消'),
              h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: doImport }, busy ? h(Fragment, null, h(Spinner, null), '导入中…') : '开始导入')
            )
          )
        )
      }

      return h('div', { className: 'dl-modal-mask', onClick: props.onClose },
        h('div', { className: 'dl-modal dl-wiz wide', onClick: function (e) { e.stopPropagation() } },
          head,
          h('div', { className: 'dl-per-empty', style: { marginBottom: 4 } }, mode === 'person'
            ? '话题围着 ' + (person ? person.name : 'TA') + ' 转。一次只问一个问题，都可以跳过；写下的会存成一篇回忆，并进入你的记忆。'
            : '从一个具体的小画面开始。一次只问一个问题，都可以跳过；聊到哪儿算哪儿。'),
          h('div', { className: 'dl-topics' },
            topics.map(function (t) {
              return h('button', { key: t.id, type: 'button', className: 'dl-topic', onClick: function () { props.onPick(t) } },
                h('span', { className: 'dl-topic-t' }, t.title),
                h('span', { className: 'dl-topic-h' }, t.hook)
              )
            })
          ),
          mode === 'home' ? h('div', { className: 'dl-wiz-f' },
            h('button', { type: 'button', className: 'dl-linkbtn', onClick: function () { setErr(''); setTab('import') } }, '或者，导入历史聊天记录 →'),
            h('span', { className: 'sp' }),
            h('button', { type: 'button', className: 'dl-btn', onClick: props.onClose }, '先不用')
          ) : null
        )
      )
    }

    function RecallWizard(props) {
      var person = props.person || null
      var qPair = useState(null)
      var q = qPair[0]
      var setQ = qPair[1]
      var trailPair = useState([])
      var trail = trailPair[0]
      var setTrail = trailPair[1]
      var totalPair = useState(4)
      var total = totalPair[0]
      var setTotal = totalPair[1]
      var stepPair = useState(0)
      var step = stepPair[0]
      var setStep = stepPair[1]
      var valPair = useState('')
      var val = valPair[0]
      var setVal = valPair[1]
      var busyPair = useState(true)
      var busy = busyPair[0]
      var setBusy = busyPair[1]
      var errPair = useState('')
      var err = errPair[0]
      var setErr = errPair[1]
      var phasePair = useState('ask')
      var phase = phasePair[0]
      var setPhase = phasePair[1]
      var titlePair = useState(props.topicId === 'custom' ? '' : (props.topicTitle || ''))
      var title = titlePair[0]
      var setTitle = titlePair[1]
      var alive = useRef(true)
      useEffect(function () { alive.current = true; return function () { alive.current = false } }, [])

      var callNext = function (nextTrail, onDone) {
        setBusy(true)
        setErr('')
        Promise.resolve(props.onNext({ topicId: props.topicId, personName: person ? person.name : '', answers: nextTrail })).then(function (res) {
          if (!alive.current) return
          setBusy(false)
          if (!res || res.ok === false) { setErr((res && res.message) || '加载问题失败'); return }
          setTrail(nextTrail)
          if (res.done) { setPhase('finish'); return }
          setQ(res.question)
          setTotal(res.total || 5)
          setStep(res.step || 0)
          setVal('')
        }).catch(function (e) {
          if (!alive.current) return
          setBusy(false)
          setErr(e && e.message ? e.message : '加载问题失败')
        })
      }
      useEffect(function () { callNext([], null) }, [])

      var save = function () {
        if (busy) return
        var answers = trail.filter(function (x) { return String(x.a || '').trim() })
        if (!answers.length) { setErr('这次还没有写下任何内容，可以再说两句'); return }
        setBusy(true)
        setErr('')
        Promise.resolve(props.onSave({
          topicId: props.topicId,
          title: String(title || '').trim() || undefined,
          personId: person ? person.id : undefined,
          personName: person ? person.name : '',
          answers: answers,
        })).then(function (res) {
          if (!alive.current) return
          setBusy(false)
          if (!res || res.ok === false) { setErr((res && res.message) || '保存失败'); return }
          props.onDone(res)
        }).catch(function (e) {
          if (!alive.current) return
          setBusy(false)
          setErr(e && e.message ? e.message : '保存失败')
        })
      }

      var advance = function (skip) {
        if (busy || !q) return
        var a = skip ? '' : String(val || '').trim()
        var nextTrail = trail.concat([{ q: q.q, a: a }])
        callNext(nextTrail, null)
      }

      var hasAnswers = trail.some(function (x) { return String(x.a || '').trim() }) || String(val || '').trim().length > 0
      var head = h('div', { className: 'dl-modal-h' },
        h('div', null,
          h('div', { className: 'dl-modal-t' }, props.topicTitle || '回忆一下'),
          h('div', { style: { fontSize: 11.5, color: 'var(--dl-faint)', marginTop: 2 } }, person ? '和 ' + person.name + ' 一起想起来' : '一次只问一个问题 · 都可以跳过')
        ),
        h('button', { type: 'button', className: 'dl-ibtn', title: '关闭', onClick: function () { if (!busy) props.onClose() } }, h(Icon, { name: 'close', size: 16 }))
      )

      if (phase === 'finish') {
        return h('div', { className: 'dl-modal-mask', onClick: function () { if (!busy) props.onClose() } },
          h('div', { className: 'dl-modal dl-wiz', onClick: function (e) { e.stopPropagation() } },
            head,
            h('div', { className: 'dl-wiz-step' }, '聊完了'),
            h('div', { className: 'dl-wiz-q' }, '要把它留下来吗？'),
            h('div', { className: 'dl-finish' },
              '会存成一篇回忆（interviews 文件夹），也会进入你的记忆档案；之后能在「回忆」里回看或撤掉。',
              h('input', { value: title, placeholder: '给这段回忆起个名字（可留空）', onChange: function (e) { setTitle(e.target.value) } })
            ),
            err ? h('div', { className: 'dl-wiz-err' }, err) : null,
            h('div', { className: 'dl-wiz-f' },
              h('button', { type: 'button', className: 'dl-linkbtn', disabled: busy, onClick: props.onClose }, '先不存'),
              h('span', { className: 'sp' }),
              h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: save }, busy ? h(Fragment, null, h(Spinner, null), '保存中…') : '存下来')
            )
          )
        )
      }

      if (!q) {
        return h('div', { className: 'dl-modal-mask', onClick: function () { if (!busy) props.onClose() } },
          h('div', { className: 'dl-modal dl-wiz', onClick: function (e) { e.stopPropagation() } },
            head,
            err ? h('div', { className: 'dl-wiz-err' }, err) : h('div', { className: 'dl-per-empty' }, busy ? '正在想从哪儿问起…' : ''),
            h('div', { className: 'dl-wiz-f' },
              h('span', { className: 'sp' }),
              h('button', { type: 'button', className: 'dl-btn', onClick: props.onClose }, '关闭')
            )
          )
        )
      }

      return h('div', { className: 'dl-modal-mask', onClick: function () { if (!busy) props.onClose() } },
        h('div', { className: 'dl-modal dl-wiz', onClick: function (e) { e.stopPropagation() } },
          head,
          h('div', { className: 'dl-wizdots' },
            Array.from({ length: Math.max(1, total) }).map(function (_, i) {
              return h('span', { key: i, className: 'dl-wizdot', 'data-on': i <= step ? 'true' : 'false' })
            })
          ),
          h('div', { className: 'dl-wiz-step' }, '第 ' + (step + 1) + ' / ' + total + ' 问 · 可以跳过'),
          h('div', { className: 'dl-wiz-q' }, q.q),
          (q.options || []).length ? h('div', { className: 'dl-wiz-opts' },
            q.options.map(function (opt) {
              var on = val === opt
              return h('button', { key: opt, type: 'button', className: 'dl-wiz-opt', 'data-on': on ? 'true' : 'false', disabled: busy, onClick: function () { setVal(on ? '' : opt) } }, opt)
            })
          ) : null,
          h('textarea', { value: val, placeholder: q.placeholder || '用自己的话写两句，也可以跳过', disabled: busy, onChange: function (e) { setVal(e.target.value) } }),
          err ? h('div', { className: 'dl-wiz-err' }, err) : null,
          h('div', { className: 'dl-wiz-f' },
            h('span', null,
              h('button', { type: 'button', className: 'dl-linkbtn', disabled: busy, onClick: props.onBack }, '换一个话题'),
              hasAnswers ? h(Fragment, null,
                h('span', { style: { color: 'var(--dl-faint)', margin: '0 8px' } }, '·'),
                h('button', { type: 'button', className: 'dl-linkbtn', disabled: busy, onClick: function () {
                  var add = q && String(val || '').trim() ? trail.concat([{ q: q.q, a: String(val).trim() }]) : trail
                  setTrail(add); setPhase('finish'); setErr('')
                } }, '先到这里')
              ) : null
            ),
            h('span', { className: 'sp' }),
            h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: function () { advance(true) } }, '跳过'),
            h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: function () { advance(false) } }, busy ? h(Fragment, null, h(Spinner, null), '下一步') : (q.last ? '答完了' : '下一步'))
          )
        )
      )
    }

    function NewPersonModal(props) {
      var namePair = useState('')
      var name = namePair[0]
      var setName = namePair[1]
      var relPair = useState('friend')
      var rel = relPair[0]
      var setRel = relPair[1]
      var busyPair = useState(false)
      var busy = busyPair[0]
      var setBusy = busyPair[1]
      var errPair = useState('')
      var err = errPair[0]
      var setErr = errPair[1]
      var submit = function (openRecall) {
        if (busy) return
        var n = String(name || '').trim()
        if (!n) { setErr('先写个名字吧'); return }
        setBusy(true)
        setErr('')
        Promise.resolve(props.onCreate({ name: n, relation: rel })).then(function (res) {
          setBusy(false)
          if (!res || res.ok === false) { setErr((res && res.message) || '创建失败'); return }
          props.onDone(res, openRecall)
        }).catch(function (e) {
          setBusy(false)
          setErr(e && e.message ? e.message : '创建失败')
        })
      }
      return h('div', { className: 'dl-modal-mask', onClick: function () { if (!busy) props.onClose() } },
        h('div', { className: 'dl-modal dl-wiz', onClick: function (e) { e.stopPropagation() } },
          h('div', { className: 'dl-modal-h' },
            h('div', { className: 'dl-modal-t' }, '新建一张人物卡'),
            h('button', { type: 'button', className: 'dl-ibtn', title: '关闭', onClick: function () { if (!busy) props.onClose() } }, h(Icon, { name: 'close', size: 16 }))
          ),
          h('div', { className: 'dl-per-empty', style: { marginBottom: 10 } }, '先写下 TA 是谁、你们是什么关系；接着可以顺手记一件 TA 的小事，也可以先跳过去慢慢补。'),
          h('div', { className: 'dl-f' },
            h('label', null, '姓名'),
            h('input', { autoFocus: true, value: name, placeholder: 'TA 的名字', onChange: function (e) { setName(e.target.value) }, onKeyDown: function (e) { if (e.key === 'Enter') submit(true) } })
          ),
          h('div', { className: 'dl-f' },
            h('label', null, '关系'),
            h('div', { className: 'dl-wiz-opts', style: { marginBottom: 0 } },
              REL_ORDER.map(function (r) {
                return h('button', { key: r, type: 'button', className: 'dl-wiz-opt', 'data-on': rel === r ? 'true' : 'false', disabled: busy, onClick: function () { setRel(r) } }, REL[r].label)
              })
            )
          ),
          err ? h('div', { className: 'dl-wiz-err' }, err) : null,
          h('div', { className: 'dl-wiz-f' },
            h('button', { type: 'button', className: 'dl-linkbtn', disabled: busy, onClick: function () { submit(false) } }, '先只建卡'),
            h('span', { className: 'sp' }),
            h('button', { type: 'button', className: 'dl-btn', disabled: busy, onClick: props.onClose }, '取消'),
            h('button', { type: 'button', className: 'dl-btn primary', disabled: busy, onClick: function () { submit(true) } }, busy ? '创建中…' : '下一步：记一件小事')
          )
        )
      )
    }

    function MemoriesTab(props) {
      var snap = props.snap
      var sources = snap.sources || []
      var freshRef = useRef(null)
      useEffect(function(){ if(props.focusFile && freshRef.current) freshRef.current.scrollIntoView({block:'nearest'}) },[props.focusFile])
      var openPair = useState({})
      var open = openPair[0]
      var setOpen = openPair[1]
      var confirmPair = useState('')
      var confirmFile = confirmPair[0]
      var setConfirmFile = confirmPair[1]
      var toggle = function (f) { setOpen(function (old) { var n = Object.assign({}, old); n[f] = !n[f]; return n }) }

      var bar = h('div', { className: 'dl-mem-bar' },
        h('button', { type: 'button', className: 'dl-btn primary', onClick: props.onRecall }, h(Icon, { name: 'chat', size: 14 }), '回忆一下'),
        h('button', { type: 'button', className: 'dl-btn', onClick: function () { props.onImport() } }, h(Icon, { name: 'plus', size: 13 }), '导入聊天记录'),
        h('span', { style: { marginLeft: 'auto', fontSize: 11.5, color: 'var(--dl-faint)' } }, sources.length ? ('回忆 ' + sources.filter(function (x) { return x.kind === 'recall' }).length + ' 篇 · 聊天 ' + sources.filter(function (x) { return x.kind === 'chat' }).length + ' 份') : '')
      )
      if (!sources.length) {
        return h(Fragment, null, bar,
          h('div', { className: 'dl-mem-empty' },
            h('div', { className: 'dl-mem-h', style: { justifyContent: 'center' } }, h(Icon, { name: 'chat', size: 20 })),
            h('h3', null, '还没有记下的回忆'),
            h('p', null, '从一个具体的小画面开始：高中晚自习的灯、搬过的城市、最近一次吵架。一次只问一个问题，写成一篇可以读、可以改的回忆；也可以把历史聊天记录导进来。'),
            h('div', { style: { display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' } },
              h('button', { type: 'button', className: 'dl-btn primary', onClick: props.onRecall }, h(Icon, { name: 'chat', size: 14 }), '开始回忆'),
              h('button', { type: 'button', className: 'dl-btn', onClick: function () { props.onImport() } }, '导入聊天记录')
            )
          )
        )
      }
      return h(Fragment, null, bar,
        sources.map(function (s) {
          var isChat = s.kind === 'chat'
          var expanded = !!open[s.file]
          var items = isChat ? (s.items || []) : []
          var shown = expanded ? items : items.slice(0, 10)
          return h('div', { key: s.file, className: 'dl-mem-card', ref:s.file===props.focusFile?freshRef:null,'data-new':s.file===props.focusFile?'true':undefined },
            h('div', { className: 'dl-mem-h' },
              h('span', { className: 'dl-mem-k' + (isChat ? ' chat' : '') }, isChat ? '聊天' : '回忆'),
              h('span', { className: 'dl-mem-d' }, shortDate(s.date)), s.file===props.focusFile?h('b', {className:'dl-mem-d'}, '刚刚存入'):null,
              h('span', { className: 'dl-mem-t' }, String(s.title || '').replace(/^回忆 · /, '').replace(/^聊天记录 · /, '')),
              h('div', { className: 'dl-mem-act' },
                !isChat ? h('button', { type: 'button', className: 'dl-edit-link', title: '把这段回忆记成时间线上的一件事', onClick: function () { props.onCreateTimeline({ title: String(s.title || '').replace(/^回忆 · /, '').slice(0, 24) || '一段回忆', summary: (s.turns && s.turns[0] && s.turns[0].a || '').slice(0, 80), why: '', period: '', type: 'other', people: (s.people || []).slice() }) } }, h(Icon, { name: 'clock', size: 12 }), '记到时间线') : null,
                h('button', { type: 'button', className: 'dl-edit-link', style: confirmFile === s.file ? { color: 'var(--dl-err)' } : null, onClick: function () {
                  if (confirmFile === s.file) { setConfirmFile(''); props.onArchive(s.file) }
                  else setConfirmFile(s.file)
                } }, confirmFile === s.file ? '再点一次：移到回收站' : '撤掉')
              )
            ),
            (s.peopleNames || []).length ? h('div', { className: 'dl-mem-h', style: { marginBottom: 8, gap: 6 } },
              (s.peopleNames || []).map(function (nm, i) {
                var pid = (s.people || [])[i]
                return h('button', { key: i, type: 'button', className: 'dl-mem-person', onClick: function () { if (pid && props.onOpenPerson) props.onOpenPerson(pid) } }, nm)
              })
            ) : null,
            isChat
              ? h(Fragment, null,
                  h('div', { className: 'dl-mem-turns' },
                    shown.map(function (m, i) {
                      return h('div', { key: i, className: 'dl-mem-line' },
                        m.time ? h('span', { className: 'tm' }, m.time.replace(/^\d{4}-/, '')) : h('span', { className: 'tm' }, ''),
                        h('span', { className: 'sp' }, m.speaker),
                        h('span', null, m.text)
                      )
                    })
                  ),
                  items.length > 10 ? h('button', { type: 'button', className: 'dl-mem-more', onClick: function () { toggle(s.file) } }, expanded ? '收起' : ('展开另外 ' + (items.length - 10) + ' 条（共 ' + (s.count || items.length) + ' 条）')) : null
                )
              : h('div', { className: 'dl-mem-turns' },
                  (s.turns || []).map(function (t, i) {
                    return h('div', { key: i, className: 'dl-mem-turn' },
                      h('div', { className: 'dl-mem-q' }, t.q),
                      h('div', { className: 'dl-mem-a' }, t.a || '（跳过）')
                    )
                  })
                )
          )
        })
      )
    }

    /* ------------------------------------------------------------------ */
    /* review tab                                                          */
    /* ------------------------------------------------------------------ */
    function ReviewTab(props) {
      var snap = props.snap
      var questions = snap.openQuestions || []
      var reviews = snap.reviews || {}
      var filterPair = useState('open')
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
        h('p', { className: 'dl-sub dl-introtext' }, '逐条核对整理时留下的问题。标记只记录你的处理进度，不会改写日记、人物卡或时间线。'),
        h('div', { className: 'dl-bar' },
          h('div', { className: 'dl-chips' },
            [['all', '全部'], ['open', '待处理'], ['confirmed', '已确认'], ['ignored', '已忽略']].map(function (x) {
              return h('button', { key: x[0], type: 'button', className: 'dl-chip', 'data-on': filter === x[0] ? 'true' : 'false', onClick: function () { setFilter(x[0]) } }, x[1], ' ', h('i', null, String(counts[x[0]])))
            })
          ),
          h('button', { type: 'button', className: 'dl-btn', onClick: copyAll, disabled: counts.open === 0, style: { marginLeft: 'auto' } },
            h(Icon, { name: copied ? 'check' : 'copy', size: 13 }), copied ? '已复制到剪贴板' : '复制待处理清单'
          )
        ),
        list.length === 0 ? h('div', { className: 'dl-empty' }, h('b', null, filter === 'open' ? '没有待处理的问题' : '这个分类还没有条目'), filter === 'open' ? '所有问题都处理完了，可以切到「全部」回看' : '换个筛选条件看看') : h('div', { className: 'dl-qs' },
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
                h('button', { type: 'button', className: 'dl-q-act', 'data-on': st === 'confirmed' ? 'confirmed' : undefined, onClick: function () { props.onReview(q.key, st === 'confirmed' ? 'open' : 'confirmed') } }, h(Icon, { name: 'check', size: 13 }), st === 'confirmed' ? '撤回确认' : '标记已确认'),
                h('button', { type: 'button', className: 'dl-q-act', 'data-on': st === 'ignored' ? 'ignored' : undefined, onClick: function () { props.onReview(q.key, st === 'ignored' ? 'open' : 'ignored') } }, h(Icon, { name: 'minus', size: 13 }), st === 'ignored' ? '恢复待处理' : '忽略'),
                st !== 'open' ? h('span', { style: { fontSize: 11, color: 'var(--dl-faint)' } }, st === 'confirmed' ? '你已核对这条问题' : '已忽略：不再提示') : null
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
      var [sample,setSample] = useState(null)
      var [sampleOpen,setSampleOpen] = useState(false)
      var [sampleLoading,setSampleLoading] = useState(false)
      var revealSample=function() {
        var next=!sampleOpen; setSampleOpen(next)
        if(!next || sample || sampleLoading) return
        setSampleLoading(true)
        props.onDemo().then(setSample).catch(function(){setSample({ok:false,message:'示例暂不可读，仍可打开自己的档案。'})}).finally(function(){setSampleLoading(false)})
      }
      var changeDiary = function (v) {
        setDiary(v)
        if (diary === (st.diaryDir || '') && v !== diary) { setCfg(''); setOut('') }
      }
      var submit = function (e) {
        e.preventDefault()
        if (diary.trim() && !props.busy) props.onSetup({diaryDir:diary.trim(),configPath:cfg.trim(),outDir:out.trim()})
      }
      var msg=props.error || (props.snap && !props.snap.needsSetup && props.snap.error)
      return h('div',{className:'dl-center'},h('form',{className:'dl-onb',onSubmit:submit},
        h('div',{className:'dl-kicker'},'REMEMLIFE  /  生活档案'),
        h('h2',null,'打开我的生活档案'),
        h('p',null,'从写过的日记里，找回一个人、一件事，再用自己的话补上记忆。也可以从空文件夹开始，之后导入聊天或写下一段回忆。'),
        h('button',{className:'dl-btn',type:'button','aria-expanded':sampleOpen,'aria-controls':'dl-demo-preview',onClick:revealSample},h(Icon,{name:'book',size:13}),sampleOpen?'收起示例':'先看虚构示例'),
        sampleOpen?h('section',{className:'dl-sample',id:'dl-demo-preview','aria-live':'polite'},
          h('div',{className:'dl-kicker'},'虚构示例  /  不加入你的档案'),
          sampleLoading?h('p',null,'正在翻开示例…'):sample&&sample.ok?h(Fragment,null,
            h('h3',null,sample.title),h('small',null,[sample.period,(sample.people||[]).join('、')].filter(Boolean).join(' · ')),
            sample.summary && sample.summary!==sample.title?h('p',null,sample.summary):null,
            (sample.evidence||[]).length?h(EvidenceFold,{rows:sample.evidence}):null):h('p',null,(sample&&sample.message)||'示例暂不可读。')):null,
        h('div',{className:'dl-field'},
          h('label',{htmlFor:'dl-diary-path'},'档案文件夹'),
          h('input',{id:'dl-diary-path',type:'text',required:true,value:diary,placeholder:'例如 D:/我的日记',onChange:function(e){changeDiary(e.target.value)}}),
          h('small',null,'填写运行 DSH 的电脑上已存在的文件夹绝对路径。支持目录内或 raw/ 下的 Markdown、TXT。')),
        h('details',{className:'dl-more-paths'},h('summary',null,'高级：人物配置和输出位置'),
          h('div',{className:'dl-field'},h('label',{htmlFor:'dl-cfg-path'},'人物配置（选填）'),h('input',{id:'dl-cfg-path',value:cfg,placeholder:'默认：档案目录/rememlife.config.json',onChange:function(e){setCfg(e.target.value)}})),
          h('div',{className:'dl-field'},h('label',{htmlFor:'dl-out-path'},'整理结果目录（选填）'),h('input',{id:'dl-out-path',value:out,placeholder:'默认：档案目录/output-rules',onChange:function(e){setOut(e.target.value)}}))),
        h('p',null,'这一步只在 DSH 主机上整理，不调用模型、不改写日记原文。已有整理结果会直接打开。'),
        msg?h('div',{className:'dl-banner err',role:'alert'},msg):null,
        h('div',{className:'dl-onb-a'},h('button',{className:'dl-btn',type:'button',disabled:props.busy,onClick:props.onCancel},'取消'),
          h('button',{className:'dl-btn primary',type:'submit',disabled:props.busy||!diary.trim()},props.busy?h(Spinner):h(Icon,{name:'book',size:14}),props.busy?'正在打开…':'打开档案'))))
    }

    function EvidenceFold(props) {
      return h('details',{className:'dl-proof'},h('summary',null,'查看原文出处'),
        props.rows.map(function(row,i){return h(QuoteItem,{key:i,q:row})}))
    }
    function openQuestions(snap) {
      return (snap.openQuestions || []).filter(function(q) {
        var r=(snap.reviews || {})[q.key]; return !r || r.status==='open'
      })
    }
    function ArchiveFront(props) {
      var s=props.snap || {}
      var pos=useState(0), list=useMemo(function(){return (s.timeline||[]).slice().sort(function(a,b){
        return tlSortKey(b).localeCompare(tlSortKey(a)) || String(b.date||'').localeCompare(String(a.date||''))
      })},[s.timeline])
      var t=list.length?list[pos[0]%list.length]:null, asks=openQuestions(s)
      var person=!t && (s.people||[]).find(function(p){return p.edited || p.createdByUser || p.impression}) || (!t && (s.people||[])[0])
      var refs=t?t.evidence:(person && person.evidence)
      var way=function(icon,title,detail,fn) {
        return h('button',{className:'dl-way',type:'button',onClick:fn},h(Icon,{name:icon,size:18}),h('span',null,h('b',null,title),h('small',null,detail)),h(Icon,{name:'arrow',size:13}))
      }
      var time=t && !t.undated ? (t.period||t.date||'时间待补') : '时间待补'
      var detail=t && t.summary && t.summary!==t.title?t.summary:(t && t.why)
      return h('section',{className:'dl-front','aria-label':'档案扉页'},
        h('div',{className:'dl-kicker'},'REMEMLIFE  /  个人档案'),h('h1',{className:'dl-front-title'},'我的生活档案'),
        h('p',{className:'dl-sub'},'翻回一段往事，或趁还记得，把今天想起的细节留下来。'),
        h('div',{className:'dl-front-grid'},
          h('article',{className:'dl-leaf','aria-label':'回看一段往事'},
            h('div',{className:'dl-leaf-meta'},h(Icon,{name:'book',size:16}),h('strong',null,t?'从时间线翻到的一页':person?'从档案里翻到的人物':'写下第一段往事'),t?h('span',null,time):null),
            h('h2',null,t?t.title:person?person.name:'第一段想留下的往事是什么？'),
            h('p',null,t?(detail || '这件事还有哪些细节，是只有你知道的？'):person?(person.impression||person.tagline||'可以翻开人物卡，补上你们怎么认识、一起经历了什么。'):'可以是一件大事，也可以从一个人、一间教室或一顿晚饭说起。'),
            t?h('small',null,t.custom?'你记下的事件':(t.edited?'你修订过的事件':'从资料中整理，细节由你核对')):null,
            refs && refs.length?h(EvidenceFold,{key:t?t.id:person.id,rows:refs}):null,
            h('div',{className:'dl-front-foot'},h('button',{className:'dl-btn primary',type:'button',onClick:t?function(){props.onEdit(t)}:person?function(){props.onPerson(person)}:props.onRecall},h(Icon,{name:t?'pen':person?'users':'chat',size:13}),t?'修订这件事':person?'翻开这张人物卡':'写下第一段回忆'),
              list.length>1?h('button',{className:'dl-btn',type:'button',onClick:function(){pos[1](function(i){return i+1})}},'换一段往事'):null)),
          h('section',{className:'dl-ways'},h('h2',null,'今天想做什么？'),
            way('chat','补写一段回忆','选一个话题，跟着问题慢慢想。',props.onRecall),
            way('plus','导入一段聊天','把已有的对话整理成能回看的记录。',props.onImport),
            way('users','翻翻人物卡','找到熟悉的人，补上你对 TA 的印象。',function(){props.go('people')}),
            way('layers','看看我的画像','先读或写下对自己的理解，随时可改。',function(){props.go('profile')}))),
        asks.length?h('div',{className:'dl-revisit'},h(Icon,{name:'help',size:17}),
          h('span',null,h('strong',null,'有 '+asks.length+' 个问题等你核对'),h('small',null,'名字、日期或关系拿不准时，留下你的判断。')),h('button',{className:'dl-btn',type:'button',onClick:function(){props.go('review')}},'去核对')):null)
    }
    /* ------------------------------------------------------------------ */
    /* overlay root                                                        */
    /* ------------------------------------------------------------------ */
    var TAB_KEYS = ['home', 'people', 'graph', 'timeline', 'memories', 'profile', 'review']
    function parseHash() {
      try {
        var m = /rememlife(?:\/([a-z]+))?(?:\/([^/?#]+))?(?:\/(edit))?/.exec(String((typeof location !== 'undefined' && location.hash) || ''))
        if (m) {
          return {
            tab: m[1] && TAB_KEYS.indexOf(m[1]) >= 0 ? m[1] : 'home',
            personId: m[2] ? decodeURIComponent(m[2]) : null,
            edit: m[3] === 'edit',
          }
        }
      } catch (e) { /* ignore */ }
      return { tab: 'home', personId: null, edit: false }
    }
    function tabFromHash() { return parseHash().tab }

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
      var drawerEditPair = useState(false)
      var drawerEdit = drawerEditPair[0]
      var setDrawerEdit = drawerEditPair[1]
      var wizPair = useState(null)
      var personaWizard = wizPair[0]
      var setPersonaWizard = wizPair[1]
      var recallHomePair = useState(null)
      var recallHome = recallHomePair[0]
      var setRecallHome = recallHomePair[1]
      var recallWizPair = useState(null)
      var recallWizard = recallWizPair[0]
      var setRecallWizard = recallWizPair[1]
      var newPersonPair = useState(false)
      var newPerson = newPersonPair[0]
      var setNewPerson = newPersonPair[1]
      var tdraftPair = useState(null)
      var timelineDraft = tdraftPair[0]
      var setTimelineDraft = tdraftPair[1]
      var openDrawer = function (person, edit) { setDrawer(person); setDrawerEdit(!!edit) }
      var hashTickPair = useState(0)
      var hashTick = hashTickPair[0]
      var setHashTick = hashTickPair[1]
      var lastDeep = useRef('')
      var [focusFile,setFocusFile] = useState('')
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
        if (open) { lastDeep.current = ''; setDrawer(null); setDrawerEdit(false); setSel(null); setShowSetup(false); setRecallHome(null); setRecallWizard(null); setNewPerson(false); setTimelineDraft(null); setTab(tabFromHash()); load() }
      }, [open, load])
      useEffect(function () {
        if (!open) return
        var onHash = function () { lastDeep.current = ''; setTab(tabFromHash()); setHashTick(function (n) { return n + 1 }) }
        window.addEventListener('hashchange', onHash)
        return function () { window.removeEventListener('hashchange', onHash) }
      }, [open])
      // Deep link: #rememlife/people/p5 (open person) or #rememlife/people/p5/edit
      useEffect(function () {
        if (!open || !snap || !snap.people) return
        var h = parseHash()
        var sig = h.personId ? h.personId + (h.edit ? ':edit' : '') : ''
        if (!sig || sig === lastDeep.current) return
        var p = (snap.people || []).find(function (x) { return x.id === h.personId })
        if (!p) return
        lastDeep.current = sig
        setTab(h.tab)
        setDrawer(p)
        setDrawerEdit(h.edit)
      }, [open, snap, hashTick])
      useEffect(function () {
        if (!open) return
        var onKey = function (e) {
          if (e.key !== 'Escape') return
          if (recallHome) setRecallHome(null)
          else if (recallWizard) setRecallWizard(null)
          else if (newPerson) setNewPerson(false)
          else if (timelineDraft) setTimelineDraft(null)
          else if (personaWizard) setPersonaWizard(null)
          else if (drawer) setDrawer(null)
          else if (sel) setSel(null)
          else if (showSetup) setShowSetup(false)
          else ui.close()
        }
        document.addEventListener('keydown', onKey)
        return function () { document.removeEventListener('keydown', onKey) }
      }, [open, drawer, sel, showSetup, ui, recallHome, recallWizard, newPerson, timelineDraft, personaWizard])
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
          flash('资料已重新整理，你补写的内容仍保留')
        }).catch(function (e) {
          if (mounted.current) setError('生成失败：' + (e && e.message ? e.message : String(e)))
        }).then(function () { if (mounted.current) setBusy(false) })
      }
      var doSetup = function (paths) {
        if (busy) return
        setBusy(true)
        setError('')
        api.configure(paths).then(function (r) { return unwrap(r, '保存目录失败') }).then(function (configured) {
          if (!configured || !configured.ok) throw new Error((configured && configured.error)||'目录不可用')
          if (configured.outputExists || !(configured.notes || []).length) return configured
          return api.run({}).then(function (r) { return unwrap(r, '生成失败') })
        }).then(function (s) {
          if (!mounted.current) return
          if (s) setSnap(s)
          if (s && s.error) { setError(s.error); return }
          setShowSetup(false)
          setTab('home'); setFocusFile(''); flash('已打开生活档案')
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
      var saveTimeline = function (payload) {
        return api.timelineEdit(payload).then(function (r) { return unwrap(r, '保存失败') }).then(function (res) {
          if (!res || !res.ok) throw new Error((res && res.message) || '保存失败')
          if (mounted.current && res.snapshot) setSnap(res.snapshot)
          flash(payload && payload.create ? '已记下这件大事' : '已保存')
          return res
        })
      }
      var savePerson = function (id, patch) {
        return api.edit({ id: id, patch: patch }).then(function (r) { return unwrap(r, '保存失败') }).then(function (res) {
          if (!res || !res.ok) throw new Error((res && res.message) || '保存失败')
          if (mounted.current && res.snapshot) setSnap(res.snapshot)
          flash('已保存')
          return res
        })
      }
      var savePersona = function (payload) {
        return api.personaSave(payload).then(function (r) { return unwrap(r, '保存失败') }).then(function (res) {
          if (!res || !res.ok) throw new Error((res && res.message) || '保存失败')
          if (mounted.current && res.snapshot) setSnap(res.snapshot)
          flash('已保存')
          return res
        })
      }
      var generatePersona = function (payload) {
        return api.personaGenerate(payload).then(function (r) { return unwrap(r, '生成失败') }).then(function (res) {
          if (!res) throw new Error('生成失败')
          if (res.ok && !res.needConfirm) {
            if (mounted.current && res.snapshot) setSnap(res.snapshot)
            if (res.source === 'model') flash('画像已生成 · ' + (res.provider || '模型'))
            else flash(res.modelError ? '模型没连上，先用规则草稿写了一份' : '已写好规则草稿')
          }
          return res
        })
      }
      var createPerson = function (create) {
        return api.edit({ create: create }).then(function (r) { return unwrap(r, '创建失败') }).then(function (res) {
          if (!res || !res.ok) throw new Error((res && res.message) || '创建失败')
          if (mounted.current && res.snapshot) setSnap(res.snapshot)
          return res
        })
      }
      var recallNextCall = function (payload) {
        return api.recallNext(payload || {}).then(function (r) { return unwrap(r, '加载问题失败') })
      }
      var recallSaveCall = function (payload) {
        return api.recallSave(payload || {}).then(function (r) { return unwrap(r, '保存失败') }).then(function (res) {
          if (!res || res.ok === false) return res || { ok: false, message: '保存失败' }
          if (mounted.current && res.snapshot) setSnap(res.snapshot)
          flash('已存进回忆 · ' + res.file)
          return res
        })
      }
      var importChatCall = function (payload) {
        return api.chatImport(payload || {}).then(function (r) { return unwrap(r, '导入失败') }).then(function (res) {
          if (!res || res.ok === false) return res || { ok: false, message: '导入失败' }
          if (mounted.current && res.snapshot) setSnap(res.snapshot)
          var extra = res.matchedPeople && res.matchedPeople.length ? (' · 认出 ' + res.matchedPeople.length + ' 位认识的人') : ''
          flash('已导入 ' + res.count + ' 条消息' + extra)
          return res
        })
      }
      var archiveSource = function (file) {
        return api.sourceArchive({ file: file }).then(function (r) { return unwrap(r, '撤掉失败') }).then(function (res) {
          if (!res || !res.ok) { flash((res && res.message) || '撤掉失败'); return }
          if (mounted.current && res.snapshot) setSnap(res.snapshot)
          flash('已移到回收站，可在文件夹里找回')
        }).catch(function (e) { flash('撤掉失败：' + (e && e.message ? e.message : String(e))) })
      }
      var openRecallHome = function (mode, person, startImport) {
        setRecallHome({ mode: mode || 'home', person: person || null, startImport: !!startImport })
      }
      var startRecall = function (topic) {
        var ctx = recallHome
        setRecallHome(null)
        setRecallWizard({ topicId: topic.id, topicTitle: topic.title, person: ctx && ctx.person ? ctx.person : null })
      }
      var recallTopicsFor = function (mode) {
        var rt = (snap && snap.recallTopics) || { home: [], person: [] }
        if (mode === 'person') {
          var custom = (rt.home || []).filter(function (t) { return t.id === 'custom' })
          return (rt.person || []).concat(custom)
        }
        return rt.home || []
      }
      var onRecallSaved = function (res) {
        setRecallWizard(null); setTab('memories'); setDrawer(null); setFocusFile(res && res.file || '')
        if (res && res.suggestion) setTimelineDraft(res.suggestion)
      }
      var openPersonaWizard = function (target, person) {
        var prev = []
        if (target === 'self') {
          if (snap && snap.personas && snap.personas.self && snap.personas.self.extras) prev = snap.personas.self.extras
        } else if (person && snap && snap.personas && snap.personas.people && snap.personas.people[person.id] && snap.personas.people[person.id].extras) {
          prev = snap.personas.people[person.id].extras
        }
        setPersonaWizard({ target: target, id: person ? person.id : '', name: person ? person.name : '', prevExtras: prev })
      }

      var s = snap || {}
      var st = s.stats || {}
      var hasOutput = !!s.ok && (!!s.outputExists || (Array.isArray(s.notes) && !s.notes.length))
      var tabs = [
        { key: 'home', label:'扉页', icon:'book' },
        { key: 'people', label: '人物', icon: 'users' },
        { key: 'graph', label: '关系图谱', icon: 'graph' },
        { key: 'timeline', label: '时间线', icon: 'clock' },
        { key: 'memories', label: '回忆', icon: 'chat' },
        { key: 'profile', label: '画像', icon: 'layers' },
        { key: 'review', label: '待确认', icon: 'help', count: openQuestions(s).length || null },
      ]
      var genText = s.generatedAt ? ('上次生成 ' + String(s.generatedAt).replace('T', ' ').slice(0, 16).replace(/-/g, '/')) : ''
      var verify = s.verify
      var body = null
      if (!snap && loading) {
        body = h('div', { className: 'dl-loading' }, h('div', { className: 'dl-ring' }), '正在读取…')
      } else if (!snap) {
        body = h('div', { className: 'dl-loading' },
          error ? h('div', { className: 'dl-banner err' }, h(Icon, { name: 'info', size: 14 }), h('div', null, error)) : null,
          h('button', { type: 'button', className: 'dl-btn primary', onClick: load }, h(Icon, { name: 'refresh', size: 14 }), '重试')
        )
      } else if (showSetup || s.needsSetup || (s.error && !s.outputExists) || (!hasOutput && !loading)) {
        body = h(Onboarding, { snap: s, error:error, busy: busy, onDemo:function(){return api.demoPreview({}).then(function(r){return unwrap(r,'示例读取失败')})}, onSetup: doSetup, onCancel: function () { if (snap && snap.outputExists) setShowSetup(false); else ui.close() } })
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
      } else if (tab === 'home') {
        body = h(ArchiveFront,{snap:s,go:setTab,onPerson:function(p){openDrawer(p,false)},onRecall:function(){openRecallHome('home')},onImport:function(){openRecallHome('home',null,true)},onEdit:function(t){setTimelineDraft({editItem:t})}})
      } else if (tab === 'people') {
        body = h(PeopleTab, { snap: s, selId: sel, onSelect: function (p) { openDrawer(p, false) }, onEdit: function (p) { openDrawer(p, true) }, onNewPerson: function () { setNewPerson(true) } })
      } else if (tab === 'graph') {
        body = h(GraphTab, {
          snap: s, selectedId: sel, onSelect: function (id) { setSel(id) },
          onOpenDrawer: function (p) { openDrawer(p, false) },
          onEdit: function (p) { openDrawer(p, true) },
          onOpenProfile: function () { setSel(null); setTab('profile') },
        })
      } else if (tab === 'timeline') {
        body = h(TimelineTab, { snap: s, onSaveTimeline: saveTimeline, onOpenPerson: function (pid) { var p = (s.people || []).find(function (x) { return x.id === pid }); if (p) openDrawer(p, false) } })
      } else if (tab === 'memories') {
        body = h(MemoriesTab, {
          snap: s, focusFile:focusFile,
          onRecall: function () { openRecallHome('home') },
          onImport: function () { openRecallHome('home', null, true) },
          onOpenPerson: function (pid) { var p = (s.people || []).find(function (x) { return x.id === pid }); if (p) openDrawer(p, false) },
          onCreateTimeline: function (draft) { setTimelineDraft(draft) },
          onArchive: archiveSource,
        })
      } else if (tab === 'profile') {
        body = h(ProfileTab, { snap: s, onOpenWizard: openPersonaWizard, onSavePersona: savePersona })
      } else {
        body = h(ReviewTab, { snap: s, onReview: review })
      }

      return h('div', { className: 'dl-ov', 'data-dl-theme': theme, 'data-rememlife': '1', style: { '--dl-sb': sbW + 'px' } },
        h('header', { className: 'dl-top' },
          h('div', { className: 'dl-brand' },
            h('div', { className: 'dl-logo' }, h(Icon, { name: 'book', size: 20, strokeWidth: 1.9 })),
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'dl-title' }, 'RememLife', h('small', null, 'Reconstruct Your Life'))
            )
          ),
          h('div', { className: 'dl-top-r' },
            hasOutput && verify && !verify.ok
              ? h('span', { className: 'dl-verify', 'data-bad': 'true', title: '有需要检查的引文或结构问题' },
                h(Icon, { name: 'info', size: 13 }), '待检查 ' + (verify.errors || []).length + ' 项'
              ) : null,
            hasOutput ? h('button', { type: 'button', className: 'dl-btn', title: '从一个话题开始，一次只问一个问题', onClick: function () { openRecallHome('home') } }, h(Icon, { name: 'chat', size: 14 }), '回忆一下') : null,
            h('button', { type: 'button', className: 'dl-btn', title: '重新运行离线抽取', onClick: function () { run({}) }, disabled: busy || !hasOutput || !(s.notes || []).length },
              busy ? h(Spinner, null) : h(Icon, { name: 'refresh', size: 14 }), busy ? '生成中…' : '重新生成'
            ),
            h('button', { type: 'button', className: 'dl-ibtn', title: '设置目录', onClick: function () { setShowSetup(true) } }, h(Icon, { name: 'folder', size: 17 })),
            h('button', { type: 'button', className: 'dl-ibtn', title: '关闭 (Esc)', onClick: function () { ui.close() } }, h(Icon, { name: 'close', size: 18 }))
          )
        ),
        hasOutput && !showSetup ? h('nav', { className: 'dl-tabs', 'aria-label':'档案导航' },
          tabs.map(function (tb) {
            return h('button', { key: tb.key, type: 'button', className: 'dl-tab', 'data-on': tab === tb.key ? 'true' : 'false', 'aria-current':tab===tb.key?'page':undefined, onClick: function () { setTab(tb.key); setSel(null); setDrawer(null) } },
              h(Icon, { name: tb.icon, size: 15 }), tb.label,
              tb.count !== undefined && tb.count !== null ? h('span', { className: 'dl-tabc' }, String(tb.count)) : null
            )
          }),
          null
        ) : null,
        h('div', { className: 'dl-main' },
          h('div', { className: 'dl-body' + (tab === 'graph' && hasOutput ? ' fill' : ''), 'data-tab': tab }, body),
          drawer ? (function () {
            var fresh = (s.people || []).find(function (x) { return x.id === drawer.id }) || drawer
            return h(PersonDrawer, {
              key: fresh.id, p: fresh, startEdit: drawerEdit, onSave: savePerson,
              persona: s.personas && s.personas.people ? s.personas.people[fresh.id] || null : null,
              sources: (s.sources || []).filter(function (x) { return (x.people || []).indexOf(fresh.id) >= 0 }),
              onRecallPerson: function (person) { openRecallHome('person', person) },
              onGeneratePersona: function (person) { openPersonaWizard('person', person) },
              onSavePersona: savePersona,
              onClose: function () { setDrawer(null); setDrawerEdit(false) },
            })
          })() : null
        ),
        personaWizard ? h(PersonaWizard, {
          key: personaWizard.target + ':' + (personaWizard.id || ''),
          title: personaWizard.target === 'self' ? '我的画像' : ('TA 的画像 · ' + personaWizard.name),
          subtitle: '两三个小问题，帮你想起一点线索；每一题都可以跳过，也可以直接生成。',
          questions: (s.personaQuestions && s.personaQuestions[personaWizard.target === 'self' ? 'self' : 'person']) || [],
          prevExtras: personaWizard.prevExtras,
          modelAvailable:!!s.modelAvailable,
          onSubmit: function (answers, force, allowModel) {
            return generatePersona({ allowModel:allowModel===true, target: personaWizard.target, id: personaWizard.id || undefined, answers: answers, force: !!force })
          },
          onDone: function () { setPersonaWizard(null) },
          onCancel: function () { setPersonaWizard(null) },
        }) : null,
        recallHome ? h(RecallHome, {
          key: recallHome.mode + ':' + (recallHome.person ? recallHome.person.id : '') + (recallHome.startImport ? ':import' : ''),
          mode: recallHome.mode, person: recallHome.person,
          startImport: !!recallHome.startImport,
          topics: recallTopicsFor(recallHome.mode),
          onPick: startRecall,
          onImport: importChatCall,
          onDone: function (res) { setRecallHome(null); setTab('memories'); setDrawer(null); setFocusFile(res && res.file || '') },
          onClose: function () { setRecallHome(null) },
        }) : null,
        recallWizard ? h(RecallWizard, {
          key: recallWizard.topicId + ':' + (recallWizard.person ? recallWizard.person.id : 'solo'),
          topicId: recallWizard.topicId, topicTitle: recallWizard.topicTitle, person: recallWizard.person,
          onNext: recallNextCall, onSave: recallSaveCall,
          onDone: onRecallSaved,
          onBack: function () { var p = recallWizard.person; setRecallWizard(null); openRecallHome(p ? 'person' : 'home', p) },
          onClose: function () { setRecallWizard(null) },
        }) : null,
        newPerson ? h(NewPersonModal, {
          onCreate: createPerson,
          onDone: function (res, openRecall) {
            setNewPerson(false)
            if (!openRecall) { var created=res.snapshot && (res.snapshot.people||[]).find(function(p){return p.id===res.id}); setTab('people'); if(created) openDrawer(created,false); flash('已新建人物卡'); return }
            var nm = res.person && res.person.name ? res.person.name : ''
            setRecallWizard({ topicId: 'person-memory', topicTitle: '和 TA 的一件小事', person: { id: res.id, name: nm } })
          },
          onClose: function () { setNewPerson(false) },
        }) : null,
        timelineDraft ? h(TimelineEditor, {
          item:timelineDraft.editItem || null, initial: timelineDraft.editItem ? null : timelineDraft,
          people: s.people || [],
          onSubmit: saveTimeline,
          onDone: function () { setTimelineDraft(null); setTab('timeline') },
          onClose: function () { setTimelineDraft(null) },
        }) : null,
        toast ? h('div', { className: 'dl-toast', role:'status' }, toast) : null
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
          return child.slots.register({ name: 'sidebar.footer.action', id: 'rememlife-entry', inject: function () { return { ui: store } } }, FooterEntry)
        })
        var off2 = child.slots.inject('shell.overlay', function () {
          return child.slots.register({ name: 'shell.overlay', id: 'rememlife-overlay', inject: function () { return { ui: store, api: api } } }, Overlay)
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

    exports.name = 'rememlife-ui'
    exports.apply = apply
    exports.inject = ['slots', 'remote']
    return module.exports
  },
})
