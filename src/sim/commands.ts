export type SimCommand =
  | { readonly type: 'set_paused'; readonly paused: boolean }
  | { readonly type: 'step_once' }
  | { readonly type: 'reset_world'; readonly seed?: number };
