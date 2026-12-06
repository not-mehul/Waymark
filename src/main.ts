// Waymark (Svelte) — entry point. The theme goes on before anything mounts,
// so the first paint is already on the traveler's side of Dusk and Dawn.
//
// Waymark is an Android app: the page needs the shell around it. Opened
// anywhere else it says so and starts nothing. The dev server and the e2e
// build answer for the shell with a stand-in (platform/dev-shell.ts), which a
// release build leaves out.

import { setFeel, startFeel, startIconMotion } from 'dusk-dawn';
import { mount } from 'svelte';
import AndroidOnly from './components/AndroidOnly.svelte';
import App from './components/App.svelte';
import { DEV_SHELL_BUILD, devShell } from './platform/dev-shell';
import { installNativeBridge } from './platform/native';
import { selectTick, successTick, tick } from './platform/haptics';
import { installPredictiveBack } from './platform/predictive-back';
import { settings } from './state/app';
import { applyTheme } from './state/settings.svelte';

const inShell = installNativeBridge() || (DEV_SHELL_BUILD && installNativeBridge(devShell()));
if (inShell) installPredictiveBack();
applyTheme(settings);
// Touch you can feel and icons that answer a tap (style.md §11.4, §11.5), everywhere on the page.
setFeel({ driver: { select: selectTick, tick, success: successTick }, enabled: () => settings.haptics });
startFeel(document);
startIconMotion(document);
mount(inShell ? App : AndroidOnly, { target: document.getElementById('app')! });
