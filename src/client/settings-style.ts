// 插槽的可用宽度与窗口宽度无关。所有规则限定在设置页内。
export const settingsStyle = `
.cp-prefs {
  --cp-accent: var(--dsw-alias-state-business-primary, #4868df);
  --cp-muted: var(--dsw-alias-label-secondary, color-mix(in srgb,currentColor 72%,transparent));
  --cp-line: var(--dsw-alias-border-l1, color-mix(in srgb,currentColor 15%,transparent));
  --cp-fill: color-mix(in srgb,currentColor 4%,transparent);
  --cp-radius: var(--dsw-radius-md, 10px);
  color: var(--dsw-alias-label-primary, inherit);
  container: cp-panel / inline-size;
  display: grid; gap: 16px; min-width: 0; width: 100%; line-height: 1.55;
  font-size: 13px; overflow-wrap: anywhere; text-align: start;
}
.cp-prefs *, .cp-prefs *::before { box-sizing: border-box; min-width: 0; }
.cp-prefs .cp-box { border: 1px solid var(--cp-line); border-radius: var(--cp-radius); padding: 0 16px; }
.cp-prefs .cp-row { display:flex; align-items:center; justify-content:space-between; gap: 12px; padding: 14px 0; }
.cp-prefs .cp-row + .cp-row { border-top: 1px solid var(--cp-line); }
.cp-prefs b {font-weight: 600; font-size: 14px;}
.cp-prefs small {display:block; color:var(--cp-muted); font-size:12px; margin-top:3px;}
.cp-prefs .cp-toggle:has(input:enabled) { cursor: pointer; }
.cp-prefs .cp-toggle:hover input:enabled {border-color:currentColor;}
.cp-prefs .cp-toggle input {
  appearance:none; position:relative; flex:none; width:36px; height:21px; margin:0; padding:0;
  background: color-mix(in srgb,currentColor 35%,transparent); color:inherit;
  border:1px solid transparent; border-radius:24px; cursor:pointer;
}
.cp-prefs .cp-toggle input::before {content:""; display:block; position:absolute; left:2px; top:2px; width:15px; height:15px; border-radius:50%; background:white; box-shadow:0 1px 3px #0003;}
.cp-prefs .cp-toggle input:checked {background:var(--cp-accent);}
.cp-prefs .cp-toggle input:checked::before {transform:translateX(15px);}
.cp-prefs select, .cp-prefs button {
  font:inherit; color:inherit; cursor:pointer; border:1px solid var(--cp-line);
  border-radius:var(--dsw-radius-sm,7px); padding:6px 10px; background:transparent; min-height:34px;
}
/* 原生弹出菜单可能沿用选择框的背景。悬停时保持不透明底色。 */
.cp-prefs select {width:55%; text-overflow:ellipsis;}
.cp-prefs select, .cp-prefs select option {
  background-color:var(--dsw-alias-bg-base,Canvas);
  color:var(--dsw-alias-label-primary,CanvasText);
}
.cp-prefs select option:disabled {color:GrayText;}
.cp-prefs select:enabled:hover {border-color:var(--cp-muted);}
.cp-prefs button:enabled:hover, .cp-prefs summary:hover {background-color:var(--dsw-alias-interactive-bg-hover,var(--cp-fill));}
.cp-prefs :is(button,select,input):disabled {cursor:not-allowed; opacity:.55;}
.cp-prefs :focus-visible { outline:2px solid var(--dsw-focus-ring-color,var(--cp-accent)); outline-offset:3px; }
.cp-prefs .cp-keys,.cp-prefs .cp-actions {display:flex; flex-wrap:wrap; gap:8px; align-items:center;}
.cp-prefs .cp-keys {font-size:12px; color:var(--cp-muted); gap:6px;}
.cp-prefs kbd {font:inherit; font-weight:500; border:1px solid var(--cp-line); border-bottom-width:2px; border-radius:5px; padding:0 5px;}
.cp-prefs summary {cursor:pointer; color:var(--cp-muted); border-radius:4px;}
.cp-prefs .cp-notice {border-inline-start:3px solid var(--cp-accent); background:var(--cp-fill); padding:8px 12px; border-radius:4px;}
.cp-prefs .cp-heading {display:flex; align-items:baseline; justify-content:space-between; flex-wrap:wrap; gap:4px;}
.cp-prefs .cp-stats {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; margin:10px 0; padding:14px 16px; border-radius:var(--cp-radius); background:var(--cp-fill); font-variant-numeric:tabular-nums;}
.cp-prefs dl {margin:0;}
.cp-prefs dt {color:var(--cp-muted); font-size:12px;}
.cp-prefs dd {margin:3px 0 0; font-size:16px; font-weight:550;}
.cp-prefs .cp-primary dd {font-size:22px; line-height:1.3;}
.cp-prefs .cp-track {height:4px; margin-top:8px; background:var(--cp-line); border-radius:8px; overflow:hidden;}
.cp-prefs .cp-track span {display:block; height:100%; background:var(--cp-accent);}
.cp-prefs .cp-counts {display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); grid-column:1 / -1; gap:10px; border-top:1px solid var(--cp-line); padding-top:12px;}
.cp-prefs .cp-foot {display:flex; flex-wrap:wrap; gap:4px 16px; color:var(--cp-muted); font-size:12px;}
.cp-prefs .cp-actions {border-top:1px solid var(--cp-line); padding-top:14px;}
.cp-prefs .cp-actions p {flex-basis:100%; margin:0;}
.cp-prefs .cp-confirm {color:var(--dsw-alias-state-error,#d04343); font-weight:600;}
@container cp-panel (max-width: 410px) {
  .cp-prefs .cp-model {flex-direction:column;align-items:stretch;gap:6px;}
  .cp-prefs select {width:100%;}
  .cp-prefs .cp-counts {grid-template-columns:repeat(2,minmax(0,1fr));}
  .cp-prefs .cp-box {padding:0 12px;}
}
@container cp-panel (max-width: 250px) {
  .cp-prefs .cp-stats {grid-template-columns:1fr;}
}
@media (forced-colors: active) {
  .cp-prefs .cp-toggle input {appearance:auto;width:22px;}
  .cp-prefs .cp-toggle input::before {display:none;}
}
`;
