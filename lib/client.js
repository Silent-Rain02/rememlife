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
    var SourceContext = React.createContext(null)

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
        descriptor('modelGet'),
        descriptor('modelConfigure'),
        descriptor('modelTest'),
        descriptor('modelAdvisor'),
        descriptor('personaGenerate'),
        descriptor('personaSave'),
        descriptor('recallNext'),
        descriptor('recallSave'),
        descriptor('recallPreview'), descriptor('recallStart'), descriptor('recallDrafts'), descriptor('recallReview'),
        descriptor('chatImport'),
        descriptor('chatPage'),
        descriptor('chatSearch'),
        descriptor('chatReading'), descriptor('chatReadingSource'),
        descriptor('sourceRead'),
        descriptor('searchDiary'),
        descriptor('sourceArchive'),
        descriptor('memorySync'),
        descriptor('petList'), descriptor('petImport'), descriptor('petGet'), descriptor('petDelete'), descriptor('petStudio'),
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
      book: function () { return [h('path',{key:1,d:'M12 5.6C9.2 3.8 5.8 3.5 2.5 4.6v14.1c3.3-1.1 6.7-.8 9.5 1 2.8-1.8 6.2-2.1 9.5-1V4.6C18.2 3.5 14.8 3.8 12 5.6Z'}),h('path',{key:2,d:'M12 5.6v14.1M5.8 8.4c1.8-.35 2.9-.1 4.1.55M5.8 12.2c1.8-.35 2.9-.1 4.1.55M18.2 8.4c-1.8-.35-2.9-.1-4.1.55M18.2 12.2c-1.8-.35-2.9-.1-4.1.55'})] },
      folio: function(){return [h('path',{key:1,d:'M5 3.5h9.5l4.5 4.7v12.3H5ZM14.5 3.5v5h4.5M8.5 13h7M8.5 16.5h4'}),h('path',{key:2,d:'M8.5 6.8v3.8l2-1.2 2 1.2V6.8',strokeWidth:1.25})]},
      portrait: function(){return [h('rect',{key:1,x:3.3,y:3.3,width:17.4,height:17.4,rx:3}),h('circle',{key:2,cx:12,cy:9.1,r:2.7}),h('path',{key:3,d:'M7.2 17v-.8c0-2.2 2.1-3.7 4.8-3.7s4.8 1.5 4.8 3.7v.8'})]},
      timeline: function(){return [h('path',{key:1,d:'M5.5 5.5v13M9 5.5h9.5M9 12h6M9 18.5h9.5'}),h('circle',{key:2,cx:5.5,cy:5.5,r:1.8,fill:'var(--dl-surf)'}),h('circle',{key:3,cx:5.5,cy:12,r:1.8,fill:'var(--dl-surf)'}),h('circle',{key:4,cx:5.5,cy:18.5,r:1.8,fill:'var(--dl-surf)'})]},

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
      chat: function () { return [h('path',{key:1,d:'M20.8 11.2c0 4.1-3.8 7.4-8.8 7.4-1.14 0-2.3-.17-3.3-.5L4 20l1.55-4A6.8 6.8 0 0 1 3.2 11.2C3.2 7.1 7 3.8 12 3.8s8.8 3.3 8.8 7.4Z'}),h('path',{key:2,d:'M8 10.8h8M8 14h4.8'})] },
      copy: function () { return [h('rect', { key: 1, x: 9, y: 9, width: 12, height: 12, rx: 2 }), h('path', { key: 2, d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' })] },
      info: function () { return [h('circle', { key: 1, cx: 12, cy: 12, r: 10 }), h('path', { key: 2, d: 'M12 16v-4M12 8h.01' })] },
      chevron: function () { return [h('path', { key: 1, d: 'm6 9 6 6 6-6' })] },
      pen: function () { return [h('path', { key: 1, d: 'M12 20h9' }), h('path', { key: 2, d: 'M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z' })] },
    }
    function Icon(props) {
      var fn = ICONS[props.name] || ICONS.info
      return h('svg', {
        width: props.size || 16, height: props.size || 16, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: props.strokeWidth || 1.65, strokeLinecap: 'round',
        strokeLinejoin: 'round', 'aria-hidden': 'true', style: props.style,
      }, fn())
    }

    /* ------------------------------------------------------------------ */
    /* styles                                                              */
    /* ------------------------------------------------------------------ */
    var CSS_ID = 'dsh-rememlife/client'
    var css = `
/* DSH ModuleLoader package asset: immutable, same-origin, loaded only when rendered. */
@font-face{font-family:"RememLife Folio Text";font-style:normal;font-weight:400;font-display:swap;src:url("plugins/dsh-rememlife/assets/folio-text-f00b3e562e50.woff2") format("woff2")}
/* Local-only fixed titles. License/provenance: docs/fonts/OFL.txt and TYPOGRAPHY.md. */
@font-face{font-family:"RememLife Folio Display";font-style:normal;font-weight:700;font-display:swap;src:url("plugins/dsh-rememlife/assets/folio-display-fb136a3d47de.woff2") format("woff2")}
.dl-ov,.dl-ov *{box-sizing:border-box}
.dl-ov{
  --dl-bg:#f2efe8;--dl-surf:#fffefa;--dl-surf2:#f5f1e8;--dl-surf3:#e8e2d6;
  --dl-ink:#222920;--dl-mut:#67685e;--dl-faint:#797c70;
  --dl-bd:rgba(28,25,23,.09);--dl-bd2:rgba(28,25,23,.2);
  --dl-accent:#31584b;--dl-accent-soft:rgba(49,88,75,.09);--dl-brass:#a48049;--dl-plate:#24443b;--dl-plate-line:#d7bf8d;--dl-plate-soft:#8da995;
  --dl-ok:#0f8a5f;--dl-ok-bg:rgba(15,138,95,.09);--dl-ok-bd:rgba(15,138,95,.22);
  --dl-warn:#b45309;--dl-warn-bg:rgba(180,83,9,.09);--dl-err:#dc2626;
  --dl-ring:rgba(49,88,75,.18);--dl-hover:rgba(28,25,23,.045);
  --dl-shadow:0 16px 44px rgba(40,30,10,.11),0 2px 6px rgba(40,30,10,.05);
  --dl-serif:"RememLife Folio Text","Iowan Old Style","Palatino Linotype",Georgia,"Source Han Serif SC","Noto Serif CJK SC","Noto Serif SC","Songti SC","STSong","SimSun","NSimSun",serif;
  --dl-display:"RememLife Folio Display",var(--dl-serif);
  --dl-sans:-apple-system,BlinkMacSystemFont,"Segoe UI Variable Text","Segoe UI","PingFang SC","Microsoft YaHei UI","Microsoft YaHei","Source Han Sans SC","Noto Sans CJK SC","Noto Sans SC",system-ui,sans-serif;
  position:absolute;top:0;right:0;bottom:0;left:var(--dl-sb,0px);z-index:1200;
  display:flex;flex-direction:column;overflow:hidden;color:var(--dl-ink);
  background:var(--dl-bg);
  font-family:var(--dl-sans);font-size:13px;line-height:1.5;-webkit-font-smoothing:antialiased;
  animation:dl-in .22s ease;
}
.dl-ov[data-dl-theme=dark]{
  --dl-bg:#121814;--dl-surf:#1c241f;--dl-surf2:#26312a;--dl-surf3:#303d33;
  --dl-ink:#f0eee5;--dl-mut:#bac3b9;--dl-faint:#a2aa9f;
  --dl-bd:rgba(255,255,255,.085);--dl-bd2:rgba(255,255,255,.2);
  --dl-accent:#9bc8b8;--dl-accent-soft:rgba(155,200,184,.12);--dl-brass:#ccb281;--dl-plate:#28453a;--dl-plate-line:#d7bf8d;--dl-plate-soft:#8da995;
  --dl-ok:#4ade9f;--dl-ok-bg:rgba(74,222,159,.1);--dl-ok-bd:rgba(74,222,159,.22);
  --dl-warn:#fbbf24;--dl-warn-bg:rgba(251,191,36,.1);--dl-err:#f87171;
  --dl-ring:rgba(155,200,184,.22);--dl-hover:rgba(255,255,255,.055);
  --dl-shadow:0 18px 50px rgba(0,0,0,.55);
  background:var(--dl-bg);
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

.dl-title{display:flex;align-items:baseline;gap:9px;font-family:var(--dl-serif);font-size:20px;font-weight:700;letter-spacing:-.01em;line-height:1.15}
.dl-title small{font-family:var(--dl-sans);font-size:11px;font-weight:600;letter-spacing:.1em;color:var(--dl-faint);text-transform:uppercase}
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
.dl-mem-line .msg{min-width:0;overflow-wrap:anywhere;white-space:pre-wrap}
.dl-mem-line .tm{min-width:84px}
.dl-mem-page{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px}
.dl-mem-page small{color:var(--dl-faint);white-space:normal}
.dl-linked-event{border-bottom:1px solid var(--dl-bd);padding:10px 0}
.dl-linked-event:last-child{border-bottom:0}
.dl-linked-meta{display:flex;flex-wrap:wrap;align-items:center;gap:7px;font-size:11.5px;color:var(--dl-mut);margin-bottom:4px}
.dl-linked-event strong{font-size:13px;font-weight:650;overflow-wrap:anywhere}
.dl-linked-event .dl-event-d{overflow-wrap:anywhere}
.dl-linked-event .dl-proof{margin:6px 0}
@media(max-width:800px){.dl-mem-line{display:grid;grid-template-columns:auto minmax(0,1fr);gap:2px 8px}.dl-mem-line .tm{min-width:0}.dl-mem-line .msg{grid-column:1/-1}}
.dl-search-page{max-width:880px;margin:auto}
.dl-search-form{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:18px 0}
.dl-search-form .dl-search{min-width:min(260px,100%);flex:1}
.dl-search-form .dl-search input{width:100%}
.dl-find-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;width:100%;padding:12px 14px;background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:10px;color:var(--dl-ink);text-align:start;font:inherit;cursor:pointer;margin-top:9px}
.dl-find-row:hover{border-color:var(--dl-accent)}
.dl-find-row small,.dl-find-row strong,.dl-find-row span{grid-column:1;overflow-wrap:anywhere}
.dl-find-row small{color:var(--dl-accent)}
.dl-find-row span{color:var(--dl-mut);white-space:pre-wrap}
.dl-find-row svg{grid-row:2;grid-column:2}
.dl-mem-line[data-hit=true],.dl-mem-turn[data-hit=true],.dl-ev[data-hit=true]{background:var(--dl-surf2);outline:2px solid var(--dl-accent);outline-offset:2px;border-radius:6px}
.dl-source-foot{margin:13px 0 2px;padding:10px 0 0;border-top:1px solid var(--dl-bd);font-size:12px;color:var(--dl-mut)}
.dl-source-foot summary,.dl-legacy-records summary{color:var(--dl-mut);font-size:12px;cursor:pointer}
.dl-source-list{display:grid;gap:5px;margin-top:8px}
.dl-source-link{display:inline-flex;align-items:center;text-align:left;gap:6px;border:0;background:none;color:var(--dl-mut);font:inherit;font-size:12px;padding:4px 0;cursor:pointer;max-width:100%;line-height:1.5}
.dl-source-link span{min-width:0;overflow-wrap:anywhere}.dl-source-link svg{flex:none}.dl-source-link:hover{color:var(--dl-accent);text-decoration:underline;text-underline-offset:3px}
.dl-source-caption{font-size:11.5px;color:var(--dl-mut)}
.dl-source-excerpt blockquote{border-left:2px solid var(--dl-bd2);margin:8px 0;padding:0 12px;line-height:1.65;font-size:13px;color:var(--dl-mut)}
.dl-reader-mask{z-index:95;padding:28px}
.dl-reader{display:flex;flex-direction:column;width:min(800px,100%);height:min(82vh,820px);min-width:0;background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:18px;box-shadow:var(--dl-shadow);overflow:hidden}
.dl-reader-head{display:flex;justify-content:space-between;gap:18px;align-items:start;padding:24px 34px 17px;border-bottom:1px solid var(--dl-bd);flex:none}
.dl-reader-head h2{font:700 clamp(20px,3vw,30px)/1.3 var(--dl-serif);margin:5px 0;overflow-wrap:anywhere;color:var(--dl-ink)}
.dl-reader-date,.dl-reader-foot{font-size:12px;color:var(--dl-mut)}
.dl-reader-body{flex:1;min-height:0;overflow:auto;padding:28px 38px;scrollbar-width:thin}
.dl-reader-text{white-space:pre-wrap;overflow-wrap:anywhere;font:400 15.5px/1.95 var(--dl-serif);max-width:65ch;margin:0 auto;color:var(--dl-ink)}
.dl-reader-text mark{background:color-mix(in srgb,var(--dl-accent) 23%,var(--dl-surf));color:var(--dl-ink);border-radius:3px;padding:1px 0}
.dl-reader-foot{display:flex;align-items:center;gap:9px;flex-wrap:wrap;justify-content:flex-end;padding:14px 26px;border-top:1px solid var(--dl-bd)}
.dl-reader-foot span{margin-right:auto}
.dl-choice{display:flex;gap:13px;align-items:flex-start;margin:14px 0;padding:16px;border:1px solid var(--dl-bd);border-radius:13px;background:var(--dl-surf);cursor:pointer}
.dl-choice[data-on=true]{border-color:var(--dl-accent);background:color-mix(in srgb,var(--dl-accent) 6%,var(--dl-surf))}
.dl-choice input{accent-color:var(--dl-accent);margin-top:3px}
.dl-model-fields{display:grid;gap:10px;margin:12px 0}.dl-model-fields label{font-size:13px;color:var(--dl-ink);display:grid;gap:6px}.dl-model-fields input{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--dl-bd);border-radius:9px;background:var(--dl-surf);color:var(--dl-ink)}
.dl-bulk-summary{background:var(--dl-surf2);border:1px solid var(--dl-bd);padding:12px 15px;border-radius:12px}.dl-bulk-summary p{margin-bottom:0}.dl-bulk-tools{display:flex;gap:8px;margin:12px 0}.dl-bulk-list{max-height:35vh;overflow:auto;border:1px solid var(--dl-bd);border-radius:11px}.dl-bulk-row{display:flex;gap:10px;align-items:center;padding:11px 12px;border-bottom:1px solid var(--dl-bd);font-size:13px;color:var(--dl-ink)}.dl-bulk-row:last-child{border:0}.dl-bulk-row input{accent-color:var(--dl-accent)}.dl-bulk-row span{flex:1}.dl-bulk-row small{font-size:11px;color:var(--dl-mut)}.dl-bulk-row small[data-state=done]{color:var(--dl-accent)}.dl-bulk-row small[data-state=failed]{color:#b65c49}.dl-bulk-progress{margin-top:14px;font-size:12px;color:var(--dl-mut)}.dl-bulk-progress progress{width:100%;accent-color:var(--dl-accent)}
.dl-model-settings{padding:24px}.dl-model-current{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:0 0 12px;border-bottom:1px solid var(--dl-bd)}.dl-model-current strong{font-size:14px;color:var(--dl-ink);overflow-wrap:anywhere}.dl-model-current small,.dl-minor{font-size:12px;color:var(--dl-mut)}.dl-model-actions{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0 5px}.dl-recommendation{margin:16px 0;padding:15px;border:1px solid var(--dl-bd2);border-radius:12px;background:var(--dl-surf)}.dl-recommendation .dl-model-name{font-size:17px;margin:3px 0 4px;font-weight:650;overflow-wrap:anywhere}.dl-recommendation .dl-sub{font-size:12px}.dl-recommendation .dl-btn{margin-top:10px}.dl-inline-detail{margin:8px 0;color:var(--dl-mut);font-size:12px;line-height:1.55}.dl-inline-detail summary,.dl-model-advanced summary{cursor:pointer;color:var(--dl-mut);font-size:12px;font-weight:500;}.dl-inline-detail[open] summary{margin-bottom:6px}.dl-inline-detail p{margin:4px 0}.dl-model-alt{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:14px 0;border-top:1px solid var(--dl-bd);flex-wrap:wrap}.dl-model-alt strong{font-size:13px;display:block}.dl-model-alt small{font-size:12px;color:var(--dl-mut)}.dl-model-advanced{margin-top:12px;border-top:1px solid var(--dl-bd);padding-top:12px}.dl-recall-context{border:1px solid var(--dl-bd);border-radius:10px;padding:4px 12px;margin:10px 0 12px}.dl-recall-context blockquote{margin:0;padding:10px 0;border-bottom:1px solid var(--dl-bd);line-height:1.65}.dl-recall-context blockquote:last-child{border:0}.dl-recall-context small{display:block;color:var(--dl-mut);font-size:11px;margin-bottom:3px}.dl-caution{font-size:12px;line-height:1.65;color:var(--dl-mut);margin:8px 0}.dl-voice-guide{font-size:12px;line-height:1.65}.dl-voice-guide p{margin:5px 0 9px}.dl-way{min-height:54px}.dl-way b{font-weight:550}.dl-leaf h2{margin-bottom:16px}.dl-front-title{margin:9px 0 20px}.dl-model-settings .dl-bulk-tools{flex-wrap:wrap}
.dl-choice strong{font-size:14px;display:block;margin-bottom:4px;color:var(--dl-ink)}.dl-choice small{font-size:12px;line-height:1.65;color:var(--dl-mut)}
.dl-per-hero{max-width:760px;margin:12px auto;padding:clamp(18px,4%,34px)}.dl-per-sec-b{font-size:14px;line-height:1.9;max-width:66ch}
.dl-legacy-records{border-top:1px solid var(--dl-bd);margin-top:20px;padding-top:12px}
.dl-legacy-records[open] summary{margin-bottom:10px}.dl-legacy-records p{margin:8px 0}.dl-legacy-records textarea{margin:8px 0}
.dl-home-footer{display:flex;align-items:center;justify-content:end;gap:12px;padding:20px 0;color:var(--dl-faint);font-size:12px}
.dl-quiet-control{border:0;background:none;color:var(--dl-mut);cursor:pointer;font:inherit;font-size:12px;padding:7px 4px;white-space:nowrap}.dl-quiet-control[aria-current=page],.dl-quiet-control:hover{color:var(--dl-accent)}
.dl-organize{max-width:760px;margin:16px auto}.dl-organize h2,.dl-search-page h2{font:700 28px/1.3 var(--dl-serif);margin:0 0 8px}
.dl-organize-nav{display:flex;align-items:center;justify-content:space-between;margin:18px 0}
.dl-organize-row{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:17px 0;border-bottom:1px solid var(--dl-bd)}
.dl-organize-row>div{min-width:0}.dl-organize-row small{color:var(--dl-faint);font-size:11px}
.dl-organize-row h3{font:650 16px/1.4 var(--dl-serif);margin:4px 0;overflow-wrap:anywhere}.dl-organize-row p,.dl-organize-empty{margin:0;font-size:12px;line-height:1.65;color:var(--dl-mut)}
.dl-organize-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;justify-content:end}
.dl-diary-shelf,.dl-results-group{margin:24px 0 12px}.dl-diary-shelf h3,.dl-results-group h3{font:650 17px/1.35 var(--dl-serif);margin:0 0 8px}
.dl-diary-row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:16px;width:100%;border:0;border-bottom:1px solid var(--dl-bd);font:inherit;text-align:left;padding:14px 0;color:var(--dl-ink);background:none;cursor:pointer}
.dl-diary-row span{color:var(--dl-mut);font-size:12px}.dl-diary-row strong{font-size:14px;overflow-wrap:anywhere}.dl-diary-row:hover strong{color:var(--dl-accent)}
.dl-diary-shelf>.dl-btn,.dl-results-group>.dl-btn{margin-top:12px}
@media(max-width:720px){.dl-reader-mask{padding:10px}.dl-reader{height:88vh;border-radius:12px}.dl-reader-head{padding:16px 18px}.dl-reader-body{padding:20px}.dl-reader-foot{padding:12px 15px}.dl-reader-text{font-size:15px}.dl-organize-row{align-items:start;flex-direction:column}.dl-organize-actions{justify-content:start}}
@container(max-width:540px){.dl-reader-mask{padding:10px}.dl-reader-head{padding:15px 18px}.dl-reader-body{padding:20px}.dl-reader-foot{padding:10px 14px}.dl-organize-row{align-items:start;flex-direction:column}.dl-organize-actions{justify-content:start}.dl-home-footer{justify-content:start}}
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
.dl-ov{container-type:inline-size}.dl-tabs{overflow-x:auto;scrollbar-width:thin}.dl-tab{flex:none;white-space:nowrap}.dl-front{max-width:1040px;margin:0 auto;padding:8px 0}.dl-front-title{font:700 clamp(27px,4vw,45px)/1.18 var(--dl-serif);letter-spacing:-.045em;margin:9px 0 8px}.dl-kicker{color:var(--dl-accent);font-size:11px;font-weight:700;letter-spacing:.12em}.dl-sub{margin:0;color:var(--dl-mut);font-size:14px;line-height:1.65}.dl-front-grid{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(250px,1fr);gap:16px;align-items:start;margin-top:22px}.dl-leaf,.dl-ways{background:var(--dl-surf);border:1px solid var(--dl-bd2);border-radius:15px;padding:22px;min-width:0}.dl-leaf{position:relative;box-shadow:none}.dl-leaf-meta,.dl-front-foot{display:flex;align-items:center;gap:9px;flex-wrap:wrap}.dl-leaf-meta{font-size:12px;color:var(--dl-mut)}.dl-leaf-meta strong{color:var(--dl-ink)}.dl-leaf h2{font:700 clamp(22px,2.6vw,32px)/1.35 var(--dl-serif);margin:19px 0 10px;overflow-wrap:anywhere}.dl-leaf p{line-height:1.8;color:var(--dl-mut);overflow-wrap:anywhere}.dl-front-foot{margin-top:17px}.dl-ways h2{font-size:14px;margin:0 0 8px}.dl-way{display:flex;width:100%;align-items:center;gap:11px;text-align:left;background:transparent;color:var(--dl-ink);border:0;border-top:1px solid var(--dl-bd);padding:12px 0;cursor:pointer;font:inherit}.dl-way:hover b{color:var(--dl-accent)}.dl-way svg:first-child{color:var(--dl-accent)}.dl-way span{flex:1;min-width:0}.dl-way small{display:block;color:var(--dl-mut);margin-top:2px}.dl-way svg{flex:none}.dl-revisit{margin:16px 0 0;padding:14px 18px;border:1px dashed var(--dl-bd2);border-radius:12px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}.dl-revisit span{flex:1;min-width:180px}.dl-revisit strong{display:block}.dl-revisit small{color:var(--dl-mut)}.dl-proof{margin:14px 0 4px}.dl-proof summary,.dl-more-paths summary{cursor:pointer;color:var(--dl-accent);font-size:12px;font-weight:600}.dl-proof[open] summary{margin-bottom:8px}.dl-more-paths{margin:12px 0}.dl-more-paths[open] summary{margin-bottom:10px}.dl-introtext{max-width:48em;margin-bottom:15px}.dl-onb h2{font-family:var(--dl-serif)}.dl-onb .dl-kicker{margin-bottom:5px}.dl-consent{display:block;border:1px solid var(--dl-bd);padding:9px 12px;border-radius:9px;font-size:12px;color:var(--dl-mut);margin:12px 0}.dl-consent input{margin-right:7px;accent-color:var(--dl-accent)}.dl-consent small{display:block;margin-top:4px}.dl-mem-card[data-new=true]{box-shadow:inset 3px 0 0 var(--dl-accent)}.dl-ov :focus-visible{outline:2px solid var(--dl-accent);outline-offset:3px}.dl-sample{margin:12px 0 18px;padding:14px 16px;border:1px solid var(--dl-bd);border-left:3px solid var(--dl-accent);border-radius:10px;background:var(--dl-surf2)}.dl-sample h3{margin:7px 0 3px;font:700 21px/1.3 var(--dl-serif)}.dl-sample small{color:var(--dl-mut)}.dl-sample p{margin:6px 0}
@container (max-width:720px){.dl-front-grid{grid-template-columns:1fr}.dl-front-grid,.dl-revisit{margin-top:12px}.dl-top{padding:10px 13px}.dl-title small{display:none}.dl-tabs{padding:0 10px}.dl-tab{padding:0 10px}.dl-top-r{gap:4px}.dl-leaf,.dl-ways{padding:16px}.dl-body{padding:12px 14px 24px}.dl-center{padding:8px}.dl-grid{grid-template-columns:repeat(auto-fill,minmax(min(255px,100%),1fr))}}
@container(max-width:440px){.dl-top{gap:6px;flex-wrap:wrap}.dl-top-r .dl-btn{padding:0 7px}.dl-onb{padding:18px}.dl-front-title{font-size:28px}.dl-verify{display:none}}

/* Folio visual system — one decorative mark, meaningful hierarchy, no additional copy. */
.dl-ov{font-family:var(--dl-sans,"Inter","SF Pro Text","PingFang SC","Microsoft YaHei",system-ui,sans-serif);font-size:14px;line-height:1.6}
.dl-top{padding:17px 28px 13px;background:var(--dl-bg)}
.dl-title{font-family:var(--dl-display,var(--dl-serif));font-size:24px;font-weight:700;letter-spacing:-.045em;line-height:1.15}

.dl-tabs{gap:8px;padding:0 28px;border-bottom-color:var(--dl-bd2)}.dl-tab{font-size:13px;font-weight:500;height:43px;padding:0 11px;gap:7px}.dl-tab[data-on=true]{font-weight:650}
.dl-btn{font-size:13px;height:35px;border-radius:8px;gap:7px;font-weight:550;padding:0 13px}.dl-btn.primary{background:var(--dl-ink);color:var(--dl-surf);border-color:var(--dl-ink)}
.dl-ibtn{border-radius:8px}
.dl-front{max-width:1080px;padding:12px 0 20px}.dl-front-title{font-family:var(--dl-display,var(--dl-serif));font-size:clamp(32px,4.4cqw,46px);line-height:1.3;font-weight:700;letter-spacing:-.025em;margin:6px 0 26px}
.dl-front-grid{gap:20px;grid-template-columns:minmax(0,1.45fr) minmax(240px,1fr);align-items:stretch;margin-top:0}
.dl-leaf,.dl-ways{border-radius:16px;border:1px solid var(--dl-bd2);background:var(--dl-surf);box-shadow:none;overflow:hidden}
.dl-leaf{padding:0;display:flex;flex-direction:column}.dl-leaf-content{display:flex;flex-direction:column;flex:1;padding:22px 24px 24px;min-width:0}
.dl-folio-plate{height:145px;width:100%;display:block;background:var(--dl-plate);color:var(--dl-plate-line);overflow:hidden;pointer-events:none;flex:0 0 auto}.dl-folio-plate svg{display:block;width:100%;height:100%}
.dl-leaf-meta{font-size:12px;letter-spacing:.02em;color:var(--dl-mut);gap:7px;font-weight:500}.dl-leaf-meta strong{font-size:12px;font-weight:550;color:var(--dl-mut)}.dl-leaf-meta span{font-variant-numeric:tabular-nums;color:var(--dl-mut)}
.dl-leaf h2{font-family:var(--dl-serif);font-size:clamp(25px,2.9cqw,36px);line-height:1.35;letter-spacing:-.015em;font-weight:400;margin:16px 0 10px}
.dl-leaf .dl-minor{margin-bottom:3px;font-size:12px}.dl-leaf .dl-front-foot{margin-top:auto;padding-top:18px;flex-wrap:wrap}
.dl-leaf .dl-proof{margin:14px 0 0}.dl-ways{display:flex;flex-direction:column;padding:22px 20px 16px}
.dl-ways h2{font-family:var(--dl-display,var(--dl-serif));font-size:19px;font-weight:700;margin:0 0 17px;letter-spacing:0}
.dl-way{min-height:63px;gap:13px;padding:10px 0;flex:1}.dl-way+.dl-way{border-top:1px solid var(--dl-bd)}
.dl-way .dl-way-mark{display:grid;place-items:center;width:38px;height:38px;flex:0 0 38px;border-radius:10px;background:var(--dl-surf2);border:1px solid var(--dl-bd);color:var(--dl-accent)}
.dl-way .dl-way-mark svg{color:var(--dl-accent)}.dl-way b{font-size:14px;font-weight:550}.dl-way>svg:last-child{color:var(--dl-mut)}.dl-way:hover .dl-way-mark{background:var(--dl-accent-soft);border-color:var(--dl-bd2)}
.dl-card{border-radius:12px;padding:18px 18px 14px}.dl-card:before{width:3px;height:auto;bottom:0;right:auto;background:var(--pc);opacity:.68}
.dl-card:hover{transform:translateY(-1px);box-shadow:0 6px 20px rgba(38,48,41,.08)}
.dl-av{border-radius:50%;background:color-mix(in srgb,var(--pc) 16%,var(--dl-surf));border:1px solid color-mix(in srgb,var(--pc) 45%,var(--dl-bd));color:var(--dl-ink);box-shadow:none;font-family:var(--dl-serif);font-weight:620;font-size:20px}
.dl-av.lg,.dl-av.sm{border-radius:50%}.dl-av.lg{font-size:25px}.dl-av.sm{font-size:14px}
.dl-pill{border-radius:4px;background:color-mix(in srgb,var(--pc) 9%,var(--dl-surf));border:1px solid color-mix(in srgb,var(--pc) 22%,var(--dl-bd));color:color-mix(in srgb,var(--pc) 56%,var(--dl-ink));font-size:11.5px;font-weight:550}
.dl-name-t,.dl-drawer-t,.dl-ev-title{font-family:var(--dl-serif);font-weight:400;letter-spacing:0}.dl-name-t{font-size:18px}.dl-drawer-t{font-size:23px}
.dl-drawer-b{padding:20px 24px 32px}.dl-dsec-t,.dl-per-sec-t{font-size:14px;font-weight:600}.dl-dsec-b,.dl-imp,.dl-event-d,.dl-per-sec-b{line-height:1.85;font-size:14px}
.dl-per-hero{max-width:810px;padding:32px 38px;border-radius:15px}
.dl-per-t,.dl-search-page h2,.dl-organize h2{font-family:var(--dl-display,var(--dl-serif));font-size:29px;font-weight:700;letter-spacing:-.015em;line-height:1.35}
.dl-per-sec-b,.dl-pprev-b,.dl-reader-text{font-family:var(--dl-serif);line-height:1.95}.dl-per-sec-b{font-size:16px}
.dl-ev-title{font-size:17px}.dl-ev-date b{font-family:var(--dl-display,var(--dl-serif));font-size:20px;font-variant-numeric:tabular-nums}.dl-ev-why{font-size:14px}
.dl-modal-mask{backdrop-filter:blur(2px);background:rgba(20,25,21,.40)}.dl-modal{border-radius:16px;box-shadow:0 16px 40px rgba(20,25,21,.14);padding:24px}
.dl-modal-t{font-family:var(--dl-display,var(--dl-serif));font-size:21px;font-weight:700;line-height:1.4}
.dl-onb{border-radius:16px;box-shadow:0 12px 34px rgba(20,25,21,.09);padding:30px}
.dl-onb h2{font-family:var(--dl-display,var(--dl-serif));font-size:26px;font-weight:700;letter-spacing:0}
.dl-model-name{font-family:var(--dl-display,var(--dl-serif));font-size:22px!important;font-weight:650!important;letter-spacing:-.015em}
.dl-recommendation{border-left:3px solid var(--dl-brass);background:var(--dl-surf);border-radius:10px}
.dl-reader{border-radius:15px}.dl-reader-head h2{font-family:var(--dl-serif);font-weight:400;font-size:clamp(23px,3.2vw,34px);letter-spacing:-.015em}
.dl-reader-text{font-size:clamp(15.5px,1.5vw,17px);max-width:39em;line-height:2}
.dl-recall-context{border-radius:10px;background:var(--dl-surf2);border-color:var(--dl-bd)}
.dl-recall-context blockquote>div{font-family:var(--dl-serif);font-size:15px;line-height:1.8}
.dl-recall-context small{font-family:var(--dl-sans,system-ui,sans-serif);font-size:11.5px;color:var(--dl-mut)}
.dl-ov[data-dl-theme=dark] .dl-modal{box-shadow:0 18px 45px rgba(0,0,0,.45)}
@container(max-width:720px){.dl-top{padding:10px 14px}.dl-tabs{padding:0 10px;gap:1px}.dl-tab{padding:0 9px;height:39px}.dl-front{padding:4px 0 16px}.dl-front-title{font-size:31px;margin-bottom:18px}.dl-front-grid{grid-template-columns:1fr;gap:14px}.dl-leaf-content{padding:17px 18px}.dl-folio-plate{height:104px}.dl-leaf,.dl-ways{border-radius:12px}.dl-ways{padding:16px}.dl-ways h2{font-size:17px;margin-bottom:9px}.dl-way{min-height:51px;padding:7px 0}.dl-way .dl-way-mark{width:32px;height:32px;flex-basis:32px}.dl-per-hero{padding:20px}.dl-modal{padding:19px}.dl-onb{padding:24px}}
@container(max-width:440px){.dl-title{font-size:22px}.dl-front-title{font-size:28px}.dl-front-grid{gap:12px}.dl-folio-plate{height:96px}.dl-leaf-content{padding:14px 16px}.dl-leaf h2{font-size:25px}.dl-ways{padding:13px 15px}.dl-ways h2{font-size:17px}.dl-reader-body{padding:21px 20px}.dl-reader-head{padding:18px 20px}.dl-modal-t{font-size:19px}.dl-model-name{font-size:20px!important}}

/* Page companion: no fixed layer, network image or motion outside its own mark. */
.dl-memory-sync{border:1px solid var(--dl-bd);border-radius:13px;padding:14px 17px;background:var(--dl-surf);margin:12px 0 20px}.dl-memory-sync-head{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap}.dl-memory-sync-head>div{flex:1;min-width:190px}.dl-memory-sync-head h3{margin:0;color:var(--dl-ink);font-size:16px}.dl-memory-sync-head p{margin:5px 0 0}.dl-memory-summary{margin-top:12px;border-top:1px solid var(--dl-bd);padding-top:10px}.dl-memory-summary summary{cursor:pointer;font-size:13px;color:var(--dl-ink)}.dl-memory-overview{white-space:pre-wrap;font-size:13px;line-height:1.75;padding:8px 0;color:var(--dl-ink);word-break:break-word}.dl-memory-summary-row{padding:9px 0;border-bottom:1px solid var(--dl-bd)}.dl-memory-summary-row:last-child{border:0}.dl-memory-summary-row p{margin:0 0 4px}.dl-memory-summary-row small{color:var(--dl-mut);margin-right:7px}
/* Imported companion occupies its own rail. No brand icon, native artwork or floating intercept layer. */
.dl-pet-perch{position:relative;flex:none;display:grid;place-items:center;width:46px;height:50px;isolation:isolate}
.dl-pet-perch::before{content:'';position:absolute;z-index:-1;left:19%;right:19%;bottom:1%;height:5px;border-radius:50%;background:var(--dl-bd2);filter:blur(2px)}
.dl-pet-sprite{display:block;width:100%;height:100%;aspect-ratio:12/13;background-repeat:no-repeat;pointer-events:none}
.dl-pet-dock{display:flex;flex:none;align-items:center;justify-content:flex-end;padding:0 clamp(14px,4%,50px) 3px;pointer-events:none}
.dl-pet-dock>.dl-pet-perch{pointer-events:auto}.dl-pet-showcase{width:72px;height:78px}
.dl-ov:has(.dl-modal-mask,.dl-reader-mask,[aria-modal=true]) .dl-pet-dock{display:none}
@container(min-width:850px){.dl-pet-dock[data-size=on] .dl-pet-showcase{width:80px;height:86.67px}}
.dl-plugin-settings h2,.dl-pet-appearance h3{margin:0}.dl-pet-appearance{margin:15px 0;color:var(--dl-ink);font-size:13px}
.dl-pet-appearance h3{font-size:14px;font-weight:600}.dl-settings-links{display:flex;gap:8px;border-top:1px solid var(--dl-bd);padding-top:12px}.dl-pet-setting textarea{width:100%;box-sizing:border-box;resize:vertical;color:var(--dl-ink);background:var(--dl-surf);border:1px solid var(--dl-bd2);border-radius:6px;padding:8px}
.dl-pet-setting{display:grid;grid-template-columns:1fr;gap:10px;border:1px solid var(--dl-bd2);border-radius:10px;background:var(--dl-surf);padding:12px;margin-top:10px;min-width:0}
.dl-pet-row{display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
.dl-pet-row select{flex:1;min-width:100px;max-width:100%;padding:6px;background:var(--dl-surf);color:var(--dl-ink);border:1px solid var(--dl-bd2);border-radius:7px}
.dl-pet-modes{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border:0;padding:0;margin:0;min-width:0}
.dl-pet-modes legend{padding:0 0 6px;color:var(--dl-ink);font-weight:600}
.dl-pet-modes label{display:flex;align-items:center;gap:5px;cursor:pointer}
.dl-pet-modes input{margin:0;accent-color:var(--dl-accent)}
.dl-pet-note{color:var(--dl-mut);font-size:11px;line-height:1.5}
.dl-pet-setting .dl-pet-error{color:var(--dl-err);margin:0}
.dl-pet-preview{width:48px;height:52px;flex:none}
/* On phones the host sidebar can still report its desktop width even while collapsed. */
@media(max-width:800px){.dl-ov[data-rememlife]{left:0;--dl-sb:0px!important}}
@container(max-width:655px){.dl-top{flex-wrap:wrap;row-gap:7px}.dl-brand{flex-shrink:0}.dl-top-r{max-width:100%;min-width:0;flex-shrink:1;flex-wrap:wrap;justify-content:flex-end}}
@container(max-width:440px){.dl-pet-perch{width:38px;height:41px}.dl-pet-showcase{width:48px;height:52px}}
@media(max-height:560px){.dl-pet-dock .dl-pet-perch{width:34px;height:37px}}


/* Reading projection: same Folio palette, private source categories. */
.dl-reading-top{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:15px}
.dl-reading-top h2{font:500 32px/1.35 var(--dl-display);margin:0;letter-spacing:.03em}
.dl-reading-nav{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:0 0 15px;border-bottom:1px solid var(--dl-bd);margin-bottom:22px}
.dl-reading-nav .dl-search{margin-left:auto;min-width:150px;flex:0 1 240px}
.dl-reading-grid{display:grid;grid-template-columns:minmax(190px,32%) minmax(0,1fr);gap:30px;align-items:start}
.dl-reading-index{min-width:0;max-height:calc(100vh - 248px);overflow-y:auto;scrollbar-width:thin;padding-right:4px}.dl-reading-meta{font-size:12px;color:var(--dl-mut);line-height:1.7}
.dl-reading-month{font:500 18px/1.5 var(--dl-serif);margin:18px 0 7px}
.dl-reading-row{display:flex;flex-direction:column;gap:5px;align-items:flex-start;width:100%;text-align:left;background:transparent;color:var(--dl-ink);border:1px solid transparent;border-radius:8px;padding:12px 13px;margin:3px 0;cursor:pointer}
.dl-reading-row:hover{background:var(--dl-surf2)}.dl-reading-row[data-on=true]{background:var(--dl-surf2);border-color:var(--dl-bd);box-shadow:inset 2px 0 var(--dl-accent)}
.dl-reading-row strong{font:600 17px/1.5 var(--dl-serif);overflow-wrap:anywhere}.dl-reading-row small{color:var(--dl-mut);font-size:11px}
.dl-reading-snippet{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:var(--dl-mut);font-size:12px;line-height:1.75}
.dl-reading-detail{min-width:0;max-height:calc(100vh - 248px);overflow-y:auto;scrollbar-width:thin}.dl-reading-paper{background:var(--dl-surf);border:1px solid var(--dl-bd);border-radius:12px;padding:32px clamp(20px,4vw,44px);min-height:430px}
.dl-reading-paper h2{font:700 27px/1.45 var(--dl-display);margin:9px 0 8px;overflow-wrap:anywhere}
.dl-reading-text{white-space:pre-wrap;font:400 16px/2 var(--dl-serif);overflow-wrap:anywhere;margin-top:24px}
.dl-reading-supp{margin-top:25px;padding-top:20px;border-top:1px solid var(--dl-bd)}
.dl-reading-statement{margin:15px 0 18px;line-height:1.8}.dl-reading-statement p{margin:2px 0 4px}.dl-reading-statement small{color:var(--dl-mut);font:12px var(--dl-sans)}
.dl-reading-supp .dl-reading-statement{font-size:14px}.dl-reading-pages{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:18px}
.dl-reading-editnote{font-size:13px;color:var(--dl-mut);margin:12px 0}.dl-reading-empty{color:var(--dl-mut);padding:24px}
.dl-reading-back{display:none}.dl-reading-message{border:1px solid var(--dl-bd);background:var(--dl-surf2);border-radius:8px;padding:13px 15px;margin:10px 0}
.dl-reading-message[data-cited=true]{border-left:3px solid var(--dl-accent);background:var(--dl-surf3)}.dl-reading-message small{font-size:11px;color:var(--dl-mut)}.dl-reading-message p{white-space:pre-wrap;margin:5px 0 0;overflow-wrap:anywhere}
@container(max-width:680px){.dl-reading-grid{display:block}.dl-reading-index,.dl-reading-detail{max-height:none;overflow:visible}.dl-reading-grid[data-reading=true] .dl-reading-index{display:none}.dl-reading-grid[data-reading=false] .dl-reading-detail{display:none}.dl-reading-back{display:inline-flex;margin-bottom:10px}.dl-reading-nav .dl-search{margin-left:0}.dl-reading-paper{padding:20px;min-height:0}.dl-reading-top h2{font-size:26px}}


/* A centred optical index of genuine records, not a plot of importance.
   Optical lift and lens magnification pivot on the same Y in every state. */
.dl-axis-workspace{width:100%;min-width:0;max-width:1200px;margin:0 auto;--fold-paper:#fafaf7;--fold-ink:#172e2b;--fold-line:#cccfca;--fold-rule:#dedfd8;--fold-muted:#586762;--fold-cover:#eaece6;--fold-chat:#53758a;--fold-diary:#315d54;--fold-other:#876e52;--fold-gold:#71684f;--lens-ink:#315d54;--lens-light:#e6eeea;--lens-shadow:rgba(33,64,53,.11)}
.dl-ov[data-dl-theme=dark] .dl-axis-workspace{--fold-paper:#15211f;--fold-ink:#edf3eb;--fold-line:#485b53;--fold-rule:#34443e;--fold-muted:#adbbb3;--fold-cover:#293831;--fold-chat:#a6c4d6;--fold-diary:#a8ceba;--fold-other:#d6be97;--fold-gold:#cabb9e;--lens-ink:#bbddcd;--lens-light:#1e302a;--lens-shadow:rgba(0,0,0,.20)}
/* The optical field is decorative, not another timeline. Local gradients
   live on a clipped sky layer: no network, no fake stars or record marks. */
.dl-axis-workspace{--fold-muted:#405455;--fold-diary:#286b5c;--fold-chat:#41678d;--fold-other:#855c46;--lens-ink:#346c82;--lens-light:#d9edf1;--dream-core:#f9fbfd;--dream-mint:rgba(98,202,181,.41);--dream-blue:rgba(125,175,234,.42);--dream-violet:rgba(171,151,226,.41);--dream-pearl:rgba(255,251,225,.89);--dream-focus:rgba(232,249,255,.96);--dream-halo:rgba(97,158,195,.45);--dream-line:rgba(117,147,168,.24)}
.dl-ov[data-dl-theme=dark] .dl-axis-workspace{--fold-paper:#111f26;--fold-ink:#edf4f5;--fold-muted:#b2c6cc;--fold-cover:#23323d;--fold-rule:#344953;--fold-line:#526671;--fold-diary:#b4edd6;--fold-chat:#b8d9ff;--fold-other:#eed1ac;--lens-ink:#d1eff8;--lens-light:#355468;--dream-core:#111b31;--dream-mint:rgba(34,123,117,.54);--dream-blue:rgba(63,100,175,.46);--dream-violet:rgba(91,62,147,.55);--dream-pearl:rgba(100,156,183,.24);--dream-focus:rgba(98,157,204,.42);--dream-halo:rgba(156,213,255,.55);--dream-line:rgba(154,191,212,.19)}
.dl-fold-sky{position:relative;isolation:isolate;overflow:hidden}
.dl-fold-dream{display:none;position:absolute;inset:0;z-index:-1;overflow:hidden;pointer-events:none;background:var(--dream-core)}
.dl-ov[data-folio-finish=on] .dl-fold-dream{display:block}
.dl-fold-dream:before,.dl-fold-dream:after{content:'';position:absolute;pointer-events:none}
.dl-fold-dream:before{inset:-45% -26%;background:radial-gradient(ellipse at 26% 40%,var(--dream-mint) 0%,transparent 38%),radial-gradient(ellipse at 68% 32%,var(--dream-violet) 0%,transparent 39%),radial-gradient(ellipse at 76% 77%,var(--dream-blue) 0%,transparent 43%),radial-gradient(ellipse at 28% 84%,var(--dream-blue) 0%,transparent 42%);transform:translate3d(-3%,-1%,0) rotate(-4deg);transform-origin:center}
.dl-fold-dream:after{inset:-42% -22%;background:radial-gradient(ellipse 70% 21% at 49% 61%,var(--dream-pearl) 0%,transparent 100%),radial-gradient(ellipse 37% 13% at 29% 43%,var(--dream-pearl) 0%,transparent 100%);transform:translate3d(-5%,-2%,0) rotate(-13deg);opacity:.68}
@keyframes dl-dream-current{0%{transform:translate3d(-10%,-5%,0) rotate(-10deg) scale(1.06)}100%{transform:translate3d(8%,5%,0) rotate(8deg) scale(1.13)}}
@keyframes dl-dream-pearl{0%{transform:translate3d(-14%,-7%,0) rotate(-15deg);opacity:.48}100%{transform:translate3d(13%,7%,0) rotate(11deg);opacity:.86}}
@media(prefers-reduced-motion:no-preference){
 .dl-ov[data-folio-finish=on][data-folio-motion=on] .dl-fold-dream:before{animation:dl-dream-current 16s cubic-bezier(.43,0,.57,1) infinite alternate}
 .dl-ov[data-folio-finish=on][data-folio-motion=on] .dl-fold-dream:after{animation:dl-dream-pearl 12s cubic-bezier(.43,0,.57,1) infinite alternate}
}
.dl-ov[data-folio-visible=false] .dl-fold-dream:before,.dl-ov[data-folio-visible=false] .dl-fold-dream:after,.dl-ov:has(.dl-modal-mask,.dl-reader-mask,.dl-chat-source-mask,[aria-modal=true]) .dl-fold-dream:before,.dl-ov:has(.dl-modal-mask,.dl-reader-mask,.dl-chat-source-mask,[aria-modal=true]) .dl-fold-dream:after{animation-play-state:paused!important}
body:has(.dl-chat-source-mask) .dl-fold-dream:before,body:has(.dl-chat-source-mask) .dl-fold-dream:after{animation-play-state:paused!important}
@media(prefers-reduced-motion:reduce){.dl-fold-dream:before,.dl-fold-dream:after{animation:none!important}}
.dl-axis-workspace .dl-reading-top{margin-bottom:14px}.dl-axis-toolbar{display:grid;gap:8px;margin-bottom:14px}.dl-axis-filterline,.dl-axis-selects,.dl-axis-tools,.dl-axis-endtools{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.dl-axis-filterline{justify-content:space-between}.dl-axis-endtools{margin-left:auto}.dl-axis-endtools .dl-search{margin:0}.dl-axis-filterline .dl-search input{width:180px;max-width:100%}.dl-axis-filterline+.dl-axis-filterline{padding:8px 0 2px;border-top:1px solid var(--dl-bd)}.dl-axis-select{height:30px;border:1px solid var(--dl-bd2);border-radius:7px;background:var(--dl-surf);color:var(--dl-ink);padding:0 7px;font:12px var(--dl-sans);cursor:pointer}.dl-axis-tools .dl-quiet-control{font-size:12px}.dl-axis-tools .dl-quiet-control[aria-pressed=true]{color:var(--dl-accent);text-decoration:underline;text-underline-offset:3px}.dl-axis-notice{color:var(--dl-mut);font-size:12px;margin:0 0 14px}
.dl-fold-atlas{position:relative;isolation:isolate;overflow:hidden;min-width:0;border:1px solid var(--fold-rule);border-radius:18px;background:var(--fold-paper);color:var(--fold-ink);box-shadow:0 10px 34px -26px var(--lens-shadow)}
.dl-fold-mast,.dl-fold-foot{display:flex;align-items:center;justify-content:space-between;gap:12px}.dl-fold-mast{padding:17px 23px 0}
.dl-fold-span{display:flex;align-items:center;gap:11px}.dl-fold-span h3{margin:0;color:var(--fold-ink);font:600 15px/1.4 var(--dl-sans);letter-spacing:.055em;font-variant-numeric:tabular-nums}.dl-fold-span small{color:var(--fold-muted);font:12px/1.35 var(--dl-sans)}
.dl-fold-zoom{display:inline-flex;gap:1px;padding:3px;background:var(--fold-cover);border-radius:10px}.dl-fold-zoom button,.dl-fold-arrows button,.dl-fold-minimap button{font:inherit;color:var(--fold-ink);cursor:pointer;border:0;background:transparent}.dl-fold-zoom button{min-width:33px;padding:5px 9px;border-radius:8px;color:var(--fold-muted);font:500 12px/1.35 var(--dl-sans)}.dl-fold-zoom button[aria-pressed=true]{font-weight:650;background:var(--fold-paper);color:var(--fold-ink);box-shadow:0 1px 4px var(--lens-shadow)}
.dl-fold-readout{position:relative;display:flex;justify-content:center;align-items:center;text-align:center;padding:13px 25px 0;min-height:75px;box-sizing:border-box}
.dl-fold-caption{display:grid;justify-items:center;align-content:center;gap:5px;max-width:100%;min-width:0;color:var(--fold-ink)}.dl-fold-caption time{font:500 11px/1.4 var(--dl-sans);letter-spacing:.08em;color:var(--fold-muted);font-variant-numeric:tabular-nums}
.dl-fold-caption strong{max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font:570 clamp(22px,2.5vw,31px)/1.32 var(--dl-serif);letter-spacing:-.025em}
.dl-fold-caption{width:100%;grid-template-columns:minmax(0,1fr)}.dl-fold-type{position:relative;display:block;width:100%;min-width:0;max-width:100%}.dl-fold-type-now,.dl-fold-type-echo{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dl-fold-type-echo{position:absolute;inset:0;pointer-events:none;user-select:none;opacity:0}
.dl-ov:not([data-folio-motion="on"]) .dl-fold-type-now,.dl-ov[data-folio-visible=false] .dl-fold-type-now{opacity:1!important;transform:none!important}.dl-ov:not([data-folio-motion="on"]) .dl-fold-type-echo,.dl-ov[data-folio-visible=false] .dl-fold-type-echo{display:none}
@media(prefers-reduced-motion:reduce){.dl-fold-type-now{opacity:1!important;transform:none!important}.dl-fold-type-echo{display:none}}
.dl-fold-scroll{position:relative;width:100%;max-width:100%;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scrollbar-width:none;cursor:grab;box-sizing:border-box}.dl-fold-scroll::-webkit-scrollbar{display:none}.dl-fold-scroll[data-dragging=true]{cursor:grabbing;user-select:none}
.dl-fold-stage{position:relative;display:flex;justify-content:center;box-sizing:border-box;min-width:100%;width:max-content;padding:0 26px;--stage:164px;--rail:75px;--station:24px;height:var(--stage)}
.dl-axis-node{position:relative;flex:0 0 var(--station);width:var(--station);min-width:0;--pin:var(--fold-diary);--tick:23px;--stroke:3px;--mag:1;--wid:1}
.dl-axis-node[data-source=chat],.dl-fold-glyph[data-source=chat]{--pin:var(--fold-chat);--stroke:5px}.dl-axis-node[data-source=other],.dl-fold-glyph[data-source=other]{--pin:var(--fold-other);--stroke:3px}
.dl-axis-node[data-boundary=month]{--tick:39px}.dl-axis-node[data-boundary=year]{--tick:55px}.dl-axis-node[data-major=true]{--tick:66px}
.dl-axis-node[data-source=group]{--pin:var(--fold-diary);--stroke:5px}.dl-fold-stage[data-grain=month] .dl-axis-node{--tick:34px}.dl-fold-stage[data-grain=month] .dl-axis-node[data-boundary=year]{--tick:49px}.dl-fold-stage[data-grain=year] .dl-axis-node{--tick:48px}.dl-fold-stage:not([data-grain=record]) .dl-axis-node[data-major=true]{--tick:62px}
.dl-axis-trigger{position:absolute;inset:0;box-sizing:border-box;width:100%;border:0;border-radius:7px;padding:0;background:none;cursor:pointer;color:var(--fold-ink);user-select:none;-webkit-tap-highlight-color:transparent}.dl-fold-scroll[data-dragging=true] .dl-axis-trigger{cursor:grabbing}
.dl-axis-node[data-lens="0"]{--mag:1.14;--wid:1.08}.dl-axis-node[data-selected=true]{--mag:1.27;--wid:1.18}
.dl-fold-scroll[data-wave-on=true] .dl-axis-node{--mag:1;--wid:1}

.dl-fold-pin{position:absolute;box-sizing:border-box;left:50%;top:var(--rail);width:var(--stroke);height:var(--tick);margin-left:calc(var(--stroke) / -2);margin-top:calc(var(--tick) / -2);background:var(--pin);border-radius:99px;transform-origin:center;transform:scale(var(--wave-x,var(--wid)),var(--wave-y,var(--mag)));transition:transform .24s cubic-bezier(.19,.8,.27,1.1),filter .2s;pointer-events:none}
.dl-fold-scroll[data-wave-on=true] .dl-fold-pin{transition:filter .2s}
.dl-axis-node[data-source=chat] .dl-fold-pin,.dl-fold-glyph[data-source=chat]{background:linear-gradient(to right,var(--pin) 0 34%,transparent 34% 66%,var(--pin) 66% 100%);border:0}
.dl-axis-node[data-source=other] .dl-fold-pin,.dl-fold-glyph[data-source=other]{background:repeating-linear-gradient(to bottom,var(--pin) 0 4px,transparent 4px 7px)}
.dl-fold-linked{position:absolute;left:calc(100% + 3px);top:12%;width:4px;height:76%;border-radius:3px;background:linear-gradient(to right,var(--fold-chat) 0 35%,transparent 35% 65%,var(--fold-chat) 65% 100%)}
.dl-axis-node[data-selected=true] .dl-fold-pin,.dl-axis-node[data-lens="0"] .dl-fold-pin{filter:drop-shadow(1px 2px 2px var(--lens-shadow))}
/* Translucent opal tips; the concentrated middle remains legible.
   The mask does not alter layout, source structure or the center point. */
.dl-fold-pin{mask-image:linear-gradient(to bottom,rgba(0,0,0,.66) 0%,rgba(0,0,0,.88) 23%,#000 50%,rgba(0,0,0,.88) 77%,rgba(0,0,0,.66) 100%)}
.dl-axis-node[data-selected=true] .dl-fold-pin,.dl-axis-node[data-lens="0"] .dl-fold-pin{mask-image:linear-gradient(to bottom,rgba(0,0,0,.88),#000 30%,#000 70%,rgba(0,0,0,.88));filter:drop-shadow(0 0 4px var(--dream-halo))}
.dl-fold-slot{position:absolute;pointer-events:none;left:50%;top:var(--rail);width:calc(var(--station) * .88);max-width:35px;height:110px;border-radius:18px;transform:translate(-50%,-50%);z-index:0;opacity:0;background:radial-gradient(ellipse at center,var(--dream-focus) 0%,color-mix(in srgb,var(--lens-light) 80%,transparent) 36%,transparent 76%);transition:opacity .18s ease-out}.dl-fold-pin{z-index:1}
.dl-axis-node[data-selected=true] .dl-fold-slot,.dl-axis-node[data-lens="0"] .dl-fold-slot{opacity:1}
.dl-fold-slot:before,.dl-fold-slot:after{content:'';position:absolute;left:50%;width:5px;height:2px;background:var(--lens-ink);border-radius:2px;transform:translateX(-50%)}.dl-axis-node:not([data-selected=true]) .dl-fold-slot:before,.dl-axis-node:not([data-selected=true]) .dl-fold-slot:after{opacity:0}.dl-fold-slot:before{top:5px}.dl-fold-slot:after{bottom:5px}
.dl-fold-period,.dl-fold-group-label{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);white-space:nowrap;font:500 10px/1.3 var(--dl-sans);letter-spacing:.025em;color:var(--fold-muted);font-variant-numeric:tabular-nums;pointer-events:none}.dl-axis-node[data-boundary=year] .dl-fold-period{font-weight:650;color:var(--fold-ink)}.dl-fold-group-label{display:flex;align-items:baseline;gap:6px}.dl-fold-group-label b{font-weight:600;color:var(--fold-ink)}.dl-fold-group-label small{font-size:10px}
.dl-fold-glyph{--pin:var(--fold-diary);display:inline-block;position:relative;box-sizing:border-box;width:4px;height:14px;flex:none;background:var(--pin);border-radius:4px}.dl-fold-glyph[data-mixed=true]:after{content:'';position:absolute;left:calc(100% + 2px);top:12%;width:3px;height:76%;background:var(--fold-chat);border-radius:2px}.dl-fold-glyph[data-mixed=true]{margin-right:6px}.dl-axis-toolbar .dl-fold-glyph{height:12px;width:5px}
.dl-fold-foot{height:47px;margin:0 23px;padding:0;border-top:1px solid var(--fold-rule);gap:15px}.dl-fold-progress{color:var(--fold-muted);font:500 11px/1.3 var(--dl-sans);font-variant-numeric:tabular-nums;min-width:68px;letter-spacing:.055em}.dl-fold-minimap{display:flex;flex:1;align-items:center;justify-content:center;min-width:0;overflow:hidden}.dl-fold-minimap button{height:28px;display:grid;align-items:center;max-width:20px;flex:1;min-width:0;padding:2px}.dl-fold-minimap i{display:block;width:100%;height:2px;border-radius:4px;background:var(--fold-line)}.dl-fold-minimap [data-current=true] i,.dl-fold-minimap button:hover i{background:var(--lens-ink);height:3px}
.dl-fold-arrows{display:flex;gap:3px}.dl-fold-arrows button{display:grid;place-items:center;width:29px;height:29px;border-radius:50%;font:17px/1 var(--dl-sans)}.dl-fold-arrows button:not(:disabled):hover{background:var(--fold-cover)}.dl-fold-arrows button:disabled{color:var(--fold-line);cursor:default}
.dl-fold-unknown{margin:19px 0 0;border-block:1px solid var(--dl-bd);color:var(--dl-ink)}.dl-fold-tray-toggle{width:100%;display:flex;gap:8px;align-items:center;min-height:42px;background:transparent;border:0;padding:5px 4px;color:inherit;font:600 13px var(--dl-serif);cursor:pointer;text-align:left}.dl-fold-tray-toggle span{margin-left:auto;color:var(--dl-mut);font:12px var(--dl-sans)}.dl-fold-tray-list{display:flex;flex-wrap:wrap;gap:8px;padding:4px 2px 14px}.dl-fold-tray-list button{display:flex;align-items:center;gap:6px;max-width:100%;padding:6px 10px;background:var(--dl-surf);color:var(--dl-ink);font:13px var(--dl-serif);border:1px solid var(--dl-bd2);border-radius:6px;cursor:pointer}.dl-fold-tray-list button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dl-fold-tray-list button small{white-space:nowrap;color:var(--dl-mut);font:11px var(--dl-sans)}.dl-fold-tray-list button[aria-pressed=true]{border-color:var(--fold-ink)}
.dl-fold-reader{margin:21px 0 0;border:1px solid var(--dl-bd2);border-left:3px solid var(--fold-gold);border-radius:4px 12px 12px 4px;background:var(--dl-surf);color:var(--dl-ink);overflow:hidden}.dl-fold-reader>header{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:20px 25px 12px}.dl-fold-reader h3{margin:6px 0 0;font:650 24px/1.45 var(--dl-serif);overflow-wrap:anywhere}.dl-fold-reader-meta{display:flex;align-items:center;gap:7px;color:var(--dl-mut);font:600 12px/1.4 var(--dl-sans)}.dl-axis-detail{padding:2px 25px 19px;overflow-wrap:anywhere}.dl-axis-prose{white-space:pre-wrap;color:var(--dl-ink);font:15px/1.85 var(--dl-sans);margin:0 0 10px;max-width:74ch}.dl-axis-diary{font:16px/2 var(--dl-serif)}.dl-axis-recorded{color:var(--dl-mut);font-size:12px;margin:0 0 10px}.dl-axis-sources{display:grid;gap:4px;margin:13px 0}
.dl-axis-workspace :is(.dl-axis-trigger,.dl-fold-zoom button,.dl-fold-arrows button,.dl-fold-minimap button,.dl-fold-tray-toggle,.dl-fold-tray-list button):focus-visible{outline:2px solid var(--fold-diary);outline-offset:-2px}
.dl-fold-reader{border:1px solid var(--fold-rule);border-radius:14px;box-shadow:none;background:var(--fold-paper)}
.dl-fold-atlas .dl-fold-reader{position:relative;margin:0 23px;padding:14px 0 17px;border:none;border-top:1px solid var(--fold-rule);border-radius:0;box-shadow:none;background:transparent}
.dl-fold-atlas .dl-fold-reader>header{padding:0;min-height:26px;align-items:center;gap:16px}.dl-fold-atlas .dl-fold-reader>header>div{display:flex;align-items:baseline;gap:11px;min-width:0}
.dl-fold-atlas .dl-fold-reader h3{margin:0;font:600 15px/1.4 var(--dl-serif)}.dl-fold-atlas .dl-fold-reader-meta{font-size:11px}.dl-fold-atlas .dl-axis-detail{padding:4px 36px 0 0}
.dl-fold-atlas .dl-fold-reader[data-echo=true]>header>div{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.dl-fold-atlas .dl-fold-reader[data-echo=true]>header{position:absolute;top:13px;right:0;min-height:26px}.dl-fold-atlas .dl-fold-reader[data-echo=true] .dl-axis-detail{min-height:26px;padding-top:0}
@container(max-width:680px){.dl-fold-atlas .dl-fold-reader{margin-inline:13px}.dl-fold-atlas .dl-fold-reader>header>div{display:block}.dl-fold-atlas .dl-fold-reader h3{margin-top:3px}}
@container(max-width:680px){.dl-axis-workspace .dl-reading-top h2{font-size:25px}.dl-axis-toolbar{margin-bottom:10px}.dl-axis-endtools{margin-left:0}.dl-axis-filterline{gap:8px}.dl-axis-filterline .dl-search input{width:150px}.dl-fold-mast{padding:13px 13px 0}.dl-fold-span{gap:5px}.dl-fold-span h3{font-size:13px}.dl-fold-span small{display:none}.dl-fold-zoom button{min-width:26px;padding:4px 6px}.dl-fold-readout{padding:15px 15px 0;min-height:70px}.dl-fold-caption strong{font-size:21px}.dl-fold-stage{padding-inline:18px;--rail:70px;--stage:150px}.dl-fold-foot{margin-inline:13px;gap:10px}.dl-fold-progress{min-width:49px}.dl-fold-arrows button{width:25px}.dl-fold-reader>header{padding:16px 15px 7px}.dl-fold-reader h3{font-size:20px}.dl-axis-detail{padding:4px 15px 15px}}
@media(prefers-reduced-motion:reduce){.dl-fold-pin,.dl-fold-slot{transition:none!important}}
/* Chat reading uses solid ink and paper in both themes. Never fade the
   entire source overlay: a translucent transition also fades the text. */
.dl-reading-workspace,.dl-chat-source-mask{--dl-chat-meta:#51544c}
.dl-ov[data-dl-theme=dark] :is(.dl-reading-workspace,.dl-chat-source-mask){--dl-chat-meta:#cbd3c8}
.dl-chat-source-mask{animation:none;opacity:1;background:rgba(15,14,12,.56);backdrop-filter:none}
.dl-chat-source-mask .dl-reader{background:var(--dl-surf);color:var(--dl-ink);opacity:1;border-color:var(--dl-bd2)}
.dl-chat-source-mask .dl-reader-head,.dl-chat-source-mask .dl-reader-body,.dl-chat-source-mask .dl-reader-foot{background:var(--dl-surf)}
.dl-chat-source-mask .dl-reader-foot{color:var(--dl-chat-meta)}
.dl-chat-source-mask .dl-reading-message{background:var(--dl-surf2);color:var(--dl-ink);border-color:var(--dl-bd2)}
.dl-chat-source-mask .dl-reading-message[data-cited=true]{border-left-color:var(--dl-accent);background:var(--dl-surf3)}
.dl-chat-source-mask .dl-reading-message small{color:var(--dl-chat-meta);font-size:12px}
.dl-chat-source-mask .dl-reading-message p{color:var(--dl-ink);font-size:14px;line-height:1.75}
.dl-chat-source-mask .dl-chat-citation{color:var(--dl-accent);font-weight:700}
.dl-chat-source-mask .dl-mem-line{font-size:14px;color:var(--dl-ink);line-height:1.75}
.dl-chat-source-mask .dl-mem-line :is(.tm,.sp),.dl-chat-source-mask .dl-reader-date{color:var(--dl-chat-meta)}
.dl-reading-workspace :is(.dl-compact-action,.dl-compact-inline-source,.dl-reader-body):focus-visible{outline:2px solid var(--dl-accent);outline-offset:3px;border-radius:3px}
/* Compact experience cards — processed facts first, originals on demand. */
.dl-compact-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.dl-compact-card{background:var(--dl-surf);color:var(--dl-ink);border:1px solid var(--dl-bd2);border-radius:9px;padding:18px 21px;min-width:0}
.dl-compact-meta{display:flex;gap:12px;justify-content:space-between;align-items:start;font-size:12px;color:var(--dl-chat-meta);line-height:1.55}
.dl-compact-card h3{font:600 20px/1.42 var(--dl-serif);color:var(--dl-ink);margin:8px 0 13px;overflow-wrap:anywhere}
.dl-compact-facts{list-style:none;margin:0;padding:0;display:grid;gap:9px;color:var(--dl-ink);font:14px/1.72 var(--dl-sans)}
.dl-compact-facts li{position:relative;padding:0 0 0 13px;min-width:0}
.dl-compact-facts li::before{content:'';position:absolute;left:1px;top:.68em;width:4px;height:4px;border-radius:50%;background:var(--dl-accent)}
.dl-compact-fact-text{white-space:pre-wrap;overflow-wrap:anywhere}
.dl-compact-facts[data-expanded=false] .dl-compact-fact-text{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.dl-compact-qualifier{color:var(--dl-chat-meta);font-size:12px;font-weight:600}
.dl-compact-actions{margin-top:14px;padding-top:10px;display:flex;gap:17px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--dl-bd)}
.dl-compact-action,.dl-compact-inline-source{display:inline-flex;align-items:center;gap:3px;background:none;border:0;color:var(--dl-accent);font-size:12px;padding:3px 0;cursor:pointer}
.dl-compact-action:hover,.dl-compact-inline-source:hover{text-decoration:underline}
.dl-compact-inline-source{margin-top:1px;font-size:12px;color:var(--dl-chat-meta)}
.dl-compact-related{margin-top:8px}.dl-reading-compact{margin-top:14px}
.dl-reading-compact .dl-compact-actions{border-top:0;padding-top:0;margin-top:8px}
@container(max-width:680px){.dl-compact-grid{grid-template-columns:1fr;gap:12px}.dl-compact-card{padding:15px 17px}}

/* Coarse memory is an authored reading surface, not another raw transcript. */
.dl-summary-stack{display:grid;gap:13px;max-width:1060px;margin:0 auto}
.dl-summary-card{background:var(--dl-surf);color:var(--dl-ink);border:1px solid var(--dl-bd2);border-radius:10px;padding:22px 25px;min-width:0}
.dl-summary-card h3{margin:6px 0 10px;color:var(--dl-ink);font:600 22px/1.4 var(--dl-serif);overflow-wrap:anywhere}
.dl-summary-card .dl-summary-copy{margin:0;color:var(--dl-ink);font:15px/1.85 var(--dl-sans);white-space:pre-wrap;overflow-wrap:anywhere}
.dl-summary-meta{display:flex;gap:10px;justify-content:space-between;flex-wrap:wrap;font-size:12px;color:var(--dl-chat-meta);line-height:1.55}
.dl-summary-source{display:flex;justify-content:flex-end;margin-top:8px}
.dl-portrait-switch{display:flex;gap:9px;flex-wrap:wrap;margin-bottom:18px}
.dl-chat-portrait-index{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 20px}
.dl-chat-portrait-paper{max-width:900px;margin:0 auto;background:var(--dl-surf);border:1px solid var(--dl-bd2);border-radius:10px;padding:26px 30px;color:var(--dl-ink)}
.dl-chat-portrait-paper h2{margin:0 0 13px;font:600 29px/1.4 var(--dl-serif);overflow-wrap:anywhere}
.dl-chat-portrait-paper h3{font:600 16px/1.5 var(--dl-sans);margin:20px 0 8px;color:var(--dl-accent)}
.dl-chat-portrait-paper p{font:14px/1.85 var(--dl-sans);white-space:pre-wrap;overflow-wrap:anywhere;margin:0}
.dl-chat-portrait-overview{margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid var(--dl-bd)}
.dl-chat-portrait-item{margin:8px 0 13px;min-width:0}
.dl-chat-portrait-item .dl-summary-meta{margin:0 0 3px}
.dl-chat-portrait-paper .dl-compact-action{font:12px var(--dl-sans);margin-left:8px;vertical-align:baseline;white-space:nowrap}
@container(max-width:680px){.dl-summary-card{padding:17px 18px}.dl-chat-portrait-paper{padding:19px}.dl-summary-card h3{font-size:20px}}

/* Slant light on folded signatures. Only blank margins and binding carry ink. */
.dl-ov{isolation:isolate;animation:none}
.dl-ov[data-folio-finish=on]{--folio-table:#f3efe4;--folio-shadow:#c4c1a9;--folio-glint:#fff9df;--folio-etch:#938668;--folio-edge:#9a997f;--folio-cloth:#1e4235;--folio-foil:#d8bb7d;--folio-cream:#fcf7e9;--folio-stitch:#d1ba89}
.dl-ov[data-folio-finish=on][data-dl-theme=dark]{--folio-table:#17211c;--folio-shadow:#39453a;--folio-glint:#4c5040;--folio-etch:#a8ad8f;--folio-edge:#828c6f;--folio-cloth:#19382f;--folio-foil:#cebc86;--folio-cream:#f4f1de;--folio-stitch:#b9aa81}
.dl-folio-air{position:absolute;z-index:-1;inset:0;overflow:hidden;pointer-events:none;background:var(--folio-table);contain:strict}
.dl-folio-air:before{content:'';position:absolute;inset:0;background:linear-gradient(133deg,transparent 0 65%,color-mix(in srgb,var(--folio-shadow) 40%,transparent) 81%,transparent 99%),linear-gradient(143deg,transparent 9%,color-mix(in srgb,var(--folio-glint) 60%,transparent) 22%,transparent 51%)}
.dl-folio-air svg{position:absolute;overflow:visible;fill:none;stroke:var(--folio-etch);stroke-width:.9;pointer-events:none}
.dl-folio-air .dl-edge-east{width:clamp(260px,40%,610px);height:auto;right:-6%;top:-68px;opacity:.44;transform:rotate(-15deg)}
.dl-folio-air .dl-edge-west{width:clamp(215px,36%,560px);height:auto;left:-8%;bottom:-9%;opacity:.32;transform:rotate(168deg)}
.dl-ov[data-folio-finish=on] .dl-top,.dl-ov[data-folio-finish=on] .dl-tabs{background:var(--dl-surf)}
.dl-ov[data-folio-finish=on] .dl-top{border-top:2px solid var(--dl-plate);box-shadow:inset 0 1px var(--folio-stitch)}
.dl-ov[data-folio-finish=on] :is(.dl-leaf,.dl-ways){border-radius:12px 12px 7px 7px;box-shadow:0 2px 0 var(--dl-surf),0 3px 0 var(--dl-bd2),0 10px 22px -19px var(--dl-ink)}
/* The timeline is a reading instrument, not a second illustrated cover. */
.dl-ov:has(.dl-axis-workspace) .dl-folio-air svg{visibility:hidden}
.dl-ov:has(.dl-axis-workspace) .dl-folio-air{background:var(--dl-surf2)}
.dl-ov:has(.dl-axis-workspace) .dl-folio-air:before{opacity:.16;animation:none}
.dl-appearance{border-top:1px solid var(--dl-bd);margin:14px 0 0;padding:12px 0 0;color:var(--dl-ink)}
.dl-appearance summary{cursor:pointer;width:fit-content;font:600 14px var(--dl-sans)}
.dl-appearance summary:focus-visible,.dl-appearance label:focus-within{outline:2px solid var(--dl-accent);outline-offset:3px;border-radius:3px}
.dl-appearance label{display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer;font:14px/1.5 var(--dl-sans);padding:9px 3px;background:var(--dl-surf)}
.dl-appearance label:first-of-type{margin-top:6px}.dl-appearance label + label{border-top:1px solid var(--dl-bd)}
.dl-appearance input{width:18px;height:18px;accent-color:var(--dl-accent);margin:0}
@keyframes dl-daylight{from{transform:translate3d(-1.8%,0,0);opacity:.72}to{transform:translate3d(2.8%,0,0);opacity:1}}

@keyframes dl-tab-rule{from{transform:scaleX(.35)}to{transform:scaleX(1)}}
@media(prefers-reduced-motion:no-preference){
 .dl-ov[data-folio-motion=on] .dl-folio-air:before{inset:-4%;animation:dl-daylight 17s ease-in-out infinite alternate}

 .dl-ov[data-folio-motion=on] .dl-tab[data-on=true]:after{animation:dl-tab-rule .22s ease-out}
}
.dl-ov[data-folio-visible=false] .dl-folio-air:before{animation-play-state:paused}
.dl-ov:has(.dl-modal-mask,.dl-reader-mask,[aria-modal=true]) .dl-folio-air:before{animation-play-state:paused}
.dl-ov[data-folio-finish=on] :is(.dl-modal-mask,.dl-reader-mask){backdrop-filter:none}
/* Reading surfaces appear immediately in solid ink: never animate their opacity. */
.dl-ov :is(.dl-drawer-mask,.dl-drawer,.dl-modal-mask){animation:none}
.dl-ov[data-folio-motion=off] :where(*,*::before,*::after){transition-duration:0s!important}
.dl-ov[data-folio-motion=off] :is(.dl-fold-pin,.dl-fold-slot,.dl-toast){animation:none;transition:none}
@media(prefers-reduced-motion:reduce){.dl-folio-air:before,.dl-axis-node[data-selected=true] .dl-fold-pin,.dl-tab[data-on=true]:after{animation:none!important}}
@container(max-width:680px){.dl-folio-air .dl-edge-east{right:-24%;opacity:.28}.dl-folio-air .dl-edge-west{left:-22%;opacity:.24}}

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
      partner: { label: '伴侣', color: '#aa665d' },
      family: { label: '家人', color: '#af8952' },
      friend: { label: '朋友', color: '#66869a' },
      colleague: { label: '同事/同行', color: '#4f8a76' },
      other: { label: '其他', color: '#83867a' },
      user: { label: '我', color: '#1c1917' },
    }
    var RTYPE = {
      move: { label: '迁徙', color: '#648999' },
      milestone: { label: '里程碑', color: '#ad7951' },
      conflict: { label: '冲突', color: '#aa665d' },
      decision: { label: '决定', color: '#66869a' },
      relationship: { label: '关系变化', color: '#977e93' },
      other: { label: '其他', color: '#83867a' },
      event: { label: '事件', color: '#83867a' },
      emotion: { label: '情绪', color: '#af8952' },
      reflection: { label: '反思', color: '#817da4' },
      routine: { label: '日常', color: '#4f8a76' },
      goal: { label: '目标', color: '#0891b2' },
    }
    var TYPE_ORDER = ['move', 'milestone', 'conflict', 'decision', 'relationship', 'other']
    var ICON_COLORS = { partner: '#aa665d', family: '#af8952', friend: '#66869a', colleague: '#4f8a76', other: '#83867a' }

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

    // Appearance is a browser preference, never part of the personal archive.
    var folioPreferenceKey='dsh-rememlife.appearance.v1'
    var folioPreferenceEvent='rememlife:folio-appearance'
    function readFolioAppearance(){
      var v;try{v=JSON.parse(window.localStorage.getItem(folioPreferenceKey))}catch(e){}
      return {finish:!v||v.finish!==false,motion:!v||v.motion!==false}
    }
    function useFolioAppearance(){
      var [pref,setPref]=useState(readFolioAppearance)
      useEffect(function(){
        function receive(e){
          if(e.type==='storage'&&e.key!==null&&e.key!==folioPreferenceKey)return
          setPref(e.type===folioPreferenceEvent?e.detail:readFolioAppearance())
        }
        window.addEventListener('storage',receive);window.addEventListener(folioPreferenceEvent,receive)
        return function(){window.removeEventListener('storage',receive);window.removeEventListener(folioPreferenceEvent,receive)}
      },[])
      function update(key,value){
        var next=Object.assign({},pref);next[key]=value
        try{window.localStorage.setItem(folioPreferenceKey,JSON.stringify(next))}catch(e){}
        setPref(next);window.dispatchEvent(new CustomEvent(folioPreferenceEvent,{detail:next}))
      }
      return [pref,update]
    }
    function useFolioVisibility(){
      var [visible,set]=useState(function(){return !document.hidden})
      useEffect(function(){function sync(){set(!document.hidden)}sync()
        document.addEventListener('visibilitychange',sync);return function(){document.removeEventListener('visibilitychange',sync)}
      },[])
      return visible
    }
    function AppearanceSetting(){
      var pair=useFolioAppearance(),pref=pair[0],update=pair[1]
      return h('details',{className:'dl-appearance'},h('summary',null,'外观'),
        [['finish','装帧背景'],['motion','界面动效']].map(function(row){return h('label',{key:row[0]},row[1],
          h('input',{type:'checkbox',role:'switch',checked:pref[row[0]],onChange:function(e){update(row[0],e.target.checked)}}))}))
    }
    // One compound path per engraving: no images, remote requests, or animation loop.
    var folioEdges='',folioRelief=''
    for(var fi=0;fi<25;fi++){
      var t=fi/24
      folioEdges+='M '+(-58+46*t)+' '+(214+99*t)+' C '+(99+24*t)+' '+(244+83*t)+' '+(119+86*t)+' '+(67+119*t)+' '+(269+37*t)+' '+(90+108*t)+' S '+(435+94*t)+' '+(191-50*t)+' '+(573+39*t)+' '+(45+91*t)+' '
      if(fi%5===0)folioRelief+='M '+(-45+38*t)+' '+(231+55*t)+' C '+(120+31*t)+' '+(277+51*t)+' '+(150+62*t)+' '+(81+103*t)+' '+(278+38*t)+' '+(102+97*t)+' '
    }
    var FolioAir=React.memo(function(){
      function impression(c){return h('svg',{className:c,viewBox:'0 0 540 329',focusable:'false','aria-hidden':true},
        h('path',{d:folioEdges}),h('path',{d:folioRelief,stroke:'var(--folio-edge)',strokeWidth:1.45}))}
      return h('div',{className:'dl-folio-air','aria-hidden':true},impression('dl-edge-east'),impression('dl-edge-west'))
    })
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
    function visibleDiaryTitle(title,date) {
      var value=String(title||''),d=String(date||'')
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return value
      var m=/^(\d{4})[.\-/年](\d{1,2})[.\-/月](\d{1,2})日?\s*[｜|·:：—–-]\s*(.+)$/.exec(value)
      if(!m)return value
      var normalized=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0')
      return normalized===d&&m[4].trim()?m[4].trim():value
    }
    function sourceLabel(q) {
      q=q||{}
      var file=String(q.file||''),kind=/^chat[\/]/.test(file)?'聊天':/^interviews[\/]/.test(file)?'回忆':'日记'
      var title=visibleDiaryTitle(q.noteTitle || q.title || '',q.noteDate||q.date||'')
      // Filenames may be technical identifiers; never use the path as a caption.
      if(/[/\\]/.test(title)||/\.(md|txt)$/i.test(title))title=''
      return [kind,q.noteDate || q.date || '',title].filter(Boolean).join(' · ')
    }
    function SourceLink(props) {
      var ctx=React.useContext(SourceContext),q=props.q||{}
      var resolved=ctx&&!props.inert?ctx.resolve(q):q
      return resolved.file && ctx && !props.inert
        ? h('button',{type:'button',className:'dl-source-link',onClick:function(){ctx.open(resolved)},'aria-label':sourceLabel(resolved)+'，阅读记录'},h(Icon,{name:'book',size:12}),h('span',null,sourceLabel(resolved)),h(Icon,{name:'arrow',size:12}))
        : h('span',{className:'dl-source-caption'},sourceLabel(resolved))
    }
    function QuoteItem(props) {
      var q=props.q||{}
      return h('div',{className:'dl-source-excerpt'},
        q.quote?h('blockquote',null,q.quote):null,h(SourceLink,{q:q,inert:props.inert}))
    }
    function QuoteInline(props) {return h(QuoteItem,props)}

    function SourceReader(props) {
      var q=props.q||{},source=props.source
      var [page,setPage]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false)
      var token=useRef(0),heading=useRef(null),highlight=useRef(null),bodyRef=useRef(null)
      useEffect(function(){
        if(heading.current)heading.current.focus()
        return function(){token.current++}
      },[])
      var request=function(offset,revision) {
        var t=++token.current;setBusy(true);setError('')
        var payload={file:q.file,quote:q.quote||'',sourceRevision:revision||q.sourceRevision||undefined}
        if(Number.isInteger(offset))payload.offset=offset
        Promise.resolve(props.onRead(payload)).then(function(r){
          if(t!==token.current)return
          if(!r||!r.ok)throw new Error(r && r.message || '没有找到这份日记')
          setPage(r);setBusy(false)
        }).catch(function(e){if(t===token.current){setBusy(false);setError(e.message||'读取失败')}})
      }
      useEffect(function(){if(!source)request()},[q.file,source])
      useEffect(function(){if(page){if(highlight.current)highlight.current.scrollIntoView({block:'center'});else if(bodyRef.current)bodyRef.current.scrollTop=0}},[page])
      var date=page?(page.date?(page.dateConfidence==='exact'?page.date:'约 '+page.date):'日期未记录'):(source?source.date:q.noteDate||q.date||'')
      var text=page?String(page.text||''):'',match=page&&page.pageMatch,max=text.length
      var exact=match&&Number.isInteger(match.start)&&Number.isInteger(match.end)&&match.start>=0&&match.end<=max&&match.end>match.start
      var title=page?visibleDiaryTitle(page.displayTitle||page.title,page.dateConfidence==='exact'?page.date:''):(source?source.title:visibleDiaryTitle(q.noteTitle||q.title||'日记',q.noteDate||q.date||''))
      var sourceMatches=source&&source.kind==='chat'&&q.quote?(source.items||[]).map(function(m,i){return String(m.text).indexOf(q.quote)>=0?i:-1}).filter(function(i){return i>=0}):[]
      var sourceLine=source&&source.count===(source.items||[]).length&&sourceMatches.length===1?sourceMatches[0]:undefined
      var trap=function(e){
        if(e.key!=='Tab')return
        var nodes=Array.from(e.currentTarget.querySelectorAll('button:not([disabled]),[tabindex="0"],input:not([disabled])'))
        if(!nodes.length){e.preventDefault();return}
        var first=nodes[0],last=nodes[nodes.length-1]
        if(e.shiftKey && (document.activeElement===first||document.activeElement===heading.current)){e.preventDefault();last.focus()}
        else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus()}
      }
      return h('div',{className:'dl-modal-mask dl-reader-mask'+(source&&source.kind==='chat'?' dl-chat-source-mask':''),onMouseDown:function(e){if(e.target===e.currentTarget)props.onClose()}},
        h('article',{className:'dl-reader',role:'dialog','aria-modal':'true','aria-label':'阅读记录',onKeyDown:trap},
          h('header',{className:'dl-reader-head'},
            h('div',null,h('p',{className:'dl-kicker'},source?(source.kind==='chat'?'聊天记录':'回忆'):'日记'),
              h('h2',{tabIndex:-1,ref:heading},title||'日记'),date?h('span',{className:'dl-reader-date'},date):null),
            h('button',{type:'button',className:'dl-btn',onClick:props.onClose},'返回')),
          h('div',{className:'dl-reader-body',ref:bodyRef,tabIndex:0},
            error?h('p',{role:'alert',className:'dl-formerr'},error):null,
            busy?h('p',{role:'status',className:'dl-sub'},'正在读取记录…'):null,
            source ? (source.kind==='chat'?h(Fragment,null,q.quote&&sourceLine===undefined?h('div',{className:'dl-source-excerpt'},h('blockquote',null,q.quote),h('p',{className:'dl-sub'},'引句位置未确定。')):null,h(ChatHistory,{source:source,onPage:props.onChatPage,focusLine:sourceLine})):
              h('div',{className:'dl-mem-turns'},(source.turns||[]).map(function(t,i){return h('div',{key:i,className:'dl-mem-turn'},h('p',{className:'dl-mem-q'},t.q),h('p',{className:'dl-mem-a'},t.a))}))) :
              page ? h(Fragment,null,
                page.match && page.match.status==='missing'?h('p',{className:'dl-sub'},'引句未找到，显示现有原文。'):null,
                page.match && page.match.status==='ambiguous'?h('p',{className:'dl-sub'},'引句出现多处。'):null,
                h('div',{className:'dl-reader-text'},exact?h(Fragment,null,text.slice(0,match.start),h('mark',{ref:highlight},text.slice(match.start,match.end)),text.slice(match.end)):text)) :
              q.quote?h('blockquote',{className:'dl-reader-text'},q.quote):null),
          h('footer',{className:'dl-reader-foot'},
            h('span',null,'只读'),
            page && page.previousOffset!==null && page.previousOffset!==undefined?h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:function(){request(page.previousOffset,page.sourceRevision)}},'上一页'):null,
            page && page.nextOffset!==null && page.nextOffset!==undefined?h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:function(){request(page.nextOffset,page.sourceRevision)}},'下一页'):null)))
    }

    /* ------------------------------------------------------------------ */
    /* sidebar entry                                                       */
    /* ------------------------------------------------------------------ */
    function FooterEntry(props) {
      var ui = props.ui
      var open = useSyncExternalStore(ui.subscribe, ui.getSnapshot, ui.getSnapshot)
      return h('button', {
        type: 'button', className: 'dl-entry' + (open ? ' on' : ''), title: 'RememLife',
        'aria-pressed': open, 'data-rememlife-entry': '1', onClick: function () { ui.toggle() },
      },
        h('span', { className: 'dl-entry-t' }, props.wide ? 'RememLife' : 'RL')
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
            p.tagline?h('div', { className: 'dl-tagline' }, p.tagline):null
          ),
          h('button', { type: 'button', className: 'dl-card-edit', title: '编辑这张卡片', onClick: function (e) { e.stopPropagation(); props.onEdit(p) } }, h(Icon, { name: 'pen', size: 14 }))
        ),
        p.impression ? h('div', { className: 'dl-imp' }, p.impression) : null,
        per && !legacyPersona(per) && per.body ? h('div', { className: 'dl-pprev' },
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
          h('b', { 'aria-hidden':true }, h(Icon, { name: 'arrow', size: 12 }))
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

    // Exact participant IDs, never names or mention frequency.
    function LinkedEvents(props) {
      var pair = useState(false), expanded = pair[0], setExpanded = pair[1]
      var events = (props.events || []).slice().sort(function (a,b) {
        return tlSortKey(b).localeCompare(tlSortKey(a)) || String(b.date || '').localeCompare(String(a.date || ''))
      })
      if (!events.length) return null
      return h(Fragment,null,
        (expanded ? events : events.slice(0,5)).map(function(t){
          var date = t.undated ? '' : t.period || t.date
          var detail = t.summary && t.summary !== t.title ? t.summary : t.why
          return h('article',{key:t.id,className:'dl-linked-event'},
            h('div',{className:'dl-linked-meta'},
              h('span',null,date || '时间未定'),
              h('span',null,typeOf(t).label),
              h('span',null,t.custom?'你记下的':(t.edited?'你修订过':'资料整理')),
              h('button',{className:'dl-edit-link',type:'button',onClick:function(){props.onEdit(t)}},h(Icon,{name:'pen',size:12}),'修订这件事')),
            h('strong',null,t.title),
            detail ? h('div',{className:'dl-event-d'},detail):null,
            (t.evidence || []).length ? h(EvidenceFold,{rows:t.evidence}):null)
        }),
        events.length>5?h('button',{className:'dl-mem-more',type:'button',onClick:function(){setExpanded(!expanded)}},expanded?'收起':'再看 '+(events.length-5)+' 件'):null)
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
        Promise.resolve(props.onSavePersona({ target: 'person', id: p.id, patch: { body: pform.body } })).then(function () {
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
        p.tagline?h('div', { className: 'dl-tagline', style: { fontSize: 13.5, marginTop: 0, marginBottom: 2 } }, p.tagline):null,
        tags.length ? h('div', { className: 'dl-tags' }, tags.map(function (t, i) { return h('span', { key: i, className: 'dl-mtag' }, t) })) : null,
        p.impression?h('div',{className:'dl-dsec'},h('div',{className:'dl-dsec-t'},'印象'),h('div',{className:'dl-dsec-b'},p.impression)):null,
        basicsList.length?h('div',{className:'dl-dsec'},h('div',{className:'dl-dsec-t'},'基本信息'),h(PersonBasics,{basics:basicsList})):null,
        p.relationNote?h('div',{className:'dl-dsec'},h('div',{className:'dl-dsec-t'},'我们之间'),h('div',{className:'dl-dsec-b'},p.relationNote)):null,
        h('div', { className: 'dl-dsec dl-dsec-per' },
          h('div', { className: 'dl-dsec-t', style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } }, 'TA 的画像',
            persona && !perEdit ? h(PersonaSource, { p: persona }) : null,
            null),
          perEdit ? h('div', null,
              h('textarea', { className: 'dl-per-editarea', value: pform.body, placeholder: '关于 TA，想留下的文字…', onChange: function (e) { setPform(Object.assign({}, pform, { body: e.target.value })) } }),
              perr ? h('div', { className: 'dl-formerr', style: { marginTop: 6 } }, perr) : null,
              h('div', { className: 'dl-dsec-per-act' },
                h('button', { type: 'button', className: 'dl-btn', disabled: psaving, onClick: function () { setPerEdit(false); setPerr('') } }, '取消'),
                h('button', { type: 'button', className: 'dl-btn primary', disabled: psaving, onClick: savePerEdit }, psaving ? '保存中…' : '保存')
              )
            )
            : (persona
              ? h(Fragment, null,
                  legacyPersona(persona) ? h('p',{className:'dl-sub'},'旧版稿，编辑可查看。') : (persona.body ? h('div', { className: 'dl-dsec-b' }, persona.body) : null),
                  h(LegacyNotes,{persona:persona,target:'person',id:p.id,onSave:props.onSavePersona}),
                  h('div', { className: 'dl-dsec-per-act' },
                    h('button', { type: 'button', className: 'dl-edit-link', onClick: function () { props.onGeneratePersona(p) } }, h(Icon, { name: 'sparkle', size: 12 }), '重新整理'),
                    h('button', { type: 'button', className: 'dl-edit-link', onClick: startPerEdit }, h(Icon, { name: 'pen', size: 11 }), '改一改')
                  )
                )
              : h(Fragment, null,

                  h('div', { className: 'dl-dsec-per-act' },
                    h('button', { type: 'button', className: 'dl-edit-link', onClick: function () { props.onGeneratePersona(p) } }, h(Icon, { name: 'sparkle', size: 12 }), '整理小传'),
                    h('button', { type: 'button', className: 'dl-edit-link', onClick: startPerEdit },h(Icon,{name:'pen',size:11}),'手写一份')
                  )
                ))
        ),
        (events.length||(props.linkedEvents||[]).length)?h('div', { className: 'dl-dsec' },
          h('div', { className: 'dl-dsec-t' }, '一起经历的事'),
          h(LinkedEvents,{events:props.linkedEvents,onEdit:props.onEditTimeline}),
          events.length ? h(Fragment,null,h('small',{className:'dl-minor'},'手记'),h(PersonEventsList,{events:events})) : null
        ):null,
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
          })) : null
        ),
        evidence.length ? h(EvidenceFold,{rows:evidence,open:props.focusEvidence}) : null
      )
      var editor = h('div', { className: 'dl-form' },
        evidence.length?h(EvidenceFold,{rows:evidence}):null,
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
            h('button', { type: 'button', className: 'dl-chip', 'data-on': rel === 'all' ? 'true' : 'false', onClick: function () { setRel('all') } }, '全部'),
            order.filter(function (r) { return counts[r] }).map(function (r) {
              return h('button', { key: r, type: 'button', className: 'dl-chip', 'data-on': rel === r ? 'true' : 'false', onClick: function () { setRel(r) } },
                h('span', { className: 'dl-dot', style: { background: REL[r].color } }), REL[r].label
              )
            })
          ),
          h('div', { className: 'dl-search' },
            h(Icon, { name: 'search', size: 15 }),
            h('input', { type: 'search', placeholder: '搜索姓名或别名…', value: q, onChange: function (e) { setQ(e.target.value) } })
          ),
          props.onChatPortraits?h('button',{type:'button',className:'dl-btn',onClick:props.onChatPortraits},'聊天画像'):null,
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
                return h('span', { key: c.key }, h('span', { className: 'dl-dot', style: { background: c.color } }), c.label)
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
              selPerson.tagline?h('div',{className:'dl-tagline'},selPerson.tagline):null,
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
                  h('div', { style: { fontSize: 15.5, fontWeight: 650, fontFamily: 'var(--dl-serif)' } }, '我')
                ),
                h('button', { type: 'button', className: 'dl-ibtn', title: '收起', onClick: clearSel }, h(Icon, { name: 'close', size: 15 }))
              ),
              selfPer && selfPer.body ? h('div', { className: 'dl-imp', style: { WebkitLineClamp: 7, marginTop: 10 } }, selfPer.body) : null,
              h('div', { style: { display: 'flex', gap: 8, marginTop: 14 } },
                h('button', { type: 'button', className: 'dl-btn primary', style: { flex: 1 }, onClick: function () { if (props.onOpenProfile) props.onOpenProfile() } }, '打开我的画像')
              )
            ) : h('div', { className: 'dl-gside-b' },
              h('p',{className:'dl-sub'},'选择人物查看详情。')
            )
          )
        )
      )
    }

    /* ------------------------------------------------------------------ */
    /* timeline tab (R3: major events only)                                */
    /* ------------------------------------------------------------------ */
    function eventTime(t) {
      if(t.undated) return '时间未定'
      if(t.dateConfidence==='exact' && !t.custom && t.date) return t.date
      return t.period || t.date || '时间未定'
    }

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
            item && (item.evidence||[]).length?h(EvidenceFold,{rows:item.evidence}):null,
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
              h('input', { value: form.detail, placeholder: form.type === 'conflict' ? '例：周末安排 / 家务分工' : '简短补充，可留空', onChange: function (e) { patch('detail', e.target.value) } })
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
      var focusedRef=useRef(null)
      useEffect(function(){if(props.focusEvent && focusedRef.current)focusedRef.current.scrollIntoView({block:'nearest'})},[props.focusEvent])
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
      var groupLabel = function (key) { return key === 'unknown' ? '时间未定' : monthLabel(key) }
      return h(Fragment, null,
        h('div', { className: 'dl-tl-bar' },
          h('div', { className: 'dl-chips' },
            h('button', { type: 'button', className: 'dl-chip', 'data-on': type === 'all' ? 'true' : 'false', onClick: function () { setType('all') } }, '全部'),
            types.map(function (ty) {
              var tc = RTYPE[ty] || { label: ty, color: '#64748b' }
              return h('button', { key: ty, type: 'button', className: 'dl-chip', 'data-on': type === ty ? 'true' : 'false', onClick: function () { setType(ty) } },
                h('span', { className: 'dl-dot', style: { background: tc.color } }), tc.label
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
              h('span', null, timeline.length ? '换个筛选条件或清空搜索' : '记下一件往事。')
            )
          : groups.map(function (g) {
              return h('div', { key: g.key },
                h('div', { className: 'dl-month' }, groupLabel(g.key)),
                g.items.map(function (t) {
                  var tc = typeOf(t)
                  var dp = tlDateInfo(t)
                  var body = t.summary && t.summary !== t.title ? t.summary : (t.why && t.summary === t.title ? ('因为' + t.why) : '')
                  return h('div', { key: t.id, className: 'dl-ev', ref:props.focusEvent===t.id?focusedRef:null,'data-hit':props.focusEvent===t.id?'true':undefined,style: { '--tc': tc.color } },
                    h('div', { className: 'dl-ev-date' + dp.cls }, h('b', null, dp.big), h('span', null, dp.small)),
                    h('div', { className: 'dl-ev-main' },
                      h('div', { className: 'dl-ev-top' },
                        h('span', { className: 'dl-type', style: { '--tc': tc.color } }, tc.label),
                        h('span', { className: 'dl-ev-title' }, t.title || '(未命名)'),
                        t.edited ? h('span', { className: 'dl-ev-mark' }, t.custom ? '自记' : '改过') : null
                      ),
                      body ? h('div', { className: 'dl-ev-why' }, body) : null,
                      (t.evidence || []).length ? h(EvidenceFold, { rows:t.evidence,open:props.focusEvent===t.id }) : null,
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

    /* Reading-first archive projection. The historical event editor remains
       available with its original identifiers and editing behavior. */
    // A bounded optical ripple, never a measure of a record. Layout is sampled
    // on mount/resize, while requestAnimationFrame writes only transforms for
    // the small neighborhood of the continuous pointer or scrolling focus.
    function mountTickWave(el) {
      var overlay=el.closest('.dl-ov'),media=window.matchMedia('(prefers-reduced-motion: reduce)')
      var nodes=[],moving=new Map(),frame=0,timer=0,last=0,enabled=false,disposed=false
      var mode='none',pointerX=0,focus=-1,selected=-1,offset=0,left=0,width=0,pitch=24,first=0,maxHeight=106
      var ro=null
      function clear() {
        moving.forEach(function(q){q.node.style.removeProperty('--wave-y');q.node.style.removeProperty('--wave-x')})
        moving.clear()
      }
      function stop() {
        if(frame)cancelAnimationFrame(frame)
        if(timer)clearTimeout(timer)
        frame=timer=last=0
        mode='none';focus=-1
        clear()
      }
      function refreshSelected() {
        var n=el.querySelector('.dl-axis-node[data-selected=true]')
        selected=n?Number(n.dataset.station):-1
      }
      function resize() {
        // Read layout before writing; preserve spring state on stable elements.
        var stage=el.querySelector('.dl-fold-stage'),rect=el.getBoundingClientRect()
        if(!stage)return
        width=el.clientWidth;left=rect.left;offset=el.scrollLeft
        maxHeight=width<550?100:106
        var children=Array.from(stage.querySelectorAll('.dl-axis-node'))
        pitch=children[0]?children[0].offsetWidth||24:24
        first=children[0]?children[0].offsetLeft+pitch/2:0
        nodes=children.map(function(n){var pin=n.querySelector('.dl-fold-pin');return {node:n,base:pin?pin.offsetHeight:23}})
        moving.forEach(function(q,i){if(!nodes[i]||nodes[i].node!==q.node){q.node.style.removeProperty('--wave-y');q.node.style.removeProperty('--wave-x');moving.delete(i)}})
        refreshSelected();wake()
      }
      function syncPreference() {
        var on=!media.matches&&!document.hidden&&(!overlay||overlay.dataset.folioMotion!=='off'&&overlay.dataset.folioVisible!=='false')
        if(on===enabled)return
        enabled=on
        if(on){el.dataset.waveOn='true';refreshSelected();wake()}
        else{stop();delete el.dataset.waveOn}
      }
      function wake() { if(enabled&&!disposed&&!frame)frame=requestAnimationFrame(step) }
      // Exact critically damped spring for a constant target over dt.
      // A slightly slower release gives the ripple a tactile trailing edge.
      function damp(value,velocity,target,dt) {
        var rate=target>=value?29:19,x=value-target,v=velocity+rate*x,e=Math.exp(-rate*dt)
        return [target+(x+v*dt)*e,(velocity-rate*v*dt)*e]
      }
      function step(t) {
        frame=0
        if(!enabled||disposed)return
        var dt=last?Math.min(.05,Math.max(.001,(t-last)/1000)):1/60
        last=t
        var at=mode==='focus'&&focus>=0?first+focus*pitch:mode==='scroll'?offset+width/2:mode==='pointer'?offset+Math.max(0,Math.min(width,pointerX-left)):null
        // The focus is fractional, so two neighboring stems rise naturally
        // as the pointer passes between them. The falloff has compact support.
        var spread=Math.min(72,pitch*1.68),radius=spread*2.8,range=new Set(moving.keys())
        if(at!==null&&nodes.length){
          var lo=Math.max(0,Math.ceil((at-radius-first)/pitch)),hi=Math.min(nodes.length-1,Math.floor((at+radius-first)/pitch))
          for(var j=lo;j<=hi;j++)range.add(j)
        }
        if(selected>=0&&selected<nodes.length)range.add(selected)
        var busy=false
        range.forEach(function(i){
          var item=nodes[i];if(!item)return
          var n=item.node,q=moving.get(i)
          if(!q){q={node:n,y:1,x:1,vy:0,vx:0};moving.set(i,q)}
          var dist=at===null?Infinity:Math.abs(first+i*pitch-at)
          var g=dist>=radius?0:(Math.exp(-.5*Math.pow(dist/spread,2))-Math.exp(-.5*2.8*2.8))/(1-Math.exp(-.5*2.8*2.8))
          // Up to about 3x on short stems, capped symmetrically on long
          // calendar marks so no stem can reach the date label or readout.
          var base=Math.max(1,item.base),selectY=i===selected?1.27:1,selectX=i===selected?1.18:1
          var ty=Math.min(maxHeight/base,Math.max(selectY,1+46*g/base)),tx=Math.max(selectX,1+.60*g)
          var a=damp(q.y,q.vy,ty,dt),b=damp(q.x,q.vx,tx,dt)
          q.y=Math.min(maxHeight/base,Math.max(1,a[0]));q.vy=a[1];q.x=Math.max(1,b[0]);q.vx=b[1]
          var rest=Math.abs(q.y-ty)<.002&&Math.abs(q.x-tx)<.002&&Math.abs(q.vy)<.03&&Math.abs(q.vx)<.03
          if(rest){q.y=ty;q.x=tx;q.vy=q.vx=0}
          if(rest&&ty===1&&tx===1){n.style.removeProperty('--wave-y');n.style.removeProperty('--wave-x');moving.delete(i)}
          else{n.style.setProperty('--wave-y',q.y.toFixed(4));n.style.setProperty('--wave-x',q.x.toFixed(4))}
          if(!rest)busy=true
        })
        if(busy)wake();else last=0
      }
      function resetTimer() { if(timer){clearTimeout(timer);timer=0} }
      function pointer(e) {
        if(!enabled||e.pointerType==='touch')return
        if(mode!=='pointer')left=el.getBoundingClientRect().left
        resetTimer();pointerX=e.clientX
        mode=el.dataset.dragging==='true'?'scroll':'pointer';wake()
      }
      function leave() {
        if(!enabled||el.dataset.dragging==='true')return
        if(mode==='pointer'){mode='none';wake()}
      }
      function scroll() {
        offset=el.scrollLeft
        if(!enabled)return
        mode='scroll';resetTimer();wake()
        // Once native inertia stops, let the field settle naturally.
        timer=setTimeout(function(){timer=0;if(mode==='scroll'){mode='none';wake()}},1000)
      }
      function focusIn(e) {
        if(!enabled)return
        var button=e.target.closest('.dl-axis-trigger'),n=button&&button.closest('.dl-axis-node')
        if(!n||!button.matches(':focus-visible'))return
        resetTimer();focus=Number(n.dataset.station);mode='focus';wake()
      }
      function focusOut(e) { if(mode==='focus'&&!el.contains(e.relatedTarget)){mode='none';wake()} }
      function release() { if(mode==='scroll'){resetTimer();timer=setTimeout(function(){timer=0;if(mode==='scroll'){mode='none';wake()}},600)} }
      var listeners=[['pointermove',pointer],['pointerleave',leave],['pointercancel',release],['lostpointercapture',release],['pointerup',release],['scroll',scroll],['focusin',focusIn],['focusout',focusOut]]
      listeners.forEach(function(pair){el.addEventListener(pair[0],pair[1],{passive:true})})
      media.addEventListener('change',syncPreference)
      document.addEventListener('visibilitychange',syncPreference)
      var preferences=overlay?new MutationObserver(syncPreference):null
      if(preferences)preferences.observe(overlay,{attributes:true,attributeFilter:['data-folio-motion','data-folio-visible']})
      var selection=new MutationObserver(function(){refreshSelected();wake()})
      selection.observe(el,{subtree:true,attributes:true,attributeFilter:['data-selected']})
      var structure=new MutationObserver(resize),stage=el.querySelector('.dl-fold-stage')
      if(stage)structure.observe(stage,{childList:true})
      if(typeof ResizeObserver==='function'){ro=new ResizeObserver(resize);ro.observe(el);if(stage)ro.observe(stage)}
      resize();syncPreference()
      return function(){
        disposed=true;stop();delete el.dataset.waveOn
        if(ro)ro.disconnect();selection.disconnect();structure.disconnect();if(preferences)preferences.disconnect()
        media.removeEventListener('change',syncPreference);document.removeEventListener('visibilitychange',syncPreference)
        listeners.forEach(function(pair){el.removeEventListener(pair[0],pair[1])})
      }
    }
    // One current, accessible label and one short-lived visual echo. Nothing
    // queues: a fast scrub shows the latest label at full contrast immediately.
    function FoldCaptionText(p) {
      var host=useRef(null),previous=useRef(p.text),started=useRef(-Infinity)
      React.useLayoutEffect(function(){
        var el=host.current,before=previous.current
        previous.current=p.text
        if(!el||before===p.text||!before||!p.text)return
        var live=el.firstElementChild,echo=el.lastElementChild,now=performance.now(),rapid=now-started.current<100
        started.current=now
        if(rapid||!live.animate||document.hidden||el.closest('.dl-ov')?.dataset.folioMotion!=='on'||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
        echo.textContent=before
        var timing={duration:185,easing:'cubic-bezier(.2,.7,.24,1)'}
        var arriving=live.animate([{opacity:.28,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],timing)
        var leaving=echo.animate([{opacity:.7,transform:'translateY(0)'},{opacity:0,transform:'translateY(-4px)'}],{duration:105,easing:'ease-out'})
        leaving.onfinish=function(){echo.textContent=''}
        return function(){leaving.onfinish=null;leaving.cancel();arriving.cancel();echo.textContent=''}
      },[p.text])
      return h(p.as,{className:'dl-fold-type',ref:host},h('span',{className:'dl-fold-type-now'},p.text),h('span',{className:'dl-fold-type-echo','aria-hidden':true}))
    }
    // A centered optical chronicle: each tick is a real record or occupied period.
    // Zoom groups the *filtered* source records. It never merges or edits an event.
    function FoldChronicle(p) {
      var [grain,setGrain]=useState('record'),[limit,setLimit]=useState(72),[tray,setTray]=useState(false),[trayLimit,setTrayLimit]=useState(36)
      var [pos,setPos]=useState({left:false,right:false,first:0,width:0}),[jump,setJump]=useState(0),[tabAt,setTabAt]=useState(0),[probe,setProbe]=useState(null),[focusProbe,setFocusProbe]=useState(null),[browsing,setBrowsing]=useState(false)
      var strip=useRef(null),pending=useRef(null),readerHead=useRef(null),lastButton=useRef(null),lastFocus=useRef(''),focusReader=useRef(false),drag=useRef(null),dragClick=useRef(false),programScroll=useRef(null)
      var probeRef=useRef(null),hoverTimer=useRef(0),hoverIntent=useRef(null),hoverAnchor=useRef(null),lastPoint=useRef(null),hoverDrift=useRef({x:0,y:0}),seekTimer=useRef(0),scrubSelect=useRef(false)
      var dated=p.list.filter(function(r){return !!r.sort}),undated=p.list.filter(function(r){return !r.sort})
      var knownDate=function(r){return r.date&&r.date!=='时间未记清'?r.date:r.sort||'日期未定'}
      // Compress only an unambiguous numeric range on the station label. The
      // accessible title and reading sheet keep the exact source wording.
      var displayDate=function(v){
        var m=String(v||'').match(/^(约\s*)?(\d{4}(?:-\d{2}){0,2})\s*(?:\.{2}|至|–|—)\s*(\d{4}(?:-\d{2}){0,2})$/)
        if(!m)return v
        var l=m[2].split('-'),r=m[3].split('-'),start=0
        if(l.length===r.length&&l.length>1&&l[0]===r[0])start=l.length===3&&l[1]===r[1]?2:1
        return (m[1]||'')+l.join('.')+' – '+r.slice(start).join('.')
      }
      var shortPeriod=function(k){return k.length===4?k+' 年':k.slice(0,4)+' / '+k.slice(5,7)}
      var groupPeriod=function(k){return grain==='month'&&k.length===4?k+' / —':shortPeriod(k)}
      var bucketKey=function(r,g){return g==='record'?r.id:g==='year'?r.sort.slice(0,4):r.sort.slice(0,7)}
      var groupRows=function(rows,g){
        if(g==='record')return rows.map(function(r){return {key:r.id,rows:[r],lead:r,major:!!r.major}})
        var bins=new Map();rows.forEach(function(r){var k=bucketKey(r,g),b=bins.get(k);if(!b){b={key:k,rows:[],lead:r,major:false};bins.set(k,b)}b.rows.push(r);if(r.major&&!b.major){b.major=true;b.lead=r}});return [...bins.values()]
      }
      var batches=groupRows(dated,grain),months=groupRows(dated,'month'),active=p.item,visible=batches.slice(0,limit)
      var latest=useRef(null);latest.current={grain:grain,batches:batches,limit:limit,item:active}
      var clampedFirst=Math.max(0,Math.min(pos.first,visible.length-1)),current=visible[clampedFirst],begin=dated[0],end=dated[dated.length-1]
      var endYears=[begin,end].filter(Boolean).map(function(r){return r.sort.slice(0,4)}).sort()
      var span=endYears.length?(endYears[0]===endYears.at(-1)?endYears[0]:endYears.join('—')):'未定年'
      var checkScroll=function(){var el=strip.current;if(!el)return;var st=el.querySelector('.dl-axis-node'),w=st&&st.getBoundingClientRect().width||1;var now={left:el.scrollLeft>3,right:el.scrollWidth-el.clientWidth-el.scrollLeft>3,first:Math.max(0,Math.round((el.scrollLeft+el.clientWidth/2-(st?st.offsetLeft:0))/w-.5)),width:el.clientWidth};setPos(function(o){return o.left===now.left&&o.right===now.right&&o.first===now.first&&o.width===now.width?o:now})}
      var stopSeek=function(){if(seekTimer.current){clearTimeout(seekTimer.current);seekTimer.current=0}}
      var stopHover=function(){if(hoverTimer.current){clearTimeout(hoverTimer.current);hoverTimer.current=0}hoverIntent.current=null}
      var clearProbe=function(){stopHover();hoverAnchor.current=null;hoverDrift.current={x:0,y:0};probeRef.current=null;setProbe(null)}
      // Safe triangle: after a pointer has previewed a station, a downward
      // path toward the reading sheet stays on that station instead of
      // switching through neighbours it grazes on the way down.
      var wedgeOpen=function(x,y){
        var a=hoverAnchor.current;if(!a||y<=a.y+1)return false
        var el=strip.current;if(!el)return false
        var host=el.closest('.dl-axis-workspace')||el.closest('.dl-fold-atlas');if(!host)return false
        var reader=host.querySelector('.dl-fold-reader'),hb=host.getBoundingClientRect()
        var top=reader?reader.getBoundingClientRect().top:hb.bottom
        if(top<=a.y+2||y>=top)return false
        var f=(y-a.y)/(top-a.y),l=a.x+(hb.left-a.x)*f,r=a.x+(hb.right-a.x)*f
        return x>=l-3&&x<=r+3
      }
      var hoverMove=function(key,e){
        if(e.pointerType!=='mouse'||drag.current)return
        var x=e.clientX,y=e.clientY,prev=lastPoint.current
        lastPoint.current={x:x,y:y}
        var dx=prev?x-prev.x:0,dy=prev?y-prev.y:0
        if(probeRef.current===key){stopHover();hoverAnchor.current={x:x,y:y};hoverDrift.current={x:0,y:0};return}
        if(wedgeOpen(x,y)){stopHover();return}
        var it=hoverIntent.current
        if(!it||it.key!==key){stopHover();it=null;hoverDrift.current={x:0,y:0}}
        hoverDrift.current.x+=dx;hoverDrift.current.y+=dy
        // A downward drift without enough sideways motion is a trip to the
        // reading sheet, not a hover across stations.
        if(hoverDrift.current.y>2&&hoverDrift.current.y>Math.abs(hoverDrift.current.x)){stopHover();return}
        if(it){it.x=x;it.y=y;return}
        hoverIntent.current={key:key,x:x,y:y}
        hoverTimer.current=setTimeout(function(){
          var cur=hoverIntent.current;hoverTimer.current=0
          if(!cur||drag.current)return
          hoverIntent.current=null
          probeRef.current=cur.key
          hoverDrift.current={x:0,y:0}
          setProbe(cur.key)
          hoverAnchor.current={x:cur.x,y:cur.y}
        },140)
      }
      // Let a settled horizontal scroll move the open reading sheet with the
      // centred station; grouped scales use their representative record.
      var scheduleSeek=function(){
        if(seekTimer.current)clearTimeout(seekTimer.current)
        seekTimer.current=setTimeout(function(){
          seekTimer.current=0
          var el=strip.current,cur=latest.current
          if(!el||!cur||!cur.item||!cur.item.sort)return
          var st=el.querySelector('.dl-axis-node'),w=st&&st.getBoundingClientRect().width||1
          var total=Math.min(cur.batches.length,cur.limit)
          var i=Math.max(0,Math.min(total-1,Math.round((el.scrollLeft+el.clientWidth/2-(st?st.offsetLeft:0))/w-.5)))
          var b=cur.batches[i]
          if(!b||!b.rows.length)return
          var row=cur.grain==='record'?b.rows[0]:b.lead||b.rows[0]
          if(row.id===cur.item.id)return
          scrubSelect.current=true
          p.select(row.id)
        },180)
      }
      var go=function(g,id,focus){var b=groupRows(dated,g),i=b.findIndex(function(x){return x.rows.some(function(r){return r.id===id})});if(i<0)return;stopSeek();clearProbe();pending.current={i:i,focus:!!focus};setBrowsing(false);setLimit(function(n){var k=Math.max(72,Math.ceil((i+1)/72)*72);return g===grain?Math.max(n,k):k});setGrain(g);setJump(function(n){return n+1})}
      var currentAnchor=function(){return active&&active.sort?active.id:current?current.rows[0].id:null}
      useEffect(function(){var el=strip.current;if(el)return mountTickWave(el)},[grain,!!visible.length,p.filterKey])
      useEffect(function(){checkScroll();var el=strip.current;if(!el)return;var resize=typeof ResizeObserver==='function'?new ResizeObserver(checkScroll):null;if(resize)resize.observe(el);return function(){if(resize)resize.disconnect()}},[grain,visible.length,p.list.length])
      useEffect(function(){return function(){stopSeek();stopHover()}},[])
      useEffect(function(){var el=strip.current,at=pending.current;if(!el||!at)return;var n=el.querySelector('[data-station="'+at.i+'"]');if(!n)return;pending.current=null;el.scrollLeft=Math.max(0,Math.min(el.scrollWidth-el.clientWidth,el.scrollLeft+n.getBoundingClientRect().left-el.getBoundingClientRect().left+n.clientWidth/2-el.clientWidth/2));programScroll.current=el.scrollLeft;if(at.focus){var b=n.querySelector('button');if(b)b.focus({preventScroll:true})}checkScroll()},[jump,grain,limit])
      useEffect(function(){if(!p.focusEvent||p.item?.id!=='event:'+p.focusEvent||lastFocus.current===p.focusEvent)return;lastFocus.current=p.focusEvent;if(p.item.sort)go('record',p.item.id,false);else setTray(true)},[p.focusEvent,p.item?.id])
      // Changing the source or order starts a new sequence; projection IDs are revision bound.
      useEffect(function(){if(p.focusEvent&&p.item?.id==='event:'+p.focusEvent)return;stopSeek();clearProbe();setLimit(72);setFocusProbe(null);setBrowsing(false);setTabAt(0);setTrayLimit(36);if(strip.current&&strip.current.scrollLeft!==0){programScroll.current=0;strip.current.scrollLeft=0}checkScroll()},[p.filterKey])
      // Scrub across the ruler by mouse; an actual drag cancels precisely that
      // click, leaving ordinary button clicks and native touch/vertical wheel intact.
      var beginDrag=function(e){dragClick.current=false;if(e.pointerType!=='mouse'||e.button!==0||e.target.closest('a,input,select'))return;var el=e.currentTarget;if(el.scrollWidth<=el.clientWidth)return;drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:el.scrollLeft,held:false}}
      var moveDrag=function(e){var d=drag.current,el=e.currentTarget;if(!d||d.id!==e.pointerId)return;var dx=e.clientX-d.x,dy=e.clientY-d.y;if(!d.held){if(Math.abs(dx)<5)return;if(Math.abs(dy)>Math.abs(dx)){drag.current=null;return}d.held=true;dragClick.current=true;setBrowsing(true);clearProbe();setFocusProbe(null);el.setPointerCapture(d.id);el.dataset.dragging='true'}e.preventDefault();el.scrollLeft=d.left-dx}
      var endDrag=function(e){var d=drag.current,el=e.currentTarget;if(!d||d.id!==e.pointerId)return;drag.current=null;delete el.dataset.dragging;if(d.held&&el.hasPointerCapture(d.id))el.releasePointerCapture(d.id)}
      var pageBy=function(dir){var el=strip.current;if(!el)return;if(dir>0&&!pos.right&&limit<batches.length){go(grain,batches[Math.min(limit,batches.length-1)].rows[0].id,false);return}var reduce=(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)||el.closest('.dl-ov')?.dataset.folioMotion==='off';el.scrollBy({left:dir*Math.max(150,el.clientWidth*.78),behavior:reduce?'auto':'smooth'})}
      var keyNav=function(e,i){var d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(!d&&e.key!=='Home'&&e.key!=='End')return;e.preventDefault();var j=e.key==='Home'?0:e.key==='End'?batches.length-1:Math.max(0,Math.min(batches.length-1,i+d));go(grain,batches[j].rows[0].id,true)}
      var pick=function(r,e){stopSeek();stopHover();var same=r.id===active?.id,wasBrowsing=browsing;setBrowsing(false);lastButton.current=e.currentTarget;focusReader.current=e.detail===0;p.select(same&&!wasBrowsing?null:r.id)}
      var closeReader=function(){stopSeek();clearProbe();setBrowsing(false);p.select(null);if(lastButton.current&&document.contains(lastButton.current))lastButton.current.focus({preventScroll:true})}
      useEffect(function(){if(!active||!readerHead.current)return;if(scrubSelect.current){scrubSelect.current=false;return}if(focusReader.current){readerHead.current.focus({preventScroll:true});focusReader.current=false}var t=readerHead.current.getBoundingClientRect(),body=readerHead.current.closest('.dl-body');if(body&&t.top>body.getBoundingClientRect().bottom-65)readerHead.current.scrollIntoView({block:'nearest',behavior:'auto'})},[active?.id])
      // The quiet navigation index bins occupied periods only; counts are in button labels.
      var stride=Math.max(1,Math.ceil(months.length/30)),bins=[]
      for(var j=0;j<months.length;j+=stride){var slice=months.slice(j,j+stride);bins.push({a:slice[0],z:slice.at(-1),n:slice.reduce(function(n,b){return n+b.rows.length},0)})}
      // Each small footer segment is an actual occupied period, not a second plot.
      var monthOfCurrent=current?current.rows[0].sort.slice(0,7):''
      var calendarBoundary=function(b,i){var r=b.rows[0],prev=i>0?batches[i-1].rows[0]:null;return !prev||r.sort.slice(0,4)!==prev.sort.slice(0,4)?'year':r.sort.slice(0,7)!==prev.sort.slice(0,7)?'month':'none'}
      // Spacious small collections, compact long archives. The station pitch
      // is bounded by the actual viewport, rather than a fictitious time span.
      var pitch=Math.max(grain==='record'?(pos.width<550?30:24):92,Math.min(grain==='record'?74:162,Math.floor((pos.width-44)/Math.max(1,visible.length))))
      var labels=new Set(),preceding=-1000,spacing=Math.max(1,Math.ceil(84/pitch))
      if(grain==='record')visible.forEach(function(b,i){var boundary=calendarBoundary(b,i);if(boundary==='none')return;if(i-preceding>=spacing){labels.add(i);preceding=i}else if(boundary==='year'&&preceding>=0&&calendarBoundary(visible[preceding],preceding)!=='year'){labels.delete(preceding);labels.add(i);preceding=i}})
      var sourceName=function(r){return [r.label,r.major?'大事':''].filter(Boolean).join(' · ')}
      var glyph=function(r){return h('span',{className:'dl-fold-glyph','data-source':r.sources[0],'data-mixed':r.sources.length>1?'true':'false','data-major':r.major?'true':'false',role:'img','aria-label':sourceName(r),title:sourceName(r)})}
      var station=function(b,i){
        var r=b.lead,aggregate=grain!=='record',marked=active&&b.rows.some(function(x){return x.id===active.id}),src=aggregate?'group':r.sources[0],first=b.rows[0],boundary=calendarBoundary(b,i)
        var label=aggregate?(grain==='month'&&b.key.length===4?b.key+' 年，月份未定':shortPeriod(b.key)):(r.title||'未命名记录')
        var date=aggregate?b.rows.length+' 条记录':(r.kind==='diary'?'写于 ':'')+knownDate(r)
        var aria=aggregate?label+'，'+date+'，展开':date+'，'+sourceName(r)+'，'+label
        var dist=Math.abs(i-(previewIndex-1))
        return h('div',{key:b.key,className:'dl-axis-node','data-station':i,'data-lens':dist<3?String(dist):undefined,'data-major':b.major?'true':'false','data-kind':aggregate?'period':r.kind,'data-source':src,'data-selected':marked?'true':'false','data-boundary':boundary},
          h('button',{type:'button',className:'dl-axis-trigger',tabIndex:i===Math.min(tabAt,visible.length-1)?0:-1,onFocus:function(){setTabAt(i);setFocusProbe(b.key)},onBlur:function(){setFocusProbe(function(k){return k===b.key?null:k})},onPointerMove:function(e){hoverMove(b.key,e)},'aria-label':aria,'aria-expanded':aggregate?undefined:!!marked,title:aggregate?aria:date+' · '+label,onKeyDown:function(e){keyNav(e,i)},onClick:function(e){if(aggregate){var id=active&&b.rows.some(function(x){return x.id===active.id})?active.id:first.id;go(grain==='year'?'month':'record',id,true)}else pick(r,e)}},
            h('span',{className:'dl-fold-pin','aria-hidden':'true'},!aggregate&&r.sources.length>1?h('span',{className:'dl-fold-linked'}):null),
            h('span',{className:'dl-fold-slot','aria-hidden':'true'}),
            aggregate?h('span',{className:'dl-fold-group-label','aria-hidden':'true'},h('b',null,groupPeriod(b.key)),h('small',null,b.rows.length)):labels.has(i)?h('span',{className:'dl-fold-period','aria-hidden':'true'},shortPeriod(first.sort.slice(0,7))):null))
      }
      var hovered=probe?batches.find(function(b){return b.key===probe}):null
      var markedBatch=active&&batches.find(function(b){return b.rows.some(function(r){return r.id===active.id})})
      var focused=focusProbe?batches.find(function(b){return b.key===focusProbe}):null
      var preview=hovered||focused||(browsing?current:markedBatch||current),previewRecord=preview&&(active&&markedBatch===preview?active:preview.lead),previewIndex=preview?batches.indexOf(preview)+1:0
      var previewDate=preview?(grain==='record'?displayDate(knownDate(previewRecord)):groupPeriod(preview.key)):''
      var previewTitle=preview?(grain==='record'?previewRecord.title:preview.rows.length+' 条记录'):''
      var reading=active?h('article',{className:'dl-fold-reader','data-echo':grain==='record'&&previewRecord&&previewRecord.id===active.id?'true':'false','aria-label':'节点详情',onKeyDown:function(e){if(e.key==='Escape'){e.stopPropagation();closeReader()}}},h('header',{ref:readerHead,tabIndex:-1},h('div',null,h('div',{className:'dl-fold-reader-meta'},glyph(active),(active.kind==='diary'?'写于 ':'')+knownDate(active)),h('h3',null,active.title)),h('button',{type:'button',className:'dl-ibtn','aria-label':'收起详情',onClick:closeReader},h(Icon,{name:'close',size:16}))),p.detailFor(active)):null
      var known=dated.length?h('section',{className:'dl-fold-atlas','aria-label':'横向时间轴'},
        h('div',{className:'dl-fold-sky'},h('div',{className:'dl-fold-dream','aria-hidden':true}),
        h('header',{className:'dl-fold-mast'},h('div',{className:'dl-fold-span'},h('h3',null,span),h('small',null,'年谱')),
          h('div',{className:'dl-fold-zoom',role:'group','aria-label':'时间轴尺度'},[['year','年'],['month','月'],['record','记录']].map(function(o){return h('button',{type:'button',key:o[0],'aria-pressed':grain===o[0],onClick:function(){var id=currentAnchor();if(id)go(o[0],id,false)}},o[1])}))),
        h('div',{className:'dl-fold-readout'},h('div',{className:'dl-fold-caption'},h(FoldCaptionText,{as:'time',text:previewDate}),h(FoldCaptionText,{as:'strong',text:previewTitle}))),
        h('div',{className:'dl-fold-scroll',ref:strip,onClickCapture:function(e){if(dragClick.current&&e.detail>0){dragClick.current=false;e.preventDefault();e.stopPropagation()}},onPointerDown:beginDrag,onPointerMove:moveDrag,onPointerUp:endDrag,onPointerCancel:endDrag,onLostPointerCapture:endDrag,onPointerLeave:function(e){if(drag.current&&!drag.current.held)endDrag(e);if(!drag.current)clearProbe()},onScroll:function(){checkScroll();var el=strip.current;if(el){var program=programScroll.current!==null&&Math.abs(el.scrollLeft-programScroll.current)<=1;if(!program){setBrowsing(true);setFocusProbe(null);clearProbe();scheduleSeek()}programScroll.current=null}if(el&&el.scrollLeft>0&&el.scrollWidth-el.clientWidth-el.scrollLeft<60&&limit<batches.length)setLimit(function(n){return Math.min(batches.length,n+72)})},'aria-label':'时间轴横向浏览'},h('div',{className:'dl-fold-stage','data-grain':grain,style:{'--station':pitch+'px'}},visible.map(station)))),
        h('footer',{className:'dl-fold-foot'},h('span',{className:'dl-fold-progress','aria-hidden':'true'},previewIndex+' / '+batches.length),
          h('div',{className:'dl-fold-minimap',role:'group','aria-label':'按记录分布定位时间段'},bins.map(function(b){var label=b.a.key===b.z.key?shortPeriod(b.a.key):shortPeriod(b.a.key)+' 至 '+shortPeriod(b.z.key);var low=b.a.key<b.z.key?b.a.key:b.z.key,high=b.a.key>b.z.key?b.a.key:b.z.key;return h('button',{key:b.a.key,type:'button','aria-label':'定位 '+label+'，'+b.n+' 条记录',title:label+' · '+b.n+' 条记录','data-current':monthOfCurrent>=low&&monthOfCurrent<=high?'true':'false',onClick:function(){go(grain,b.a.rows[0].id,false)}},h('i',{'aria-hidden':true}))})),
          h('div',{className:'dl-fold-arrows'},h('button',{type:'button',disabled:!pos.left,'aria-label':'向左浏览',onClick:function(){pageBy(-1)}},'←'),h('button',{type:'button',disabled:!pos.right&&limit>=batches.length,'aria-label':'向右浏览',onClick:function(){pageBy(1)}},'→'))),active&&active.sort?reading:null
      ):null
      var trayOpen=tray||!dated.length||!!(active&&!active.sort)
      var unknown=undated.length?h('section',{className:'dl-fold-unknown'},h('button',{type:'button',className:'dl-fold-tray-toggle',disabled:!dated.length,'aria-expanded':trayOpen,onClick:function(){if(!dated.length)return;if(active&&!active.sort)p.select(null);setTray(!trayOpen)}},h(Icon,{name:'folio',size:15}),'日期未定',h('span',null,undated.length+' 条'),dated.length?h(Icon,{name:trayOpen?'minus':'plus',size:13}):null),
        trayOpen?h('div',{className:'dl-fold-tray-list'},undated.slice(0,trayLimit).map(function(r){return h('button',{type:'button',key:r.id,'data-source':r.sources[0],'aria-pressed':active?.id===r.id,onClick:function(e){pick(r,e)}},glyph(r),h('span',null,r.title))}),undated.length>trayLimit?h('button',{type:'button',onClick:function(){setTrayLimit(trayLimit+36)}},'更多记录'):null):null):null
      return h(Fragment,null,known,unknown,active&&!active.sort?reading:null)
    }

    function ArchiveReadingTab(props) {
      var s=props.snap,root=s.state&&s.state.diaryDir||''
      var portraitOnly=!!props.portraitOnly
      var [selected,setSelected]=useState(null),[fine,setFine]=useState(false),[filters,setFilters]=useState(false)
      var [query,setQuery]=useState(''),[creating,setCreating]=useState(false),[clips,setClips]=useState(null),[reload,setReload]=useState(0),[error,setError]=useState('')
      var [sourceFilter,setSourceFilter]=useState('all'),[scale,setScale]=useState('all'),[year,setYear]=useState('all'),[eventType,setEventType]=useState('all'),[order,setOrder]=useState('desc')
      var [source,setSource]=useState(null),[sourceErr,setSourceErr]=useState(''),[expanded,setExpanded]=useState(new Set())
      var [diary,setDiary]=useState(null),[diaryErr,setDiaryErr]=useState('')
      var seq=useRef(0),readSeq=useRef(0),sourceSeq=useRef(0),returnRef=useRef(null),headingRef=useRef(null),sourceRequest=useRef(null)
      useEffect(function(){
        var token=++seq.current;setClips(null);setError('');setSource(null);setSourceErr('');setExpanded(new Set())
        if(!root)return
        Promise.resolve(props.onGet()).then(function(r){if(token!==seq.current)return;if(!r||!r.ok)throw new Error(r&&r.message||'聊天片段暂时无法读取');setClips(r)}).catch(function(e){if(token===seq.current)setError(e.message||'聊天片段暂时无法读取')})
        return function(){seq.current++;sourceSeq.current++}
      },[root,reload,s.generatedAt,s.timeline])
      useEffect(function(){if(!portraitOnly&&props.focusEvent){setSelected('event:'+props.focusEvent);setSourceFilter('all');setScale('all');setYear('all');setEventType('all');setQuery('');setCreating(false)}},[props.focusEvent])
      var summary=clips&&clips.summary||{available:false}
      var clipRows=(clips&&clips.events)||[], imported=new Set((s.sources||[]).map(function(x){return x.file}))
      var groups=new Map()
      clipRows.filter(function(c){return c.inTimeline&&c.timelineId}).forEach(function(c){if(!groups.has(c.timelineId))groups.set(c.timelineId,[]);groups.get(c.timelineId).push(c)})
      // Date precision is part of the data. Month-only dates never become the first day;
      // chat record dates are not a substitute for occurrence time.
      var sortDate=function(v){
        var m=String(v||'').trim().match(/^(?:约|大约)?\s*(\d{4})(?:[-.\/年](\d{1,2})(?!\d)(?:[-.\/月](\d{1,2})(?!\d))?)?/)
        if(!m)return ''
        var y=m[1],month=Number(m[2]),day=Number(m[3])
        if(!month||month>12)return y
        var ym=y+'-'+String(month).padStart(2,'0')
        if(!day||day>new Date(Date.UTC(Number(y),month,0)).getUTCDate())return ym
        return ym+'-'+String(day).padStart(2,'0')
      }
      var fmt=function(v){return v||'时间未记清'}
      var peopleMap=new Map((summary.people||[]).map(function(p){return [p.person_id,p]}))
      var namesFor=function(ids){return (ids||[]).map(function(id){return (peopleMap.get(id)||{}).display_name||''}).filter(Boolean)}
      var diaryRows=(s.notes||[]).filter(function(n){return !imported.has(n.file)&&!(/^(chat|interviews)\//.test(n.file))&&/\.(md|txt)$/i.test(n.file)&&!/(^|\/)(README|AGENTS?|SKILL|profile|open_questions|run_meta)\.md$/i.test(n.file)}).map(function(n){
        var d=n.dateSource==='inferred'?'':n.dateConfidence==='exact'?n.date:n.date?String(n.date).slice(0,7):''
        return {id:'diary:'+n.file,kind:'diary',date:d?(n.dateConfidence==='exact'?d:'约 '+d):'时间未记清',sort:sortDate(d),title:visibleDiaryTitle(n.title,n.date),detail:'',sources:['diary'],label:'日记',diary:{file:n.file,title:n.title,noteTitle:n.title,noteDate:n.dateConfidence==='exact'?n.date:''}}
      })
      var eventRows=(s.timeline||[]).map(function(t){
        var linked=groups.get(t.id)||[]
        var evidence=(t.evidence||[]).filter(function(e){return e.file&&e.quote})
        var hasDiary=evidence.some(function(e){return !imported.has(e.file)&&!(/^(chat|interviews)\//.test(e.file))})
        var hasChat=linked.length>0||evidence.some(function(e){return /^chat\//.test(e.file)})
        var sources=[];if(hasDiary)sources.push('diary');if(hasChat)sources.push('chat');if(!sources.length)sources.push('other')
        var when=t.undated?'':t.dateConfidence==='exact'&&!t.custom?t.date:t.period||''
        return {id:'event:'+t.id,kind:'event',date:eventTime(t),sort:sortDate(when),title:t.title,detail:t.summary!==t.title?t.summary:t.why||'',sources:sources,label:hasDiary?(hasChat?'日记 · 聊天':'日记'):(hasChat?'聊天':t.custom?'自记':'往事'),old:t,linked:linked,major:true,people:t.peopleNames||[],type:t.type}
      })
      var asClip=function(c){var first=c.statements[0]||{},qual={attributed:'转述 · ',intended:'计划 · ',opinion:'看法 · ',uncertain:'尚不确定 · '}[first.modality]||'';return {id:'clip:'+clips.revision+':'+c.id,kind:'clip',date:fmt(c.event_time),sort:sortDate(c.event_time),title:c.title,detail:qual+(first.text||''),sources:['chat'],label:c.inTimeline?'聊天':'聊天整理',clip:c,major:!!c.inTimeline,people:[...new Set(c.statements.flatMap(function(st){return [st.subject,st.stated_by]}))],recordRange:c.record_range}}
      var episodeRows=(summary.episodes||[]).map(function(e){return {id:'episode:'+summary.revision+':'+e.sourceId,kind:'episode',date:fmt(e.event_time),sort:sortDate(e.event_time),title:e.title,detail:e.summary,sources:['chat'],label:'聊天整理',episode:e,people:namesFor(e.person_ids),recordRange:e.record_range}})
      // Linked reviewed clips appear only under their verified event. Coarse and
      // fine, unlinked projections are alternative reading densities, not added together.
      var independent=clipRows.filter(function(c){return !(c.inTimeline&&c.timelineId)})
      var chatRows=summary.available&&!fine&&scale!=='major'?episodeRows.concat(independent.filter(function(c){return c.inTimeline}).map(asClip)):independent.map(asClip)
      var initial=portraitOnly?[]:eventRows.concat(diaryRows,chatRows)
      var qq=query.trim().toLowerCase()
      var years=[...new Set(eventRows.concat(diaryRows,episodeRows,independent.map(asClip)).map(function(r){return r.sort.slice(0,4)}).filter(Boolean))].sort().reverse()
      var types=TYPE_ORDER.filter(function(t){return eventRows.some(function(r){return r.type===t})})
      var list=initial.filter(function(row){
        if(sourceFilter!=='all'&&!row.sources.includes(sourceFilter))return false
        if(scale==='major'&&!row.major||scale==='records'&&row.major)return false
        if(year!=='all'&&(year==='unknown'?!!row.sort:row.sort.slice(0,4)!==year))return false
        if(eventType!=='all'&&row.type!==eventType)return false
        return !qq||[row.title,row.detail,row.date,row.recordRange,(row.people||[]).join(' '),row.clip?(row.clip.statements||[]).map(function(st){return [st.text,st.subject,st.stated_by].join(' ')}).join(' '):''].join(' ').toLowerCase().includes(qq)
      }).sort(function(a,b){if(!a.sort!==!b.sort)return a.sort?-1:1;return (order==='desc'?b.sort.localeCompare(a.sort):a.sort.localeCompare(b.sort))||Number(!!b.major)-Number(!!a.major)||a.id.localeCompare(b.id)})
      var item=list.find(function(r){return r.id===selected})||null
      var key=item&&item.id||'',ref=item&&item.kind==='diary'?item.diary:null
      var requestDiary=function(q,offset,revision){
        if(!q||!props.onDiary)return
        var token=++readSeq.current;setDiaryErr('')
        if(offset==null)setDiary(null)
        Promise.resolve(props.onDiary({file:q.file,quote:q.quote||'',offset:offset,sourceRevision:revision||q.sourceRevision||undefined})).then(function(r){
          if(token!==readSeq.current)return
          if(!r||!r.ok)throw new Error(r&&r.message||'暂时无法打开这篇日记')
          setDiary(r)
        }).catch(function(e){if(token===readSeq.current){setDiary(null);setDiaryErr(e.message||'暂时无法打开这篇日记')}})
      }
      useEffect(function(){setDiary(null);setDiaryErr('');if(ref)requestDiary(ref);return function(){readSeq.current++}},[root,key,ref&&ref.file,s.generatedAt])
      var changeFilter=function(set,value){set(value);setSelected(null);setExpanded(new Set())}
      var resetFilters=function(){setQuery('');setSourceFilter('all');setScale('all');setYear('all');setEventType('all');setFine(false);setSelected(null)}
      var loadChatPage=function(offset){
        var r=sourceRequest.current
        if(!r)return
        var token=++sourceSeq.current;setSourceErr('');setSource(function(old){return Object.assign({},old||{title:r.title,items:[]},{busy:true})})
        Promise.resolve(props.onChatSource(Object.assign({revision:r.revision,offset:offset},r.projectionId?{summaryRevision:r.summaryRevision,projectionId:r.projectionId}:{eventId:r.eventId,statementIds:r.statementIds}))).then(function(res){
          if(token!==sourceSeq.current)return
          if(!res||!res.ok)throw new Error(res&&res.message||'暂时无法打开这段聊天')
          setSource({title:res.title,items:res.items||[],busy:false,previousOffset:res.previousOffset,nextOffset:res.nextOffset})
        }).catch(function(e){if(token===sourceSeq.current){setSource({title:r.title,items:[],busy:false});setSourceErr(e.message||'读取失败')}})
      }
      var showSource=function(c,rows){
        if(!clips||!rows.length)return
        returnRef.current=document.activeElement
        sourceRequest.current={revision:clips.revision,eventId:c.id,statementIds:rows.map(function(st){return st.id}),title:c.title}
        setSource({title:c.title,items:[],busy:true});loadChatPage(0)
      }
      var showProjection=function(row,title){
        if(!clips||!summary.available||!row.sourceId)return
        returnRef.current=document.activeElement
        sourceRequest.current={revision:clips.revision,summaryRevision:summary.revision,projectionId:row.sourceId,title:title}
        setSource({title:title,items:[],busy:true});loadChatPage(0)
      }
      var closeChat=function(){sourceSeq.current++;sourceRequest.current=null;setSource(null);setSourceErr('');setTimeout(function(){if(returnRef.current&&document.contains(returnRef.current))returnRef.current.focus()},0)}
      useEffect(function(){if(source&&headingRef.current)headingRef.current.focus()},[!!source])
      var modalKeys=function(e){
        if(e.key==='Escape'){e.stopPropagation();closeChat();return}
        if(e.key==='Tab'){var nodes=Array.from(e.currentTarget.querySelectorAll('button:not([disabled]),[tabindex="0"]'));if(!nodes.length)return;var f=nodes[0],l=nodes[nodes.length-1];if(e.shiftKey&&(document.activeElement===f||document.activeElement===headingRef.current)){e.preventDefault();l.focus()}else if(!e.shiftKey&&document.activeElement===l){e.preventDefault();f.focus()}}
      }
      var displaySpeaker=function(v){return String(v||'').replace(/\s+\((?:u\d+|[a-f0-9]{12,})\)$/i,'')}
      var qualifierFor=function(st){
        var author=displaySpeaker(st.stated_by)
        return {attributed:author+'提到',intended:author+'的计划',opinion:author+'的想法',uncertain:'尚不确定'}[st.modality]||(st.subject!==st.stated_by?author+'提到':'')
      }
      var toggleCompact=function(id){setExpanded(function(old){var n=new Set(old);if(n.has(id))n.delete(id);else n.add(id);return n})}
      var rawLink=function(c,rows){return h('button',{type:'button',className:'dl-compact-action',onClick:function(){showSource(c,rows)},'aria-label':c.title+'，阅读相关聊天'},'相关聊天',h(Icon,{name:'arrow',size:12}))}
      var facts=function(c,rows,id,compact){
        var open=!compact||expanded.has(id),visible=open?rows:rows.slice(0,3)
        return h(Fragment,null,h('ul',{className:'dl-compact-facts','data-expanded':open?'true':'false'},visible.map(function(st){
          var q=qualifierFor(st)
          return h('li',{key:st.id},h('div',{className:'dl-compact-fact-text'},q?h('span',{className:'dl-compact-qualifier'},q+' · '):null,st.text),
            open?h('button',{type:'button',className:'dl-compact-inline-source',onClick:function(){showSource(c,[st])},'aria-label':'查看该条整理信息所引聊天'},'出处'):null)
        })),
        h('div',{className:'dl-compact-actions'},compact?h('button',{type:'button',className:'dl-compact-action','aria-expanded':open,onClick:function(){toggleCompact(id)}},open?'收起详情':'展开详情'):null,rawLink(c,rows)))
      }
      var projectionLink=function(row,title){return h('button',{type:'button',className:'dl-compact-action',onClick:function(){showProjection(row,title)},'aria-label':title+'，阅读相关聊天'},'相关聊天',h(Icon,{name:'arrow',size:12}))}
      var portraitRows=(summary.portraits||[]).filter(function(p){return !qq||[p.display_name,p.overview,(p.items||[]).map(function(x){return x.text}).join(' ')].join(' ').toLowerCase().includes(qq)}).slice().sort(function(a,b){return Number(b.is_owner)-Number(a.is_owner)})
      var person=portraitRows.find(function(p){return p.person_id===selected})||portraitRows[0]||null
      var facetTitles={role:'身份与背景',experience:'重要经历',preference:'明确偏好',activity:'活动与兴趣',relationship:'关系与相处',self_report:'本人想法',change:'时间中的变化'}
      var facetGroups=[]
      if(person)Object.keys(facetTitles).forEach(function(key){var rows=person.items.filter(function(i){return i.facet===key});if(rows.length)facetGroups.push({key:key,rows:rows})})
      var portraitView=summary.available?(person?h(Fragment,null,
        h('nav',{className:'dl-chat-portrait-index','aria-label':'聊天中的人物'},portraitRows.map(function(p){return h('button',{key:p.person_id,type:'button',className:'dl-chip','data-on':person.person_id===p.person_id?'true':'false',onClick:function(){setSelected(p.person_id)}},p.display_name)})),
        h('article',{className:'dl-chat-portrait-paper'},h('h2',null,person.display_name),
          person.overview?h('div',{className:'dl-chat-portrait-overview'},h('p',null,person.overview,projectionLink(person,person.display_name))):null,
          facetGroups.map(function(g){return h('section',{key:g.key},h('h3',null,facetTitles[g.key]),g.rows.map(function(r){
            var qual={attributed:'转述',intended:'计划',opinion:'表达的看法',uncertain:'尚不明确'}[r.modality]||''
            return h('div',{className:'dl-chat-portrait-item',key:r.sourceId},(r.event_time||qual)?h('div',{className:'dl-summary-meta'},h('span',null,[r.event_time,qual].filter(Boolean).join(' · '))):null,
              h('p',null,r.text,projectionLink(r,person.display_name+' · '+facetTitles[g.key])))
          }))})
        )):h('div',{className:'dl-reading-empty'},'没有匹配的人物画像。')):h('div',{className:'dl-reading-empty'},!clips?'正在读取…':summary.status==='stale'?'聊天已更新，请由本机 Agent 重新整理画像。':summary.status==='invalid'?'聊天画像无法读取，请由本机 Agent 核对整理文件。':'尚未整理聊天画像，可由本机 Agent 从聊天证据生成。')
      var sourceLabelFor=function(q){return h(SourceLink,{q:q})}
      var bodyText=diary&&ref&&diary.file===ref.file?String(diary.text||''):''
      if(diary&&diary.offset===0)bodyText=bodyText.replace(/^---\n[\s\S]*?\n---\n+/, '').replace(/^#{1,6}\s+[^\n]+\n+/, '')
      var detailFor=function(r){return h('div',{className:'dl-axis-detail'},
        r.kind==='diary'?(diary&&ref&&diary.file===ref.file?h(Fragment,null,h('div',{className:'dl-axis-prose dl-axis-diary'},bodyText),h('div',{className:'dl-reading-pages'},diary.previousOffset!=null?h('button',{type:'button',className:'dl-btn',onClick:function(){requestDiary(ref,diary.previousOffset,diary.sourceRevision)}},'上一页'):null,diary.nextOffset!=null?h('button',{type:'button',className:'dl-btn',onClick:function(){requestDiary(ref,diary.nextOffset,diary.sourceRevision)}},'下一页'):null)):diaryErr?h('p',{role:'alert',className:'dl-formerr'},diaryErr):h('p',{className:'dl-sub'},'正在打开日记…')):
          r.kind==='episode'?h(Fragment,null,h('p',{className:'dl-axis-prose'},r.detail),r.recordRange&&r.recordRange!==r.date?h('p',{className:'dl-axis-recorded'},'聊天记录于 '+r.recordRange):null,projectionLink(r.episode,r.title)):
          r.kind==='clip'?h(Fragment,null,r.recordRange&&r.recordRange!==r.date?h('p',{className:'dl-axis-recorded'},'聊天记录于 '+r.recordRange):null,facts(r.clip,r.clip.statements,'detail:'+r.clip.id,false)):
          h(Fragment,null,r.detail?h('p',{className:'dl-axis-prose'},r.detail):null,
            (r.old.peopleNames||[]).length?h('div',{className:'dl-ev-people'},r.old.peopleNames.map(function(n,i){return h('button',{type:'button',key:r.old.people[i]||i,className:'dl-pchip',onClick:function(){if(props.onOpenPerson)props.onOpenPerson(r.old.people[i])}},n)})):null,
            (r.old.evidence||[]).length?h('div',{className:'dl-axis-sources'},(r.old.evidence||[]).map(function(q,i){return h('div',{key:i},sourceLabelFor(q))})):null,
            r.linked&&r.linked.length?h('section',{className:'dl-reading-supp'},h('div',{className:'dl-reading-meta'},'相关聊天'),r.linked.map(function(c){var ss=c.statements.filter(function(st){return c.supplements.includes(st.id)});return h('div',{key:c.id,className:'dl-reading-compact'},ss.length?facts(c,ss,'supp:'+c.id,false):rawLink(c,c.statements))})):null,
            h('button',{type:'button',className:'dl-quiet-control',onClick:function(){props.onEditTimeline(r.old)}},h(Icon,{name:'pen',size:12}),'编辑事件')),
        r.clip&&r.clip.diary?h('div',{className:'dl-axis-sources'},sourceLabelFor(r.clip.diary)):null)
      }
      var selectFilter=function(label,value,set,opts){return h('select',{className:'dl-axis-select','aria-label':label,value:value,onChange:function(e){changeFilter(set,e.target.value)}},opts.map(function(o){return h('option',{key:o[0],value:o[0]},o[1])}))}
      var searchInput=h('div',{className:'dl-search'},h(Icon,{name:'search',size:14}),h('input',{type:'search',value:query,'aria-label':portraitOnly?'搜索人物':'搜索记录或人物',placeholder:portraitOnly?'搜索人物':'搜索记录或人物',onChange:function(e){changeFilter(setQuery,e.target.value)}}))
      var sourceChoices=[['all','全部'],['diary','日记'],['chat','聊天'],['other','自记 / 往事']]
      var nFilters=Number(scale!=='all')+Number(year!=='all')+Number(eventType!=='all')+Number(fine)
      var toolbar=h('div',{className:'dl-axis-toolbar'},h('div',{className:'dl-axis-filterline'},h('div',{className:'dl-chips','aria-label':'来源筛选'},sourceChoices.map(function(o){return h('button',{type:'button',key:o[0],className:'dl-chip','data-on':sourceFilter===o[0]?'true':'false','aria-pressed':sourceFilter===o[0],onClick:function(){changeFilter(setSourceFilter,o[0])}},o[0]==='all'?null:h('span',{className:'dl-fold-glyph','data-source':o[0],'aria-hidden':'true'}),o[1])})),h('div',{className:'dl-axis-endtools'},searchInput,h('button',{type:'button',className:'dl-btn','aria-expanded':filters,onClick:function(){setFilters(!filters)}},'筛选'+(nFilters?' · '+nFilters:'')))),
        filters?h('div',{className:'dl-axis-filterline'},h('div',{className:'dl-axis-selects'},selectFilter('记录范围',scale,setScale,[['all','所有记录'],['major','仅大事'],['records','其他记录']]),selectFilter('年份',year,setYear,[['all','全部年份']].concat(years.map(function(y){return [y,y+' 年']}),[['unknown','时间未定']])),selectFilter('事件类型',eventType,setEventType,[['all','全部类型']].concat(types.map(function(t){return [t,RTYPE[t].label]})))),
        h('div',{className:'dl-axis-tools'},summary.available&&sourceFilter!=='diary'&&sourceFilter!=='other'&&scale!=='major'?h('button',{type:'button',className:'dl-quiet-control','aria-pressed':fine,onClick:function(){changeFilter(setFine,!fine)}},fine?'凝练聊天':'聊天细节'):null,h('button',{type:'button',className:'dl-btn',onClick:function(){changeFilter(setOrder,order==='desc'?'asc':'desc')}},order==='desc'?'最新在前':'最早在前'),h('button',{type:'button',className:'dl-ibtn','aria-label':'刷新聊天整理',title:'刷新聊天整理',onClick:function(){setReload(function(x){return x+1})}},h(Icon,{name:'refresh',size:15})))):null)
      return h('section',{className:'dl-reading-workspace'+(portraitOnly?'':' dl-axis-workspace'),'aria-label':portraitOnly?'聊天画像':'生活时间轴'},
        h('div',{className:'dl-reading-top'},h('h2',null,portraitOnly?'聊天画像':'生活时间轴'),portraitOnly?null:h('button',{type:'button',className:'dl-btn primary',onClick:function(){setCreating(true)}},h(Icon,{name:'plus',size:13}),'记一件事')),
        portraitOnly?h('div',{className:'dl-reading-nav'},searchInput,h('button',{type:'button',className:'dl-btn',onClick:function(){setReload(function(x){return x+1})}},'刷新')):toolbar,
        error?h('p',{className:'dl-formerr',role:'alert'},error):null,
        portraitOnly?portraitView:h(Fragment,null,
          summary.status?h('p',{className:'dl-axis-notice'},summary.status==='stale'?'聊天已更新，暂显示已有细节。':'暂时无法读取凝练回忆，显示已有细节。'):null,
          list.length?h(FoldChronicle,{list:list,item:item,select:setSelected,detailFor:detailFor,focusEvent:props.focusEvent,filterKey:JSON.stringify([sourceFilter,scale,year,eventType,query,order,fine])}):h('div',{className:'dl-tl-empty'},h('b',null,'没有匹配的记录'),h('button',{type:'button',className:'dl-btn',onClick:resetFilters},'清空筛选'))),
        creating?h(TimelineEditor,{item:null,people:s.people||[],onSubmit:props.onSaveTimeline,onClose:function(){setCreating(false)},onDone:function(){setCreating(false);resetFilters()}}):null,
        source?h('div',{className:'dl-modal-mask dl-reader-mask dl-chat-source-mask',onMouseDown:function(e){if(e.target===e.currentTarget)closeChat()}},h('article',{className:'dl-reader',role:'dialog','aria-modal':'true','aria-label':'聊天记录',onKeyDown:modalKeys},
          h('header',{className:'dl-reader-head'},h('div',null,h('p',{className:'dl-kicker'},'聊天记录'),h('h2',{ref:headingRef,tabIndex:-1},source.title)),h('button',{type:'button',className:'dl-btn',onClick:closeChat},'返回')),
          h('div',{className:'dl-reader-body',tabIndex:0},sourceErr?h('p',{role:'alert',className:'dl-formerr'},sourceErr):null,source.busy?h('p',{role:'status',className:'dl-sub'},'正在打开…'):null,
            source.items.map(function(m){return h('div',{key:m.id,className:'dl-reading-message','data-cited':m.cited?'true':'false'},h('small',null,m.cited?h('span',{className:'dl-chat-citation'},'引用 · '):null,[m.conversation_title,displaySpeaker(m.speaker),m.time].filter(Boolean).join(' · ')),h('p',null,m.text))})),h('footer',{className:'dl-reader-foot'},h('span',null,'引用消息及相关上下文'),source.previousOffset!=null?h('button',{type:'button',className:'dl-btn',disabled:source.busy,onClick:function(){loadChatPage(source.previousOffset)}},'上一页'):null,source.nextOffset!=null?h('button',{type:'button',className:'dl-btn',disabled:source.busy,onClick:function(){loadChatPage(source.nextOffset)}},'下一页'):null))):null
      )
    }

    /* ------------------------------------------------------------------ */
    /* personas                                                            */
    /* ------------------------------------------------------------------ */
    function LegacyNotes(props) {
      var p=props.persona||{},isPerson=props.target==='person'
      var has=isPerson?!!p.howToGetAlong:!!((p.questions||[]).length||(p.decisions||[]).length)
      var [editing,setEditing]=useState(false),[value,setValue]=useState(''),[decisions,setDecisions]=useState(''),[busy,setBusy]=useState(false),[err,setErr]=useState('')
      if(!p.edited||!has)return null
      var begin=function(){setValue(isPerson?p.howToGetAlong:(p.questions||[]).join('\n'));setDecisions((p.decisions||[]).map(function(d){return d.title+'｜'+d.body}).join('\n'));setEditing(true);setErr('')}
      var save=function(){
        if(busy)return
        var patch=isPerson?{howToGetAlong:value}:{questions:value.split('\n').map(function(t){return t.trim()}).filter(Boolean),decisions:decisions.split('\n').map(function(t){var i=t.indexOf('｜');return i>=0?{title:t.slice(0,i),body:t.slice(i+1)}:null}).filter(function(t){return t&&t.title&&t.body})}
        setBusy(true);setErr('')
        Promise.resolve(props.onSave({target:props.target,id:props.id,patch:patch})).then(function(){setEditing(false);setBusy(false)}).catch(function(e){setErr(e.message||'保存失败');setBusy(false)})
      }
      return h('details',{className:'dl-legacy-records'},
        h('summary',null,'旧版记录'),
        h('p',{className:'dl-sub'},'旧版附记，可能含自动整理或手写修改。'),
        editing?h(Fragment,null,
          h('textarea',{className:'dl-per-editarea',value:value,onChange:function(e){setValue(e.target.value)},'aria-label':'旧版附记'}),
          !isPerson?h('textarea',{className:'dl-per-editarea',value:decisions,onChange:function(e){setDecisions(e.target.value)},'aria-label':'旧版分节附记（标题｜文字）'}):null,
          err?h('p',{className:'dl-formerr',role:'alert'},err):null,
          h('div',{className:'dl-wiz-f'},h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:function(){setEditing(false)}},'取消'),h('button',{type:'button',className:'dl-btn primary',disabled:busy,onClick:save},'保存附记'))) :
          h(Fragment,null,
            isPerson?h('p',{className:'dl-dsec-b'},p.howToGetAlong):(p.questions||[]).map(function(t,i){return h('p',{key:i,className:'dl-dsec-b'},t)}),
            !isPerson?(p.decisions||[]).map(function(t,i){return h('p',{key:i,className:'dl-dsec-b'},t.title+' · '+t.body)}):null,
            h('button',{type:'button',className:'dl-edit-link',onClick:begin},'编辑旧版记录')))
    }

    function legacyPersona(p) { return !!p && !p.edited && p.formatVersion!=='respectful-records/v1' }
    function PersonaSource(props) {
      var p = props.p || {}
      var isModel = p.source === 'model'
      var label = p.edited?'你改写过':legacyPersona(p)?'旧画像':isModel?'模型整理':'本地整理'
      return h('span', { className: 'dl-src' + (isModel ? ' model' : '') }, h(Icon, { name: isModel ? 'sparkle' : 'book', size: 11 }), label)
    }

    /* A real model is never selected implicitly; config does not transmit records. */
    function modelDescription(settings) {
      if (settings&&settings.mode==='off') return '规则整理（不调用模型）'
      if (!settings || !settings.ready) return '尚未配置可用模型'
      return settings.mode === 'local' ? '本机小模型 · ' + (settings.model||settings.label) : 'DSH 模型 · ' + (settings.dshLabel||settings.label)
    }
    function modelDisclosure(settings) {
      return settings.mode === 'local'
        ? '精选记录（含人名、片段）交给本机服务。请确认服务不会转发。'
        : '精选记录（含人名、片段）交给 DSH 当前模型，可能联网、计费。'
    }
    function ModelSettings(props) {
      var [cfg,setCfg]=useState(props.settings||{mode:'off',baseUrl:'http://127.0.0.1:11434/v1',model:''})
      var [busy,setBusy]=useState(false), [msg,setMsg]=useState(''), [error,setError]=useState(false)
      var [dirty,setDirty]=useState(false)
      var [ad,setAd]=useState(null), [draft,setDraft]=useState('')
      var setupPrompt='/rememlife-model-setup 请检查 DSH 宿主上已运行的本地模型与硬件。为中文摘要推荐一个已有模型，把建议放入 RememLife 的模型设置；不读取日记或历史聊天，不安装或下载，不自行测试、切换或调用收费服务。'
      useEffect(function(){
        var stop=false
        props.api.modelAdvisor({action:'pending'}).then(function(raw){var x=unwrap(raw,'读取建议失败');if(!stop&&x.candidate)setAd({candidates:[x.candidate],message:'Agent 为这台宿主选了一个模型。'})}).catch(function(){})
        return function(){stop=true}
      },[])
      useEffect(function(){
        if(!busy)return
        function keep(e){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation()}}
        window.addEventListener('keydown',keep,true)
        return function(){window.removeEventListener('keydown',keep,true)}
      },[busy])
      async function inspectModels(){
        setBusy(true);setMsg('');setError(false);setDraft('')
        try{var r=unwrap(await props.api.modelAdvisor({action:'inspect'}),'检查失败');if(!r.ok)throw Error(r.message);if(alive.current)setAd(r)}
        catch(e){if(alive.current){setError(true);setMsg(e.message||'检查失败')}}
        finally{if(alive.current)setBusy(false)}
      }
      async function useCandidate(key){
        setBusy(true);setMsg('测试连接中…');setError(false)
        try{var r=unwrap(await props.api.modelAdvisor({action:'apply',candidateKey:key}),'测试失败');if(!r.ok)throw Error(r.message);if(alive.current){setCfg(r.settings);setDirty(false);setAd(null);setMsg('连接通过，已选用');props.onChanged(r.settings)}}
        catch(e){if(alive.current){setError(true);setMsg(e.message||'测试失败')}}
        finally{if(alive.current)setBusy(false)}
      }
      async function useHost(){
        setBusy(true);setMsg('');setError(false)
        try{var r=unwrap(await props.api.modelConfigure({mode:'dsh'}),'设置未保存');if(!r.ok)throw Error(r.message);if(alive.current){setCfg(r.settings);setDirty(false);setAd(null);setMsg('已切换至 DSH 模型');props.onChanged(r.settings)}}
        catch(e){if(alive.current){setError(true);setMsg(e.message||'设置未保存')}}
        finally{if(alive.current)setBusy(false)}
      }
      async function askAgent(){
        setBusy(true);setMsg('');setError(false)
        try{var r=props.openAgentDraft&&await props.openAgentDraft(setupPrompt);if(r&&r.ok){props.onDraftReady();return}
          if(alive.current){setDraft(setupPrompt);setMsg((r&&r.reason)||'当前会话暂不可用，可以把下面这段话发给 DSH Agent。')}}
        catch(e){if(alive.current){setDraft(setupPrompt);setMsg('暂不能打开草稿，可把下面这段话发给 DSH Agent。')}}
        finally{if(alive.current)setBusy(false)}
      }
      var alive=useRef(true)
      useEffect(function(){
        alive.current=true
        props.api.modelGet({}).then(function(r){return unwrap(r,'读取失败')}).then(function(r){if(alive.current&&r.ok){setCfg(r.settings);setDirty(false)}}).catch(function(){if(alive.current){setError(true);setMsg('无法读取模型配置')}})
        return function(){alive.current=false}
      },[])
      function patch(k,v){setCfg(function(c){return Object.assign({},c,{[k]:v})});setDirty(true);setMsg('')}
      async function save(){
        setBusy(true);setMsg('');setError(false)
        try {
          var result=unwrap(await props.api.modelConfigure({mode:cfg.mode,baseUrl:cfg.baseUrl,model:cfg.model}),'设置未保存')
          if(!result.ok)throw new Error(result.message||'设置未保存')
          if(alive.current){setCfg(result.settings);setDirty(false);setMsg('设置已保存');props.onChanged(result.settings)}
        } catch(e){if(alive.current){setError(true);setMsg(e.message||'设置未保存')}}
        finally{if(alive.current)setBusy(false)}
      }
      async function check(){
        setBusy(true);setMsg('测试连接中…');setError(false)
        try{
          var result=unwrap(await props.api.modelTest({routeKey:cfg.routeKey}),'测试失败')
          if(!result.ok)throw new Error(result.message||'连接失败')
          if(alive.current){setMsg('连接正常');if(result.settings){setCfg(result.settings);props.onChanged(result.settings)}}
        }catch(e){if(alive.current){setError(true);setMsg(e.message||'连接失败')}}
        finally{if(alive.current)setBusy(false)}
      }
      var modes=[['off','不调用模型','本地规则'],['local','本机小模型','宿主回环 API'],['dsh','使用 DSH 配置模型','可能联网、计费']]
      return h('div',{className:'dl-modal-mask'},h('section',{className:'dl-modal dl-model-settings',role:'dialog','aria-modal':'true','aria-label':'模型设置'},
        h('div',{className:'dl-modal-h'},h('div',{className:'dl-modal-t'},'整理方式'),h('button',{className:'dl-ibtn',type:'button',title:'关闭',disabled:busy,onClick:props.onClose},h(Icon,{name:'close',size:16}))),
        h('div',{className:'dl-model-current'},h('small',null,'当前方式'),h('strong',null,modelDescription(props.settings||{}))),
        h('div',{className:'dl-model-actions'},h('button',{type:'button',className:'dl-btn primary',disabled:busy,onClick:askAgent},'让 Agent 帮我选'),h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:inspectModels},'检查这台电脑')),
        h('p',{className:'dl-minor'},'仅检查 DSH 主机；不读取日记。Agent 草稿不会自动发送。'),
        draft?h('textarea',{className:'dl-textarea','aria-label':'可复制的配置请求',readOnly:true,value:draft}):null,
        ad?h('div',{className:'dl-recommendation','aria-live':'polite'},
          ad.candidates.length ? ad.candidates.slice(0,1).map(function(c){
            var reasons=String(c.reason||'').split('；'),context=reasons.find(function(x){return /上下文/.test(x)})
            return h('div',{key:c.candidateKey},h('small',{className:'dl-minor'},'推荐试用'),h('div',{className:'dl-model-name'},c.model),
              h('p',{className:'dl-sub'},[c.service,reasons[0],context].filter(Boolean).join(' · ')),
              h('p',{className:'dl-caution'},'仅测试连接，不发送日记；请确认服务不会转发。'),
              h('button',{type:'button',className:'dl-btn primary',disabled:busy,onClick:function(){useCandidate(c.candidateKey)}},'测试并使用'),
              h('details',{className:'dl-inline-detail'},h('summary',null,'检查详情'),
                ad.hardware?h('p',null,ad.hardware.system+' · '+ad.hardware.threads+' 线程 · 内存 '+ad.hardware.ramGiB+' GiB'+((ad.hardware.gpus||[]).length?' · NVIDIA 可用显存 '+ad.hardware.gpus.map(function(g){return g.freeGiB+' GiB'}).join(' / '):'')):null,
                h('p',null,c.reason),h('p',null,'固定 ping 不验证长材料效果。首次加载超时可先预热，再用小样本试跑。')))}) :
            h(Fragment,null,h('strong',null,'暂无可推荐模型'),h('p',{className:'dl-sub'},'若已有本机服务，启动后重试。'),ad.hardware?h('details',{className:'dl-inline-detail'},h('summary',null,'检查详情'),h('p',null,ad.hardware.system+' · '+ad.hardware.threads+' 线程 · 内存 '+ad.hardware.ramGiB+' GiB'),h('p',null,ad.message)):null)):null,
        cfg.dshLabel&&cfg.mode!=='dsh'?h('div',{className:'dl-model-alt'},h('div',null,h('strong',null,cfg.dshLabel),h('small',null,'可能联网、计费')),h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:useHost},'使用 DSH 当前模型')):null,
        msg?h('p',{className:error?'dl-wiz-err':'dl-sub',role:error?'alert':'status'},msg):null,
        h('details',{className:'dl-model-advanced'},h('summary',null,'手动设置'),
        modes.map(function(x){return h('label',{className:'dl-choice',key:x[0],'data-on':cfg.mode===x[0]},h('input',{type:'radio',name:'dl-model-route',checked:cfg.mode===x[0],disabled:busy,onChange:function(){patch('mode',x[0])}}),h('span',null,h('strong',null,x[1]),h('small',null,x[2])))}),
        cfg.mode==='local'?h('div',{className:'dl-model-fields'},
          h('label',null,'API 地址',h('input',{type:'url',value:cfg.baseUrl||'',disabled:busy,placeholder:'http://127.0.0.1:11434/v1',onChange:function(e){patch('baseUrl',e.target.value)}})),
          h('p',{className:'dl-sub'},'仅 HTTP 回环地址（Ollama 11434 / LM Studio 1234）。'),
          h('label',null,'模型名称',h('input',{value:cfg.model||'',disabled:busy,placeholder:'例如 qwen3:4b（以实际模型 ID 为准）',onChange:function(e){patch('model',e.target.value)}}))):null,
        cfg.mode==='dsh'?h('p',{className:'dl-sub'},cfg.dshLabel?'DSH 当前选择：'+cfg.dshLabel:'请先在 DSH 中配置模型。'):null,
        h('div',{className:'dl-wiz-f'},h('button',{className:'dl-btn',type:'button',disabled:busy||dirty||!cfg.ready||cfg.mode==='off',onClick:check},'测试连接'),h('span',{className:'sp'}),h('button',{className:'dl-btn',type:'button',disabled:busy,onClick:props.onClose},'关闭'),h('button',{className:'dl-btn primary',type:'button',disabled:busy||!dirty,onClick:save},busy?'请稍候…':'保存设置')))))
    }

    /* Sequential queue: only persisted successful model writes count; no overwrite of hand edits. */
    function BulkPortraits(props) {
      var snap=props.snap, cfg=props.settings||{}, people=(snap.people||[]).filter(function(p){return !p.hidden})
      var portraits=snap.personas||{people:{}}, rows=[{key:'self',label:'我的画像',target:'self',previous:portraits.self}].concat(people.map(function(p){return {key:p.id,label:p.name,target:'person',id:p.id,previous:(portraits.people||{})[p.id]}}))
      var [chosen,setChosen]=useState(function(){return rows.filter(function(r){return !r.previous||(!r.previous.edited&&r.previous.source!=='model')}).map(function(r){return r.key})})
      var [status,setStatus]=useState({}),[running,setRunning]=useState(false),[stopping,setStopping]=useState(false),[started,setStarted]=useState(false),[failure,setFailure]=useState('')
      var stop=useRef(false),active=useRef(true),lock=useRef(false)
      useEffect(function(){active.current=true;return function(){active.current=false;stop.current=true;props.onRunning(false)}},[])
      function toggle(k){setChosen(function(old){return old.indexOf(k)>=0?old.filter(function(x){return x!==k}):old.concat(k)})}
      function update(k,value){if(active.current)setStatus(function(old){return Object.assign({},old,{[k]:value})})}
      async function run(){
        if(lock.current||!cfg.ready||!cfg.routeKey)return
        var queue=rows.filter(function(r){return chosen.indexOf(r.key)>=0&&!(r.previous&&r.previous.edited)&&status[r.key]!=='done'})
        if(!queue.length)return
        lock.current=true;stop.current=false;setRunning(true);setStopping(false);setStarted(true);setFailure('')
        props.onRunning(true)
        try{
          for(var i=0;i<queue.length;i++){
            if(stop.current||!active.current)break
            var row=queue[i]
            update(row.key,'working')
            try{
              var result=await props.generate({target:row.target,id:row.id,allowModel:true,requireModel:true,routeKey:cfg.routeKey,expectedDiaryDir:snap.state.diaryDir,force:false})
              if(result&&result.needConfirm){update(row.key,'protected');continue}
              if(!result||!result.ok||result.source!=='model')throw new Error(result&&result.message||'未生成有效的模型画像')
              update(row.key,'done')
            }catch(e){
              update(row.key,'failed');if(active.current)setFailure(row.label+'：'+(e.message||'未生成有效的模型画像'))
              // Stop on every failure; user can explicitly retry these/remaining records.
              // Never continue bulk sending after a stale route, archive switch or transport failure.
              break
            }
          }
        }finally{lock.current=false;if(active.current){setRunning(false);setStopping(false);props.onRunning(false)}}
      }
      var count=rows.filter(function(r){return chosen.indexOf(r.key)>=0&&!(r.previous&&r.previous.edited)}).length
      var done=Object.values(status).filter(function(x){return x==='done'}).length
      var failed=Object.values(status).filter(function(x){return x==='failed'}).length
      var protectedCount=Object.values(status).filter(function(x){return x==='protected'}).length
      var listLabels={working:'正在整理',done:'已完成',failed:'未通过，保留原稿',protected:'已跳过手写修改'}
      return h('div',{className:'dl-modal-mask'},h('section',{className:'dl-modal dl-bulk',role:'dialog','aria-modal':'true','aria-label':'批量整理画像'},
        h('div',{className:'dl-modal-h'},h('div',{className:'dl-modal-t'},'批量整理画像'),h('button',{className:'dl-ibtn',type:'button',title:'关闭',disabled:running,onClick:props.onClose},h(Icon,{name:'close',size:16}))),
        h('div',{className:'dl-bulk-summary'},h('strong',null,modelDescription(cfg)),h('p',{className:'dl-sub'},cfg.ready?modelDisclosure(cfg):'请先设置本机模型或 DSH 模型并测试连接。')),
        !cfg.ready?h('button',{className:'dl-btn primary',type:'button',onClick:props.onSettings},'前往模型设置'):null,
        h('p',{className:'dl-sub'},'逐份保存，失败暂停。手写稿不覆盖。'),h('details',{className:'dl-inline-detail'},h('summary',null,'批量规则'),h('p',null,'默认跳过模型稿和手写稿。关闭后需重新开始，不会自动换模型。')),
        h('div',{className:'dl-bulk-tools'},h('button',{type:'button',className:'dl-btn',disabled:running,onClick:function(){setChosen(rows.filter(function(r){return !r.previous||!r.previous.edited}).map(function(r){return r.key}))}},'选中未手写的全部'),h('button',{type:'button',className:'dl-btn',disabled:running,onClick:function(){setChosen([])}},'清空')),
        h('div',{className:'dl-bulk-list'},rows.map(function(r){
          var edited=r.previous&&r.previous.edited,st=status[r.key],label=edited?'已手写 · 不覆盖':listLabels[st]||(r.previous&&r.previous.source==='model'?'已有模型稿':r.previous?'已有规则稿':'尚未整理')
          return h('label',{className:'dl-bulk-row',key:r.key},h('input',{type:'checkbox',checked:!edited&&chosen.indexOf(r.key)>=0,disabled:running||!!edited||st==='done',onChange:function(){toggle(r.key)}}),h('span',null,r.label),h('small',{'data-state':st||''},label))
        })),
        failure?h('p',{className:'dl-wiz-err',role:'alert'},failure):null,
        started?h('div',{className:'dl-bulk-progress',role:'status'},h('progress',{max:Math.max(count,1),value:Math.min(done+protectedCount,count)}),h('p',null,'已保存 '+done+' 份 · 跳过 '+protectedCount+' 份'+(failed?' · 失败后已暂停':'')+(stopping?' · 当前一份结束后停止':''))):null,
        h('div',{className:'dl-wiz-f'},h('span',{className:'sp'}),running?h('button',{type:'button',className:'dl-btn',disabled:stopping,onClick:function(){stop.current=true;setStopping(true)}},stopping?'正在停止…':'本份结束后停止'):h('button',{type:'button',className:'dl-btn',onClick:props.onClose},'关闭'),h('button',{type:'button',className:'dl-btn primary',disabled:running||!cfg.ready||!rows.some(function(r){return chosen.indexOf(r.key)>=0&&!(r.previous&&r.previous.edited)&&status[r.key]!=='done'}),onClick:run},running?'正在整理…':started?'继续未完成':'开始整理 '+count+' 份'))))
    }

    /* Explicit generation choice; no manufactured questions or extra answers. */
    function PersonaWizard(props) {
      var [allowModel,setAllowModel]=useState(false)
      var [busy,setBusy]=useState(false)
      var [err,setErr]=useState('')
      var [confirmMsg,setConfirmMsg]=useState('')
      var mounted=useRef(true)
      useEffect(function(){mounted.current=true;return function(){mounted.current=false}},[])
      var submit=function(force){
        if(busy)return
        setBusy(true);setErr('')
        Promise.resolve(props.onSubmit([],!!force,allowModel)).then(function(res){
          if(!mounted.current)return
          setBusy(false)
          if(res && res.needConfirm){setConfirmMsg(res.message || '重新整理会替换你修改过的正文。');return}
          if(res && res.ok){props.onDone();return}
          setErr(res && res.message || '整理失败')
        }).catch(function(e){if(mounted.current){setBusy(false);setErr(e.message||'整理失败')}})
      }
      return h('div',{className:'dl-modal-mask',onMouseDown:function(e){if(e.target===e.currentTarget&&!busy)props.onCancel()}},
        h('section',{className:'dl-modal dl-persona-choice',role:'dialog','aria-modal':'true','aria-label':'整理画像'},
          h('div',{className:'dl-modal-h'},h('div',{className:'dl-modal-t'},props.title || '整理画像'),
            h('button',{type:'button',className:'dl-ibtn',title:'关闭',disabled:busy,onClick:props.onCancel},h(Icon,{name:'close',size:16}))),
          confirmMsg ? h(Fragment,null,h('p',{className:'dl-wiz-conf'},confirmMsg),null) :
            h(Fragment,null,
              h('label',{className:'dl-choice','data-on':!allowModel?'true':undefined},
                h('input',{type:'radio',name:'rememlife-persona-mode',checked:!allowModel,onChange:function(){setAllowModel(false)},disabled:busy}),
                h('span',null,h('strong',null,'规则整理'),h('small',null,'不调用模型'))),
              props.modelAvailable?h('label',{className:'dl-choice','data-on':allowModel?'true':undefined},
                h('input',{type:'radio',name:'rememlife-persona-mode',checked:allowModel,onChange:function(){setAllowModel(true)},disabled:busy}),
                h('span',null,h('strong',null,modelDescription(props.settings)),h('small',null,modelDisclosure(props.settings)))):h('button',{type:'button',className:'dl-btn',onClick:props.onSettings,disabled:busy},'配置模型')),
          err?h('p',{className:'dl-wiz-err',role:'alert'},err):null,
          h('div',{className:'dl-wiz-f'},h('span',{className:'sp'}),
            h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:props.onCancel},'取消'),
            h('button',{type:'button',className:'dl-btn primary',disabled:busy,onClick:function(){submit(!!confirmMsg)}},busy?'正在整理…':confirmMsg?'确认覆盖':'开始整理'))))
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
        var src = persona || { sections: [{title:'',body:''}] }
        setForm({
          sections: (src.sections || []).map(function (s) { return { title: s.title || '', body: s.body || '' } }),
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
        setSaving(true)
        setErr('')
        Promise.resolve(props.onSavePersona({ target: 'self', patch: { sections: sections } })).then(function () {
          setSaving(false)
          setEditing(false)
        }).catch(function (e) {
          setSaving(false)
          setErr(e && e.message ? e.message : '保存失败')
        })
      }

      var view = legacyPersona(persona) ? h('p',{className:'dl-per-empty'},'旧版稿，编辑可查看。') : persona ? h('div', null,
        (persona.sections || []).map(function (s, i) {
          return h('div', { key: i, className: 'dl-per-sec' },
            h('div', { className: 'dl-per-sec-t' }, s.title),
            h('div', { className: 'dl-per-sec-b' }, s.body)
          )
        }),
        null
      ) : h('div', { className: 'dl-per-empty' }, '尚无画像')

      var editView = form ? h('div', null,
        h('div', { className: 'dl-peredit-l', style: { marginTop: 0 } }, '分节（小标题 + 一段话）'),
        (form.sections || []).map(function (s, i) {
          return h('div', { key: i, className: 'dl-peredit-sec' },
            h('div', { className: 'dl-peredit-sec-h' },
              h('input', { value: s.title, placeholder: '小标题', onChange: function (e) { patchSec(i, 'title', e.target.value) } }),
              h('button', { type: 'button', className: 'dl-x', title: '删掉这一节', onClick: function () { delSec(i) } }, h(Icon, { name: 'minus', size: 14 }))
            ),
            h('textarea', { value: s.body, placeholder: '写给自己看的一段话', onChange: function (e) { patchSec(i, 'body', e.target.value) } })
          )
        }),
        h('button', { type: 'button', className: 'dl-add', onClick: addSec }, h(Icon, { name: 'plus', size: 12 }), '加一节'),
        err ? h('div', { className: 'dl-formerr', style: { marginTop: 8 } }, err) : null,
        h('div', { className: 'dl-form-a', style: { marginTop: 10 } },
          h('button', { type: 'button', className: 'dl-btn', disabled: saving, onClick: cancelEdit }, '取消'),
          h('button', { type: 'button', className: 'dl-btn primary', disabled: saving, onClick: save }, saving ? '保存中…' : '保存')
        )
      ) : null

      var hero = h('section', { className: 'dl-per-hero' },
        h('div', { className: 'dl-per-h' },
          h('div', { className: 'dl-per-t' }, '我的画像'),
          !editing?h('button',{type:'button',className:'dl-btn',onClick:props.onBulk},'批量整理画像'):null,
          persona && !editing ? h(PersonaSource, { p: persona }) : null,
          editing ? null : (persona
            ? h(Fragment, null,
                h('button', { type: 'button', className: 'dl-btn', onClick: function () { props.onOpenWizard('self') } }, h(Icon, { name: 'sparkle', size: 13 }), '重新整理'),
                h('button', { type: 'button', className: 'dl-btn', onClick: startEdit }, h(Icon, { name: 'pen', size: 13 }), '改一改'))
            : h(Fragment, null,
                h('button', { type: 'button', className: 'dl-btn primary', onClick: function () { props.onOpenWizard('self') } }, h(Icon, { name: 'sparkle', size: 13 }), '根据记录整理'),
                h('button', { type: 'button', className: 'dl-btn', onClick: startEdit }, h(Icon, { name: 'pen', size: 13 }), '手写一份')))
        ),
        editing ? editView : view,
        !editing && persona?h(LegacyNotes,{persona:persona,target:'self',onSave:props.onSavePersona}):null
      )

      // Old generated questions, advice and inferred profile sub-sections are not shown.
      // They remain in the archive; partial edits above never replace those fields.
      return hero
    }

    /* ------------------------------------------------------------------ */
    /* recall + chat import (P4)                                          */
    /* ------------------------------------------------------------------ */
    // Public rc.4 workspace/controller/conversation contracts. Do not send, read an
    // existing draft or chat, synthesize keyboard events, or append private context.
    async function openRememlifeAgentDraft(ctx,prompt) {
      try {
        var nav=ctx.get('uiWorkspace'), ws=ctx.get('workspaces'), sessions=ctx.get('sessions'), conv=ctx.get('conversation')
        if(!nav||!ws||!sessions||!conv||!conv.input)throw Error('此 DSH 客户端没有原生会话入口。')
        var all=ws.list.getSnapshot().items||[]
        var here=all.filter(function(w){return (w.sessionIds||[]).some(function(id){return !!sessions.retainInfo(id).getSnapshot().retainedBy.mainView})})
        var chosen=here.length===1?here[0]:(all.length===1?all[0]:null)
        if(!chosen)throw Error('请先在 DSH 打开要使用的工作区，再回来开始。')
        var applied=false
        await nav.openWorkspace(chosen.workspaceId,function(id){
          var b=sessions.binding(id)
          if(!b)throw Error('DSH 没有准备好对话，请重试。')
          var result=conv.input.requestDraftInitialization(b,{prompt:prompt,whenDraftExists:'keep'})
          if(result!=='applied')throw Error(result==='preserved'?'这个工作区的新对话已有草稿，原稿未改动。请先处理原稿再试，或手动复制到另一场对话。':'DSH 正在处理输入，没有修改草稿。')
          applied=true
        })
        return applied?{ok:true}:{ok:false,reason:'已切换页面，本次未打开对话。'}
      }catch(e){return {ok:false,reason:e&&e.message||'无法打开原生会话。'}}
    }

    function RecallAgentLaunch(p) {
      var [useOld,setOld]=useState(true),[preview,setPreview]=useState(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false),[manual,setManual]=useState('')
      var [drafts,setDrafts]=useState([]),[edit,setEdit]=useState(null),[reload,setReload]=useState(0),[working,setWorking]=useState(false)
      var active=useRef(true), seq=useRef(0),lock=useRef(false)
      var notes=(p.snap.notes||[]).slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))||Number(b.index||0)-Number(a.index||0)})
      if(p.person){
        var personFiles=new Set((p.person.evidence||[]).map(function(e){return e.file}))
        ;(p.snap.timeline||[]).filter(function(t){return (t.people||[]).includes(p.person.id)}).forEach(function(t){(t.evidence||[]).forEach(function(e){personFiles.add(e.file)})})
        notes=notes.filter(function(n){return personFiles.has(n.file)})
      }
      var files=useOld?notes.slice(0,2).map(function(n){return n.file}):[]
      var archive=p.snap.state.diaryDir, person=p.person&&p.person.name||''
      var params={expectedDiaryDir:archive,files:files,person:person},key=JSON.stringify(params)
      function call(name,body){return p.api[name](body||{}).then(function(r){var v=unwrap(r,'没有完成，请重试');if(!v||!v.ok)throw Error(v&&v.message||'没有完成，请重试');return v})}
      useEffect(function(){active.current=true;return function(){active.current=false;seq.current++}},[])
      useEffect(function(){var n=++seq.current;setPreview(null);setErr('');setManual('');call('recallPreview',params).then(function(r){if(active.current&&n===seq.current)setPreview(r)}).catch(function(e){if(active.current&&n===seq.current)setErr(e.message)})},[key,reload])
      useEffect(function(){var live=true;call('recallDrafts',{}).then(function(r){if(live)setDrafts(r.drafts||[])}).catch(function(e){if(live)setErr(e.message)});return function(){live=false}},[archive,reload])
      async function start(){
        if(!preview||lock.current)return
        lock.current=true;setBusy(true);setErr('')
        try{var r=await call('recallStart',Object.assign({},params,{revision:preview.revision}))
          if(!active.current)return
          var opened=await p.openAgentDraft(r.prompt)
          if(!active.current)return
          if(opened&&opened.ok){p.onLaunched();return}
          setManual(r.prompt);setErr(opened&&opened.reason||'无法打开原生对话。')
        }catch(e){if(active.current)setErr(e.message)}finally{lock.current=false;if(active.current)setBusy(false)}
      }
      async function finish(action){
        if(!edit||lock.current)return;lock.current=true;setWorking(true);setErr('')
        try{var r=await call('recallReview',Object.assign({},edit,{action:action}))
          if(!active.current)return
          if(action==='save'){p.onSaved(r);return}
          setEdit(null);setReload(reload+1)
        }catch(e){if(active.current)setErr(e.message)}finally{lock.current=false;if(active.current)setWorking(false)}
      }
      var button=function(label,fn,disable,primary){return h('button',{type:'button',className:'dl-btn'+(primary?' primary':''),disabled:disable,onClick:fn},label)}
      return h('div',{className:'dl-modal-mask'},h('section',{role:'dialog','aria-modal':true,'aria-label':'聊一段回忆',className:'dl-modal dl-wiz wide',style:{maxHeight:'85vh',overflowY:'auto'}},
        h('div',{className:'dl-modal-h'},h('div',{className:'dl-modal-t'},edit?'留下这段回忆':'聊一段回忆'),h('button',{type:'button',className:'dl-ibtn','aria-label':'关闭',disabled:busy||working,onClick:p.onClose},h(Icon,{name:'close',size:16}))),
        edit?h(Fragment,null,h('p',{className:'dl-caution'},'Agent 草稿，非逐字实录。'),
          [['title','标题'],['events','聊到的事'],['feelings','当时的感受（可留空）']].map(function(pair){return h('label',{className:'dl-f',key:pair[0]},pair[1],h(pair[0]==='title'?'input':'textarea',{'aria-label':pair[1],className:'dl-peredit-f',value:edit[pair[0]]||'',maxLength:pair[0]==='title'?72:pair[0]==='events'?1600:1200,onChange:function(e){setEdit(Object.assign({},edit,{[pair[0]]:e.target.value}))}}))}),
          h('div',{className:'dl-wiz-f'},button('暂时不留',function(){finish('discard')},working),button('保存这一篇',function(){finish('save')},working||!(edit.events.trim()||edit.feelings.trim()),true))):
         h(Fragment,null,
          drafts.map(function(d){return h('button',{type:'button',className:'dl-btn',style:{marginBottom:8},key:d.id,onClick:function(){setEdit(Object.assign({},d));setErr('')}},'查看回忆草稿 · '+d.title)}),
          person?h('p',{className:'dl-sub'},'关于 '+person):null,
          h('label',{className:'dl-sub',style:{display:'flex',gap:8,alignItems:'center'}},h('input',{type:'checkbox',checked:useOld,disabled:busy,onChange:function(e){setOld(e.target.checked)}}),'带上近期记录'),
          useOld&&preview?h('div',{className:'dl-recall-context'},preview.snippets.length?preview.snippets.map(function(x,i){return h('blockquote',{key:i},h('small',null,x.label),h('div',null,x.quote))}):h('small',null,'暂无合适片段。')):null,
          h('p',{className:'dl-caution'},'只带所示摘录。草稿发送后交给 DSH 当前模型（可能联网）。'),
          h(RecallVoiceGuide),
          h('div',{className:'dl-wiz-f'},button('离线写一段',p.onOffline,busy),h('span',{className:'sp'}),button(busy?'正在打开…':'打开 DSH 对话',start,busy||!preview,true)),
          manual?h('details',{open:true},h('summary',null,'手动带入 DSH'),h('p',{className:'dl-caution'},'复制到新对话，核对后发送。'),h('textarea',{className:'dl-peredit-f','aria-label':'可复制的开场草稿',readOnly:true,value:manual,onFocus:function(e){e.target.select()}})):null),
        err?h('div',{className:'dl-wiz-err',role:'alert'},err,' ',!edit?button('重新读取',function(){setReload(reload+1)},busy):null):null))
    }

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
            h('div', { className: 'dl-per-empty', style: { marginBottom: 12 } }, '支持微信 / QQ 风格的 TXT、CSV 和 JSON。点击导入后，聊天内容会交给当前 DSH 主机解析，保存在档案的 chat 文件夹。导入时不调用模型。'),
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

    function ChatHistory(props) {
      var s = props.source, size = 20, total = Number(s.count || 0)
      var [offset,setOffset] = useState(0)
      var [remote,setRemote] = useState(null)
      var [busy,setBusy] = useState(false)
      var [error,setError] = useState('')
      var alive = useRef(true), hitRef=useRef(null)
      useEffect(function(){alive.current=true;return function(){alive.current=false}},[])
      var items = s.items || []
      var jump = function(next) {
        if (busy || next < 0 || next >= total) return
        setError('')
        if (Math.min(next+size,total) <= items.length) {
          setRemote(null);setOffset(next);return
        }
        setBusy(true)
        Promise.resolve(props.onPage(s,next)).then(function(r){
          if (!alive.current) return
          if (!r || !r.ok || r.offset!==next || r.count!==total) throw new Error('聊天已变化，请刷新档案')
          setRemote(r.items);setOffset(next);setBusy(false)
        }).catch(function(e){if(alive.current){setError(e.message || '读取失败');setBusy(false)}})
      }
      useEffect(function(){if(Number.isInteger(props.focusLine) && props.focusLine>=size)jump(Math.floor(props.focusLine/size)*size)},[props.focusLine])
      var shown = remote || items.slice(offset,offset+size)
      useEffect(function(){if(hitRef.current)hitRef.current.scrollIntoView({block:'nearest'})},[offset,props.focusLine,remote])
      return h(Fragment,null,
        h('div',{className:'dl-mem-turns'},shown.map(function(m,i){
          return h('div',{key:offset+i,className:'dl-mem-line',ref:offset+i===props.focusLine?hitRef:null,'data-hit':offset+i===props.focusLine?'true':undefined},
            h('span',{className:'tm'},m.time || ''),
            h('span',{className:'sp',title:m.speaker},m.speaker),
            h('span',{className:'msg'},m.text))
        })),
        h('div',{className:'dl-mem-page'},
          h('small',{role:'status'},total?'第 '+(offset+1)+'–'+(offset+shown.length)+' 条 · 共 '+total+' 条':'没有可显示的消息'),
          total>size ? h(Fragment,null,
            h('button',{type:'button',className:'dl-btn',disabled:busy || offset===0,onClick:function(){jump(Math.max(0,offset-size))}},'上一页'),
            h('button',{type:'button',className:'dl-btn',disabled:busy || offset+size>=total,onClick:function(){jump(offset+size)}},'下一页'),
            h('button',{type:'button',className:'dl-btn',disabled:busy || offset+size>=total,onClick:function(){jump(Math.floor((total-1)/size)*size)}},'最后一页')):null,
          busy?h('small',{role:'status'},'读取中…'):null),
        s.declaredCount && s.declaredCount!==total ? h('p',{className:'dl-sub'},'文件标记为 '+s.declaredCount+' 条，但实际读出 '+total+' 条；其余内容可在来源文件中核对。'):null,
        error?h('p',{className:'dl-formerr',role:'alert'},error):null)
    }

    function MemoriesTab(props) {
      var snap = props.snap
      var sources = snap.sources || []
      var freshRef = useRef(null)
      useEffect(function(){ if((props.searchFile || props.focusFile) && freshRef.current) freshRef.current.scrollIntoView({block:'nearest'}) },[props.focusFile,props.searchFile])
      var confirmPair = useState('')
      var confirmFile = confirmPair[0]
      var setConfirmFile = confirmPair[1]

      var bar = h('div', { className: 'dl-mem-bar' },
        h('button', { type: 'button', className: 'dl-btn primary', onClick: props.onRecall }, h(Icon, { name: 'chat', size: 14 }), '回忆一下'),
        h('button', { type: 'button', className: 'dl-btn', onClick: function () { props.onImport() } }, h(Icon, { name: 'plus', size: 13 }), '导入聊天记录'),
        null
      )
      if (!sources.length) {
        return h(Fragment, null,
          h('div', { className: 'dl-mem-empty' },
            h('div', { className: 'dl-mem-h', style: { justifyContent: 'center' } }, h(Icon, { name: 'chat', size: 20 })),
            h('h3', null, '还没有记下的回忆'),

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
          return h('div', { key: s.file, className: 'dl-mem-card', ref:s.file===(props.searchFile||props.focusFile)?freshRef:null,'data-new':s.file===(props.searchFile||props.focusFile)?'true':undefined },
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
              ? h(ChatHistory,{key:(snap.state && snap.state.diaryDir || '')+':'+s.file+':'+s.sourceRevision,source:s,onPage:props.onChatPage,focusLine:s.file===props.searchFile?props.searchLine:undefined})
              : h('div', { className: 'dl-mem-turns' },
                  (s.turns || []).map(function (t, i) {
                    return h('div', { key: i, className: 'dl-mem-turn','data-hit':s.file===props.searchFile && i===props.searchLine?'true':undefined },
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
    function reviewCards(snap) {
      var cards=[]
      ;(snap.openQuestions||[]).forEach(function(q){
        var text=String(q.question||''),person=text.match(/^「?(.+?)」?是否始终指同一个人/),candidate=text.match(/^规则检测到可能的姓名「?(.+?)」?，是否要纳入/),date=text.match(/^《(.+?)》(只有月份|没有日期)/)
        if(person){
          var people=(snap.people||[]).filter(function(p){return p.name===person[1]})
          if(people.length===1)cards.push({key:q.key,kind:'person',title:person[1],detail:'姓名或称呼可以在人物卡里补充。',person:people[0]})
        }else if(candidate){
          cards.push({key:q.key,kind:'candidate',title:candidate[1],detail:'记录里出现过的名字。可回看相关文字。'})
        }else if(date){
          var notes=(snap.notes||[]).filter(function(n){return n.title===date[1]})
          if(notes.length===1)cards.push({key:q.key,kind:'diary',title:date[1],detail:date[2]==='只有月份'?'仅记录了月份':'没有写下日期',source:notes[0]})
        }
      })
      return cards
    }
    function MemorySyncCard(props) {
      var [result,setResult]=useState(null),[busy,setBusy]=useState(false),[err,setErr]=useState('')
      var alive=useRef(true)
      useEffect(function(){alive.current=true;return function(){alive.current=false}},[])
      async function sync(){
        setBusy(true);setErr('');setResult(null)
        try{
          var r=await props.onSync()
          if(!r||!r.ok)throw new Error(r&&r.message||'同步失败')
          if(alive.current)setResult(r)
        }catch(e){if(alive.current)setErr(e.message||'同步失败')}
        finally{if(alive.current)setBusy(false)}
      }
      var changes=result&&result.changes||{}, whole=result&&result.overview
      var count=function(v){return Array.isArray(v)?v.length:Number(v)||0}
      var delta=count(changes.added)+count(changes.updated)+count(changes.removed)
      return h('article',{className:'dl-memory-sync'},
        h('div',{className:'dl-memory-sync-head'},h('div',null,h('h3',null,'记忆'),h('p',{className:'dl-sub'},'本地增量整理')),
          h('button',{type:'button',className:'dl-btn primary',disabled:busy,onClick:sync},busy?'正在同步…':result?'再同步一次':'同步记忆')),
        err?h('p',{className:'dl-wiz-err',role:'alert'},err):null,
        result?h(Fragment,null,
          h('p',{className:'dl-sub',role:'status'},result.partial?'部分来源不可读，已略过。':delta?'已同步当前档案。':'记录没有变化，保留现有摘要。'),
          whole&&whole.text?h('details',{className:'dl-memory-summary'},h('summary',null,'本次摘录'),h('p',{className:'dl-caution'},'所选摘录，不代表完整档案。'),h('div',{className:'dl-memory-overview'},(result.items||[]).length?(result.items||[]).map(function(item){
              var obs=(item.observations||[])[0],feeling=(item.feelings||[])[0]
              if(!obs&&!feeling)return null
              return h('div',{className:'dl-memory-summary-row',key:item.file},
                obs?h('p',null,h('small',null,obs.attribution==='reviewed_recollection_events'?'审阅后的回忆摘要':item.kind==='chat'?'聊天 · '+(obs.speaker||'未署名'):item.kind==='recall'?'口述答复':'日记叙述'),obs.quote):null,
                feeling?h('p',{className:'dl-memory-feeling'},h('small',null,feeling.attribution==='reviewed_recollection_feelings'?'审阅后的感受摘要':(feeling.speaker?'自述 · '+feeling.speaker:'日记中的自述')),feeling.quote):null,
                h(SourceLink,{q:{file:item.file,noteTitle:item.title,quote:(obs||feeling).quote}}))
            }):whole.text)):null):null)
    }
    function ReviewTab(props) {
      var snap=props.snap,reviews=snap.reviews||{}
      var [showPast,setShowPast]=useState(false)
      var items=reviewCards(snap),status=function(c){return reviews[c.key]&&reviews[c.key].status||'open'}
      var list=items.filter(function(c){return showPast?status(c)!=='open':status(c)==='open'})
      return h('section',{className:'dl-organize','aria-label':'档案整理'},
        h('h2',null,'档案整理'),
        h('div',{className:'dl-organize-nav'},h('button',{type:'button',className:'dl-btn',onClick:props.onBack},'返回档案'),
          h('button',{type:'button',className:'dl-edit-link',onClick:function(){setShowPast(!showPast)}},showPast?'回到可补充记录':'以前整理过的记录')),
        props.onMemorySync?h(MemorySyncCard,{key:snap.state&&snap.state.diaryDir,onSync:props.onMemorySync}):null,
        !list.length?h('p',{className:'dl-organize-empty'},showPast?'暂无历史记录。':'暂无可补充记录。'):null,
        list.map(function(c){return h('article',{key:c.key,className:'dl-organize-row'},
          h('div',null,h('small',null,c.kind==='person'?'人物':c.kind==='diary'?'日期':'名字'),h('h3',null,c.title),c.kind==='diary'?h('p',null,c.detail):null),
          h('div',{className:'dl-organize-actions'},
            c.kind==='person'?h('button',{type:'button',className:'dl-btn',onClick:function(){props.onPerson(c.person)}},'人物卡'):
              c.kind==='diary'?h(SourceLink,{q:{file:c.source.file,noteTitle:c.source.title,noteDate:c.source.dateConfidence==='exact'?c.source.date:''}}):
                h('button',{type:'button',className:'dl-btn',onClick:function(){props.onSearch(c.title)}},'查找记录'),
            status(c)==='open'?h(Fragment,null,
              h('button',{type:'button',className:'dl-edit-link',onClick:function(){props.onReview(c.key,'confirmed')}},'看过了'),
              h('button',{type:'button',className:'dl-edit-link',onClick:function(){props.onReview(c.key,'ignored')}},'暂略')) :
              h('button',{type:'button',className:'dl-edit-link',onClick:function(){props.onReview(c.key,'open')}},'重新列出')))}),
        snap.verify && !snap.verify.ok?h('details',{className:'dl-legacy-records'},h('summary',null,'档案文件检查'),h('p',{className:'dl-sub'},'部分引文需核对。')):null)
    }

    /* ------------------------------------------------------------------ */
    /* onboarding / error states                                           */
    /* ------------------------------------------------------------------ */
    /* Imported Codex sprites. User's selected pet and mode are browser preferences only. */
    var COMPANION_PREF='rememlife.appearance.imported-pet.v1'
    var emptyPetPreference=JSON.stringify({id:'',mode:'off'})
    var companionMemory=emptyPetPreference, companionMemoryOnly=false
    var companionSubscribers=new Set()
    function petId(value){return typeof value==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(value)?value:''}
    function normalizePetPreference(input){
      var id=petId(input&&input.id)
      return {id:id,mode:id&&['on','compact'].indexOf(input.mode)>=0?input.mode:'off'}
    }
    function readCompanionPreference(){
      if(!companionMemoryOnly)try {
        var raw=window.localStorage.getItem(COMPANION_PREF)
        return JSON.stringify(normalizePetPreference(raw?JSON.parse(raw):{}))
      }catch(_){}
      return companionMemory
    }
    function setCompanionPreference(value){
      companionMemory=JSON.stringify(normalizePetPreference(value))
      try{window.localStorage.setItem(COMPANION_PREF,companionMemory);companionMemoryOnly=false}catch(_){companionMemoryOnly=true}
      companionSubscribers.forEach(function(notify){notify()})
    }
    function subscribeCompanion(notify){
      companionSubscribers.add(notify)
      function changed(e){if(e.key===COMPANION_PREF||e.key===null)notify()}
      window.addEventListener('storage',changed)
      return function(){companionSubscribers.delete(notify);window.removeEventListener('storage',changed)}
    }
    var PET_FRAME_COUNTS=[6,8,8,4,5,8,6,6,6,8,8]
    function petSpriteStyle(rows,row,frame,src){
      if(rows!==9&&rows!==11)return null
      if(!Number.isInteger(row)||row<0||row>=rows||!Number.isInteger(frame)||frame<0||frame>=PET_FRAME_COUNTS[row])return null
      return {backgroundImage:'url("'+src+'")',backgroundSize:'800% '+(rows*100)+'%',backgroundPosition:(frame*100/7)+'% '+(row*100/(rows-1))+'%'}
    }
    function petAtlas(r,id){
      var p=r&&r.pet, rows=p&&p.rows
      if(!p||petId(p.id)!==id||p.width!==1536||(rows!==9&&rows!==11)||p.height!==rows*208)return null
      if(r.mime!=='image/png'&&r.mime!=='image/webp')return null
      if(typeof r.base64!=='string'||!r.base64.length||r.base64.length>11184812||!(/^[A-Za-z0-9+/]+={0,2}$/).test(r.base64))return null
      return {id:id,displayName:String(p.displayName||'桌宠'),rows:rows,src:'data:'+r.mime+';base64,'+r.base64}
    }
    function useCompanionPreference(){
      var value=useSyncExternalStore(subscribeCompanion,readCompanionPreference,function(){return emptyPetPreference})
      return useMemo(function(){return JSON.parse(value)},[value])
    }
    function decodePetAtlas(asset){
      return new Promise(function(resolve,reject){
        var image=new Image(),timer=setTimeout(function(){finish(false)},8000),done=false
        function finish(ok){if(done)return;done=true;clearTimeout(timer);image.onload=null;image.onerror=null
          if(ok&&image.naturalWidth===1536&&image.naturalHeight===asset.rows*208)resolve(asset)
          else reject(new Error('桌宠图片无法打开，请重新导入有效 ZIP。'))
        }
        image.onload=function(){finish(true)}
        image.onerror=function(){finish(false)}
        image.src=asset.src
        if(typeof image.decode==='function')image.decode().then(function(){finish(true)},function(){finish(false)})
      })
    }
    function usePetAsset(api,open,id){
      var [result,setResult]=useState(null)
      useEffect(function(){
        var active=true;setResult(null)
        if(open&&id&&typeof api.petGet==='function')api.petGet({id:id}).then(function(r){return unwrap(r,'桌宠读取失败')}).then(function(r){
          var asset=petAtlas(r,id);if(!asset)throw Error('桌宠图片不符合格式。');return decodePetAtlas(asset)
        }).then(function(asset){if(active)setResult({id:id,asset:asset,error:''})}).catch(function(){if(active)setResult({id:id,asset:null,error:'桌宠图片无法读取，请重新导入有效 ZIP，或删除该桌宠。'})})
        return function(){active=false}
      },[api,open,id])
      return result&&result.id===id?result:{asset:null,error:''}
    }
    function readPetZip(file){
      if(!file||!/\.zip$/i.test(file.name)||file.size<=0||file.size>8*1024*1024)return Promise.reject(new Error('请选择不超过 8 MiB 的 ZIP 文件。'))
      return new Promise(function(resolve,reject){
        var reader=new FileReader()
        reader.onerror=function(){reject(new Error('文件读取失败。'))}
        reader.onload=function(){
          var v=typeof reader.result==='string'?reader.result.split(',')[1]:''
          if(!v)reject(new Error('文件读取失败。'));else resolve(v)
        }
        reader.readAsDataURL(file)
      })
    }
    function CompanionSetting(props){
      var api=props.api,pref=props.pref
      var [pets,setPets]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[confirmDelete,setConfirmDelete]=useState('')
      var [job,setJob]=useState(null),[manual,setManual]=useState(''),[confirmCancel,setConfirmCancel]=useState(false)
      var mounted=useRef(true),fileInput=useRef(null),lock=useRef(false)
      function call(name,req){
        if(!api||typeof api[name]!=='function')return Promise.reject(Error('此宿主未加载桌宠服务，请重新加载插件。'))
        return api[name](req||{}).then(function(r){var v=unwrap(r,'桌宠操作失败');if(!v||!v.ok)throw Error(v&&v.message||'桌宠操作失败');return v})
      }
      async function refresh(){
        var r=await call('petList',{});if(mounted.current)setPets((r.pets||[]).filter(function(p){return !!petId(p.id)}))
      }
      function fail(e){if(mounted.current)setError(e&&e.message?String(e.message).slice(0,240):'桌宠操作失败。')}
      async function work(fn){
        if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('')
        try{await fn()}catch(e){fail(e)}finally{lock.current=false;if(mounted.current)setBusy(false)}
      }
      useEffect(function(){
        mounted.current=true
        refresh().catch(fail);call('petStudio',{action:'status'}).then(function(r){if(mounted.current)setJob(r.job)}).catch(fail)
        return function(){mounted.current=false}
      },[])
      async function accept(p,show){
        if(!p||!petId(p.id))throw Error('没有收到有效的桌宠。')
        await refresh()
        if(show){
          var g=await call('petGet',{id:p.id}),a=petAtlas(g,p.id)
          if(!a)throw Error('无法预览图集，未更换当前桌宠。')
          await decodePetAtlas(a)
        }
        if(mounted.current){
          if(show)setCompanionPreference({id:p.id,mode:pref.mode==='on'?'on':'compact'})
          setNotice(show?'已显示 '+p.displayName+'。':'已收下 '+p.displayName+'。选择它即可预览。')
        }
      }
      function upload(e){
        var f=e.target.files&&e.target.files[0];e.target.value='';if(!f)return
        work(async function(){var r=await call('petImport',{base64:await readPetZip(f)});await accept(r.pet,true)})
      }
      function select(id){setConfirmDelete('');setError('');setNotice('');setCompanionPreference({id:id,mode:'off'})}
      function create(){
        work(async function(){
          var r=await call('petStudio',{action:'begin'}),j=r.job
          if(!j||!j.destination)throw Error('无法准备本机收件位置。');if(!mounted.current)return
          setJob(j);setManual('');setConfirmCancel(false)
          var prompt='/rememlife-pet 请帮我制作一个 RememLife 页内桌宠。先问我想要什么形象，仅使用我为此提供的描述或素材。请通过随插件提供的 hatch-pet 技能和可用的图像生成工具完成制作与视觉验收。若缺少图像工具或无法访问本机收件位置，请说明并给我可导入的 Codex ZIP 途径，不要宣称完成。成品仅包含 pet.json 和图集，请使用适配技能的打包脚本，将 ZIP 写到这个专用收件文件：'+JSON.stringify(j.destination)+'。不要读取日记、聊天记录、旧草稿，不自动启用桌宠。'
          var result=props.openAgentDraft&&await props.openAgentDraft(prompt)
          if(result&&result.ok){props.onDraftReady();return}
          if(mounted.current){setManual(prompt);setError(result&&result.reason||'此工作区没有原生对话入口。可以复制制作说明，或导入已有 ZIP。')}
        })
      }
      function receive(){work(async function(){var r=await call('petStudio',{action:'receive',id:job.id});if(!mounted.current)return;setJob(null);setManual('');await accept(r.pet,false)})}
      function cancel(){work(async function(){await call('petStudio',{action:'cancel',id:job.id});if(mounted.current){setJob(null);setConfirmCancel(false);setManual('');setNotice('本次收件已取消。')}})}
      function remove(id){
        work(async function(){await call('petDelete',{id:id});if(!mounted.current)return
          if(JSON.parse(readCompanionPreference()).id===id)setCompanionPreference({id:'',mode:'off'});setConfirmDelete('');await refresh()})
      }
      var selected=pets.find(function(p){return p.id===pref.id})
      return h('section',{className:'dl-pet-appearance','aria-label':'桌宠设置'},
        h('h3',null,'桌宠'),
        h('div',{className:'dl-pet-setting'},
          h('div',{className:'dl-pet-row'},h('input',{type:'file',accept:'.zip,application/zip',ref:fileInput,hidden:true,'aria-label':'桌宠 ZIP 文件',onChange:upload}),
            h('button',{type:'button',className:'dl-btn primary',disabled:busy,onClick:create},job?'另开制作草稿':'在 DSH 制作'),
            h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:function(){fileInput.current.click()}},'导入并显示')),
          h('small',{className:'dl-pet-note'},'制作只打开对话草稿；已有 Codex 桌宠可直接选 ZIP。'),
          job?h('div',{className:'dl-pet-row'},h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:receive},'接收成品'),h('button',{type:'button',className:'dl-edit-link',disabled:busy,onClick:function(){setConfirmCancel(true)}},'取消收件')):null,
          confirmCancel&&job?h('div',{className:'dl-pet-row'},h('span',null,'放弃本次收件及未领取的成品？'),h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:cancel},'放弃收件'),h('button',{type:'button',className:'dl-edit-link',disabled:busy,onClick:function(){setConfirmCancel(false)}},'保留')):null,
          manual?h('textarea',{'aria-label':'可复制的制作说明',readOnly:true,value:manual,rows:4,onFocus:function(e){e.target.select()}}):null,
          pets.length?h('div',{className:'dl-pet-row'},
            props.asset&&selected?h('span',{className:'dl-pet-preview'},h(PetSprite,{asset:props.asset,row:0})):null,
            h('select',{'aria-label':'选择桌宠',value:selected?pref.id:'',disabled:busy,onChange:function(e){select(e.target.value)}},h('option',{value:''},'选择桌宠'),pets.map(function(p){return h('option',{key:p.id,value:p.id},p.displayName||p.id)})),
            selected?h('button',{type:'button',className:'dl-edit-link',disabled:busy,onClick:function(){setConfirmDelete(pref.id)}},'移除'):null):null,
          confirmDelete&&selected&&confirmDelete===pref.id?h('div',{className:'dl-pet-row',role:'group','aria-label':'确认删除桌宠'},h('span',null,'移除 '+(selected.displayName||'桌宠')+'？'),h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:function(){remove(confirmDelete)}},'确认移除'),h('button',{type:'button',className:'dl-edit-link',disabled:busy,onClick:function(){setConfirmDelete('')}},'取消')):null,
          selected?h('fieldset',{className:'dl-pet-modes'},h('legend',null,'页内显示'),
            [['off','关闭'],['compact','小巧'],['on','标准']].map(function(v){return h('label',{key:v[0]},h('input',{type:'radio',name:'dl-pet-display',checked:pref.mode===v[0],disabled:busy||(v[0]!=='off'&&!props.asset),onChange:function(){setCompanionPreference({id:pref.id,mode:v[0]})}}),v[1])})):null,
          (error||props.assetError)?h('p',{role:'alert',className:'dl-pet-error'},error||props.assetError):notice?h('small',{role:'status',className:'dl-pet-note'},notice):null))
    }
    function PluginSettings(props){
      var panel=useRef(null)
      useEffect(function(){var prev=document.activeElement;panel.current&&panel.current.focus();return function(){if(prev&&prev.isConnected&&prev.focus)prev.focus()}},[])
      function keys(e){
        if(e.key!=='Tab'||!panel.current)return
        var list=Array.from(panel.current.querySelectorAll('button:not(:disabled),input:not(:disabled):not([hidden]),select:not(:disabled),textarea,summary,[tabindex="0"]')).filter(function(n){return n.getClientRects().length})
        if(!list.length)return;var first=list[0],last=list[list.length-1]
        if(e.shiftKey&&(document.activeElement===first||document.activeElement===panel.current)){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
      }
      return h('div',{className:'dl-modal-mask',onMouseDown:function(e){if(e.currentTarget===e.target)props.onClose()}},
        h('section',{className:'dl-modal dl-plugin-settings',role:'dialog','aria-modal':'true','aria-label':'设置',tabIndex:-1,ref:panel,onKeyDown:keys},
          h('div',{className:'dl-modal-h'},h('h2',{className:'dl-modal-t'},'设置'),h('button',{type:'button',className:'dl-ibtn','aria-label':'关闭设置',onClick:props.onClose},h(Icon,{name:'close',size:16}))),
          h(AppearanceSetting),
          h(CompanionSetting,props),
          h('div',{className:'dl-settings-links'},h('button',{type:'button',className:'dl-btn',onClick:props.onModel},'模型设置'),h('button',{type:'button',className:'dl-btn',onClick:props.onArchive},'档案目录'))))
    }
    function PetSprite(props){
      var [frame,setFrame]=useState(0),[reduce,setReduce]=useState(function(){try{return window.matchMedia('(prefers-reduced-motion: reduce)').matches}catch(_){return false}})
      var spriteRef=useRef(null),[visible,setVisible]=useState(false),[documentVisible,setDocumentVisible]=useState(!document.hidden)
      useEffect(function(){
        var mq=window.matchMedia('(prefers-reduced-motion: reduce)'),update=function(){setReduce(mq.matches)}
        var visibility=function(){setDocumentVisible(!document.hidden)}
        document.addEventListener('visibilitychange',visibility)
        if(mq.addEventListener)mq.addEventListener('change',update)
        var observer
        if(typeof IntersectionObserver==='function'&&spriteRef.current){observer=new IntersectionObserver(function(entries){setVisible(entries.some(function(e){return e.isIntersecting&&e.intersectionRatio>0}))});observer.observe(spriteRef.current)}
        else setVisible(true)
        return function(){document.removeEventListener('visibilitychange',visibility);if(mq.removeEventListener)mq.removeEventListener('change',update);if(observer)observer.disconnect()}
      },[])
      useEffect(function(){
        setFrame(0);if(reduce||!visible||!documentVisible)return
        var count=PET_FRAME_COUNTS[props.row], timer=setInterval(function(){setFrame(function(n){return (n+1)%count})},props.row===0?240:150)
        return function(){clearInterval(timer)}
      },[props.row,props.asset.id,reduce,visible,documentVisible])
      var style=petSpriteStyle(props.asset.rows,props.row,reduce?0:(frame%PET_FRAME_COUNTS[props.row]),props.asset.src)
      return h('span',{ref:spriteRef,className:'dl-pet-sprite','aria-hidden':true,'data-row':props.row,'data-frame':reduce?0:(frame%PET_FRAME_COUNTS[props.row]),style:style})
    }
    function CompanionPet(props){
      var [greet,setGreet]=useState(false),timer=useRef(null)
      useEffect(function(){return function(){clearTimeout(timer.current)}},[])
      var row=greet?3:props.busy?7:0
      function sayHello(){clearTimeout(timer.current);setGreet(true);timer.current=setTimeout(function(){setGreet(false)},650)}
      return h('div',{className:'dl-pet-perch'+(props.large?' dl-pet-showcase':''),role:'img','aria-label':props.asset.displayName,onPointerEnter:sayHello},h(PetSprite,{asset:props.asset,row:row}))

    }

    // The host owns audio capture, ASR selection, credentials and the native draft.
    // Exposing a guide must never enable the bundle or request recording permission.
    var voiceSettingsAction = null
    function openNativeVoiceSettings(ctx, store) {
      try {
        var navigation = ctx.get('pluginNavigation')
        if (!navigation || typeof navigation.openBundle !== 'function') return false
        navigation.openBundle('@deepseek-ai/dsh-experimental-voice-input-bundle')
        store.close()
        return true
      } catch (_) { return false }
    }
    function RecallVoiceGuide() {
      var [unavailable,setUnavailable]=useState(false)
      return h('details',{className:'dl-more-paths dl-voice-guide'},
        h('summary',null,'用语音聊'),
        h('p',null,'点麦克风，说完停止，核对转写再发送。'),
        h('p',{className:'dl-caution'},'私密回忆请选择 SenseVoiceSmall (INT8) 本地识别。自动模式可能把录音发到 DeepSeek 云端；发送文字仍使用当前对话模型。'),
        h('details',{className:'dl-inline-detail'},h('summary',null,'首次使用'),h('p',null,'启用语音输入；若需本地识别，按提示下载。设置页可能申请麦克风权限。取消将丢弃本次录音。')),
        h('button',{type:'button',className:'dl-btn',onClick:function(){setUnavailable(!(voiceSettingsAction && voiceSettingsAction()))}},'打开 DSH 语音设置'),
        unavailable ? h('p',{className:'dl-sub',role:'status'},'请在 DSH 的「插件 → 语音输入」中设置。') : null)
    }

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
        h('h2',null,'打开我的生活档案'),
        h('p',null,'选择日记目录，也可以从空文件夹开始。'),
        h('button',{className:'dl-btn',type:'button','aria-expanded':sampleOpen,'aria-controls':'dl-demo-preview',onClick:revealSample},h(Icon,{name:'book',size:13}),sampleOpen?'收起示例':'先看虚构示例'),
        sampleOpen?h('section',{className:'dl-sample',id:'dl-demo-preview','aria-live':'polite'},
          h('div',{className:'dl-kicker'},'虚构示例  /  不加入你的档案'),
          sampleLoading?h('p',null,'正在翻开示例…'):sample&&sample.ok?h(Fragment,null,
            h('h3',null,sample.title),h('small',null,[sample.period,(sample.people||[]).join('、')].filter(Boolean).join(' · ')),
            sample.summary && sample.summary!==sample.title?h('p',null,sample.summary):null,
            (sample.evidence||[]).length?h(EvidenceFold,{rows:sample.evidence,inert:true}):null):h('p',null,(sample&&sample.message)||'示例暂不可读。')):null,
        h('div',{className:'dl-field'},
          h('label',{htmlFor:'dl-diary-path'},'档案文件夹'),
          h('input',{id:'dl-diary-path',type:'text',required:true,value:diary,placeholder:'例如 D:/我的日记',onChange:function(e){changeDiary(e.target.value)}}),
          h('small',null,'DSH 主机上的绝对路径 · Markdown / TXT')),
        h('details',{className:'dl-more-paths'},h('summary',null,'高级设置'),
          h('div',{className:'dl-field'},h('label',{htmlFor:'dl-cfg-path'},'人物配置（选填）'),h('input',{id:'dl-cfg-path',value:cfg,placeholder:'默认：档案目录/rememlife.config.json',onChange:function(e){setCfg(e.target.value)}})),
          h('div',{className:'dl-field'},h('label',{htmlFor:'dl-out-path'},'整理结果目录（选填）'),h('input',{id:'dl-out-path',value:out,placeholder:'默认：档案目录/output-rules',onChange:function(e){setOut(e.target.value)}}))),
        h(RecallVoiceGuide),
        h('p',null,'仅本地整理，不改原文。'),
        msg?h('div',{className:'dl-banner err',role:'alert'},msg):null,
        h('div',{className:'dl-onb-a'},h('button',{className:'dl-btn',type:'button',disabled:props.busy,onClick:props.onCancel},'取消'),
          h('button',{className:'dl-btn primary',type:'submit',disabled:props.busy||!diary.trim()},props.busy?h(Spinner):h(Icon,{name:'book',size:14}),props.busy?'正在打开…':'打开档案'))))
    }

    function EvidenceFold(props) {
      var rows=props.rows||[],seen=new Set(),unique=rows.filter(function(q){var k=q.file||q.noteTitle||q.quote;if(seen.has(k))return false;seen.add(k);return true})
      if(!unique.length)return null
      var link=function(q,i){return h(SourceLink,{key:i,q:q,inert:props.inert})}
      if(props.inert)return h('div',{className:'dl-source-foot'},unique.map(function(q,i){return h(QuoteItem,{key:i,q:q,inert:true})}))
      if(unique.length===1)return h('div',{className:'dl-source-foot'},link(unique[0],0))
      return h('details',{className:'dl-source-foot'},h('summary',null,'相关记录 · '+unique.length+' 篇'),h('div',{className:'dl-source-list'},unique.map(link)))
    }
    function openQuestions(snap) {
      return (snap.openQuestions || []).filter(function(q) {
        var r=(snap.reviews || {})[q.key]; return !r || r.status==='open'
      })
    }
    // A deterministic local index of displayed facts, not filesystem paths.
    function foldText(v) {return String(v||'').normalize('NFKC').toLowerCase().trim()}
    function archiveIndex(s) {
      var rows=[]
      function add(kind,id,title,detail,fields,line,omitTitle) {
        rows.push({kind:kind,id:id,title:title,detail:detail,line:line,hay:foldText((omitTitle?[]:[title]).concat(fields).join(' '))})
      }
      ;(s.people||[]).forEach(function(p){
        var fields=[(p.aliases||[]).join(' '),relOf(p).label,p.tagline,p.impression,p.relationNote,(p.tags||[]).join(' ')]
        add('person',p.id,p.name,p.impression || p.tagline || relOf(p).label,fields)
        ;(p.evidence||[]).forEach(function(q,i){add('person',p.id,p.name,q.quote,fields.concat([q.quote,q.noteTitle,q.noteDate]),i)})
      })
      ;(s.timeline||[]).forEach(function(t){
        var fields=[t.summary,t.why,eventTime(t),(t.peopleNames||[]).join(' '),typeOf(t).label]
        add('event',t.id,t.title,[eventTime(t),t.summary].filter(Boolean).join(' · '),fields)
        ;(t.evidence||[]).forEach(function(q,i){add('event',t.id,t.title,[eventTime(t),q.quote].join(' · '),fields.concat([q.quote,q.noteTitle,q.noteDate]),i)})
      })
      ;(s.sources||[]).forEach(function(r){
        if(r.kind==='chat') {
          (r.items||[]).forEach(function(m,i){add('chat',r.file,r.title,[m.time,m.speaker,m.text].filter(Boolean).join(' · '),[m.time,m.speaker,m.text],i,true)})
        }else{
          add('recall',r.file,r.title,r.date,[r.date,(r.peopleNames||[]).join(' ')])
          ;(r.turns||[]).forEach(function(t,i){add('recall',r.file,r.title,t.a,[r.date,t.q,t.a,(r.peopleNames||[]).join(' ')],i)})
        }
      })
      return rows
    }
    function findArchive(index,query) {
      var q=foldText(query), words=q.split(/\s+/).filter(Boolean)
      if(!words.length)return []
      return index.filter(function(r){return words.every(function(w){return r.hay.indexOf(w)>=0})}).map(function(r,i){
        var title=foldText(r.title)
        return {r:r,i:i,score:(title===q?20:title.indexOf(q)>=0?10:0)+(r.kind==='person'?3:0)+(r.line===undefined?1:0)}
      }).sort(function(a,b){return b.score-a.score||a.i-b.i}).map(function(x){return x.r})
    }
    function ArchiveSearch(props) {
      var [q,setQ]=useState(props.seed||'')
      var [submitted,setSubmitted]=useState('')
      var [chat,setChat]=useState(null),[diary,setDiary]=useState(null)
      var [busy,setBusy]=useState(false),[err,setErr]=useState('')
      var [browseCount,setBrowseCount]=useState(24)
      var seq=useRef(0)
      useEffect(function(){return function(){seq.current++}},[])
      var index=useMemo(function(){return archiveIndex(props.snap)},[props.snap])
      var local=findArchive(index,q).filter(function(r){return r.kind!=='chat'})
      var notes=useMemo(function(){
        var imported=new Set((props.snap.sources||[]).map(function(s){return s.file}))
        return (props.snap.notes||[]).filter(function(n){return !imported.has(n.file)&&!(/^(chat|interviews)\//.test(n.file))&&/\.(md|txt)$/i.test(n.file)&&!/(^|\/)(README|AGENTS?|SKILL|profile|open_questions|run_meta)\.md$/i.test(n.file)}).slice().sort(function(a,b){return String(b.date||'').localeCompare(String(a.date||''))})
      },[props.snap])
      var message=function(x){return x && x.message || '读取失败'}
      var run=function(e){
        if(e)e.preventDefault()
        if(!foldText(q))return
        var current=q,token=++seq.current
        setSubmitted(current);setBusy(true);setChat(null);setDiary(null);setErr('')
        Promise.allSettled([props.onChatSearch(current),props.onDiarySearch(current,0)]).then(function(results){
          if(token!==seq.current)return
          var errors=[]
          results.forEach(function(x,i){if(x.status==='fulfilled'&&x.value&&x.value.ok)(i===0?setChat:setDiary)(x.value);else errors.push((i===0?'聊天':'日记')+'：'+(x.status==='rejected'?message(x.reason):message(x.value)))})
          setErr(errors.join('；'));setBusy(false)
        })
      }
      var moreDiary=function(){
        if(busy||!diary||diary.nextOffset==null)return
        var token=++seq.current;setBusy(true)
        Promise.resolve(props.onDiarySearch(submitted,diary.nextOffset)).then(function(r){
          if(token!==seq.current)return
          if(!r||!r.ok)throw new Error(message(r))
          setDiary(Object.assign({},r,{items:diary.items.concat(r.items||[])}));setBusy(false)
        }).catch(function(e){if(token===seq.current){setErr(message(e));setBusy(false)}})
      }
      var resultRow=function(r,i){return h('button',{type:'button',key:r.kind+':'+r.id+':'+r.line+':'+i,className:'dl-find-row',onClick:function(){props.onSelect(r)}},
        h('small',null,({person:'人物',event:'时间线',chat:'聊天',recall:'回忆',diary:'日记'})[r.kind]),
        h('strong',null,r.title),h('span',null,String(r.detail||'').slice(0,240)),h(Icon,{name:'arrow',size:14}))}
      return h('section',{className:'dl-search-page','aria-label':'全档案搜索'},
        h('h2',null,'找回一段往事'),
        h('form',{className:'dl-search-form',onSubmit:run},
          h('div',{className:'dl-search'},h(Icon,{name:'search',size:16}),h('input',{type:'search',autoFocus:true,'aria-label':'搜索档案',placeholder:'例如：林夏 爬山',value:q,maxLength:160,onChange:function(e){seq.current++;setQ(e.target.value);setBusy(false);setErr('');setChat(null);setDiary(null)}})),
          h('button',{type:'submit',className:'dl-btn primary',disabled:busy||!foldText(q)},busy?'搜索中…':'搜索档案'),
          h('button',{type:'button',className:'dl-btn',onClick:props.onClose},'返回档案')),
        !foldText(q)?h('section',{className:'dl-diary-shelf','aria-label':'日记'},
          h('h3',null,'日记'),!notes.length?h('p',{className:'dl-sub'},'这里还没有可浏览的日记。'):null,
          notes.slice(0,browseCount).map(function(n){return h('button',{type:'button',key:n.file,className:'dl-diary-row',onClick:function(){props.onSelect({kind:'diary',id:n.file,file:n.file,title:n.title,date:n.dateConfidence==='exact'?n.date:''})}},h('span',null,n.dateConfidence==='exact'?n.date:(n.dateConfidence==='approx'&&/^\d{4}-\d{2}/.test(n.date||'')?'约 '+n.date.slice(0,7):'日期未记录')),h('strong',null,visibleDiaryTitle(n.title,n.dateConfidence==='exact'?n.date:'')),h(Icon,{name:'arrow',size:14}))}),
          notes.length>browseCount?h('button',{type:'button',className:'dl-btn',onClick:function(){setBrowseCount(browseCount+24)}},'更多日记'):null):null,
        foldText(q)&&submitted===q&&diary&&chat&&!busy?h('p',{className:'dl-sub',role:'status'},local.length||diary.total||chat.total?'找到匹配记录':'未找到匹配记录'):null,
        err?h('p',{className:'dl-formerr',role:'alert'},err):null,
        local.slice(0,60).map(resultRow),
        diary&&submitted===q&&(diary.total||diary.skipped)?h('section',{className:'dl-results-group'},h('h3',null,'日记'),(diary.items||[]).map(resultRow),
          diary.skipped?h('p',{className:'dl-sub'},'部分日记未能读取。'):null,
          diary.nextOffset!=null?h('button',{type:'button',className:'dl-btn',disabled:busy,onClick:moreDiary},'更多日记命中'):null):null,
        chat&&submitted===q&&chat.total?h('section',{className:'dl-results-group'},h('h3',null,'聊天'),(chat.items||[]).map(resultRow),
          chat.total>(chat.items||[]).length?h('p',{className:'dl-sub'},'仅显示前 '+chat.items.length+' 条，试试缩小范围。'):null):null,
        local.length>60?h('p',{className:'dl-sub'},'仅显示前 60 项，试试缩小范围。'):null)
    }

    function homeEvent(t) {
      return ['move','milestone'].indexOf(t.type)>=0 && !/(争吵|吵架|冲突|分手|离婚|失恋|死亡|去世|葬礼|患病|疾病|住院|车祸|受伤|焦虑|痛苦|抑郁|失败|辞退|裁员|丧失|破产|骚扰|离世|逝世|争执|纠纷|失业|落榜|不通过|去医院|绝望|自残|自杀|家暴|性侵)/.test([t.title,t.summary,t.why].join(' '))
    }
    function FolioPlate() {
      // Original geometric folio illustration. No text, personal data, external assets or animation.
      return h('div',{className:'dl-folio-plate','aria-hidden':'true'},h('svg',{viewBox:'0 0 720 170',preserveAspectRatio:'xMidYMid slice',focusable:false},
        h('g',{fill:'none',stroke:'var(--dl-plate-line)',strokeWidth:1.05,strokeLinecap:'round',strokeLinejoin:'round',opacity:.68},
          h('path',{d:'M24 13H696V157H24Z M31 20H689V150H31Z'}),
          h('path',{d:'M47 35h39m-39 0v39M673 35h-39m39 0v39M47 135h39m-39 0v-39M673 135h-39m39 0v-39',opacity:.67}),
          h('path',{d:'M96 85h73m382 0h73M104 81h36m440 8h36',opacity:.55}),
          h('circle',{cx:186,cy:85,r:2.6}),h('circle',{cx:534,cy:85,r:2.6}),
          h('path',{d:'M203 129C203 69 274 22 360 22s157 47 157 107M218 129C218 76 281 35 360 35s142 41 142 94',opacity:.75}),
          h('path',{d:'M247 130c22-21 61-29 113-29s91 8 113 29',opacity:.65})),
        h('g',{fill:'none',stroke:'var(--dl-plate-soft)',strokeWidth:.9,opacity:.73},
          h('path',{d:'M254 80c15-17 36-31 59-35M466 80c-15-17-36-31-59-35M175 103h31m308 0h31M180 66h28m304 0h28'}),
          h('circle',{cx:360,cy:54,r:21}),h('path',{d:'M360 29v9m0 32v9m-25-25h9m32 0h9'})),
        h('g',{fill:'var(--dl-plate)',stroke:'var(--dl-plate-line)',strokeWidth:2,strokeLinecap:'round',strokeLinejoin:'round'},
          h('path',{d:'M360 92c-22-15-56-22-101-18v55c45-4 79 4 101 19 22-15 56-23 101-19V74c-45-4-79 3-101 18Z'}),
          h('path',{d:'M260 80c39-6 75 1 100 16 25-15 61-22 100-16M360 94v54M268 121c37-3 67 5 88 18m8 0c21-13 51-21 88-18'}),
          h('path',{d:'M272 88c27-1 51 4 74 15M272 97c27-1 46 3 68 13M272 106c26-1 43 3 62 13M448 88c-27-1-51 4-74 15M448 97c-27-1-46 3-68 13M448 106c-26-1-43 3-62 13',strokeWidth:1.1,opacity:.72})),
        h('path',{d:'M404 84v28l-6-5-6 7V87Z',fill:'var(--dl-plate-line)',stroke:'var(--dl-plate)',strokeWidth:.85}),
        h('g',{stroke:'var(--dl-plate-line)',strokeWidth:1.1,fill:'none'},
          h('path',{d:'M360 48v12m-6-6h12M238 44v12m-6-6h12M482 44v12m-6-6h12'}),
          h('circle',{cx:280,cy:55,r:1.3,fill:'var(--dl-plate-line)'}),h('circle',{cx:440,cy:55,r:1.3,fill:'var(--dl-plate-line)'})))
      )
    }
    function ArchiveFront(props) {
      var s=props.snap || {}
      var pos=useState(0), list=useMemo(function(){return (s.timeline||[]).filter(homeEvent).slice().sort(function(a,b){
        return tlSortKey(b).localeCompare(tlSortKey(a)) || String(b.date||'').localeCompare(String(a.date||''))
      })},[s.timeline])
      var t=list.length?list[pos[0]%list.length]:null
      var person=null
      var empty=!(s.notes||[]).length && !(s.timeline||[]).length && !(s.people||[]).length
      var refs=t?t.evidence:(person && person.evidence)
      var way=function(icon,title,detail,fn) {
        return h('button',{className:'dl-way',type:'button',onClick:fn},h('span',{className:'dl-way-mark'},h(Icon,{name:icon,size:20})),h('span',null,h('b',null,title)),h(Icon,{name:'arrow',size:15}))
      }
      var time=t && !t.undated ? (t.period||t.date||'时间待补') : '时间待补'
      var detail=t && t.summary && t.summary!==t.title?t.summary:(t && t.why)
      return h('section',{className:'dl-front','aria-label':'档案扉页'},
        h('h1',{className:'dl-front-title'},'我的生活档案'),
        h('div',{className:'dl-front-grid'},
          h('article',{className:'dl-leaf','aria-label':'回看一段往事'},
            h(FolioPlate),h('div',{className:'dl-leaf-content'},h('div',{className:'dl-leaf-meta'},h(Icon,{name:'book',size:16}),h('strong',null,t?'往事':'生活记录'),t?h('span',null,time):null),
            h('h2',null,t?t.title:empty?'写下生活里的一页':'慢慢翻阅你的档案'),

            t?h('small',{className:'dl-minor'},t.custom?'手写':(t.edited?'已修改':'整理稿')):null,
            refs && refs.length?h(EvidenceFold,{key:t?t.id:person.id,rows:refs}):null,
            h('div',{className:'dl-front-foot'},h('button',{className:'dl-btn primary',type:'button',onClick:t?function(){props.onEdit(t)}:empty?props.onRecall:function(){props.go('timeline')}},h(Icon,{name:t?'pen':person?'users':'chat',size:13}),t?'修订这件事':empty?'写下第一段回忆':'翻阅时间线'),
              list.length>1?h('button',{className:'dl-btn',type:'button',onClick:function(){pos[1](function(i){return i+1})}},'换一段往事'):null))),
          h('section',{className:'dl-ways'},h('h2',null,'浏览与记录'),
            way('folio','日记','',function(){props.go('diary')}),
            way('chat','聊一段回忆','',props.onRecall),
            way('plus','导入聊天','',props.onImport),
            way('users','人物','',function(){props.go('people')}),
            way('portrait','我的画像','',function(){props.go('profile')}))),
        null)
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
      var [settingsOpen,setSettingsOpen]=useState(false)
      var petPref=useCompanionPreference(), petResult=usePetAsset(api,open&&(settingsOpen||petPref.mode!=='off'),petPref.id), petAsset=petResult.asset
      var folioPref=useFolioAppearance()[0], folioVisible=useFolioVisibility()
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
      var [profileSource,setProfileSource]=useState('diary')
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
      var [searchOpen,setSearchOpen] = useState(false)
      var [searchSeed,setSearchSeed]=useState('')
      var [searchHit,setSearchHit] = useState(null)
      var [sourceReader,setSourceReader]=useState(null)
      var [modelSettingsOpen,setModelSettingsOpen]=useState(false)
      var [bulkOpen,setBulkOpen]=useState(false)
      var [bulkRunning,setBulkRunning]=useState(false)
      var resolveSource=function(q){
        var notes=(snap&&snap.notes)||[],f=String(q.file||'')
        var n=notes.find(function(x){return x.file===f})
        if(!n && !/[\/\\]/.test(f)){var matches=notes.filter(function(x){return x.file.split('/').pop()===f});if(matches.length===1)n=matches[0]}
        return n?Object.assign({},q,{file:n.file,noteTitle:n.title,noteDate:n.dateConfidence==='exact'?n.date:'',date:n.dateConfidence==='exact'?n.date:'',dateConfidence:n.dateConfidence}):q
      }
      var returnFocus=useRef(null)
      var openSource=function(q){returnFocus.current=document.activeElement;setSourceReader(resolveSource(q))}
      var closeSource=function(){setSourceReader(null);setTimeout(function(){var el=returnFocus.current;if(el&&document.contains(el))el.focus();else {var active=document.querySelector('.dl-tab[aria-current=page]');if(active)active.focus()}},0)}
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
        if (open) { setSettingsOpen(false);setSourceReader(null);setSearchOpen(false);setSearchHit(null);lastDeep.current = ''; setDrawer(null); setDrawerEdit(false); setSel(null); setShowSetup(false); setRecallHome(null); setRecallWizard(null); setNewPerson(false); setTimelineDraft(null); setTab(tabFromHash()); load() }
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
          if (sourceReader) {e.preventDefault();closeSource()}
          else if (bulkOpen) {e.preventDefault();if(!bulkRunning)setBulkOpen(false)}
          else if (settingsOpen) {e.preventDefault();setSettingsOpen(false)}
          else if (modelSettingsOpen) {e.preventDefault();setModelSettingsOpen(false)}
          else if (recallHome) setRecallHome(null)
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
      }, [open, drawer, sel, showSetup, ui, recallHome, recallWizard, newPerson, timelineDraft, personaWizard, sourceReader, bulkOpen, bulkRunning, modelSettingsOpen, settingsOpen])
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
          setTab('home'); setProfileSource('diary'); setFocusFile(''); setSourceReader(null);setSearchOpen(false);setSearchHit(null); flash('已打开生活档案')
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
        setRecallWizard(null);setSearchHit(null);setSearchOpen(false); setTab('memories'); setDrawer(null); setFocusFile(res && res.file || '')
        if (res && res.suggestion) setTimelineDraft(res.suggestion)
      }
      var openPersonaWizard = function(target,person) {
        setPersonaWizard({target:target,id:person?person.id:'',name:person?person.name:''})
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
        body = h(Onboarding, { api:api,petPref:petPref,petAsset:petAsset,petAssetError:petResult.error,snap: s, error:error, busy: busy, onDemo:function(){return api.demoPreview({}).then(function(r){return unwrap(r,'示例读取失败')})}, onSetup: doSetup, onCancel: function () { if (snap && snap.outputExists) setShowSetup(false); else ui.close() } })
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
      } else if (searchOpen) {
        body=h(ArchiveSearch,{snap:s,seed:searchSeed,onClose:function(){setSearchOpen(false)},onDiarySearch:function(query,offset){return api.searchDiary({diaryDir:s.state.diaryDir,query:query,offset:offset}).then(function(r){return unwrap(r,'日记检索失败')})},onChatSearch:function(query){
          return api.chatSearch({diaryDir:s.state.diaryDir,query:query}).then(function(r){return unwrap(r,'聊天检索失败')})
        },onSelect:function(hit){
          if(hit.kind==='diary'){openSource({file:hit.file,title:hit.title,date:hit.date,quote:hit.quote,sourceRevision:hit.sourceRevision});return}
          if(hit.kind==='chat' && !(s.sources||[]).some(function(r){return r.file===hit.id && r.sourceRevision===hit.sourceRevision})){flash('聊天已变化，请刷新档案后再找');return}
          setSearchOpen(false);setSearchHit(hit);setDrawer(null);setFocusFile('')
          if(hit.kind==='person'){setTab('people');var p=(s.people||[]).find(function(p){return p.id===hit.id});if(p){openDrawer(p,false);if(Number.isInteger(hit.line)&&p.evidence&&p.evidence[hit.line])openSource(p.evidence[hit.line])}}
          else if(hit.kind==='event'){setTab('timeline');var t=(s.timeline||[]).find(function(t){return t.id===hit.id});if(t&&Number.isInteger(hit.line)&&t.evidence&&t.evidence[hit.line])openSource(t.evidence[hit.line])}
          else setTab('memories')
        }})
      } else if (tab === 'home') {
        body = h(ArchiveFront,{snap:s,go:function(tab){if(tab==='diary'){setSearchSeed('');setSearchOpen(true);setDrawer(null)}else setTab(tab)},onPerson:function(p){openDrawer(p,false)},onRecall:function(){openRecallHome('home')},onImport:function(){openRecallHome('home',null,true)},onEdit:function(t){setTimelineDraft({editItem:t})}})
      } else if (tab === 'people') {
        body = h(PeopleTab, { snap: s, selId: sel, onSelect: function (p) { openDrawer(p, false) }, onEdit: function (p) { openDrawer(p, true) }, onNewPerson: function () { setNewPerson(true) }, onChatPortraits:function(){setProfileSource('chat');setTab('profile');setDrawer(null)} })
      } else if (tab === 'graph') {
        body = h(GraphTab, {
          snap: s, selectedId: sel, onSelect: function (id) { setSel(id) },
          onOpenDrawer: function (p) { openDrawer(p, false) },
          onEdit: function (p) { openDrawer(p, true) },
          onOpenProfile: function () { setSel(null); setTab('profile') },
        })
      } else if (tab === 'timeline') {
        body = h(ArchiveReadingTab, { key:s.state.diaryDir, snap: s,focusEvent:searchHit && searchHit.kind==='event'?searchHit.id:null,onSaveTimeline: saveTimeline, onEditTimeline:function(t){setTimelineDraft({editItem:t})},
          onGet:function(){return api.chatReading({diaryDir:s.state.diaryDir}).then(function(r){return unwrap(r,'聊天片段读取失败')})},
          onChatSource:function(req){return api.chatReadingSource(Object.assign({diaryDir:s.state.diaryDir},req)).then(function(r){return unwrap(r,'聊天记录读取失败')})},
          onDiary:function(req){return api.sourceRead(Object.assign({diaryDir:s.state.diaryDir},req)).then(function(r){return unwrap(r,'日记读取失败')})},
          onOpenPerson: function (pid) { var p = (s.people || []).find(function (x) { return x.id === pid }); if (p) openDrawer(p, false) } })
      } else if (tab === 'memories') {
        body = h(MemoriesTab, {
          snap: s, focusFile:focusFile,searchFile:searchHit&&(searchHit.kind==='chat'||searchHit.kind==='recall')?searchHit.id:null,searchLine:searchHit?searchHit.line:null,
          onRecall: function () { openRecallHome('home') },
          onImport: function () { openRecallHome('home', null, true) },
          onOpenPerson: function (pid) { var p = (s.people || []).find(function (x) { return x.id === pid }); if (p) openDrawer(p, false) },
          onCreateTimeline: function (draft) { setTimelineDraft(draft) },
          onChatPage: function(source,offset) {
            return api.chatPage({diaryDir:s.state.diaryDir,file:source.file,sourceRevision:source.sourceRevision,offset:offset}).then(function(r){return unwrap(r,'读取聊天失败')})
          },
          onArchive: archiveSource,
        })
      } else if (tab === 'profile') {
        body = h(Fragment,null,
          h('div',{className:'dl-portrait-switch'},[['diary','日记画像'],['chat','聊天画像']].map(function(x){return h('button',{key:x[0],type:'button',className:'dl-chip','data-on':profileSource===x[0]?'true':'false',onClick:function(){setProfileSource(x[0])}},x[1])})),
          h('div',{hidden:profileSource!=='diary'},h(ProfileTab, { snap: s, onOpenWizard: openPersonaWizard, onSavePersona: savePersona, onBulk:function(){setBulkOpen(true)} })),
          profileSource==='chat'?h(ArchiveReadingTab,{key:s.state.diaryDir,portraitOnly:true,snap:s,
            onGet:function(){return api.chatReading({diaryDir:s.state.diaryDir}).then(function(r){return unwrap(r,'聊天画像读取失败')})},
            onChatSource:function(req){return api.chatReadingSource(Object.assign({diaryDir:s.state.diaryDir},req)).then(function(r){return unwrap(r,'聊天记录读取失败')})}}):null)
      } else {
        body = h(ReviewTab, { snap: s,onMemorySync:function(){return api.memorySync({diaryDir:s.state.diaryDir}).then(function(r){return unwrap(r,'同步失败')})}, onReview: review,onBack:function(){setTab('home')},onPerson:function(p){setTab('people');openDrawer(p,true)},onSearch:function(q){setSearchSeed(q);setSearchOpen(true);setDrawer(null)} })
      }

      var showCompanionDock=petPref.mode!=='off'&&!!petAsset&&hasOutput&&!showSetup&&!loading&&!error&&!settingsOpen&&!sel&&!drawer&&!sourceReader&&!modelSettingsOpen&&!bulkOpen&&!personaWizard&&!recallHome&&!recallWizard&&!newPerson&&!timelineDraft
      return h(SourceContext.Provider,{value:showSetup||!s.state||!s.state.diaryDir?null:{open:openSource,resolve:resolveSource}},h('div', { className: 'dl-ov', 'data-dl-theme': theme, 'data-folio-finish':folioPref.finish?'on':'off', 'data-folio-motion':folioPref.motion?'on':'off', 'data-folio-visible':folioVisible?'true':'false', 'data-rememlife': '1', style: { '--dl-sb': sbW + 'px' } },
        folioPref.finish?h(FolioAir):null,
        h('header', { className: 'dl-top' },
          h('div', { className: 'dl-brand' },
            h('div', { style: { minWidth: 0 } },
              h('div', { className: 'dl-title' }, 'RememLife')
            )
          ),
          h('div', { className: 'dl-top-r' },
            hasOutput ? h('button', { type: 'button', className: 'dl-btn', title: '在 DSH 里聊一段回忆', onClick: function () { openRecallHome('home') } }, h(Icon, { name: 'chat', size: 14 }), '回忆一下') : null,
            tab==='profile'&&profileSource==='chat'&&!searchOpen?null:h('button', { type: 'button', className: 'dl-btn', title: '重新运行日记离线抽取', onClick: function () { run({}) }, disabled: busy || !hasOutput || !(s.notes || []).length },
              busy ? h(Spinner, null) : h(Icon, { name: 'refresh', size: 14 }), busy ? '生成中…' : '重新生成'
            ),
            hasOutput?h('button',{type:'button',className:'dl-quiet-control','aria-current':tab==='review'&&!searchOpen?'page':undefined,onClick:function(){setSearchOpen(false);setDrawer(null);setTab('review')}},'档案整理'):null,
            h('button',{type:'button',className:'dl-quiet-control','aria-haspopup':'dialog',onClick:function(){setSettingsOpen(true)},disabled:bulkRunning},'设置'),
            h('button', { type: 'button', className: 'dl-ibtn', title: '关闭 (Esc)', onClick: function () { ui.close() } }, h(Icon, { name: 'close', size: 18 }))
          )
        ),
        hasOutput && !showSetup ? h('nav', { className: 'dl-tabs', 'aria-label':'档案导航' },
          tabs.map(function (tb) {
            return h('button', { key: tb.key, type: 'button', className: 'dl-tab', 'data-on': !searchOpen && tab === tb.key ? 'true' : 'false', 'aria-current':!searchOpen && tab===tb.key?'page':undefined, onClick: function () { setSearchOpen(false);setSearchHit(null);setTab(tb.key); setSel(null); setDrawer(null) } },
              h(Icon, { name: tb.icon, size: 15 }), tb.label,
              tb.count !== undefined && tb.count !== null ? h('span', { className: 'dl-tabc' }, String(tb.count)) : null
            )
          }),
          h('button',{type:'button',className:'dl-tab','data-on':searchOpen?'true':'false','aria-current':searchOpen?'page':undefined,onClick:function(){setSearchSeed('');setSearchOpen(true);setDrawer(null);setSearchHit(null)}},h(Icon,{name:'search',size:15}),'全档案搜索')
        ) : null,
        h('div', { className: 'dl-main' },
          h('div', { className: 'dl-body' + (tab === 'graph' && hasOutput && !searchOpen ? ' fill' : ''), 'data-tab': tab }, body),
          showCompanionDock?h('aside',{className:'dl-pet-dock','data-size':petPref.mode,'aria-label':'页内桌宠'},h(CompanionPet,{asset:petAsset,large:petPref.mode==='on',busy:busy||bulkRunning})):null,
          drawer ? (function () {
            var fresh = (s.people || []).find(function (x) { return x.id === drawer.id }) || drawer
            return h(PersonDrawer, {
              key: fresh.id, p: fresh, startEdit: drawerEdit, onSave: savePerson,focusEvidence:searchHit && searchHit.kind==='person' && searchHit.id===fresh.id && Number.isInteger(searchHit.line),
              persona: s.personas && s.personas.people ? s.personas.people[fresh.id] || null : null,
              sources: (s.sources || []).filter(function (x) { return (x.people || []).indexOf(fresh.id) >= 0 }),
              linkedEvents: (s.timeline || []).filter(function(t){return (t.people || []).indexOf(fresh.id) >= 0}),
              onEditTimeline: function(t){setTimelineDraft({editItem:t,fromPerson:true})},
              onRecallPerson: function (person) { openRecallHome('person', person) },
              onGeneratePersona: function (person) { openPersonaWizard('person', person) },
              onSavePersona: savePersona,
              onClose: function () { setDrawer(null); setDrawerEdit(false) },
            })
          })() : null
        ),
        settingsOpen?h(PluginSettings,{api:api,pref:petPref,asset:petAsset,assetError:petResult.error,openAgentDraft:props.openAgentDraft,onDraftReady:function(){setSettingsOpen(false);ui.close()},onClose:function(){setSettingsOpen(false)},onModel:function(){setSettingsOpen(false);setModelSettingsOpen(true)},onArchive:function(){setSettingsOpen(false);setShowSetup(true)}}):null,
        modelSettingsOpen?h(ModelSettings,{api:api,settings:s.modelSettings,openAgentDraft:props.openAgentDraft,onDraftReady:function(){setModelSettingsOpen(false);ui.close()},onChanged:function(settings){setSnap(function(old){return old?Object.assign({},old,{modelSettings:settings,modelAvailable:!!settings.ready,modelLabel:settings.label}):old})},onClose:function(){setModelSettingsOpen(false)}}):null,
        bulkOpen?h(BulkPortraits,{snap:s,settings:s.modelSettings,generate:function(payload){return api.personaGenerate(payload).then(function(r){return unwrap(r,'整理失败')}).then(function(r){if(r&&r.ok&&r.snapshot&&mounted.current)setSnap(r.snapshot);return r})},onRunning:setBulkRunning,onClose:function(){setBulkOpen(false)},onSettings:function(){setBulkOpen(false);setModelSettingsOpen(true)}}):null,
        personaWizard ? h(PersonaWizard, {
          key: personaWizard.target + ':' + (personaWizard.id || ''),
          title: personaWizard.target === 'self' ? '我的画像' : ('TA 的画像 · ' + personaWizard.name),
          settings:s.modelSettings||{},modelAvailable:!!(s.modelSettings&&s.modelSettings.ready),
          onSettings:function(){setPersonaWizard(null);setModelSettingsOpen(true)},
          onSubmit: function (answers, force, allowModel) {
            return generatePersona({ allowModel:allowModel===true, requireModel:allowModel===true, routeKey:allowModel&&s.modelSettings?s.modelSettings.routeKey:undefined, expectedDiaryDir:s.state&&s.state.diaryDir, target: personaWizard.target, id: personaWizard.id || undefined, answers: answers, force: !!force })
          },
          onDone: function () { setPersonaWizard(null) },
          onCancel: function () { setPersonaWizard(null) },
        }) : null,
        recallHome&&!recallHome.startImport&&!recallHome.offline ? h(RecallAgentLaunch,{key:String(s.state.diaryDir)+':'+(recallHome.person&&recallHome.person.id||''),snap:s,person:recallHome.person,api:api,openAgentDraft:props.openAgentDraft,onLaunched:function(){setRecallHome(null);ui.close()},onClose:function(){setRecallHome(null)},onOffline:function(){setRecallHome(Object.assign({},recallHome,{offline:true}))},onSaved:function(r){setRecallHome(null);load();setTab('memories');setFocusFile(r.file);flash('已保存这篇回忆')}}) :
        recallHome ? h(RecallHome, {
          key: recallHome.mode + ':' + (recallHome.person ? recallHome.person.id : '') + (recallHome.startImport ? ':import' : ''),
          mode: recallHome.mode, person: recallHome.person,
          startImport: !!recallHome.startImport,
          topics: recallTopicsFor(recallHome.mode),
          onPick: startRecall,
          onImport: importChatCall,
          onDone: function (res) { setRecallHome(null);setSearchHit(null);setSearchOpen(false); setTab('memories'); setDrawer(null); setFocusFile(res && res.file || '') },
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
            openRecallHome('person', { id: res.id, name: nm })
          },
          onClose: function () { setNewPerson(false) },
        }) : null,
        timelineDraft ? h(TimelineEditor, {
          item:timelineDraft.editItem || null, initial: timelineDraft.editItem ? null : timelineDraft,
          people: s.people || [],
          onSubmit: saveTimeline,
          onDone: function () { setTimelineDraft(null); if (!timelineDraft.fromPerson) setTab('timeline') },
          onClose: function () { setTimelineDraft(null) },
        }) : null,
        sourceReader?h(SourceReader,{key:sourceReader.file+':'+(sourceReader.quote||''),q:sourceReader,
          source:(s.sources||[]).find(function(r){return r.file===sourceReader.file}),
          onRead:function(payload){return api.sourceRead(Object.assign({diaryDir:s.state.diaryDir},payload)).then(function(r){return unwrap(r,'读取记录失败')})},
          onChatPage:function(source,offset){return api.chatPage({diaryDir:s.state.diaryDir,file:source.file,sourceRevision:source.sourceRevision,offset:offset}).then(function(r){return unwrap(r,'读取聊天失败')})},
          onClose:closeSource}):null,
        toast ? h('div', { className: 'dl-toast', role:'status' }, toast) : null
      ))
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
      var openVoiceSettings = function(){return openNativeVoiceSettings(ctx, store)}
      voiceSettingsAction = openVoiceSettings
      var ui = ctx.inject([REMOTE_SERVICE, 'slots'], function (child) {
        var api = child.remote[REMOTE_NAMESPACE]
        var off1 = child.slots.inject('sidebar.footer.action', function () {
          return child.slots.register({ name: 'sidebar.footer.action', id: 'rememlife-entry', inject: function () { return { ui: store } } }, FooterEntry)
        })
        var off2 = child.slots.inject('shell.overlay', function () {
          return child.slots.register({ name: 'shell.overlay', id: 'rememlife-overlay', inject: function () { return { ui: store, api: api, openAgentDraft: function(prompt){return openRememlifeAgentDraft(child,prompt)} } } }, Overlay)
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
        if (voiceSettingsAction === openVoiceSettings) voiceSettingsAction = null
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
